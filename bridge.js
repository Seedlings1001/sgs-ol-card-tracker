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
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || message?.channel !== channel || message.type !== 'read-atlas') return;
    const id = crypto.randomUUID();
    const timeout = setTimeout(() => finish({ error: 'unavailable' }), 2000);

    function finish(result) {
      clearTimeout(timeout);
      window.removeEventListener('message', receive);
      respond(result);
    }

    function receive(event) {
      if (event.source !== window || event.origin !== location.origin) return;
      const reply = event.data;
      if (reply?.channel === channel && reply.type === 'atlas-result' && reply.id === id) {
        finish(reply.result);
      }
    }
    window.addEventListener('message', receive);
    window.postMessage({ channel, type: 'read-atlas', id }, location.origin);
    return true;
  });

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
