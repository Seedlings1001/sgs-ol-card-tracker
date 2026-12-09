import { CHANNEL, LABELS, RANKS, SUITS, normalizeCardName } from './ledger.mjs';
import { DEFAULT_PRESET, PRESETS, SETTINGS_KEY, estimate, formatCustom, parseAtlas, parseCustom } from './deck.mjs';

const el = id => document.getElementById(id);
const clock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' });
const number = new Intl.NumberFormat('zh-CN');
const names = new Intl.Collator('zh-CN');
const storage = chrome.storage.session;
const favoriteNames = ['杀', '火杀', '雷杀', '冰杀', '闪', '桃', '酒', '无懈可击', '无懈可击·国', '玉玺'];
const atlasErrors = {
  closed: '请先打开游戏内的「更多 → 卡牌图鉴」。',
  'no-mode': '请选择图鉴里的玩法页，例如「国战」或「身份 → 军争」。',
  incomplete: '当前图鉴页的牌张数据不完整，暂未导入。',
  unavailable: '无法读取图鉴。请刷新游戏页，再打开图鉴重试。'
};

let tabId;
let requestId = 0;
let ledger;
let view = 'remaining';
let activeName;
let settings = { preset: DEFAULT_PRESET, custom: '', atlases: [] };
let atlasDecks = new Map();
let deck = PRESETS[DEFAULT_PRESET];
let tally = estimate(deck.cards);

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function displayStatus(text, hint, tone = 'muted') {
  if (el('status').textContent !== text) el('status').textContent = text;
  el('status').dataset.tone = tone;
  el('hint').textContent = hint;
}

function render() {
  tally = estimate(deck.cards, ledger?.seenCards);
  el('open-deck').textContent = settings.preset === 'custom' ? `自定义 · ${tally.total} 张` : deck.label;
  el('metrics').hidden = !ledger;
  el('records').hidden = !ledger;
  const warnings = [];
  if (tally.unlisted) warnings.push(`${tally.unlisted} 张已见牌与所选牌表不匹配，请核对玩法。`);
  if (tally.ambiguous) warnings.push(`${tally.ambiguous} 张牌的日志牌面不一致，暂未扣除。`);
  el('deck-warning').textContent = warnings.join(' ');
  el('deck-warning').hidden = !warnings.length;
  if (!ledger) {
    displayStatus('未连接游戏页面', '切到三国杀 OL 网页版标签页。安装后首次使用请刷新游戏页。');
    el('detail').close();
    return;
  }

  const caveat = '未见牌也可能在手牌中。洗回的已见牌仍计为已见。';
  switch (ledger.status) {
    case 'active':
      if (!ledger.allPlayers) {
        displayStatus('当前只显示部分玩家', '把游戏内「牌局记录」切到「全」，即可继续记录所有玩家。', 'warn');
      } else {
        displayStatus('正在自动记牌', ledger.partial ? '本段日志可能不完整。' + caveat : caveat, 'live');
      }
      break;
    case 'waiting':
      displayStatus('等待下一局', '仍可查看上一局结果，新局日志到来后会自动切换。');
      break;
    case 'reconnecting':
      displayStatus('游戏正在重建日志', '重建后的记录会另起一段，避免重复计数。', 'warn');
      break;
    case 'ready':
      displayStatus('已连接，等待对局', '进入对局后，将游戏内「牌局记录」设为「全」。', 'live');
      break;
    default:
      displayStatus('已打开 OL 页面', '正在等待游戏界面加载。若长时间无牌局日志，请确认游戏已加载完成。');
  }

  el('remaining').textContent = number.format(tally.remaining);
  el('seen').textContent = number.format(tally.seen);
  renderResults();
  if (el('detail').open) renderDetails();
}

function faceChip(face, count) {
  const chip = element('span', 'face', face);
  if (face.startsWith('♥') || face.startsWith('♦')) chip.classList.add('red');
  if (count > 1) chip.append(element('small', '', '×' + count));
  return chip;
}

function priority(name) {
  const index = favoriteNames.indexOf(name);
  return index < 0 ? favoriteNames.length : index;
}

function displayCardName(name) {
  return name === '杀' ? '普通杀' : name;
}

function renderRemaining(matches) {
  const fragment = document.createDocumentFragment();
  const rows = [...tally.rows.values()]
    .filter(row => matches(row.name))
    .sort((first, second) => Number(first.seen === first.total) - Number(second.seen === second.total)
      || priority(first.name) - priority(second.name) || names.compare(first.name, second.name));
  for (const row of rows) {
    const remaining = row.total - row.seen;
    const button = element('button', remaining ? 'name-row remaining-row' : 'name-row remaining-row exhausted');
    button.type = 'button';
    button.dataset.name = row.name;
    button.append(
      element('strong', 'card-name', displayCardName(row.name)),
      element('span', 'row-count', `${number.format(remaining)} / ${number.format(row.total)}`)
    );
    button.setAttribute('aria-label', `${displayCardName(row.name)}，未见 ${remaining} 张，共 ${row.total} 张`);
    fragment.append(button);
  }
  return fragment;
}

function renderNames(matches) {
  const fragment = document.createDocumentFragment();
  const rows = Object.values(ledger.totals)
    .filter(row => matches(row.name))
    .sort((first, second) => second.count - first.count || names.compare(first.name, second.name));
  for (const row of rows) {
    const button = element('button', 'name-row');
    button.type = 'button';
    button.dataset.name = row.name;
    button.append(
      element('strong', 'card-name', displayCardName(row.name)),
      element('span', 'row-faces', number.format(Object.keys(row.faces).length) + ' 种花色点数组合'),
      element('span', 'row-count', number.format(row.count) + ' 次')
    );
    fragment.append(button);
  }
  return fragment;
}

function renderTimeline(matches) {
  const fragment = document.createDocumentFragment();
  for (const event of ledger.recent) {
    if (!event.cards.some(card => matches(card.name))) continue;
    const item = element('article', 'event');
    const heading = element('div', 'event-head');
    heading.append(element('strong', '', LABELS[event.kind]), element('time', '', clock.format(event.time)));
    const cards = element('div', 'chips');
    for (const card of event.cards) {
      if (!matches(card.name)) continue;
      const chip = element('span', 'played-card');
      chip.append(element('span', '', displayCardName(card.name)), faceChip(card.suit + card.rank, 1));
      cards.append(chip);
    }
    item.append(heading, cards);
    fragment.append(item);
  }
  return fragment;
}

function renderResults() {
  if (!ledger) return;
  const query = el('search').value.trim().normalize('NFKC').toLowerCase();
  const canonical = normalizeCardName(query);
  const matches = name => canonical === query
    ? displayCardName(name).toLowerCase().includes(query)
    : name === canonical;
  const focused = document.activeElement?.dataset.name;
  const results = view === 'remaining' ? renderRemaining(matches)
    : view === 'names' ? renderNames(matches) : renderTimeline(matches);
  if (view === 'remaining' && results.childElementCount) {
    const heading = element('div', 'list-label');
    heading.append(element('span', '', '牌名'), element('span', '', '未见 / 总数'));
    results.prepend(heading);
  }
  if (!results.childElementCount) {
    results.append(element('p', 'empty', query ? '没有找到匹配的牌。' : '还没有识别到牌张。'));
  }
  el('results').replaceChildren(results);
  if (focused) findButton(focused)?.focus({ preventScroll: true });
}

function findButton(name) {
  return [...el('results').querySelectorAll('[data-name]')].find(button => button.dataset.name === name);
}

function renderDetails() {
  const remainingView = view === 'remaining';
  const card = remainingView ? tally.rows.get(activeName) : ledger?.totals['#' + activeName];
  if (!card) {
    el('detail').close();
    return false;
  }
  el('detail-title').textContent = remainingView
    ? `${displayCardName(card.name)} · 未见 ${card.total - card.seen} 张`
    : displayCardName(card.name) + ' · ' + number.format(card.count) + ' 次';
  const kinds = remainingView
    ? [element('span', 'kind', `已见 ${card.seen} / ${card.total} 张`)]
    : Object.entries(LABELS).filter(([kind]) => card.kinds[kind])
      .map(([kind, label]) => element('span', 'kind', label + ' ' + number.format(card.kinds[kind])));
  el('detail-kinds').replaceChildren(...kinds);
  const rows = [];
  for (const suit of SUITS) {
    const chips = element('div', 'chips suit-row');
    for (const rank of RANKS) {
      const face = suit + rank;
      if (card.faces[face]) chips.append(faceChip(face, card.faces[face]));
    }
    if (chips.childElementCount) rows.push(chips);
  }
  if (!rows.length && remainingView) rows.push(element('p', 'hint', '这个牌表中的同名牌均已见过。'));
  el('detail-faces').replaceChildren(...rows);
  return true;
}

function useSettings(record) {
  const atlases = [];
  atlasDecks = new Map();
  for (const atlas of Array.isArray(record?.atlases) ? record.atlases : []) {
    try {
      const parsed = parseAtlas(atlas);
      if (atlasDecks.has(parsed.id)) continue;
      atlasDecks.set(parsed.id, parsed);
      atlases.push(atlas);
    } catch {
      // Skip an older or invalid saved atlas entry.
    }
  }

  let preset = record?.preset;
  let custom = typeof record?.custom === 'string' ? record.custom : '';
  if (preset === 'custom') {
    try {
      deck = { cards: parseCustom(custom) };
    } catch {
      deck = PRESETS[DEFAULT_PRESET];
      preset = DEFAULT_PRESET;
      custom = '';
    }
  } else {
    if (!Object.hasOwn(PRESETS, preset) && !atlasDecks.has(preset)) preset = DEFAULT_PRESET;
    deck = atlasDecks.get(preset) ?? PRESETS[preset];
  }
  settings = { preset, custom, atlases };
  render();
}

async function selectTab(explicitTab) {
  const id = ++requestId;
  const nextTab = explicitTab ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id;
  if (id !== requestId) return;
  if (tabId !== nextTab) {
    tabId = nextTab;
    ledger = undefined;
    el('search').value = '';
    render();
  }
  if (nextTab === undefined) return;
  const key = 'ol-' + nextTab;
  const record = (await storage.get(key))[key];
  if (id === requestId) {
    ledger = record;
    render();
  }
}

document.querySelector('.segments').addEventListener('click', event => {
  if (!event.target.dataset.view) return;
  view = event.target.dataset.view;
  for (const button of document.querySelectorAll('[data-view]')) {
    button.setAttribute('aria-pressed', String(button.dataset.view === view));
  }
  renderResults();
});

el('search').addEventListener('input', renderResults);
el('results').addEventListener('click', event => {
  const item = event.target.closest('[data-name]');
  if (!item) return;
  activeName = item.dataset.name;
  if (renderDetails()) el('detail').showModal();
});
el('close-detail').addEventListener('click', () => el('detail').close());
el('detail').addEventListener('close', () => findButton(activeName)?.focus({ preventScroll: true }));

el('open-deck').addEventListener('click', () => {
  const imported = [...atlasDecks.values()].map(atlas => {
    const option = element('option', '', atlas.label);
    option.value = atlas.id;
    return option;
  });
  el('atlas-options').replaceChildren(...imported);
  el('atlas-options').hidden = !imported.length;
  el('deck-select').value = settings.preset;
  el('deck-text').value = settings.custom;
  el('custom').hidden = settings.preset !== 'custom';
  el('deck-error').hidden = true;
  el('atlas-message').hidden = true;
  el('deck-dialog').showModal();
});
el('close-deck').addEventListener('click', () => el('deck-dialog').close());
el('deck-select').addEventListener('change', () => {
  el('custom').hidden = el('deck-select').value !== 'custom';
  el('deck-error').hidden = true;
});
el('fill-deck').addEventListener('click', () => {
  el('deck-text').value = formatCustom(deck.cards);
  el('deck-text').focus();
});

async function saveDeck(record) {
  await chrome.storage.local.set({ [SETTINGS_KEY]: record });
  useSettings(record);
  el('deck-dialog').close();
}

el('deck-form').addEventListener('submit', async event => {
  event.preventDefault();
  const preset = el('deck-select').value;
  const custom = preset === 'custom' ? el('deck-text').value : settings.custom;
  try {
    if (preset === 'custom') parseCustom(custom);
    await saveDeck({ ...settings, preset, custom });
  } catch (error) {
    el('deck-error').textContent = error.message;
    el('deck-error').hidden = false;
  }
});

el('import-atlas').addEventListener('click', async event => {
  const button = event.currentTarget;
  const message = el('atlas-message');
  const gameTab = tabId;
  button.disabled = true;
  message.hidden = true;
  try {
    const result = gameTab === undefined ? undefined
      : await chrome.tabs.sendMessage(gameTab, { channel: CHANNEL, type: 'read-atlas' }).catch(() => undefined);
    if (!el('deck-dialog').open) return;
    if (gameTab !== tabId) throw new Error('游戏标签页已切换，请重新导入。');
    if (!result) throw new Error(atlasErrors.unavailable);
    if (result.error) throw new Error(atlasErrors[result.error] ?? atlasErrors.incomplete);

    const { mode, rule, text } = result;
    const atlas = { mode, rule, text };
    const preset = parseAtlas(atlas).id;
    const atlases = settings.atlases.filter(item => item.mode !== mode || item.rule !== rule);
    await saveDeck({ ...settings, preset, atlases: [...atlases, atlas] });
  } catch (error) {
    message.textContent = error.message;
    message.hidden = false;
  } finally {
    button.disabled = false;
  }
});

chrome.tabs.onActivated.addListener(info => {
  chrome.windows.getCurrent().then(window => {
    if (window.id === info.windowId) selectTab(info.tabId);
  });
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && Object.hasOwn(changes, SETTINGS_KEY)) {
    useSettings(changes[SETTINGS_KEY].newValue);
  }
  if (area !== 'session' || !Object.hasOwn(changes, 'ol-' + tabId)) return;
  requestId += 1;
  ledger = changes['ol-' + tabId].newValue;
  render();
});

Promise.all([selectTab(), chrome.storage.local.get(SETTINGS_KEY).then(result => useSettings(result[SETTINGS_KEY]))])
  .catch(() => displayStatus('无法连接当前标签页', '请重新打开侧边栏。', 'warn'));
