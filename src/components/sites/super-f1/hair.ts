// Pelo de persona: mechones peinados sobre la cabeza, gruesos en la raíz y finos en la punta.
import * as THREE from "three";
import type { carve } from "./sculpt";
import { tint, type Vec } from "./toonParts";

const [ALONG, AROUND] = [9, 7];
export const SHEEN = 0.46; // el pelo peinado brilla

/** Mechón que pasa por esos puntos. `keep`: cuánto grosor conserva en la punta (0 acaba en pico). */
export function lock(points: Vec[], thick: number, colour: number, keep = 0) {
  const steps = Math.max(ALONG, points.length * 4);
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const tube = new THREE.TubeGeometry(curve, steps, thick, AROUND);
  const position = tube.getAttribute("position");
  for (let ring = 0; ring <= steps; ring++) {
    const t = ring / steps;
    const middle = curve.getPointAt(t);
    const width = Math.sin(Math.min(1, t * 3.5 + 0.18) * Math.PI / 2) * (keep * Math.sqrt(Math.max(0, 1 - t ** 14)) + (1 - keep) * Math.sqrt(Math.max(0, 1 - t ** 3))); // siempre cerrado en la punta
    for (let k = 0; k <= AROUND; k++) {
      const i = ring * (AROUND + 1) + k;
      position.setXYZ(i, middle.x + (position.getX(i) - middle.x) * width, middle.y + (position.getY(i) - middle.y) * width, middle.z + (position.getZ(i) - middle.z) * width);
    }
  }
  tube.computeVertexNormals();
  return tint(tube, colour);
}
/** Melena con raya en medio: los mechones bajan por los lados y se recogen en la nuca. */
export function parted([rx, ry, rz]: Vec, [cx, cy, cz]: Vec, thick: number, colours: number[]) {
  const EACH = 10;
  const spot = (angle: number, side: number, lift: number): Vec => [cx + rx * Math.cos(angle) * lift, cy + ry * Math.sin(angle) * Math.cos(side) * lift, cz + rz * Math.sin(angle) * Math.sin(side) * lift];
  return [1, -1].flatMap((way) => Array.from({ length: EACH }, (_, n) => {
    const t = n / (EACH - 1);
    const [root, lift] = [0.98 + t * 1.25, 1.02 + (n % 2) * 0.018];
    const hair = lock([
      spot(root, way * 0.02, lift * 0.99), spot(root + 0.02 + t * 0.12, way * (0.5 - t * 0.12), lift * 1.035), spot(root + 0.16 + t * 0.2, way * (1.08 - t * 0.4), lift * 1.03), spot(root + 0.55 + t * 0.2, way * (1.5 - t * 0.8), lift * 1.02), spot(2.6 + t * 0.35, way * (1.2 - t * 0.85), lift), spot(3.2, way * (0.5 - t * 0.35), lift * 0.98),
    ], thick * (1 - t * 0.15), colours[(n * 3 + (way > 0 ? 0 : 1)) % colours.length], 0.4);
    (hair.getAttribute("fluff") as THREE.BufferAttribute).array.fill(SHEEN);
    return hair;
  }));
}
/** Tupé: un volumen de pelo y, medio hundidos en él, mechones finos peinados hacia atrás y a un lado. */
export function quiff(mass: ReturnType<typeof carve>, colours: number[]) {
  const [LOCKS, SPREAD, ASIDE] = [30, 1.12, 0.55];
  const locks = Array.from({ length: LOCKS }, (_, n) => {
    const uneven = Math.sin(n * 12.9898); // cada mechón, un poco distinto
    const side = -SPREAD + ((n + 0.5) / LOCKS) * SPREAD * 2;
    const [from, to] = [0.62 + 0.5 * side * side + uneven * 0.1, 3 + uneven * 0.35];
    const points = Array.from({ length: 7 }, (_, k): Vec => {
      const t = k / 6;
      const angle = from + (to - from) * t;
      const lean = side + ASIDE * (1 - (1 - t) ** 2) - ASIDE * 0.4;
      return mass.reach([Math.cos(angle), Math.sin(angle) * Math.cos(lean), Math.sin(angle) * Math.sin(lean)]);
    });
    return lock(points, 0.021 + uneven * 0.006, colours[n % colours.length], 0.3);
  });
  for (const hair of locks) (hair.getAttribute("fluff") as THREE.BufferAttribute).array.fill(SHEEN);
  return [mass.skin([], 40), ...locks];
}