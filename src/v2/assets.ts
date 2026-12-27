import * as THREE from 'three';

const loader = new THREE.TextureLoader();
const cache = new Map<string, THREE.Texture>();

/**
 * Texture size limits. Phones have little graphics memory, and far-away views (the floor map)
 * don't need close-up detail: textures and drawn canvases larger than the limit are scaled down.
 */
const isPhone = () => { const f = localStorage.getItem('gf.mobile'); if (f) return f === '1'; return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); };
let texLimit = isPhone() ? 1024 : Infinity;
let canvasLimit = isPhone() ? 1536 : Infinity;
/** Build something with smaller textures (e.g. the overhead floor map). */
export const phoneTextures = isPhone;
export function withTextureLimit<T>(limit: number, fn: () => T): T {
  const a = texLimit, b = canvasLimit;
  texLimit = Math.min(a, limit); canvasLimit = Math.min(b, limit);
  try { return fn(); } finally { texLimit = a; canvasLimit = b; }
}
function shrink(t: THREE.Texture, limit: number) {
  const img = t.image as HTMLImageElement | undefined;
  if (!img || !img.width || Math.max(img.width, img.height) <= limit) return;
  const k = limit / Math.max(img.width, img.height);
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  t.image = c; t.needsUpdate = true;
}
export function tex(path: string, srgb = false, repeat = 1): THREE.Texture {
  const limit = texLimit;
  const key = `${path}|${repeat}|${limit}`;
  if (cache.has(key)) return cache.get(key)!;
  const t = loader.load(path, limit < Infinity ? (tt) => shrink(tt, limit) : undefined);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 16;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, t); return t;
}
/** Poly Haven PBR set: Diffuse (sRGB), nor_gl, arm (AO/rough/metal). */
export function pbr(name: string, repeat = 1, opts: THREE.MeshPhysicalMaterialParameters = {}) {
  const base = `/textures/${name}`;
  const arm = tex(`${base}_arm.jpg`, false, repeat);
  return new THREE.MeshPhysicalMaterial({
    map: tex(`${base}_Diffuse.jpg`, true, repeat), normalMap: tex(`${base}_nor_gl.jpg`, false, repeat),
    aoMap: arm, roughnessMap: arm, metalnessMap: arm, metalness: 1, roughness: 1, ...opts,
  });
}

/** Lazily created shared materials. */
const sizedCache = new Map<string, THREE.MeshPhysicalMaterial>();
/** Textured shared materials are cached per texture-size limit, so close-up and overhead views each get the right size. */
function sized(name: string, make: () => THREE.MeshPhysicalMaterial) { const k = `${name}|${texLimit}`; let m = sizedCache.get(k); if (!m) sizedCache.set(k, (m = make())); return m; }
export const M = {
  get cherry() { return sized('cherry', () => pbr('lacquered_cherry_wood', 2, { clearcoat: 0.9, clearcoatRoughness: 0.12, metalness: 0 })); },
  get walnut() { return sized('walnut', () => pbr('black_walnut_veneer_01', 1.5, { clearcoat: 0.6, clearcoatRoughness: 0.2, metalness: 0 })); },
  get leather() { return sized('leather', () => pbr('brown_leather', 4, { color: new THREE.Color('#3a2418'), sheen: 0.4, sheenColor: new THREE.Color('#5a3a28'), metalness: 0 })); },
  get brass() { return (this._brass ??= new THREE.MeshPhysicalMaterial({ color: '#d6ac5a', metalness: 1, roughness: 0.22, clearcoat: 0.3 })); },
  get chrome() { return (this._chrome ??= new THREE.MeshPhysicalMaterial({ color: '#e8e8ec', metalness: 1, roughness: 0.08 })); },
  get acrylic() { return (this._acrylic ??= new THREE.MeshPhysicalMaterial({ color: '#2a0e10', roughness: 0.06, transmission: 0.55, thickness: 0.01, ior: 1.49, clearcoat: 1 })); },
  _cherry: undefined as THREE.MeshPhysicalMaterial | undefined, _walnut: undefined as THREE.MeshPhysicalMaterial | undefined, _leather: undefined as THREE.MeshPhysicalMaterial | undefined,
  _brass: undefined as THREE.MeshPhysicalMaterial | undefined, _chrome: undefined as THREE.MeshPhysicalMaterial | undefined, _acrylic: undefined as THREE.MeshPhysicalMaterial | undefined,
};

/** Felt: printed layout as color, real velvet fiber normal + roughness tiled finely. */
export function feltMaterial(layout: THREE.Texture) {
  const nor = tex('/textures/velour_velvet_nor_gl.jpg', false, 90);
  const arm = tex('/textures/velour_velvet_arm.jpg', false, 48);
  return new THREE.MeshPhysicalMaterial({ map: layout, normalMap: nor, normalScale: new THREE.Vector2(0.22, 0.22), roughness: 0.95, metalness: 0, sheen: 0.6, sheenRoughness: 0.55, sheenColor: new THREE.Color('#3f8f5c') });
}

let fontsReady: Promise<void> | null = null;
/** Fonts used on printed felt and cards must be loaded before drawing to canvas. */
export function loadFonts() {
  return (fontsReady ??= (async () => {
    const faces = [new FontFace('Cinzel', 'url(/fonts/Cinzel.ttf)', { weight: '400 900' }), new FontFace('EB Garamond', 'url(/fonts/EBGaramond.ttf)', { weight: '400 800' })];
    for (const f of faces) { try { document.fonts.add(await f.load()); } catch { /* fall back */ } }
  })());
}
export function canvas(w: number, h: number) {
  // drawing code keeps using its own coordinates; the canvas is just smaller when over the limit
  const k = Math.min(1, canvasLimit / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d')!; if (k < 1) g.scale(k, k);
  return [c, g] as const;
}
export function canvasTex(c: HTMLCanvasElement) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }
