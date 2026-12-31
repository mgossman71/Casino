/** Lobby tile artwork, painted in code from the same card, chip, wheel and dice drawings the tables use. */
import type { Card, Rank, Suit } from '../cards/deck';
import { cardCanvas } from './cards';
import { chipCanvas } from './chips';

const TW = 600, TH = 800;
type G = CanvasRenderingContext2D;
type Theme = 'green' | 'blue' | 'red' | 'dark' | 'gold' | 'purple' | 'teal';
const THEMES: Record<Theme, [string, string, string]> = {
  green: ['#2c9a5f', '#0b3a22', '#7dffb4'], blue: ['#3a74c4', '#0a1f45', '#9cc8ff'], red: ['#b62a3a', '#3a0710', '#ffb0b8'],
  dark: ['#3b3550', '#0b0912', '#d8c8ff'], gold: ['#d9a83a', '#3d2406', '#fff0b8'], purple: ['#7b3fb8', '#1c0a33', '#e2c4ff'], teal: ['#1f9aa0', '#06282c', '#a8fbff'],
};
const card = (s: string): Card => ({ rank: s[0] as Rank, suit: s[1] as Suit });

interface Spec { theme: Theme; hero: (g: G) => void; chips?: number[] }
const fan = (cards: string[], opts: { y?: number; spread?: number; size?: number; arc?: number } = {}) => (g: G) => {
  const n = cards.length, size = opts.size ?? 190, spread = opts.spread ?? 14, arc = opts.arc ?? 1;
  cards.forEach((c, i) => {
    const t = n === 1 ? 0 : i / (n - 1) - 0.5;
    drawCard(g, c, TW / 2 + t * size * 0.55 * (n - 1) * 0.9, (opts.y ?? 330) + Math.abs(t) * 40 * arc, size, t * spread * (n - 1) * (Math.PI / 180) * 1.6);
  });
};
function drawCard(g: G, c: string, x: number, y: number, w: number, rot: number) {
  const h = w * 1.4;
  g.save(); g.translate(x, y); g.rotate(rot);
  g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 24; g.shadowOffsetY = 10;
  g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, w * 0.07); g.fillStyle = '#fff'; g.fill(); g.shadowColor = 'transparent';
  g.save(); g.clip(); g.drawImage(cardCanvas(card(c)), -w / 2, -h / 2, w, h); g.restore();
  g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; g.stroke();
  g.restore();
}
function chip(g: G, v: number, x: number, y: number, r: number, tilt = 0.35) {
  g.save(); g.translate(x, y); g.scale(1, tilt);
  g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 18; g.shadowOffsetY = 14;
  g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fillStyle = '#222'; g.fill(); g.shadowColor = 'transparent';
  for (let i = 3; i >= 0; i--) { g.drawImage(chipCanvas(v), -r, -r + i * 9, r * 2, r * 2); }
  g.restore();
}
function wheel(kind: 'eu' | 'us' | 'big6') {
  return (g: G) => {
    const cx = TW / 2, cy = 330, R = 215;
    g.save(); g.translate(cx, cy);
    g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 40; g.shadowOffsetY = 18;
    const rim = g.createRadialGradient(0, -60, 20, 0, 0, R + 24); rim.addColorStop(0, '#7a4a22'); rim.addColorStop(1, '#2a1406');
    g.beginPath(); g.arc(0, 0, R + 24, 0, Math.PI * 2); g.fillStyle = rim; g.fill(); g.shadowColor = 'transparent';
    g.lineWidth = 6; g.strokeStyle = '#e8c779'; g.stroke();
    if (kind === 'big6') {
      const cols = ['#e8d8a8', '#2a6ac8', '#e8d8a8', '#c4161c', '#e8d8a8', '#1c7a35', '#2a6ac8', '#e8d8a8', '#5b2a86', '#e8d8a8', '#2a6ac8', '#e0a415'];
      const n = 24;
      for (let i = 0; i < n; i++) { const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, a0, a1); g.closePath(); g.fillStyle = cols[i % cols.length]; g.fill(); g.strokeStyle = '#e8c779'; g.lineWidth = 3; g.stroke(); }
      g.fillStyle = '#1a1208'; g.font = '700 30px "Cinzel", Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i < n; i++) { g.save(); g.rotate(((i + 0.5) / n) * Math.PI * 2); g.translate(0, -R * 0.78); g.fillStyle = ['#e8d8a8', '#e0a415'].includes(cols[i % cols.length]) ? '#1a1208' : '#fff'; g.fillText(String([1, 2, 1, 5, 1, 10, 2, 1, 20, 1, 2, 40][i % 12]), 0, 0); g.restore(); }
    } else {
      const n = kind === 'us' ? 38 : 37;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
        const green = i === 0 || (kind === 'us' && i === 19);
        g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, a0, a1); g.closePath(); g.fillStyle = green ? '#0f8a3c' : i % 2 ? '#c1121f' : '#141414'; g.fill();
      }
      g.strokeStyle = '#e8c779'; g.lineWidth = 2; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; g.beginPath(); g.moveTo(Math.cos(a) * R * 0.62, Math.sin(a) * R * 0.62); g.lineTo(Math.cos(a) * R, Math.sin(a) * R); g.stroke(); }
      const cone = g.createRadialGradient(-30, -40, 10, 0, 0, R * 0.62); cone.addColorStop(0, '#b07a3c'); cone.addColorStop(1, '#3a1c08');
      g.beginPath(); g.arc(0, 0, R * 0.62, 0, Math.PI * 2); g.fillStyle = cone; g.fill(); g.strokeStyle = '#e8c779'; g.lineWidth = 5; g.stroke();
      // turret
      g.fillStyle = '#e8c779'; for (let i = 0; i < 4; i++) { g.save(); g.rotate((i * Math.PI) / 2 + 0.4); g.fillRect(-6, -R * 0.5, 12, R * 0.5); g.restore(); }
      g.beginPath(); g.arc(0, 0, 26, 0, Math.PI * 2); g.fill();
      // ball
      const bx = Math.cos(-1.1) * R * 0.86, by = Math.sin(-1.1) * R * 0.86;
      const bg = g.createRadialGradient(bx - 5, by - 6, 2, bx, by, 15); bg.addColorStop(0, '#fff'); bg.addColorStop(1, '#a9a9a9');
      g.beginPath(); g.arc(bx, by, 14, 0, Math.PI * 2); g.fillStyle = bg; g.fill();
    }
    const gloss = g.createLinearGradient(0, -R, 0, R); gloss.addColorStop(0, 'rgba(255,255,255,.22)'); gloss.addColorStop(0.5, 'rgba(255,255,255,0)');
    g.beginPath(); g.arc(0, 0, R + 24, 0, Math.PI * 2); g.fillStyle = gloss; g.fill();
    g.restore();
    if (kind === 'big6') { g.fillStyle = '#e8c779'; g.beginPath(); g.moveTo(TW / 2 - 22, 82); g.lineTo(TW / 2 + 22, 82); g.lineTo(TW / 2, 130); g.closePath(); g.fill(); }
  };
}
const PIPS: Record<number, [number, number][]> = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
function die(g: G, x: number, y: number, s: number, v: number, rot: number, color = '#c8101e') {
  g.save(); g.translate(x, y); g.rotate(rot);
  g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 26; g.shadowOffsetY = 14;
  const grd = g.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2); grd.addColorStop(0, color === '#c8101e' ? '#ff4b55' : '#ffffff'); grd.addColorStop(1, color === '#c8101e' ? '#7a0710' : '#cfc8b8');
  g.beginPath(); g.roundRect(-s / 2, -s / 2, s, s, s * 0.18); g.fillStyle = grd; g.fill(); g.shadowColor = 'transparent';
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3; g.stroke();
  g.fillStyle = color === '#c8101e' ? '#fff' : (v === 1 || v === 4 ? '#c8101e' : '#151515');
  for (const [px, py] of PIPS[v]) { g.beginPath(); g.arc(px * s * 0.27, py * s * 0.27, s * 0.085, 0, Math.PI * 2); g.fill(); }
  g.restore();
}
const dice = (vals: number[], color?: string) => (g: G) => {
  const pos: [number, number, number][] = vals.length === 2 ? [[220, 300, -0.35], [385, 360, 0.28]] : [[190, 290, -0.3], [400, 280, 0.32], [300, 410, 0.08]];
  if (vals.length === 3) { // glass dome
    g.save(); const dg = g.createRadialGradient(300, 260, 30, 300, 330, 240); dg.addColorStop(0, 'rgba(255,255,255,.12)'); dg.addColorStop(1, 'rgba(255,255,255,.02)');
    g.beginPath(); g.ellipse(300, 340, 240, 220, 0, 0, Math.PI * 2); g.fillStyle = dg; g.fill(); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 4; g.stroke(); g.restore();
  }
  vals.forEach((v, i) => die(g, pos[i][0], pos[i][1], vals.length === 2 ? 150 : 125, v, pos[i][2], color));
};
const reels = (sym: string[], frame: string) => (g: G) => {
  const x = 70, y = 180, w = 460, h = 260;
  g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 30; g.shadowOffsetY = 12;
  const fg = g.createLinearGradient(0, y - 30, 0, y + h + 30); fg.addColorStop(0, '#fff0b8'); fg.addColorStop(0.5, frame); fg.addColorStop(1, '#5a3a0a');
  g.beginPath(); g.roundRect(x - 26, y - 26, w + 52, h + 52, 30); g.fillStyle = fg; g.fill(); g.restore();
  for (let i = 0; i < 3; i++) {
    const rx = x + i * (w / 3) + 6, rw = w / 3 - 12;
    const rg = g.createLinearGradient(0, y, 0, y + h); rg.addColorStop(0, '#b9b2a0'); rg.addColorStop(0.5, '#ffffff'); rg.addColorStop(1, '#b9b2a0');
    g.fillStyle = rg; g.fillRect(rx, y, rw, h);
    g.font = '110px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(sym[i], rx + rw / 2, y + h / 2 + 6);
    g.globalAlpha = 0.35; g.font = '70px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    g.fillText(sym[(i + 1) % 3], rx + rw / 2, y + 20); g.fillText(sym[(i + 2) % 3], rx + rw / 2, y + h - 18); g.globalAlpha = 1;
  }
  g.save(); g.shadowColor = '#ff3b3b'; g.shadowBlur = 20; g.strokeStyle = '#ff3b3b'; g.lineWidth = 6; g.beginPath(); g.moveTo(x - 10, y + h / 2); g.lineTo(x + w + 10, y + h / 2); g.stroke(); g.restore();
  // lights along the frame
  for (let i = 0; i < 12; i++) { const lx = x - 14 + (i * (w + 28)) / 11; for (const ly of [y - 14, y + h + 14]) { g.beginPath(); g.arc(lx, ly, 6, 0, Math.PI * 2); g.fillStyle = i % 2 ? '#fff6c8' : '#ffb347'; g.shadowColor = '#ffd36b'; g.shadowBlur = 12; g.fill(); g.shadowBlur = 0; } }
};
const videoPoker = (cards: string[], held: boolean[]) => (g: G) => {
  const x = 40, y = 150, w = 520, h = 330;
  g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 30;
  g.beginPath(); g.roundRect(x - 16, y - 16, w + 32, h + 32, 24); g.fillStyle = '#20202a'; g.fill(); g.restore();
  const sg = g.createRadialGradient(300, 300, 40, 300, 300, 360); sg.addColorStop(0, '#2747b8'); sg.addColorStop(1, '#0b155c');
  g.beginPath(); g.roundRect(x, y, w, h, 14); g.fillStyle = sg; g.fill();
  cards.forEach((c, i) => {
    const cw = 92, cx = x + 22 + i * 98 + cw / 2;
    drawCard(g, c, cx, y + 170, cw, 0);
    if (held[i]) { g.fillStyle = '#ffe14a'; g.font = '700 24px "Cinzel", Georgia, serif'; g.textAlign = 'center'; g.fillText('HELD', cx, y + 44); }
  });
  for (let yy = y; yy < y + h; yy += 4) { g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(x, yy, w, 2); }
};
const keno = (g: G) => {
  const hits = new Set([3, 8, 12, 17, 21, 26, 30, 35, 37]);
  const x0 = 70, y0 = 130, s = 46;
  g.save(); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 24; g.beginPath(); g.roundRect(x0 - 20, y0 - 20, s * 10 + 40, s * 4 + 40, 20); g.fillStyle = '#10142e'; g.fill(); g.restore();
  for (let i = 0; i < 40; i++) {
    const cx = x0 + (i % 10) * s + s / 2, cy = y0 + Math.floor(i / 10) * s + s / 2;
    g.beginPath(); g.arc(cx, cy, s * 0.42, 0, Math.PI * 2); g.fillStyle = hits.has(i) ? '#ffcf3a' : '#2a2f5a'; g.fill();
    g.fillStyle = hits.has(i) ? '#3a2400' : '#a8b0e0'; g.font = '700 18px "EB Garamond", Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), cx, cy + 1);
  }
  const balls: [number, number, number, string][] = [[160, 420, 8, '#e33b3b'], [300, 400, 17, '#3b7be3'], [440, 425, 35, '#3bbf5a']];
  for (const [bx, by, n, col] of balls) {
    const bg = g.createRadialGradient(bx - 18, by - 20, 6, bx, by, 60); bg.addColorStop(0, '#fff'); bg.addColorStop(0.25, col); bg.addColorStop(1, '#111');
    g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 20; g.beginPath(); g.arc(bx, by, 58, 0, Math.PI * 2); g.fillStyle = bg; g.fill(); g.restore();
    g.beginPath(); g.arc(bx, by, 28, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); g.fillStyle = '#111'; g.font = '700 32px "EB Garamond", Georgia, serif'; g.fillText(String(n), bx, by + 2);
  }
};
const chipTower = (g: G) => { for (const [v, x, n] of [[100000, 200, 7], [25000, 300, 10], [5000, 400, 6]] as const) for (let i = 0; i < n; i++) chip(g, v, x, 470 - i * 20, 62); };
const both = (...fs: ((g: G) => void)[]) => (g: G) => fs.forEach((f) => f(g));

const SPECS: Record<string, Spec> = {
  blackjack: { theme: 'green', hero: fan(['AS', 'KS']), chips: [5000, 1000] },
  spanish21: { theme: 'blue', hero: fan(['7H', '7D', '7S'], { size: 170 }), chips: [1000, 500] },
  baccarat: { theme: 'red', hero: fan(['4D', '5C'], { size: 200 }), chips: [100000, 25000] },
  minibac: { theme: 'green', hero: fan(['9H', 'TS'], { size: 190 }), chips: [5000] },
  war: { theme: 'blue', hero: (g) => { drawCard(g, 'KH', 205, 320, 190, -0.22); drawCard(g, 'KS', 395, 320, 190, 0.22); g.font = '900 90px "Cinzel", Georgia, serif'; g.textAlign = 'center'; g.fillStyle = '#ffe27a'; g.shadowColor = '#000'; g.shadowBlur = 20; g.fillText('VS', 300, 350); g.shadowBlur = 0; }, chips: [1000] },
  threecard: { theme: 'red', hero: fan(['QS', 'QH', 'QD'], { size: 175 }), chips: [1000, 500] },
  uth: { theme: 'green', hero: both((g) => ['AS', 'KD', '7C'].forEach((c, i) => drawCard(g, c, 180 + i * 120, 215, 105, 0)), fan(['AH', 'AD'], { y: 390, size: 165 })), chips: [5000] },
  letitride: { theme: 'blue', hero: fan(['TS', 'JS', 'QS', 'KS', 'AS'], { size: 150, spread: 6 }), chips: [1000] },
  caribbean: { theme: 'teal', hero: fan(['8H', '8C', '8D', '8S', 'KH'], { size: 150, spread: 6 }), chips: [5000] },
  fortunepaigow: { theme: 'purple', hero: fan(['KS', 'QS', 'JS', 'TS', '9S', '8S', '7S'], { size: 120, spread: 5 }), chips: [5000] },
  paigow: { theme: 'red', hero: fan(['AH', 'AC', 'KD', 'KS', '9H', '9D', '2C'], { size: 120, spread: 5 }), chips: [1000] },
  roulette: { theme: 'red', hero: wheel('eu'), chips: [5000, 1000] },
  'roulette-us': { theme: 'green', hero: wheel('us'), chips: [500, 1000] },
  craps: { theme: 'green', hero: dice([6, 1]), chips: [25000, 5000] },
  sicbo: { theme: 'blue', hero: dice([4, 4, 4], '#ffffff'), chips: [1000] },
  bigsix: { theme: 'gold', hero: wheel('big6'), chips: [500] },
  'slots-0': { theme: 'red', hero: reels(['🐉', '🐉', '🐉'], '#e0a415') },
  'slots-1': { theme: 'blue', hero: reels(['7️⃣', '7️⃣', '7️⃣'], '#d9d9e8') },
  'slots-2': { theme: 'gold', hero: reels(['👑', '🏺', '👑'], '#e0a415') },
  'slots-3': { theme: 'teal', hero: reels(['🐚', '💎', '🐚'], '#9fe0e8') },
  'vp-jacks': { theme: 'dark', hero: videoPoker(['JH', 'JS', '4C', '9D', '2S'], [true, true, false, false, false]) },
  'vp-deuces': { theme: 'purple', hero: videoPoker(['2H', '2S', 'AD', 'AC', '6H'], [true, true, true, true, false]) },
  'vp-dbonus': { theme: 'dark', hero: videoPoker(['AH', 'AS', 'AD', 'AC', '7S'], [true, true, true, true, false]) },
  keno: { theme: 'purple', hero: keno },
  'live-blackjack': { theme: 'green', hero: fan(['AH', 'JC', 'TD'], { size: 160 }), chips: [100000, 25000] },
  'live-roulette': { theme: 'red', hero: wheel('eu'), chips: [25000] },
  'live-baccarat': { theme: 'red', hero: fan(['9S', 'KH'], { size: 200 }), chips: [100000] },
  'live-craps': { theme: 'green', hero: dice([5, 2]), chips: [5000, 25000] },
  'holdem-5': { theme: 'blue', hero: both(chipTower, fan(['AS', 'AH'], { y: 260, size: 170 })) },
  'holdem-10': { theme: 'blue', hero: both(chipTower, fan(['KD', 'KC'], { y: 260, size: 170 })) },
  'holdem-25': { theme: 'purple', hero: both(chipTower, fan(['AD', 'KD'], { y: 260, size: 170 })) },
};

function background(g: G, t: Theme, seed: number) {
  const [inner, outer, acc] = THEMES[t];
  const bg = g.createRadialGradient(TW / 2, 300, 30, TW / 2, 380, 640); bg.addColorStop(0, inner); bg.addColorStop(1, outer);
  g.fillStyle = bg; g.fillRect(0, 0, TW, TH);
  // spotlight rays
  g.save(); g.translate(TW / 2, 300); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 14; i++) { g.rotate((Math.PI * 2) / 14); g.beginPath(); g.moveTo(0, 0); g.lineTo(-40, -700); g.lineTo(40, -700); g.closePath(); g.fillStyle = 'rgba(255,255,255,.035)'; g.fill(); }
  g.restore();
  // bokeh sparkles
  let r = seed; const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  g.save(); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 26; i++) { const x = rnd() * TW, y = rnd() * TH * 0.75, s = 3 + rnd() * 16; const sg = g.createRadialGradient(x, y, 0, x, y, s); sg.addColorStop(0, acc); sg.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = 0.15 + rnd() * 0.35; g.fillStyle = sg; g.fillRect(x - s, y - s, s * 2, s * 2); }
  g.restore();
}
function logo(g: G, name: string) {
  // bottom shade for legibility
  const sh = g.createLinearGradient(0, TH * 0.55, 0, TH); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.85)');
  g.fillStyle = sh; g.fillRect(0, TH * 0.55, TW, TH * 0.45);
  const words = name.toUpperCase().split(' '); const lines: string[] = [];
  g.font = '700 64px "Cinzel", Georgia, serif';
  for (const w of words) { const last = lines[lines.length - 1]; if (last && g.measureText(`${last} ${w}`).width < TW - 60) lines[lines.length - 1] = `${last} ${w}`; else lines.push(w); }
  let size = 64; while (lines.some((l) => { g.font = `700 ${size}px "Cinzel", Georgia, serif`; return g.measureText(l).width > TW - 50; }) && size > 34) size -= 2;
  g.font = `700 ${size}px "Cinzel", Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const lh = size * 1.05, base = TH - 100 - (lines.length - 1) * lh;
  lines.forEach((l, i) => {
    const y = base + i * lh;
    const gg = g.createLinearGradient(0, y - size, 0, y); gg.addColorStop(0, '#fff6cf'); gg.addColorStop(0.45, '#f0c75a'); gg.addColorStop(1, '#a8701c');
    g.lineJoin = 'round'; g.lineWidth = 10; g.strokeStyle = '#1a0e02'; g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 18; g.strokeText(l, TW / 2, y); g.shadowBlur = 0;
    g.fillStyle = gg; g.fillText(l, TW / 2, y);
  });
}

const cache = new Map<string, string>();
/** Tile art as an image URL (rendered once per game, then cached). */
export function tileArt(id: string, name: string): string {
  const hit = cache.get(id); if (hit) return hit;
  const spec = SPECS[id] ?? { theme: 'dark' as Theme, hero: fan(['AS']) };
  const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
  const g = cv.getContext('2d')!;
  background(g, spec.theme, [...id].reduce((a, ch) => a + ch.charCodeAt(0), 7));
  spec.hero(g);
  (spec.chips ?? []).forEach((v, i) => chip(g, v, i % 2 ? 470 : 130, 560 - i * 10, 70));
  const vg = g.createRadialGradient(TW / 2, TH / 2, TH * 0.35, TW / 2, TH / 2, TH * 0.75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)');
  g.fillStyle = vg; g.fillRect(0, 0, TW, TH);
  logo(g, name);
  const url = cv.toDataURL('image/jpeg', 0.86); cache.set(id, url); return url;
}
