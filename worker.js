import { applyEvents, CHANNEL, initialLedger } from './ledger.mjs';

function toolbar() {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
}

chrome.runtime.onInstalled.addListener(toolbar);
chrome.runtime.onStartup.addListener(toolbar);

const storage = chrome.storage.session;
const queues = new Map();

function enqueue(tabId, work) {
  const task = (queues.get(tabId) ?? Promise.resolve()).then(work);
  const tail = task.catch(() => {});
  queues.set(tabId, tail);
  tail.then(() => {
    if (queues.get(tabId) === tail) queues.delete(tabId);
  });
  return task;
}

function isGame(url) {
  return typeof url === 'string' && url.startsWith('https://web.sanguosha.com/220/h5_2/');
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  const tabId = sender.tab?.id;
  if (message?.channel !== CHANNEL || message.type !== 'update' || tabId === undefined
      || sender.frameId !== 0 || !isGame(sender.url) || !sender.documentId
      || !Array.isArray(message.events) || message.events.length > 24) {
    return false;
  }

  enqueue(tabId, async () => {
    const key = 'ol-' + tabId;
    const previous = (await storage.get(key))[key];
    const connecting = message.events.some(event => event?.type === 'connected');
    if ((!previous || previous.documentId !== sender.documentId) && !connecting) return;
    const ledger = previous?.documentId === sender.documentId ? previous : initialLedger(sender.documentId);
    await storage.set({ [key]: applyEvents(ledger, message.events) });
  }).then(() => respond({ saved: true }), () => respond({ saved: false }));
  return true;
});

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.url && !isGame(change.url)) enqueue(tabId, () => storage.remove('ol-' + tabId));
});
chrome.tabs.onRemoved.addListener(tabId => {
  enqueue(tabId, () => storage.remove('ol-' + tabId));
});
