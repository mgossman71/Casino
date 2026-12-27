import { api, Me } from '../net/api';

/** Shows the login / invite sign-up screen until the user is authenticated. */
export async function ensureLoggedIn(): Promise<Me> {
  try { return (await api<{ user: Me }>('/api/me')).user; } catch { /* not logged in */ }
  const setup = await api<{ needed: boolean }>('/api/setup').catch(() => ({ needed: false }));
  if (setup.needed) return firstRunSetup();
  const params = new URLSearchParams(location.search);
  const invite = params.get('invite');
  return new Promise((resolve) => {
    const root = document.createElement('div'); root.className = 'auth-screen'; document.body.appendChild(root);
    const show = async (mode: 'login' | 'register') => {
      let inviteInfo = '';
      if (mode === 'register' && !invite) {
        const su = await api<{ open: boolean; remainingToday: number }>('/api/signup').catch(() => ({ open: false, remainingToday: 0 }));
        inviteInfo = !su.open ? '<p class="err">Open sign-ups are closed right now. You can still join with an invite code from a member.</p>'
          : su.remainingToday <= 0 ? '<p class="err">Sign-ups are full for today. Come back tomorrow, or join now with an invite code from a member.</p>'
          : `<p class="ok">Pick a username and password to join. You start with $2,000,000 in play money.${su.remainingToday <= 5 ? ` Only ${su.remainingToday} spot${su.remainingToday === 1 ? '' : 's'} left today.` : ''}</p>`;
      }
      if (mode === 'register' && invite) {
        const v = await api<{ valid: boolean; invitedBy?: string }>(`/api/invite/${encodeURIComponent(invite)}`).catch(() => ({ valid: false, invitedBy: undefined }));
        inviteInfo = v.valid ? `<p class="ok">You've been invited by <b>${esc(v.invitedBy!)}</b>. Pick a username and password to create your account.</p>` : '<p class="err">This invite link is invalid, already used, or expired. Ask for a new one.</p>';
      }
      root.innerHTML = `<div class="auth-card">
        <div class="logo logo-big">HOUSE OF GOLD<span>CASINO</span></div>
        <div class="tabs"><button class="${mode === 'login' ? 'on' : ''}" data-m="login">Log in</button><button class="${mode === 'register' ? 'on' : ''}" data-m="register">Sign up</button></div>
        ${inviteInfo}
        <form>
          ${mode === 'register' ? `<label>Invite code <small>(if you have one)</small><input name="code" placeholder="XXXX-XXXX-XXXX" value="${esc(invite ?? '')}" autocomplete="off"></label>` : ''}
          <label>Username<input name="username" required minlength="3" maxlength="20" autocomplete="username"></label>
          <label>Password<input name="password" type="password" required minlength="8" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}"></label>
          ${mode === 'register' ? '<label>Confirm password<input name="password2" type="password" required minlength="8" autocomplete="new-password"></label>' : ''}
          <div class="err msg"></div>
          <button class="btn gold" type="submit">${mode === 'login' ? 'Enter the casino' : 'Create account'}</button>
        </form>
        <p class="muted">All chips are play money. No real money is ever involved.</p></div>`;
      root.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) => b.addEventListener('click', () => show(b.dataset.m as 'login' | 'register')));
      const form = root.querySelector('form')!;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
        const msg = root.querySelector('.msg') as HTMLElement;
        if (mode === 'register' && f.password !== f.password2) { msg.textContent = 'Passwords don\'t match.'; return; }
        try {
          const r = await api<{ user: Me }>(mode === 'login' ? '/api/login' : '/api/register', { body: mode === 'login' ? { username: f.username, password: f.password } : { code: f.code, username: f.username, password: f.password } });
          const kept = await fetch('/api/me', { credentials: 'same-origin' }).then((x) => x.ok).catch(() => false);
          if (!kept) { msg.textContent = location.protocol === 'http:' ? 'Logged in, but your browser rejected the session cookie. This site is on plain http while COOKIE_SECURE=1 (https only). Set COOKIE_SECURE=0 in .env or use https.' : 'Logged in, but your browser rejected the session cookie. Check cookie settings.'; return; }
          if (invite) history.replaceState(null, '', location.pathname);
          root.remove(); resolve(r.user);
        } catch (err) { msg.textContent = (err as Error).message; }
      });
    };
    void show(invite ? 'register' : 'login');
  });
}
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** First run: no accounts exist yet, so the visitor creates the first admin. */
function firstRunSetup(): Promise<Me> {
  return new Promise((resolve) => {
    const root = document.createElement('div'); root.className = 'auth-screen'; document.body.appendChild(root);
    root.innerHTML = `<div class="auth-card"><div class="logo logo-big">HOUSE OF GOLD<span>CASINO</span></div>
      <p class="ok">Welcome! No accounts exist yet. Create the <b>admin account</b> to finish setting up your casino.</p>
      <form><label>Admin username<input name="username" required minlength="3" maxlength="20" autocomplete="username"></label>
      <label>Password<input name="password" type="password" required minlength="8" autocomplete="new-password"></label>
      <label>Confirm password<input name="password2" type="password" required minlength="8" autocomplete="new-password"></label>
      <div class="err msg"></div><button class="btn gold" type="submit">Create admin &amp; enter</button></form>
      <p class="muted">After this, invite players from the Invite page or add them under Admin.</p></div>`;
    const form = root.querySelector('form')!;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
      const msg = root.querySelector('.msg') as HTMLElement;
      if (f.password !== f.password2) { msg.textContent = 'Passwords don\'t match.'; return; }
      try { const r = await api<{ user: Me }>('/api/setup', { body: { username: f.username, password: f.password } }); root.remove(); resolve(r.user); }
      catch (err) { msg.textContent = (err as Error).message; }
    });
  });
}
