/** Phones and tablets: far less graphics memory than a computer (iOS kills pages that use too much). */
export function isMobileDevice() {
  const f = localStorage.getItem('gf.mobile'); if (f === '1') return true; if (f === '0') return false; // user choice / test override
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod|Android/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) || (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900);
}
