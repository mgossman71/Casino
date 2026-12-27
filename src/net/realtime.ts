/** WebSocket connection to the casino server with auto-reconnect and typed message handlers. */
type Handler = (msg: Record<string, unknown>) => void;
export class Realtime {
  private ws?: WebSocket;
  private handlers = new Map<string, Set<Handler>>();
  private backoff = 1000;
  private outbox: string[] = [];
  connected = false;
  private pinger: ReturnType<typeof setInterval>;
  constructor() { this.connect(); this.pinger = setInterval(() => this.send({ t: 'ping' }), 25_000); }
  private connect() {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => { this.connected = true; this.backoff = 1000; this.outbox.splice(0).forEach((m) => ws.send(m)); this.emit({ t: 'open' }); };
    ws.onmessage = (e) => { try { this.emit(JSON.parse(e.data)); } catch { /* ignore */ } };
    ws.onclose = (e) => {
      this.connected = false; this.emit({ t: 'close', code: e.code });
      if (e.code === 4003) { this.fatal('The live connection was blocked by the server\'s ALLOWED_ORIGIN setting. Set it to this site\'s exact address (or leave it empty) in .env, then restart.'); return; }
      if (e.code === 4001) { void this.checkSession(); return; }
      if (this.stopped) return;
      setTimeout(() => this.connect(), this.backoff); this.backoff = Math.min(15000, this.backoff * 2);
    };
  }
  private stopped = false;
  /** Show a persistent banner and stop reconnecting (never reload, which would loop). */
  private fatal(msg: string) {
    this.stopped = true; clearInterval(this.pinger); this.outbox = [];
    if (document.getElementById('rt-fatal')) return;
    const b = document.createElement('div'); b.id = 'rt-fatal'; b.textContent = msg;
    b.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:200;max-width:720px;background:#3a0d0d;color:#ffd9d0;border:1px solid #e88;border-radius:8px;padding:10px 16px;font:15px Georgia';
    document.body.appendChild(b);
  }
  private async checkSession() {
    const ok = await fetch('/api/me', { credentials: 'same-origin' }).then((r) => r.ok).catch(() => false);
    if (ok) { this.fatal('The live connection was refused even though you are logged in. Check the server logs.'); return; }
    this.fatal('Your session cookie was not kept by the browser, so you are not really logged in. If you are using plain http://, set COOKIE_SECURE=0 in .env (it requires https), restart, and log in again.');
  }
  send(msg: Record<string, unknown>) { const s = JSON.stringify(msg); if (this.connected && this.ws?.readyState === 1) this.ws.send(s); else if (msg.t !== 'ping' && !this.stopped) { this.outbox.push(s); if (this.outbox.length > 100) this.outbox.shift(); } }
  on(t: string, fn: Handler) { if (!this.handlers.has(t)) this.handlers.set(t, new Set()); this.handlers.get(t)!.add(fn); return () => this.handlers.get(t)!.delete(fn); }
  private emit(msg: Record<string, unknown>) { this.handlers.get(String(msg.t))?.forEach((h) => h(msg)); this.handlers.get('*')?.forEach((h) => h(msg)); }
}
