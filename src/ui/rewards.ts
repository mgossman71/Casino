import { api } from '../net/api';
import type { Bankroll } from '../bank/bankroll';
import { el, panel, toast2 } from './dom';
import { fmt } from './fmt';
import './rewards.css';

interface Status { claimed: boolean; streak: number; nextDay: number; nextBonus: number; ladder: number[]; spinAvailable: boolean; wheel: number[]; refillEligible: boolean; refillIn: number; refillBelow: number; refillTo: number }

function modal(html: string, width = 560) {
  const back = el('div', 'modal-back rw-back', '', document.body);
  const p = panel(back, 'rw', html); p.style.width = `min(${width}px, 94vw)`;
  const close = () => back.remove();
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  return { p, close };
}

/** Daily login bonus, daily spin and broke-refill. */
/** Open the daily spin (if available) from anywhere, e.g. a lobby banner. */
export function openDailySpin() { (document.querySelector('.rw-gift:not(.hidden)') as HTMLElement | null)?.click() ?? toast2('You already spun today. Spins reset at midnight Central time.'); }

export function initRewards(bank: Bankroll, before: Element | null = document.querySelector('.topbar .balance')) {
  const gift = el('button', 'rw-gift hidden', '🎁 <span>Daily Spin</span>'); gift.title = 'Your free daily spin';
  before?.parentElement?.insertBefore(gift, before);
  gift.addEventListener('click', () => void openSpin());
  let st: Status | null = null;
  let refillShown = false;

  const apply = (cash: number) => bank.setFromServer(cash);
  async function refresh() { st = await api<Status>('/api/rewards').catch(() => null); gift.classList.toggle('hidden', !st?.spinAvailable); return st; }

  function openDaily(s: Status) {
    const days = s.ladder.map((amt, i) => {
      const d = i + 1, cyc = ((s.nextDay - 1) % s.ladder.length) + 1;
      return `<div class="rw-day ${d < cyc ? 'done' : d === cyc ? 'today' : ''}"><small>DAY ${d}</small><b>${fmt(amt)}</b>${d < cyc ? '<i>✓</i>' : ''}</div>`;
    }).join('');
    const { p, close } = modal(`<h3>Daily Bonus</h3><p class="coachbody">${s.nextDay > 1 ? `You're on a <b>${s.nextDay}-day streak</b>! ` : ''}Come back every day for bigger rewards. Miss a day and the streak starts over. Resets at midnight Central time.</p>
      <div class="rw-days">${days}</div><div class="row2"><button class="btn2 gold" data-a="claim">Collect ${fmt(s.nextBonus)}</button></div>`, 640);
    p.querySelector('[data-a=claim]')!.addEventListener('click', async () => {
      try { const r = await api<{ amount: number; cash: number }>('/api/rewards/daily', { method: 'POST', body: {} }); apply(r.cash); toast2(`+${fmt(r.amount)} daily bonus!`); }
      catch (e) { toast2((e as Error).message); }
      close(); if (st?.spinAvailable) setTimeout(() => void openSpin(), 400);
    });
  }

  async function openSpin() {
    const s = st ?? await refresh(); if (!s?.spinAvailable) { toast2('Your next free spin is at midnight Central time.'); return; }
    const n = s.wheel.length, seg = 360 / n;
    const cols = ['#7a1f1f', '#1d4d2b', '#1f2f6b', '#6b4a12'];
    const grad = s.wheel.map((_, i) => `${cols[i % cols.length]} ${i * seg}deg ${(i + 1) * seg}deg`).join(',');
    const labels = s.wheel.map((v, i) => `<span style="transform:rotate(${i * seg + seg / 2}deg) translateY(-112px) rotate(-90deg)">${fmt(v)}</span>`).join('');
    const { p, close } = modal(`<h3>Daily Spin</h3><p class="coachbody">One free spin a day. Win up to ${fmt(Math.max(...s.wheel))}!</p>
      <div class="rw-wheelbox"><div class="rw-ptr">▼</div><div class="rw-wheel" style="background:conic-gradient(${grad})">${labels}</div></div>
      <div class="row2"><button class="btn2 gold" data-a="spin">SPIN</button></div>`, 420);
    const btn = p.querySelector<HTMLButtonElement>('[data-a=spin]')!, wheel = p.querySelector<HTMLElement>('.rw-wheel')!;
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        const r = await api<{ amount: number; segment: number; cash: number }>('/api/rewards/spin', { method: 'POST', body: {} });
        const jitter = (Math.random() - 0.5) * seg * 0.6;
        wheel.style.transform = `rotate(${360 * 6 - (r.segment * seg + seg / 2) + jitter}deg)`;
        setTimeout(() => { apply(r.cash); toast2(`You won ${fmt(r.amount)}!`); btn.textContent = 'Collect'; btn.disabled = false; btn.onclick = close; }, 4200);
      } catch (e) { toast2((e as Error).message); close(); }
      if (st) st.spinAvailable = false; gift.classList.add('hidden');
    }, { once: true });
  }

  function offerRefill(s: Status) {
    refillShown = true;
    const { p, close } = modal(`<h3>Running low?</h3><p class="coachbody">The house has your back. Here's a free top-up to ${fmt(s.refillTo)}, on us. (Available every few hours when you're under ${fmt(s.refillBelow)}.)</p>
      <div class="row2"><button class="btn2" data-a="no">Not now</button><button class="btn2 gold" data-a="yes">Take free chips</button></div>`, 480);
    p.querySelector('[data-a=no]')!.addEventListener('click', close);
    p.querySelector('[data-a=yes]')!.addEventListener('click', async () => {
      try { const r = await api<{ amount: number; cash: number }>('/api/rewards/refill', { method: 'POST', body: {} }); apply(r.cash); toast2(`+${fmt(r.amount)} free chips`); }
      catch (e) { toast2((e as Error).message); }
      close();
    });
  }

  let checking = false;
  bank.onChange(async () => {
    if (bank.cash >= 100) { refillShown = false; return; }
    if (refillShown || checking || bank.pending) return;
    checking = true; const s = await refresh(); checking = false;
    if (s?.refillEligible && !refillShown) offerRefill(s);
  });

  void refresh().then((s) => { if (!s) return; if (!s.claimed) openDaily(s); else if (s.refillEligible) offerRefill(s); });
}
