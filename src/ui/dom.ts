export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = '', parent?: HTMLElement) { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; parent?.appendChild(e); return e; }
export function panel(parent: HTMLElement, cls = '', html = '') { const p = el('div', `panel ${cls}`, html, parent); el('i', 'rv', '', p); return p; }

export function toast2(msg: string, ms = 2600) {
  const t = el('div', 'toast2', msg, document.body);
  setTimeout(() => (t.style.opacity = '0'), ms); setTimeout(() => t.remove(), ms + 500);
}
