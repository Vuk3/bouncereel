import type { LiveEvent } from '../shared/api.ts';

// The page's live connection to the account's inbox (GET /api/inbox/live, worker/inbox.ts): one
// WebSocket a page, however many parts listen. It hears what arrives the moment it is sent; D1
// stays the inbox, so a part that may have missed something reads it again on `onConnect`, which
// runs on each (re)connection.
//
// A ping every 50 s keeps the connection through Cloudflare's idle timeout (100 s); the Durable
// Object answers it without waking. A connection lost is tried again after 1, 2, 4… s, at most a
// minute, and at once when a hidden tab comes back.

type Listener = (event: LiveEvent) => void;

const listeners = new Set<Listener>();
const connected = new Set<() => void>();
let socket: WebSocket | null = null;
let started = false;
let tries = 0;
let ping = 0;
let retry = 0;

/** Listens to what arrives; the first listener opens the connection. */
export function onLive(listener: Listener): void {
  listeners.add(listener);
  start();
}

/** Runs on each connection and reconnection: the moment to read again what may have been missed. */
export function onConnect(listener: () => void): void {
  connected.add(listener);
  start();
}

function start(): void {
  if (started) return;
  started = true;
  connect();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !socket) {
      window.clearTimeout(retry);
      connect();
    }
  });
}

function connect(): void {
  const live = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/inbox/live`);
  socket = live;
  live.addEventListener('open', () => {
    tries = 0;
    ping = window.setInterval(() => live.readyState === WebSocket.OPEN && live.send('ping'), 50_000);
    for (const listener of connected) listener();
  });
  live.addEventListener('message', (message) => {
    if (typeof message.data !== 'string' || message.data === 'pong') return;
    let event: LiveEvent;
    try {
      event = JSON.parse(message.data) as LiveEvent;
    } catch {
      return;
    }
    for (const listener of listeners) listener(event);
  });
  live.addEventListener('close', () => {
    window.clearInterval(ping);
    if (socket === live) socket = null;
    // A hidden tab waits for its return to try again (visibilitychange above).
    if (document.visibilityState === 'hidden') return;
    retry = window.setTimeout(connect, Math.min(60_000, 1000 * 2 ** tries++) + Math.random() * 500);
  });
}
