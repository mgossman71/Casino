import * as THREE from 'three';
import { ovalTable } from '../../assets/models';
import { paintFelt, PaintSpot } from '../../assets/textures';
import { Shell } from '../shell';

/** Build an oval/tub table. Player sits at +z side, dealer at -z side. */
export function buildOval(sh: Shell, o: { L: number; W: number; color: string; tub?: boolean; extra?: PaintSpot[]; draw?: (ctx: CanvasRenderingContext2D, px: (x: number, z: number) => [number, number], scale: number) => void; under?: (ctx: CanvasRenderingContext2D, px: (x: number, z: number) => [number, number], scale: number) => void; sign: string; signSub: string; dealer?: boolean; stools?: number[]; light?: boolean }) {
  const CW = 2048, CH = Math.round((2048 * o.W) / o.L);
  const px = (x: number, z: number): [number, number] => [(x / o.L + 0.5) * CW, (0.5 + z / o.W) * CH];
  const scale = CW / o.L;
  const paint: PaintSpot[] = sh.spots.filter((s) => s.label || s.fill).map((s) => ({ ...s, shape: s.shape ?? 'rect' }));
  if (o.extra) paint.push(...o.extra);
  const tex = paintFelt({ W: CW, H: CH, color: o.color, toPx: px, scale, spots: paint, draw: o.draw ? (c) => o.draw!(c, px, scale) : undefined, under: o.under ? (c) => o.under!(c, px, scale) : undefined });
  const { group, h } = ovalTable(tex, o.L, o.W, o.tub);
  sh.group.add(group); sh.top = h;
  sh.trayPos.set(0, h, -o.W / 2 + 0.12); sh.shoePos.set(0.5, h, -o.W / 2 + 0.2); sh.discardPos.set(-0.5, h, -o.W / 2 + 0.2);
  if (o.dealer !== false) sh.addDealer(new THREE.Vector3(0, 0, -o.W / 2 - 0.38));
  sh.addStoolsLine(o.stools ?? [-o.L * 0.3, o.L * 0.3], o.W / 2 + 0.6, 1);
  sh.addSign(o.sign, o.signSub, new THREE.Vector3(o.L / 2 - 0.2, 2.4, -o.W / 2 - 0.3), 1.0);
  if (o.light !== false) { sh.addLight(-o.L / 4, 0, 6); sh.addLight(o.L / 4, 0, 6, false); }
  sh.buildSpots();
  return { px, scale };
}
export const ovalSeat = (W: number, top: number, dist = 0.5, height = 1.25) => ({ pos: new THREE.Vector3(0, top + height, W / 2 + dist * 0.6), look: new THREE.Vector3(0, top, 0.05) });
