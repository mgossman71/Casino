/** Thin JSON client for the casino server. */
export class ApiError extends Error { constructor(msg: string, public status: number) { super(msg); } }
export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const r = await fetch(path, {
    method: opts.method ?? (opts.body ? 'POST' : 'GET'),
    headers: opts.body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin',
    keepalive: opts.body !== undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError((data as { error?: string }).error ?? `Request failed (${r.status})`, r.status);
  return data as T;
}
export interface Me { id: number; username: string; role: 'admin' | 'player'; cash: number; markers: number; invitesLeft: number | null; prefs: { coach?: Record<string, boolean>; tutorialsDone?: Record<string, boolean> } }
