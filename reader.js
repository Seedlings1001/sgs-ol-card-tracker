(() => {
  'use strict';

  const channel = 'sgs-ol-visible-log-v1';
  const kinds = Object.freeze({
    1: 'use', 3: 'play', 4: 'use', 6: 'recast', 8: 'discard',
    9: 'judge', 11: 'reveal', 29: 'compare'
  });
  const slashName = /^(?:普(?:通)?|火(?:焰)?|雷(?:电)?|冰(?:冻)?)?杀$/u;
  const attributeSlashName = /^(?:火(?:焰)?|雷(?:电)?|冰(?:冻)?)杀$/u;
  const atlasSuits = ['', '♥', '♦', '♠', '♣'];
  const atlasRanks = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const memory = new WeakSet();
  let source;
  let sequence = 0;
  let position = 0;
  let clearKind;
  let allPlayers = true;

  function post(type, payload = {}) {
    window.postMessage({ channel, type, ...payload }, location.origin);
  }

  function isLog(dispatcher) {
    return dispatcher?.constructor?.ADD_RECORD === 'ADD_RECORD'
      && typeof dispatcher.GetCardHtmlName === 'function'
      && typeof dispatcher.GetRecordStr === 'function'
      && typeof dispatcher.GetPokerCardsHtmlNames !== 'function'
      && Array.isArray(dispatcher.ElementList);
  }

  function plainText(text) {
    return text.replace(/<[^>]*>/gu, '').replace(/&(?:nbsp|#160);/gu, ' ').trim();
  }

  function cleanCardName(value) {
    const name = value.replace(/[〖〗【】]/gu, '').trim();
    const compact = name.replace(/\s+/gu, '');
    return slashName.test(compact) ? compact : name;
  }

  function visibleCards(html) {
    // Each clickable card name is followed by a suit/rank span with the same link.
    // A face with no such pair may be a skill name, a virtual card, or a card back.
    const cardFont = /<font\b[^>]*\bhref\s*=\s*(['"])2\|(\d{1,9})\1[^>]*>(.*?)<\/font\s*>/gsu;
    const cards = [];
    let previous = null;
    for (const match of html.matchAll(cardFont)) {
      const [, , id, inner] = match;
      if (id === '0') continue;
      const value = plainText(inner).normalize('NFKC').replace(/\uFE0F/gu, '');
      const face = value.match(/^([♥♦♠♣])\s*(10|[2-9AJQK])$/u);
      if (face && previous?.id === id) {
        cards.push({ id: Number(id), name: previous.name, suit: face[1], rank: face[2] });
      }
      const name = cleanCardName(value);
      previous = /^(?:[\p{Script=Han}A-Za-z0-9·+()－—-]){1,24}$/u.test(name)
        ? { id, name }
        : null;
      if (cards.length === 60) break;
    }
    return cards;
  }

  function findAtlas() {
    const stage = window.Laya?.stage;
    if (!stage) return;
    const nodes = [stage];
    for (let index = 0; index < nodes.length; index += 1) {
      const node = nodes[index];
      if (!node || node.visible === false || node.destroyed) continue;
      if (node.resName === 'cardsBook' && node.panel && node.tabGroup
          && typeof node.updatebookList === 'function') return node;
      for (let child = node.numChildren - 1; child >= 0 && nodes.length < 4000; child -= 1) {
        nodes.push(node.getChildAt(child));
      }
    }
  }

  function readAtlas() {
    const atlas = findAtlas();
    if (!atlas) return { error: 'closed' };
    const mode = Number(atlas.selectTabId);
    const rule = atlas.topTabGroup ? Number(atlas.selectTopId) : 0;
    if (!Number.isInteger(mode) || mode < 1) return { error: 'no-mode' };
    if (atlas.topTabGroup && (!Number.isInteger(rule) || rule < 1)) return { error: 'no-mode' };

    // The game creates one item per card group, including rows below the scroll viewport.
    const panel = atlas.panel;
    const groups = panel.numChildren;
    const lines = [];
    if (!Number.isInteger(groups) || groups < 1 || groups > 600) return { error: 'incomplete' };
    for (let index = 0; index < groups; index += 1) {
      const item = panel.getChildAt(index);
      const data = item?.Data;
      if (typeof data?.Name !== 'string') return { error: 'incomplete' };
      const label = cleanCardName(plainText(data.Name).normalize('NFKC')).replace(/\s+/gu, '');
      const printed = item.cardFace?.cardUi?.Card?.CardName;
      const original = typeof printed === 'string' ? cleanCardName(printed.normalize('NFKC')) : '';
      const name = slashName.test(original) && !attributeSlashName.test(label) ? original : label;
      const faces = data.ColorInfoList;
      const count = Number(data.num);
      if (!Array.isArray(faces) || count < 1 || faces.length !== count || lines.length + count > 600
          || (rule && Number(data.ModelTab) !== rule) || /[,\r\n]/u.test(name)) {
        return { error: 'incomplete' };
      }
      for (const face of faces) {
        const suit = atlasSuits[face?.Color];
        const rank = atlasRanks[face?.Num];
        if (!suit || !rank) return { error: 'incomplete' };
        lines.push(`${name}, ${suit}${rank}`);
      }
    }
    return { mode, rule, text: lines.join('\n') };
  }

  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin) return;
    const message = event.data;
    if (message?.channel !== channel || message.type !== 'read-atlas'
        || typeof message.id !== 'string' || message.id.length !== 36) return;
    let result;
    try {
      result = readAtlas();
    } catch {
      result = { error: 'incomplete' };
    }
    post('atlas-result', { id: message.id, result });
  });

  function printedSlashCard(dispatcher, card) {
    if (typeof dispatcher.GetCardOrignHtmlName !== 'function') return card;
    try {
      // Look up only a face already linked in the visible log. A converted card can be displayed under its effective skill name.
      const html = dispatcher.GetCardOrignHtmlName(card.id);
      if (typeof html !== 'string') return card;
      const printed = visibleCards(html).find(candidate => (
        candidate.id === card.id && candidate.suit === card.suit && candidate.rank === card.rank
      ));
      if (printed && (slashName.test(card.name) || slashName.test(printed.name))) return printed;
    } catch {
      // Fall back to the visible label if the original-face formatter is unavailable.
    }
    return card;
  }

  function inspect(dispatcher, event, record) {
    if (!isLog(dispatcher)) return;
    if (dispatcher !== source) {
      source = dispatcher;
      position = 0;
      clearKind = sequence ? 'restart' : undefined;
    }
    if (event === 'RECONNECT_CLEAR_EVENT') {
      clearKind = 'reconnect';
      post('waiting', { reason: 'reconnect' });
      return;
    }

    if (!record || typeof record.str !== 'string') return;
    if (memory.has(record)) return;
    memory.add(record);

    const current = source.ElementList.length;
    if (clearKind || (position > 0 && current <= position)) {
      post('new-segment', { reason: clearKind ?? 'restart' });
      clearKind = undefined;
      position = 0;
    }
    position = current;
    allPlayers = !(Number.isInteger(source.currentSeat) && source.currentSeat >= 0);

    if (record.str.length > 20000) return;
    let kind = Object.hasOwn(kinds, record.type) && kinds[record.type];
    if (record.type === 8 && /重铸了卡牌/u.test(plainText(record.str))) kind = 'recast';
    const cards = kind ? visibleCards(record.str).map(card => printedSlashCard(dispatcher, card)) : [];
    if (cards.length > 0) {
      post('cards', { sequence: ++sequence, kind, cards, allPlayers });
    } else if (!sequence && current === 1) {
      post('active', { allPlayers });
    }
  }

  function watch() {
    const dispatcher = window.Laya?.EventDispatcher?.prototype;
    const descriptor = dispatcher && Object.getOwnPropertyDescriptor(dispatcher, 'event');
    if (!descriptor?.writable || typeof descriptor.value !== 'function') return false;

    const original = descriptor.value;
    dispatcher.event = function receiveEvent(event, data) {
      const result = Reflect.apply(original, this, arguments);
      if (event === 'ADD_RECORD' || event === 'RECONNECT_CLEAR_EVENT') {
        try {
          inspect(this, event, Array.isArray(data) ? data[0] : data);
        } catch {
          // A different game build must not alter the game's event dispatch.
        }
      }
      return result;
    };
    post('ready');
    return true;
  }

  if (!watch()) {
    const timer = setInterval(() => {
      if (watch()) clearInterval(timer);
    }, 100);
    setTimeout(() => clearInterval(timer), 180000);
  }

  setInterval(() => {
    if (source && position > 0 && source.ElementList.length === 0 && !clearKind) {
      clearKind = 'restart';
      post('waiting', { reason: 'restart' });
    }
    if (!source || clearKind) return;
    const currentFilter = !(Number.isInteger(source.currentSeat) && source.currentSeat >= 0);
    if (currentFilter !== allPlayers) {
      allPlayers = currentFilter;
      post('active', { allPlayers });
    }
  }, 700);
})();
