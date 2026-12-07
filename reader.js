(() => {
  'use strict';

  const channel = 'sgs-ol-visible-log-v1';
  const kinds = Object.freeze({
    1: 'use', 3: 'play', 4: 'use', 6: 'recast', 8: 'discard',
    9: 'judge', 11: 'reveal', 29: 'compare'
  });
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
      previous = /^(?:[\p{Script=Han}A-Za-z0-9·+()－—-]){1,24}$/u.test(value)
        ? { id, name: value }
        : null;
      if (cards.length === 60) break;
    }
    return cards;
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
    const cards = kind ? visibleCards(record.str) : [];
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
