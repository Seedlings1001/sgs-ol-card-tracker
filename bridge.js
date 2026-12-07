(() => {
  'use strict';

  const channel = 'sgs-ol-visible-log-v1';
  const types = new Set(['ready', 'active', 'waiting', 'new-segment', 'cards']);
  let pending = [];
  let timer;

  function deliver(events) {
    chrome.runtime.sendMessage({ channel, type: 'update', events }).catch(() => {
      // The extension may have been reloaded while this game tab is open.
    });
  }

  deliver([{ type: 'connected' }]);
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin) return;
    const message = event.data;
    if (!message || message.channel !== channel || !types.has(message.type)) return;

    switch (message.type) {
      case 'cards':
        if (!Array.isArray(message.cards) || message.cards.length > 60) return;
        pending.push({
          type: 'cards',
          sequence: message.sequence,
          kind: message.kind,
          cards: message.cards.map(card => ({ id: card?.id, name: card?.name, rank: card?.rank, suit: card?.suit })),
          allPlayers: message.allPlayers === true
        });
        break;
      case 'waiting':
      case 'new-segment':
        pending.push({ type: message.type, reason: message.reason === 'reconnect' ? 'reconnect' : 'restart' });
        break;
      default:
        pending.push({ type: message.type, allPlayers: message.allPlayers === true });
    }

    if (pending.length >= 24) {
      flush();
    } else if (!timer) {
      timer = setTimeout(flush, 100);
    }
  });

  function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (!pending.length) return;
    const batch = pending;
    pending = [];
    deliver(batch);
  }
})();
