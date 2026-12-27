/** Plain 2D canvas helpers (no three.js), shared by the desktop and mobile apps. */
const isPhone = () => { const f = localStorage.getItem('gf.mobile'); if (f) return f === '1'; return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); };
let canvasLimit = isPhone() ? 2048 : Infinity;
export const getCanvasLimit = () => canvasLimit;
export const setCanvasLimit = (n: number) => { canvasLimit = n; };
export function canvas(w: number, h: number) {
  // drawing code keeps using its own coordinates; the canvas is just smaller when over the limit
  const k = Math.min(1, canvasLimit / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d')!; if (k < 1) g.scale(k, k);
  return [c, g] as const;
}
/** Fonts used on printed felt and cards must be loaded before drawing to canvas. */
let fontsReady: Promise<void> | null = null;
export function loadFonts() {
  return (fontsReady ??= (async () => {
    const faces = [new FontFace('Cinzel', 'url(/fonts/Cinzel.ttf)', { weight: '400 900' }), new FontFace('EB Garamond', 'url(/fonts/EBGaramond.ttf)', { weight: '400 800' })];
    for (const f of faces) { try { document.fonts.add(await f.load()); } catch { /* fall back */ } }
  })());
}
