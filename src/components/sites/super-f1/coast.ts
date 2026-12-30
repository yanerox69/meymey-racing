// Costa de La Guaira como se ve desde el satélite: roca en los espigones, sombrillas en fila, churuatas y vendedores.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { contains, sandHeight, shoreOf } from "./beach";
import { canvasTexture, heightAt, instances, lambert, randomFrom, ringOf, weathered, type Item } from "./landscape";
import { CANDILEJAS } from "./places";
import { HALF, lapOf, TRACKS } from "./tracks";
import type { TrackData } from "./track";

/** Sitio en la arena; `turn` mira al mar. */
export type SandSpot = { x: number; y: number; z: number; turn: number };
const [ROW, GAP] = [11.5, 4.6]; // m de la fila de sombrillas al agua, y entre sombrillas
const [STALL_ROW, STALL_GAP, HUT_ROW] = [19, 45, 27]; // m
const CLEAR = 7; // m libres donde esperan Lucy y sus maletas

const beaches = (data: TrackData) => data.superficies.filter((a) => a.tipo === "playa").map(({ borde }) => ({ ring: ringOf(borde), shore: shoreOf(data, borde) }));

/** Puntos cada `gap` metros a `inland` metros del agua, siguiendo la orilla y sin salir de la arena. */
export function alongShore(data: TrackData, inland: number, gap: number): SandSpot[] {
  return beaches(data).flatMap(({ ring, shore }) => {
    const spots: SandSpot[] = [];
    let left = gap / 2;
    for (let i = 0; i < shore.length; i += 4) {
      const [ax, ay, bx, by] = shore.slice(i, i + 4);
      const length = Math.hypot(bx - ax, by - ay);
      if (!length) continue;
      const [east, north] = [(bx - ax) / length, (by - ay) / length];
      for (; left <= length; left += gap) {
        const [x, y] = [ax + east * left - north * inland, ay + north * left + east * inland];
        const z = Math.max(sandHeight(shore, x, y), heightAt(data, x, y));
        // En las curvas cerradas la fila se junta: se descarta lo que quedaría encima o demasiado cerca del agua.
        const crowded = spots.some((s) => Math.hypot(s.x - x, s.y - y) < gap * 0.8) || Math.hypot(x - CANDILEJAS[0], y - CANDILEJAS[1]) < CLEAR;
        if (z > 0.9 && z < 5 && !crowded && contains(ring, new THREE.Vector2(x, y))) spots.push({ x, y, z, turn: Math.atan2(-east, north) });
      }
      left -= length;
    }
    return spots;
  });
}

export const umbrellaRow = (data: TrackData) => alongShore(data, ROW, GAP);
/** Puestos de venta; cada uno tiene a su vendedor detrás. */
export const vendorsOf = (data: TrackData) => alongShore(data, STALL_ROW, STALL_GAP);

const STALLS: [title: string, background: string, colour: string][] = [
  ["EMPANADAS", "#c4391d", "#ffe9a8"], ["COLD COCONUTS", "#1f7a4a", "#ffffff"], ["ICE CREAM", "#1c79b5", "#ffffff"], ["FRIED FISH", "#d98a12", "#2b1604"],
];

export function addStalls(scene: THREE.Scene, vendors: SandSpot[]) {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const near = { far: 420, chunk: 200 };
  const items = vendors.map(({ x, y, z, turn }): Item => ({ at: { x, y: z, z: -y }, turn }));
  const frame = mergeGeometries([box(0.9, 0.06, 2.5, 0, 0.95, 0), ...[-0.4, 0.4].flatMap((x) => [-1.2, 1.2].map((z) => box(0.06, 2.35, 0.06, x, 1.17, z))), box(0.5, 0.45, 0.7, -1.25, 0.23, 0.9)]);
  const roof = mergeGeometries([new THREE.BoxGeometry(1.9, 0.05, 2.9).rotateZ(-0.14).translate(0.1, 2.42, 0), box(0.05, 0.26, 2.9, 1.04, 2.2, 0)]);
  instances(scene, frame, weathered(lambert(0x8a5a34), 0.5), items, near);
  STALLS.forEach(([title, background, colour], n) => {
    const mine = items.filter((_, i) => i % STALLS.length === n);
    const sign = canvasTexture(512, 192, (g) => {
      g.fillStyle = background; g.fillRect(0, 0, 512, 192);
      g.strokeStyle = colour; g.lineWidth = 8; g.strokeRect(10, 10, 492, 172);
      g.fillStyle = colour; g.font = "800 62px Arial"; g.textAlign = "center"; g.fillText(title, 256, 118, 460);
    });
    instances(scene, new THREE.PlaneGeometry(2.5, 0.9).rotateY(Math.PI / 2).translate(0.47, 0.48, 0), new THREE.MeshLambertMaterial({ map: sign }), mine, { ...near, shadow: false });
    instances(scene, roof, lambert(background, THREE.DoubleSide), mine, near);
  });
  // Mercancía sobre el mostrador: cocos, frutas y bandejas.
  const goods = mergeGeometries(Array.from({ length: 14 }, (_, k) => new THREE.SphereGeometry(0.095, 10, 8).translate(-0.24 + (k % 3) * 0.2, 1.07 + (k > 10 ? 0.14 : 0), -1.05 + Math.floor(k / 3) * 0.24)));
  instances(scene, goods, lambert(0xffffff), items.map((item, i) => ({ ...item, colour: [0xd8a04c, 0x5f8a3a, 0xf0e6d8, 0xb9764a][i % STALLS.length] })), near);
}

/** Churuatas: techo redondo de palma sobre postes, detrás de la arena de Candilejas. */
export function addHuts(scene: THREE.Scene, data: TrackData) {
  const random = randomFrom(131);
  const thatch = canvasTexture(512, 256, (g) => {
    g.fillStyle = "#a58a55"; g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = ["rgba(74,54,26,.35)", "rgba(222,196,136,.35)", "rgba(120,94,50,.35)"][i % 3];
      g.fillRect(random() * 512, random() * 256, 1.5, 12 + random() * 26);
    }
  }, true);
  const decks = TRACKS.flatMap(lapOf);
  const huts = alongShore(data, HUT_ROW, 8.5).filter((s) => Math.hypot(s.x - CANDILEJAS[0], s.y - CANDILEJAS[1]) < 330 && !decks.some((p) => Math.hypot(s.x - p.x, s.y - p.y) < HALF + 4)); // el techo asomaría por la pista
  const items = huts.map(({ x, y, z, turn }): Item => ({ at: { x, y: z, z: -y }, turn }));
  const near = { far: 700, chunk: 250 };
  instances(scene, mergeGeometries([new THREE.ConeGeometry(2.9, 1.7, 22, 1, true).translate(0, 3.1, 0), new THREE.ConeGeometry(1, 0.8, 16, 1, true).translate(0, 3.75, 0)]), new THREE.MeshLambertMaterial({ map: thatch, side: THREE.DoubleSide }), items, near);
  const legs = Array.from({ length: 5 }, (_, k) => new THREE.CylinderGeometry(0.07, 0.08, 2.5, 7).translate(Math.cos((k * 2 * Math.PI) / 5) * 2.2, 1.25, Math.sin((k * 2 * Math.PI) / 5) * 2.2));
  instances(scene, mergeGeometries([...legs, new THREE.CylinderGeometry(0.65, 0.65, 0.06, 16).translate(0, 0.78, 0), new THREE.CylinderGeometry(0.06, 0.06, 0.78, 8).translate(0, 0.39, 0)]), lambert(0x6d4c2c), items, near);
}

const ROCK_GAP = 2.4; // m
/** Escollera: bloques de piedra en toda la costa que no es playa. */
export function addRocks(scene: THREE.Scene, data: TrackData) {
  const random = randomFrom(97);
  const rings = beaches(data).map(({ ring }) => ({ ring, box: new THREE.Box2().setFromPoints(ring).expandByScalar(4) }));
  const rocks: Item[] = [];
  const p = new THREE.Vector2();
  for (let i = 2; i < data.costa.length; i += 2) {
    const [ax, ay, bx, by] = data.costa.slice(i - 2, i + 2);
    const length = Math.hypot(bx - ax, by - ay);
    const [east, north] = [(bx - ax) / (length || 1), (by - ay) / (length || 1)];
    for (let t = random() * ROCK_GAP; t < length; t += ROCK_GAP) {
      const out = (random() - 0.35) * 4.5;
      p.set(ax + east * t + north * out, ay + north * t - east * out);
      // La orilla de una playa queda a pocos metros de su contorno: se mira también tierra adentro.
      const sandy = rings.some(({ ring, box }) => box.containsPoint(p) && [0, 5, 10].some((inland) => contains(ring, new THREE.Vector2(p.x - north * inland, p.y + east * inland))));
      if (sandy) continue;
      const size = 0.7 + random() ** 2 * 1.5;
      rocks.push({ at: { x: p.x, y: -0.35 + Math.max(0, -out) * 0.28 + random() * 0.4, z: -p.y }, scale: [size * (0.8 + random() * 0.6), size * 0.75, size], turn: random() * 6, colour: [0x6a665f, 0x7c766b, 0x59564f, 0x8a8375][Math.floor(random() * 4)] });
    }
  }
  const stone = new THREE.DodecahedronGeometry(1);
  const points = stone.getAttribute("position");
  for (let i = 0; i < points.count; i++) { // cada esquina se mueve igual en todas sus caras
    const n = Math.sin(points.getX(i) * 12.9 + points.getY(i) * 78.2 + points.getZ(i) * 37.7) * 0.16;
    points.setXYZ(i, points.getX(i) * (1 + n), points.getY(i) * (1 - n), points.getZ(i) * (1 + n * 0.6));
  }
  stone.computeVertexNormals();
  instances(scene, stone, weathered(new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), 0.8), rocks, { far: 650, chunk: 220 });
}
