export const CHANNEL = 'sgs-ol-visible-log-v1';
export const LABELS = {
  use: '使用', play: '打出', discard: '弃置', recast: '重铸', judge: '判定', reveal: '展示', compare: '拼点'
};
export const SUITS = ['♠', '♥', '♣', '♦'];
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const aliases = new Map([
  ['普杀', '杀'], ['普通杀', '杀'], ['火焰杀', '火杀'], ['雷电杀', '雷杀'], ['冰冻杀', '冰杀'], ['紫騂', '紫骍'],
  ['八卦', '八卦阵'], ['丈八', '丈八蛇矛'], ['国无懈可击', '无懈可击·国'],
  ['无懈可击(国)', '无懈可击·国'], ['无懈可击-国', '无懈可击·国']
]);

export function normalizeCardName(name) {
  return aliases.get(name) ?? name;
}

export function initialLedger(documentId) {
  return {
    documentId,
    status: 'connected',
    sequence: 0,
    allPlayers: true,
    partial: false,
    events: 0,
    count: 0,
    seenCards: {},
    totals: {},
    recent: []
  };
}

function validCard(card) {
  return card && typeof card.name === 'string'
    && /^(?:[\p{Script=Han}A-Za-z0-9·+()－—-]){1,24}$/u.test(card.name)
    && SUITS.includes(card.suit)
    && RANKS.includes(card.rank);
}

function rememberCard(ledger, card) {
  const { id, name, suit, rank } = card;
  if (!Number.isInteger(id) || id < 1 || id > 999999999) return;
  const seen = ledger.seenCards ??= {};
  const previous = seen[id];
  if (previous) {
    const sameFace = previous.suit === suit && previous.rank === rank;
    const nationalCounterspell = (previous.name === '无懈可击' && name === '无懈可击·国')
      || (previous.name === '无懈可击·国' && name === '无懈可击');
    if (sameFace && nationalCounterspell) {
      previous.name = '无懈可击·国';
    } else if (!sameFace || previous.name !== name) {
      previous.ambiguous = true;
    }
  } else if (Object.keys(seen).length < 900) {
    seen[id] = { name, suit, rank };
  }
}

function updateCards(ledger, event) {
  if (!Object.hasOwn(LABELS, event.kind) || !Number.isSafeInteger(event.sequence)
      || event.sequence <= ledger.sequence || !Array.isArray(event.cards) || event.cards.length > 60) {
    return;
  }

  const cards = event.cards.filter(validCard).map(card => ({ ...card, name: normalizeCardName(card.name) }));
  if (!cards.length) return;

  ledger.sequence = event.sequence;
  ledger.status = 'active';
  ledger.allPlayers = event.allPlayers === true;
  ledger.partial ||= !ledger.allPlayers;
  ledger.events += 1;
  ledger.count += cards.length;
  for (const card of cards) {
    rememberCard(ledger, card);
    const { name, suit, rank } = card;
    const key = '#' + name;
    if (!Object.hasOwn(ledger.totals, key) && Object.keys(ledger.totals).length >= 240) continue;
    const total = ledger.totals[key] ??= { name, count: 0, faces: {}, kinds: {} };
    const face = suit + rank;
    total.count += 1;
    total.faces[face] = (total.faces[face] ?? 0) + 1;
    total.kinds[event.kind] = (total.kinds[event.kind] ?? 0) + 1;
  }

  ledger.recent.unshift({ kind: event.kind, cards, time: Date.now() });
  if (ledger.recent.length > 100) ledger.recent.length = 100;
}

export function applyEvents(ledger, events) {
  for (const event of events) {
    switch (event?.type) {
      case 'active':
        ledger.status = 'active';
        ledger.allPlayers = event.allPlayers === true;
        ledger.partial ||= !ledger.allPlayers;
        break;
      case 'ready':
        if (ledger.status === 'connected') ledger.status = 'ready';
        break;
      case 'waiting':
        ledger.status = event.reason === 'reconnect' ? 'reconnecting' : 'waiting';
        break;
      case 'new-segment':
        ledger = {
          ...initialLedger(ledger.documentId),
          status: 'active',
          partial: event.reason === 'reconnect',
          sequence: ledger.sequence
        };
        break;
      case 'cards':
        updateCards(ledger, event);
        break;
    }
  }
  return ledger;
}
