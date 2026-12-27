import * as THREE from 'three';
import { halfRoundTable, TABLE_H } from '../../assets/models';
import { paintFelt, PaintSpot } from '../../assets/textures';
import { Shell } from '../shell';

export const R = 1.25;
export const hrPx = (x: number, z: number): [number, number] => [((x + R) / (2 * R)) * 2048, (z / R) * 1024];
export const HR_SCALE = 2048 / (2 * R);

/** Build a half-round card table with dealer, tray, shoe, stools, sign and lighting. */
export function buildHalfRound(sh: Shell, o: { color: string; title: string; sub?: string; sign: string; signSub: string; extra?: PaintSpot[]; draw?: (ctx: CanvasRenderingContext2D) => void; shoe?: boolean; decoSeats?: boolean }) {
  const paint: PaintSpot[] = sh.spots.filter((s) => s.label || s.fill).map((s) => ({ ...s, shape: s.shape ?? 'rect' }));
  if (o.extra) paint.push(...o.extra);
  const tex = paintFelt({
    W: 2048, H: 1024, color: o.color, toPx: hrPx, scale: HR_SCALE, spots: paint,
    draw: (ctx) => {
      ctx.fillStyle = '#ecd394'; ctx.textAlign = 'center';
      ctx.font = '700 62px Cinzel, Georgia'; ctx.fillText(o.title, 1024, 290);
      if (o.sub) { ctx.font = 'italic 600 38px "EB Garamond", Georgia'; ctx.fillText(o.sub, 1024, 345); }
      if (o.decoSeats !== false) {
        ctx.strokeStyle = '#ecd394'; ctx.lineWidth = 4;
        for (let i = 0; i < 7; i++) {
          if (i === 3) continue;
          const a = Math.PI * (0.22 + (i / 6) * 0.56);
          const [px, py] = hrPx(Math.cos(a) * 1.0, Math.sin(a) * 1.0);
          ctx.beginPath(); ctx.arc(px, py, 50, 0, Math.PI * 2); ctx.stroke();
          const [qx, qy] = hrPx(Math.cos(a) * 0.86, Math.sin(a) * 0.86);
          ctx.beginPath(); ctx.arc(qx, qy, 34, 0, Math.PI * 2); ctx.stroke();
        }
      }
      o.draw?.(ctx);
    },
  });
  sh.group.add(halfRoundTable(tex, R));
  sh.top = TABLE_H;
  sh.addDealer();
  sh.addTray();
  if (o.shoe !== false) sh.addShoe();
  sh.addStoolsArc(7, 1.75, 3);
  sh.addSign(o.sign, o.signSub, new THREE.Vector3(0.75, 2.3, -0.3));
  sh.addLight();
  sh.buildSpots();
}
export const hrSeat = () => ({ pos: new THREE.Vector3(0, TABLE_H + 1.12, 1.34), look: new THREE.Vector3(0, TABLE_H, 0.6) });
export const card = (x: number, z: number) => new THREE.Vector3(x, TABLE_H, z);
