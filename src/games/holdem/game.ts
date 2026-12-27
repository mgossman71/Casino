import * as THREE from 'three';
import { Shell, Ctx } from '../shell';
import { buildOval } from '../common/oval';
import { Card } from '../../cards/deck';
import { best5, catName } from '../../cards/poker';
import { holdemEquity } from './rules';
import { Dealer, makeStack, makeCard, TABLE_H } from '../../assets/models';
import { audio } from '../../core/audio';
import { toast, fmt } from '../../ui/hud';
import { esc } from '../../ui/auth';

interface SeatView { name: string; bot: boolean; stack: number; bet: number; folded: boolean; allIn: boolean; inHand: boolean; lastAct?: string; leaving: boolean; cards: (Card | null)[]; me: boolean }
interface PokerState { title: string; sb: number; bb: number; buyIn: number; handOn: boolean; handNo: number; seats: (SeatView | null)[]; me: number; button: number; toAct: number; deadline: number; board: Card[]; pot: number; toCall: number; betSize: number; canRaise: boolean; showdown: { seat: number; hole: Card[]; hand: string }[] | null; lastResult: string; now: number; waiting: boolean }

const POS: [number, number][] = [[0, 0.62], [-1.15, 0.15], [-0.8, -0.5], [-0.28, -0.6], [0.8, -0.5], [1.15, 0.15]];

/** Live multiplayer Texas Hold'em table: the server deals and runs the hand; this renders it. */
export class HoldemRoom extends Shell {
  id = 'holdem'; name: string; roomId: string; privateTable = false;
  bind(roomId: string, title: string) { this.roomId = roomId; this.name = title; this.lastHand = -1; }
  st?: PokerState; offset = 0; clockSkew = 0;
  avatars: (Dealer | null)[] = []; avatarStools: THREE.Object3D[] = [];
  cardMeshes = new Map<string, THREE.Mesh>(); dealing = new Set<string>(); betMeshes: (THREE.Group | null)[] = []; potMesh?: THREE.Group;
  lastHand = -1; unsub: (() => void)[] = []; timer?: ReturnType<typeof setInterval>;
  rulesHtml = `<h4>Live Texas Hold'em (Fixed Limit)</h4><p>This is a live table. You play against <b>real players</b> who are online, and computer players fill any empty seats. The server shuffles and deals, so every hand is fair.</p>
  <h4>Sitting down</h4><p>Press <b>Sit down</b> to buy in for 40 big blinds from your bankroll. When you stand up or leave, your remaining chips go back into your bankroll. If you miss 3 turns in a row (30 seconds each), you're automatically stood up.</p>
  <h4>A hand</h4><ol><li>The two players left of the dealer button post the small and big blinds.</li><li>Everyone gets 2 private cards, then there's a betting round.</li><li>Flop (3 shared cards), turn (1), river (1), each followed by betting.</li><li>Showdown: the best five-card hand from your 2 cards plus the 5 shared cards wins.</li></ol>
  <h4>Limit betting</h4><p>Bets and raises are fixed: one big blind pre-flop and on the flop, and two big blinds on the turn and river. There's a maximum of 4 bets per round.</p>
  <p>Hand ranks: Royal Flush › Straight Flush › Four of a Kind › Full House › Flush › Straight › Three of a Kind › Two Pair › Pair › High Card.</p>`;
  tutorial = [
    { text: "<b>Welcome to the live poker room!</b> The other players here are real people who are online, and computer players fill the empty seats." },
    { text: 'Press <b>Sit down</b> to buy in. When it\'s your turn, you have 30 seconds to Fold, Check/Call, or Bet/Raise.' },
    { text: 'The coach shows your <b>equity</b> (your chance of winning against the remaining players) and the <b>pot odds</b> (how much equity you need to call). Call when equity beats pot odds; bet or raise with strong hands.' },
  ];
  constructor(ctx: Ctx, at: THREE.Vector3, rotY = 0, stakes = 1000, n = 1) {
    super(ctx, at, rotY);
    this.roomId = `poker-${stakes}`;
    this.name = `Live Hold'em ${fmt(stakes / 2)}/${fmt(stakes)}${n > 1 ? ` (Table ${n})` : ''}`;
    buildOval(this, { L: 2.6, W: 1.3, color: '#123d72', sign: "LIVE TEXAS HOLD'EM", signSub: `${fmt(stakes / 2)}/${fmt(stakes)} Limit · Real players`, stools: [], dealer: true,
      draw: (c, px) => { const [x, y] = px(0, -0.05); c.fillStyle = '#f1e4b8'; c.font = 'bold 60px Georgia'; c.textAlign = 'center'; c.globalAlpha = 0.6; c.fillText('HOUSE OF GOLD POKER ROOM', x, y - 200); c.globalAlpha = 1; } });
    this.trayPos.set(0, this.top, -0.5);
    this.group.userData.cardZones = [{ name: 'Board', test: (x: number, z: number) => Math.abs(z + 0.05) < 0.12 && Math.abs(x) < 0.35 }, { name: 'You', test: (x: number, z: number) => z > 0.3 && Math.abs(x) < 0.3 }, { name: 'Opponents', test: () => true }];
    this.dealer?.group.position.set(0.35, 0, -0.98);
    POS.forEach(() => this.avatars.push(null)); // no people models: seats are shown by name plates, stacks and cards
    this.updaters.push((_dt, t) => this.avatars.forEach((a, i) => a?.idle(t + i * 777)));
  }
  seat() { return { pos: new THREE.Vector3(0, this.top + 1.85, 1.75), look: new THREE.Vector3(0, this.top, 0.05) }; }
  hover() { this.coach.explain(null); }
  async click() {}
  protected hasLiveBets() { return false; }
  private get rt() { return this.ctx.rt!; }
  private send(a: string, extra: Record<string, unknown> = {}) { this.rt.send({ t: 'r', room: this.roomId, a, ...extra }); }

  protected onOpen() {
    (this.ui.querySelector('.chip-rack') as HTMLElement).classList.add('hidden');
    (this.ui.querySelector('.bet-amt') as HTMLElement).classList.add('hidden');
    this.unsub.push(this.rt.on('room', (m) => { if (m.id === this.roomId) this.onState(m.state as PokerState); }));
    this.unsub.push(this.rt.on('roomEvent', (m) => { if (m.id !== this.roomId) return; if (m.e === 'act') audio.chip(m.act === 'fold' || m.act === 'check' ? 0 : 2); if (m.e === 'result') toast(esc(String(m.msg)), 4000); if (m.e === 'sit' || m.e === 'stand') toast(`${esc(String(m.name))} ${m.e === 'sit' ? 'sat down' : 'left the table'}.`, 2000); }));
    this.unsub.push(this.rt.on('toast', (m) => toast(esc(String(m.msg)))));
    this.rt.send({ t: 'join', room: this.roomId });
    this.timer = setInterval(() => this.renderStatus(), 500);
  }
  protected release() {
    if (!this.unsub.length && !this.timer) return;
    if (this.st && this.st.me >= 0) this.send('stand');
    this.rt.send({ t: 'leave', room: this.roomId });
    this.unsub.forEach((u) => u()); this.unsub = []; clearInterval(this.timer); this.timer = undefined;
  }
  protected leave() { this.close(); this.onLeave?.(); }
  private vis(serverSeat: number) { return (serverSeat - this.offset + POS.length) % POS.length; }
  private seatPos(serverSeat: number, scale = 0.8) { const [x, z] = POS[this.vis(serverSeat)]; return new THREE.Vector3(x * scale, this.top, z * scale); }

  private onState(s: PokerState) {
    const prev = this.st; this.st = s; this.clockSkew = Date.now() - s.now;
    this.offset = s.me >= 0 ? s.me : 0;
    // card panel: board, then each player's hand labelled by name
    this.group.userData.cardZones = [
      { name: 'Board', test: (x: number, z: number) => Math.abs(z + 0.05) < 0.12 && Math.abs(x) < 0.35 },
      ...s.seats.map((p, i) => p && { name: p.me ? 'You' : p.name, test: (x: number, z: number) => { const c = this.seatPos(i, 0.7); return Math.hypot(x - c.x, z - c.z) < 0.2; } }).filter(Boolean),
    ];
    if (s.handNo !== this.lastHand || (!s.handOn && !s.board.length && prev?.board.length)) { this.clearAllCards(); this.lastHand = s.handNo; }
    // avatars: everyone except me
    this.avatars.forEach((a, vi) => { if (!a) return; const si = (vi + this.offset) % POS.length; a.group.visible = !!s.seats[si] && !s.seats[si]!.me; });
    // labels
    s.seats.forEach((p, i) => {
      const pos = this.seatPos(i).add(new THREE.Vector3(0, 0, this.vis(i) === 0 ? 0.13 : 0.1));
      if (!p) { this.setLabel('p' + i, pos, '<i>Open seat</i>', ''); return; }
      const hand = s.showdown?.find((x) => x.seat === i)?.hand;
      this.setLabel('p' + i, pos, `${esc(p.name)}${p.bot ? ' 🤖' : ''}${i === s.button ? ' (D)' : ''}<br>${fmt(p.stack)}${p.folded ? ' · fold' : ''}${p.lastAct && !p.folded ? ` · ${esc(p.lastAct)}` : ''}${hand ? `<br><b>${hand}</b>` : ''}`, i === s.toAct ? 'active' : p.me ? 'active' : '');
    });
    this.setLabel('pot', new THREE.Vector3(0, this.top, 0.18), `Pot ${fmt(s.pot + s.seats.reduce((a, p) => a + (p?.bet ?? 0), 0))}`, 'dealer');
    this.renderChips(s);
    void this.renderCards(s);
    this.controls(s);
  }
  private clearAllCards() { for (const m of this.cardMeshes.values()) this.group.remove(m); for (const m of this.cards) this.group.remove(m); this.cardMeshes.clear(); this.cards = []; }
  private async renderCards(s: PokerState) {
    for (const [i, p] of s.seats.entries()) {
      if (!p) continue;
      for (let k = 0; k < p.cards.length; k++) {
        const key = `s${i}-${k}`; const c = p.cards[k];
        if (this.dealing.has(key)) continue; // already being dealt by an earlier update
        const m = this.cardMeshes.get(key);
        if (!m) {
          this.dealing.add(key);
          const pos = this.seatPos(i, 0.7).add(new THREE.Vector3(-0.035 + k * 0.05, 0, 0));
          const mesh = await this.deal(c, pos, 0.1, !!c, this.trayPos);
          this.dealing.delete(key);
          if (this.cardMeshes.has(key)) { this.group.remove(mesh); continue; }
          this.cardMeshes.set(key, mesh);
        } else if (c && !m.userData.card) await this.flip(m, c);
      }
      if (p.folded) for (let k = 0; k < 2; k++) { const m = this.cardMeshes.get(`s${i}-${k}`); if (m && m.visible) { m.userData.folded = true; this.moveCard(m, this.discardPos, 250); setTimeout(() => (m.visible = false), 260); } }
    }
    for (let k = 0; k < s.board.length; k++) {
      const key = `b${k}`;
      if (this.cardMeshes.has(key) || this.dealing.has(key)) continue;
      this.dealing.add(key);
      const mesh = await this.deal(s.board[k], new THREE.Vector3(-0.16 + k * 0.08, this.top, -0.05), 0, true, this.trayPos);
      this.dealing.delete(key);
      if (this.cardMeshes.has(key)) this.group.remove(mesh); else this.cardMeshes.set(key, mesh);
    }
  }
  private renderChips(s: PokerState) {
    this.betMeshes.forEach((m) => m && this.group.remove(m)); this.betMeshes = [];
    s.seats.forEach((p, i) => {
      if (!p) return;
      const st = makeStack(Math.max(1, Math.min(p.stack, 99999))); st.position.copy(this.seatPos(i, 0.95)).add(new THREE.Vector3(0.12, 0, 0)); this.group.add(st); this.betMeshes.push(st);
      if (p.bet > 0) { const b = makeStack(p.bet); b.position.copy(this.seatPos(i, 0.55)); this.group.add(b); this.betMeshes.push(b); }
    });
    if (this.potMesh) this.group.remove(this.potMesh);
    if (s.pot > 0) { this.potMesh = makeStack(s.pot); this.potMesh.position.set(0.25, this.top, 0.05); this.group.add(this.potMesh); }
  }
  private controls(s: PokerState) {
    if (s.me < 0 && s.waiting) { this.setButtons([{ id: 'stand', label: 'Leave waiting list', onClick: () => this.send('stand') }]); this.coach.hint('Waiting for a seat', 'A hand is in progress. You\'ll be dealt in when the next hand starts.'); return; }
    if (s.me < 0) {
      const free = s.seats.findIndex((p) => !p || (p.bot && !p.inHand));
      this.setButtons([{ id: 'sit', label: `Sit down (buy in ${fmt(s.buyIn)})`, gold: true, onClick: () => this.send('sit', { seat: free }) }]);
      this.coach.hint('Live poker room', `You're watching. Press <b>Sit down</b> to buy in for ${fmt(s.buyIn)}. Computer players fill empty seats, and real players can join at any time.`);
      return;
    }
    const me = s.seats[s.me]!;
    if (s.toAct === s.me) {
      const toCall = s.toCall;
      const opp = s.seats.filter((p, i) => p && p.inHand && !p.folded && i !== s.me).length;
      const hole = me.cards as Card[];
      const eq = holdemEquity(hole, s.board, Math.max(1, opp), s.board.length ? 700 : 400);
      const potNow = s.pot + s.seats.reduce((a, p) => a + (p?.bet ?? 0), 0);
      const potOdds = toCall / (potNow + toCall || 1);
      const fair = 1 / (opp + 1);
      const rec = eq > Math.max(0.5, fair * 1.6) && s.canRaise ? (toCall ? 'RAISE' : 'BET') : toCall === 0 ? 'CHECK' : eq >= potOdds ? 'CALL' : 'FOLD';
      const handName = s.board.length ? catName(best5([...hole, ...s.board]).score) : `${hole.map((c) => c.rank.replace('T', '10')).join('-')}${hole[0].suit === hole[1].suit ? ' suited' : ''}`;
      this.coach.hint(`${handName}: <span class="rec">${rec}</span>`, `Equity vs ${opp} opponent${opp > 1 ? 's' : ''}: <b>${Math.round(eq * 100)}%</b> (an average hand would have ${Math.round(fair * 100)}%).<br>${toCall ? `Calling costs ${fmt(toCall)} to win ${fmt(potNow)}. You need <b>${Math.round(potOdds * 100)}%</b> equity to call.` : 'No bet to you: you can check for free.'}`);
      const act = async (a: string) => {
        const map: Record<string, string> = { fold: 'FOLD', check: 'CHECK', call: 'CALL', bet: 'BET', raise: 'RAISE' };
        if ((map[a] === 'FOLD' && rec !== 'FOLD') || (rec === 'FOLD' && (a === 'call' || a === 'raise'))) { if (!(await this.coach.warn(`The coach suggests ${rec}`, `Your equity is ${Math.round(eq * 100)}%${toCall ? ` and you need ${Math.round(potOdds * 100)}% to call` : ''}.`))) return; }
        this.send('act', { act: a }); this.setButtons([]); this.coach.event('act');
      };
      this.setButtons([
        { id: 'fold', label: 'Fold', onClick: () => act('fold') },
        toCall ? { id: 'call', label: `Call ${fmt(Math.min(toCall, me.stack))}`, onClick: () => act('call') } : { id: 'check', label: 'Check', onClick: () => act('check') },
        { id: 'raise', label: toCall ? `Raise ${fmt(s.betSize)}` : `Bet ${fmt(s.betSize)}`, gold: true, disabled: !s.canRaise || me.stack <= toCall, onClick: () => act(toCall ? 'raise' : 'bet') },
      ]);
    } else {
      const btns = [{ id: 'stand', label: s.handOn && me.inHand && !me.folded ? 'Stand up after this hand' : 'Stand up & cash out', onClick: () => this.send('stand') }];
      if (!me.inHand && me.stack < s.buyIn) btns.unshift({ id: 'rebuy', label: `Top up to ${fmt(s.buyIn)}`, onClick: () => this.send('rebuy') });
      this.setButtons(btns);
      if (!s.handOn) this.coach.hint('Next hand starting…', s.lastResult ? esc(s.lastResult) : 'Waiting for the next deal.');
    }
  }
  private renderStatus() {
    const s = this.st; if (!s || !this.active) return;
    if (s.toAct >= 0 && s.deadline > s.now) {
      const left = Math.max(0, Math.ceil((s.deadline - (Date.now() - this.clockSkew)) / 1000));
      const p = s.seats[s.toAct];
      this.setStatus(s.toAct === s.me ? `<b>Your turn</b> · ${left}s · ${s.toCall ? `${fmt(s.toCall)} to call` : 'check or bet'}` : `Waiting for <b>${esc(p?.name ?? '')}</b> · ${left}s`);
    } else if (s.toAct >= 0) this.setStatus(`<b>${esc(s.seats[s.toAct]?.name ?? '')}</b> is thinking…`);
    else this.setStatus(s.handOn ? '' : s.lastResult ? esc(s.lastResult) : s.me >= 0 ? 'Next hand starting soon…' : '');
  }
}
