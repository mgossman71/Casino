/** WebSocket connection to the casino server with auto-reconnect and typed message handlers. */
type Handler = (msg: Record<string, unknown>) => void;
export class Realtime {
  private ws?: WebSocket;
  private handlers = new Map<string, Set<Handler>>();
  private backoff = 1000;
  private outbox: string[] = [];
  connected = false;
  constructor() { this.connect(); setInterval(() => this.send({ t: 'ping' }), 25_000); }
  private connect() {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => { this.connected = true; this.backoff = 1000; this.outbox.splice(0).forEach((m) => ws.send(m)); this.emit({ t: 'open' }); };
    ws.onmessage = (e) => { try { this.emit(JSON.parse(e.data)); } catch { /* ignore */ } };
    ws.onclose = (e) => {
      this.connected = false; this.emit({ t: 'close', code: e.code });
      if (e.code === 4001) { location.href = '/'; return; }
      setTimeout(() => this.connect(), this.backoff); this.backoff = Math.min(15000, this.backoff * 2);
    };
  }
  send(msg: Record<string, unknown>) { const s = JSON.stringify(msg); if (this.connected && this.ws?.readyState === 1) this.ws.send(s); else if (msg.t !== 'ping') this.outbox.push(s); }
  on(t: string, fn: Handler) { if (!this.handlers.has(t)) this.handlers.set(t, new Set()); this.handlers.get(t)!.add(fn); return () => this.handlers.get(t)!.delete(fn); }
  private emit(msg: Record<string, unknown>) { this.handlers.get(String(msg.t))?.forEach((h) => h(msg)); this.handlers.get('*')?.forEach((h) => h(msg)); }
}
