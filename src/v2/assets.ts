import * as THREE from 'three';

const loader = new THREE.TextureLoader();
const cache = new Map<string, THREE.Texture>();
export function tex(path: string, srgb = false, repeat = 1): THREE.Texture {
  const key = `${path}|${repeat}`;
  if (cache.has(key)) return cache.get(key)!;
  const t = loader.load(path);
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
export const M = {
  get cherry() { return (this._cherry ??= pbr('lacquered_cherry_wood', 2, { clearcoat: 0.9, clearcoatRoughness: 0.12, metalness: 0 })); },
  get walnut() { return (this._walnut ??= pbr('black_walnut_veneer_01', 1.5, { clearcoat: 0.6, clearcoatRoughness: 0.2, metalness: 0 })); },
  get leather() { return (this._leather ??= pbr('brown_leather', 4, { color: new THREE.Color('#3a2418'), sheen: 0.4, sheenColor: new THREE.Color('#5a3a28'), metalness: 0 })); },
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
export function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const; }
export function canvasTex(c: HTMLCanvasElement) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }
