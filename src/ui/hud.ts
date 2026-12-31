import { Bankroll, STARTING_BANKROLL, MARKER_BELOW } from '../bank/bankroll';
import { api } from '../net/api';
import { esc } from './auth';
import { el } from '../coach/coach';
import { audio } from '../core/audio';
import type { Engine } from '../core/engine';

import { fmt } from './fmt';
export { fmt };

/** Copy text without blocking (clipboard can hang when the window is unfocused). */
function copy(text: string, label: string) {
  const done = (ok: boolean) => toast(`${label}<br>${ok ? 'Link copied to your clipboard.' : 'Select and copy the link above.'}`, 6000);
  if (!navigator.clipboard) return done(false);
  let settled = false;
  navigator.clipboard.writeText(text).then(() => { settled = true; done(true); }, () => { settled = true; done(false); });
  setTimeout(() => { if (!settled) { settled = true; done(false); } }, 1500);
}

export function toast(msg: string, ms = 2600) {
  const t = el('div', 'toast', document.getElementById('ui')!); t.innerHTML = msg;
  setTimeout(() => t.classList.add('out'), ms); setTimeout(() => t.remove(), ms + 500);
}

export function modal(title: string, html: string): HTMLDivElement {
  const m = el('div', 'modal-back', document.body);
  m.innerHTML = `<div class="modal"><button class="close">✕</button><h2>${title}</h2><div class="modal-body">${html}</div></div>`;
  m.querySelector('.close')!.addEventListener('click', () => m.remove());
  m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
  return m;
}

const NAMES: Record<string, string> = { blackjack: 'Blackjack', spanish21: 'Spanish 21', threecard: 'Three Card Poker', uth: "Ultimate Texas Hold'em", letitride: 'Let It Ride', caribbean: 'Caribbean Stud', paigow: 'Pai Gow Poker', fortunepaigow: 'Fortune Pai Gow Poker', war: 'Casino War', baccarat: 'Baccarat', minibac: 'Mini Baccarat', craps: 'Craps', 'roulette-us': 'American Roulette', 'roulette-eu': 'European Roulette', sicbo: 'Sic Bo', bigsix: 'Big Six Wheel', slots: 'Slots', videopoker: 'Video Poker', keno: 'Keno', holdem: "Hold'em Poker Room" };

export class Hud {
  bar: HTMLDivElement;
  hint: HTMLDivElement;
  constructor(root: HTMLElement, private bank: Bankroll, private engine: Engine) {
    this.bar = el('div', 'hud', root);
    this.bar.innerHTML = `<div class="logo">HOUSE OF GOLD<span>CASINO</span></div><div class="cash">Bankroll <b id="cash"></b></div>
      <span class="online" id="h-online" title="Players online"></span>
      <button class="btn small" id="h-cage">Cashier</button><button class="btn small" id="h-stats">Stats</button><button class="btn small" id="h-lb">Leaderboard</button><button class="btn small" id="h-inv">Invite</button>${bank.me.role === 'admin' ? '<button class="btn small" id="h-admin">Admin</button>' : ''}<button class="btn small" id="h-acct">${esc(bank.me.username)} ▾</button><button class="btn small" id="h-set">Settings</button><button class="btn small" id="h-help">Help</button>`;
    this.hint = el('div', 'walk-hint', root);
    this.hint.innerHTML = '<b>WASD</b> walk · <b>drag</b> to look · <b>Shift</b> run · <b>click a table</b> to sit down';
    const upd = () => ((this.bar.querySelector('#cash') as HTMLElement).textContent = fmt(bank.cash));
    bank.onChange(upd); upd();
    this.bar.querySelector('#h-cage')!.addEventListener('click', () => this.cage());
    this.bar.querySelector('#h-stats')!.addEventListener('click', () => this.stats());
    this.bar.querySelector('#h-set')!.addEventListener('click', () => this.settings());
    this.bar.querySelector('#h-help')!.addEventListener('click', () => this.help());
    this.bar.querySelector('#h-lb')!.addEventListener('click', () => this.leaderboard());
    this.bar.querySelector('#h-inv')!.addEventListener('click', () => this.invites());
    this.bar.querySelector('#h-acct')!.addEventListener('click', () => this.account());
    this.bar.querySelector('#h-admin')?.addEventListener('click', () => this.admin());
    bank.onError = (m) => toast(m, 4000);
  }
  showWalkHint(on: boolean) { this.hint.classList.toggle('hidden', !on); }

  online: { id: number; name: string }[] = [];
  onChallenge?: (to: number, game: string, stake: number) => void;
  setOnline(names: string[], users: { id: number; name: string }[] = []) {
    this.online = users;
    const e = this.bar.querySelector('#h-online') as HTMLElement; e.textContent = `● ${names.length} online`; e.title = 'Click to see who\'s online and challenge them';
    if (!e.dataset.bound) { e.dataset.bound = '1'; e.style.cursor = 'pointer'; e.addEventListener('click', () => this.onlineList()); }
  }
  onlineList() {
    const others = this.online.filter((u) => u.id !== this.bank.me.id);
    const m = modal('Players online', `<p>Challenge another player to a private game. They'll get an invitation to accept or decline.</p>
      <div class="row"><label>Game <select id="ch-game"><option value="holdem">Heads-up Hold'em (limit)</option><option value="duel">High-Card Duel</option></select></label>
      <label>Stakes <select id="ch-stake"></select></label></div>
      <table class="pay stats"><tr><th>Player</th><th></th></tr>${others.map((u) => `<tr><td>${esc(u.name)}</td><td><button class="btn small gold" data-ch="${u.id}">Challenge</button></td></tr>`).join('') || '<tr><td colspan=2>Nobody else is online right now. Send an invite!</td></tr>'}</table>
      <p class="muted">You can also join the <b>Live Tables</b> on the casino floor to play alongside everyone.</p>`);
    const gameSel = m.querySelector('#ch-game') as HTMLSelectElement, stakeSel = m.querySelector('#ch-stake') as HTMLSelectElement;
    const fill = () => { stakeSel.innerHTML = (gameSel.value === 'holdem' ? [1000, 2000, 5000, 10000].map((b) => `<option value="${b}">${fmt(b / 2)}/${fmt(b)} (buy-in ${fmt(b * 40)})</option>`) : [500, 1000, 2500, 10000, 50000].map((v) => `<option value="${v}">${fmt(v)} per round</option>`)).join(''); };
    gameSel.addEventListener('change', fill); fill();
    m.querySelectorAll<HTMLButtonElement>('[data-ch]').forEach((b) => b.addEventListener('click', () => { this.onChallenge?.(Number(b.dataset.ch), gameSel.value, Number(stakeSel.value)); m.remove(); }));
  }
  challengeInvite(from: string, game: string, stake: number, need: number, answer: (yes: boolean) => void) {
    const what = game === 'holdem' ? `Heads-up Hold'em at ${fmt(stake / 2)}/${fmt(stake)} (buy-in ${fmt(need)})` : `a High-Card Duel at ${fmt(stake)} per round`;
    const m = modal('Challenge!', `<p><b>${esc(from)}</b> challenges you to ${what}.</p><div class="row"><button class="btn gold" id="ch-yes">Accept</button><button class="btn" id="ch-no">Decline</button></div><p class="muted">This invitation expires in 60 seconds.</p>`);
    audio.win();
    let done = false;
    const fin = (y: boolean) => { if (done) return; done = true; m.remove(); answer(y); };
    m.querySelector('#ch-yes')!.addEventListener('click', () => fin(true));
    m.querySelector('#ch-no')!.addEventListener('click', () => fin(false));
    m.querySelector('.close')!.addEventListener('click', () => fin(false));
    setTimeout(() => { if (!done) { done = true; m.remove(); } }, 60_000);
  }

  cage() {
    const m = modal('Cashier Cage', `
      <p>Your bankroll: <b class="big">${fmt(this.bank.cash)}</b></p>
      <p>All chips are play money. Your bankroll is stored on the casino server under your account, so it follows you to any device.</p>
      <h4>Take a marker</h4><p>A marker is casino credit. When your bankroll drops below ${fmt(MARKER_BELOW)}, you can take a free ${fmt(STARTING_BANKROLL)} marker. Markers count against your score on the leaderboard.</p>
      <button class="btn gold" id="c-marker" ${this.bank.canTakeMarker() ? '' : 'disabled'}>Take ${fmt(STARTING_BANKROLL)} marker</button>${this.bank.canTakeMarker() ? '' : `<p class="muted">Available when your bankroll is under ${fmt(MARKER_BELOW)}.</p>`}`);
    m.querySelector('#c-marker')!.addEventListener('click', () => { this.bank.takeMarker(); audio.chip(5); m.remove(); toast(`Marker issued: +${fmt(STARTING_BANKROLL)}`); });
  }

  async stats() {
    const r = await api<{ stats: { game: string; wagered: number; net: number; rounds: number }[] }>('/api/bank/stats').catch((e) => { toast(e.message); return null; });
    if (!r) return;
    const rows = r.stats.map((v) => `<tr><td>${NAMES[v.game] ?? esc(v.game)}</td><td>${v.rounds}</td><td>${fmt(v.wagered)}</td><td class="${v.net >= 0 ? 'pos' : 'neg'}">${v.net >= 0 ? '+' : '−'}${fmt(Math.abs(v.net))}</td></tr>`).join('');
    const net = this.bank.cash - STARTING_BANKROLL - this.bank.markers;
    modal('Player Stats', `<p>Bankroll <b>${fmt(this.bank.cash)}</b> · Markers taken <b>${fmt(this.bank.markers)}</b> · Lifetime result <b class="${net >= 0 ? 'pos' : 'neg'}">${net >= 0 ? '+' : '−'}${fmt(Math.abs(net))}</b></p>
      <table class="pay stats"><tr><th>Game</th><th>Bets</th><th>Wagered</th><th>Net</th></tr>${rows || '<tr><td colspan=4>No bets yet. Go play!</td></tr>'}</table>
      <p class="muted">A "bet" counts each wager, including doubles, splits and insurance.</p>`);
  }

  async leaderboard() {
    const r = await api<{ leaders: { username: string; cash: number; markers: number; net: number }[] }>('/api/leaderboard').catch((e) => { toast(e.message); return null; });
    if (!r) return;
    modal('Leaderboard', `<p>Ranked by lifetime result: bankroll minus the starting ${fmt(STARTING_BANKROLL)} minus markers taken.</p>
      <table class="pay stats"><tr><th>#</th><th>Player</th><th>Bankroll</th><th>Markers</th><th>Result</th></tr>${r.leaders.map((l, i) => `<tr${l.username === this.bank.me.username ? ' class="me"' : ''}><td>${i + 1}</td><td>${esc(l.username)}</td><td>${fmt(l.cash)}</td><td>${fmt(l.markers)}</td><td class="${l.net >= 0 ? 'pos' : 'neg'}">${l.net >= 0 ? '+' : '−'}${fmt(Math.abs(l.net))}</td></tr>`).join('')}</table>`);
  }

  async invites() {
    const load = () => api<{ invites: { code: string; created_at: number; expires_at: number; note: string | null; used_at: number | null; used_by: string | null; revoked: number }[]; invitesLeft: number | null }>('/api/invites');
    const m = modal('Invite a friend', '<p>Loading…</p>');
    const render = async () => {
      const r = await load().catch((e) => { toast(e.message); return null; }); if (!r) return;
      const link = (c: string) => `${location.origin}/?invite=${encodeURIComponent(c)}`;
      const status = (i: (typeof r.invites)[number]) => i.used_by ? `Used by <b>${esc(i.used_by)}</b>` : i.revoked ? 'Revoked' : i.expires_at < Date.now() ? 'Expired' : `Open until ${new Date(i.expires_at).toLocaleDateString()}`;
      m.querySelector('.modal-body')!.innerHTML = `
        <p>Each invite is a single-use link. Send it to a friend however you like (text, email, chat). It lets them create an account.</p>
        <p>${r.invitesLeft === null ? 'As an admin you have <b>unlimited</b> invites.' : `You have <b>${r.invitesLeft}</b> invite${r.invitesLeft === 1 ? '' : 's'} left.`}</p>
        <div class="row"><input id="inv-note" placeholder="Note to yourself (who it's for)" maxlength="80" style="flex:1"><button class="btn gold" id="inv-new" ${r.invitesLeft === 0 ? 'disabled' : ''}>Create invite</button></div>
        <table class="pay stats"><tr><th>Code</th><th>For</th><th>Status</th><th></th></tr>
        ${r.invites.map((i) => `<tr><td><code>${i.code}</code></td><td>${esc(i.note ?? '')}</td><td>${status(i)}</td><td>${!i.used_by && !i.revoked && i.expires_at > Date.now() ? `<button class="btn small" data-copy="${link(i.code)}">Copy link</button> <button class="btn small" data-revoke="${i.code}">Revoke</button>` : ''}</td></tr>`).join('') || '<tr><td colspan=4>No invites yet.</td></tr>'}</table>`;
      m.querySelector('#inv-new')?.addEventListener('click', async () => {
        try {
          const n = await api<{ code: string }>('/api/invites', { body: { note: (m.querySelector('#inv-note') as HTMLInputElement).value } });
          void render();
          copy(link(n.code), `Invite created: <code>${link(n.code)}</code>`);
        } catch (e) { toast((e as Error).message); }
      });
      m.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach((b) => b.addEventListener('click', () => copy(b.dataset.copy!, `<code>${b.dataset.copy}</code>`)));
      m.querySelectorAll<HTMLButtonElement>('[data-revoke]').forEach((b) => b.addEventListener('click', async () => { try { await api(`/api/invites/${b.dataset.revoke}`, { method: 'DELETE' }); void render(); } catch (e) { toast((e as Error).message); } }));
    };
    void render();
  }

  account() {
    const m = modal(`Account: ${esc(this.bank.me.username)}`, `
      <h4>Change password</h4>
      <form id="pw" class="col"><input type="password" name="current" placeholder="Current password" required autocomplete="current-password"><input type="password" name="next" placeholder="New password (8+ characters)" minlength="8" required autocomplete="new-password"><button class="btn" type="submit">Change password</button></form>
      <h4>Sign out</h4><button class="btn danger" id="logout">Log out</button>`);
    m.querySelector('#pw')!.addEventListener('submit', async (e) => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(e.target as HTMLFormElement));
      try { await api('/api/password', { body: f }); toast('Password changed.'); m.remove(); } catch (err) { toast((err as Error).message); }
    });
    m.querySelector('#logout')!.addEventListener('click', async () => {
      if (this.bank.pending) await new Promise((r) => setTimeout(r, 1200));
      await api('/api/logout', { body: {} }).catch(() => {}); location.href = '/';
    });
  }

  async admin() {
    const m = modal('Admin', '<p>Loading…</p>');
    const render = async () => {
      const r = await api<{ users: { id: number; username: string; role: string; cash: number; markers: number; invites_left: number; disabled: number; created_at: number; last_seen: number | null; invited_by: string | null }[] }>('/api/admin/users').catch((e) => { toast(e.message); return null; });
      if (!r) return;
      const su = await api<{ open: boolean; dailyCap: number; today: number }>('/api/admin/signup').catch(() => null);
      m.querySelector('.modal-body')!.innerHTML = `${su ? `<h4>Sign-ups</h4><form id="su" class="row"><label><input type="checkbox" name="open" ${su.open ? 'checked' : ''}> Open sign-up (anyone can join)</label><label>Daily cap <input type="number" name="cap" min="0" max="10000" value="${su.dailyCap}" style="width:80px"></label><button class="btn small gold">Save</button><span class="muted">${su.today} of ${su.dailyCap} used today · invited players don't count</span></form>` : ''}<p>${r.users.length} accounts. Admins have unlimited invites; set each player's invite allowance below.</p>
        <form id="adduser" class="row"><input name="username" placeholder="New username" required minlength="3" maxlength="20" style="flex:1"><input name="password" type="password" placeholder="Temporary password (8+)" required minlength="8" style="flex:1"><select name="role" style="width:auto"><option value="player">Player</option><option value="admin">Admin</option></select><button class="btn gold" type="submit">Add user</button></form>
        <table class="pay stats admin"><tr><th>User</th><th>Invited by</th><th>Bankroll</th><th>Invites</th><th>Last seen</th><th>Actions</th></tr>
        ${r.users.map((u) => `<tr class="${u.disabled ? 'off' : ''}"><td>${esc(u.username)}${u.role === 'admin' ? ' <i>(admin)</i>' : ''}</td><td>${esc(u.invited_by ?? '')}</td><td>${fmt(u.cash)}</td>
          <td><input type="number" min="0" max="1000" value="${u.invites_left}" data-inv="${u.id}" style="width:56px" ${u.role === 'admin' ? 'disabled' : ''}></td>
          <td>${u.last_seen ? new Date(u.last_seen).toLocaleString() : 'never'}</td>
          <td><button class="btn small" data-pw="${u.id}">Reset password</button> <button class="btn small" data-chips="${u.id}" data-name="${esc(u.username)}" data-cash="${u.cash}">Edit bankroll</button> <button class="btn small" data-role="${u.id}" data-to="${u.role === 'admin' ? 'player' : 'admin'}">${u.role === 'admin' ? 'Make player' : 'Make admin'}</button> <button class="btn small ${u.disabled ? '' : 'danger'}" data-dis="${u.id}" data-to="${u.disabled ? 0 : 1}">${u.disabled ? 'Enable' : 'Disable'}</button></td></tr>`).join('')}</table>`;
      m.querySelector('#adduser')!.addEventListener('submit', async (e) => {
        e.preventDefault(); const f = Object.fromEntries(new FormData(e.target as HTMLFormElement));
        try { await api('/api/admin/users', { body: f }); toast(`User ${esc(String(f.username))} created. Give them the temporary password privately.`); void render(); } catch (err) { toast((err as Error).message); }
      });
      m.querySelector('#su')?.addEventListener('submit', async (e) => {
        e.preventDefault(); const f = e.target as HTMLFormElement;
        try { await api('/api/admin/signup', { body: { open: (f.elements.namedItem('open') as HTMLInputElement).checked, dailyCap: Number((f.elements.namedItem('cap') as HTMLInputElement).value) } }); toast('Sign-up settings saved.'); void render(); } catch (err) { toast((err as Error).message); }
      });
      const post = async (id: string, body: unknown, msg: string) => { try { await api(`/api/admin/users/${id}`, { body }); toast(msg); void render(); } catch (e) { toast((e as Error).message); } };
      m.querySelectorAll<HTMLInputElement>('[data-inv]').forEach((i) => i.addEventListener('change', () => post(i.dataset.inv!, { invitesLeft: Number(i.value) }, 'Invite allowance updated.')));
      m.querySelectorAll<HTMLButtonElement>('[data-pw]').forEach((b) => b.addEventListener('click', () => { const p = prompt('New temporary password (8+ characters). Give it to the player privately:'); if (p) void post(b.dataset.pw!, { newPassword: p }, 'Password reset. The player has been logged out everywhere.'); }));
      m.querySelectorAll<HTMLButtonElement>('[data-chips]').forEach((b) => b.addEventListener('click', () => {
        const cur = Number(b.dataset.cash) || 0;
        const d = modal(`Edit bankroll: ${b.dataset.name}`, `<p>Current bankroll: <b>${fmt(cur)}</b></p>
          <form class="row" id="setcash"><label style="flex:1">New bankroll ($) <input name="v" type="number" min="0" step="0.01" value="${cur}" required style="width:100%"></label><button class="btn gold">Set</button></form>
          <p class="muted">Quick adjust:</p><div class="row">${[-1e6, -1e5, 1e5, 1e6, 1e7].map((a) => `<button class="btn small" data-add="${a}">${a > 0 ? '+' : '−'}${fmt(Math.abs(a))}</button>`).join(' ')}</div>
          <p class="muted">The change is logged in the player's history and shows up on their screen right away.</p>`);
        const inp = d.querySelector<HTMLInputElement>('input[name=v]')!; inp.focus(); inp.select();
        d.querySelector('#setcash')!.addEventListener('submit', (e) => { e.preventDefault(); d.remove(); void post(b.dataset.chips!, { setCash: Number(inp.value) }, `Bankroll set to ${fmt(Number(inp.value))}.`); });
        d.querySelectorAll<HTMLButtonElement>('[data-add]').forEach((q) => q.addEventListener('click', () => { inp.value = String(Math.max(0, Math.round((Number(inp.value) + Number(q.dataset.add)) * 100) / 100)); }));
      }));
      m.querySelectorAll<HTMLButtonElement>('[data-role]').forEach((b) => b.addEventListener('click', () => post(b.dataset.role!, { role: b.dataset.to }, 'Role changed.')));
      m.querySelectorAll<HTMLButtonElement>('[data-dis]').forEach((b) => b.addEventListener('click', () => post(b.dataset.dis!, { disabled: b.dataset.to === '1' }, b.dataset.to === '1' ? 'Account disabled.' : 'Account enabled.')));
    };
    void render();
  }

  settings() {
    const m = modal('Settings', `
      <label class="slider">Effects volume <input type="range" min="0" max="1" step="0.05" id="s-vol" value="${audio.volume}"></label>
      <label class="slider">Graphics quality <select id="s-q"><option value="high">High (bloom, shadows)</option><option value="low">Low (faster)</option></select></label>`);
    (m.querySelector('#s-q') as HTMLSelectElement).value = this.engine.quality;
    m.querySelector('#s-vol')!.addEventListener('input', (e) => audio.setVolume(Number((e.target as HTMLInputElement).value)));
    m.querySelector('#s-q')!.addEventListener('change', (e) => this.engine.setQuality((e.target as HTMLSelectElement).value as 'high' | 'low'));
  }

  help() {
    modal('Welcome to House of Gold', `
      <p>Pick any game from the <b>lobby</b> (click <b>♣ PLAY</b> or the House of Gold logo to return to it). At a table, choose a chip and click a betting spot on the felt; right-click (or long-press on a phone) removes a chip. Drag to look around the table, scroll to zoom, and press <b>Recenter</b> to reset the view.</p>
      <h4>Games</h4><ul><li><b>Table games:</b> Blackjack, Spanish 21, Baccarat, Mini Baccarat, Casino War</li><li><b>Poker games:</b> Three Card Poker, Ultimate Texas Hold'em, Let It Ride, Caribbean Stud, Pai Gow Poker</li><li><b>Dice & wheels:</b> European and American Roulette, Craps, Sic Bo, Big Six</li><li><b>Machines:</b> four slot themes, three video poker games, video keno</li><li><b>Live:</b> blackjack, roulette, baccarat and craps shared with other players, plus the Hold'em poker room</li></ul>
      <h4>Learning</h4><p>Every game has a <b>Coach</b>: it suggests the best move and explains why, warns you before a costly mistake, explains any spot on the felt when you hover over it, and offers a guided lesson the first time you play.</p>
      <p>All chips are play money, saved to your account. Visit the <b>Cashier</b> for a free marker, check <b>Stats</b> and <b>Ranks</b>, use <b>Invite</b> to bring friends in, and click the <b>● online</b> counter to challenge another player.</p>`);
  }
}
