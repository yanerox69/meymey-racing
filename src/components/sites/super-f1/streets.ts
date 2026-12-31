// Calles y avenidas: asfalto, aceras, rayas, pasos de peatones y señales de tránsito.
import * as THREE from "three";
import { canvasTexture, heightAt, instances, lambert, weathered, type Item } from "./landscape";
import type { TrackData } from "./track";

type Point = [x: number, y: number];
type Spot = { x: number; y: number; east: number; north: number };
export type SignKind = "stop" | "40" | "80" | "crossing" | "noParking" | "bendLeft" | "bendRight";
export type Sign = Spot & { kind: SignKind; /** Alto de la vía; sin dato, va sobre el terreno. */ z?: number };

const [STEP, CELL] = [4, 40]; // m entre muestras de calle, y lado de la cuadrícula para buscar cruces
const [ROAD, PAVEMENT, PAINT] = [0.3, 0.34, 0.33]; // m sobre el terreno
const WALK = 1.9; // m de acera
const DASH = 3; // una raya cada tantas muestras
const [CHUNK, PAINT_FAR] = [300, 420]; // m
const [SETBACK, LONG_STREET] = [5, 130]; // m del cruce a la raya de parada, y largo desde el que hay límite de velocidad

/** Puntos cada `STEP` metros con su rumbo. */
export function sample(points: Point[]): Spot[] {
  return points.slice(1).flatMap(([bx, by], i) => {
    const [ax, ay] = points[i];
    const length = Math.hypot(bx - ax, by - ay);
    if (length < 1) return [];
    const [east, north] = [(bx - ax) / length, (by - ay) / length];
    const parts = Math.ceil(length / STEP);
    return Array.from({ length: parts + (i === points.length - 2 ? 1 : 0) }, (_, k) => ({ x: ax + ((bx - ax) * k) / parts, y: ay + ((by - ay) * k) / parts, east, north }));
  });
}

/** ¿Pisa ese punto otra calle? Ahí no van ni acera ni rayas. */
export function crossings(data: Pick<TrackData, "vias" | "tramos">) {
  const cells = new Map<string, { x: number; y: number; via: number; half: number }[]>();
  const add = (via: number, half: number, x: number, y: number) => {
    const key = `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
    const cell = cells.get(key);
    if (cell) cell.push({ x, y, via, half });
    else cells.set(key, [{ x, y, via, half }]);
  };
  data.vias.forEach(({ puntos, ancho }, via) => { for (const { x, y } of sample(puntos)) add(via, ancho / 2, x, y); });
  data.tramos.forEach((leg, n) => leg.x.forEach((x, i) => add(-1 - n, (leg.carriles[i] * 3.5) / 2 + 2, x, leg.y[i])));
  return (via: number, x: number, y: number, margin = 0) => {
    const [cx, cy] = [Math.floor(x / CELL), Math.floor(y / CELL)];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      for (const c of cells.get(`${cx + a},${cy + b}`) ?? []) if (c.via !== via && Math.hypot(c.x - x, c.y - y) < Math.hypot(c.half, STEP / 2) + margin) return true;
    }
    return false;
  };
}

/** Señales de las calles: parada en cada cruce, velocidad en las largas y paso de peatones o no aparcar en el resto. */
export function streetSigns(data: Pick<TrackData, "vias" | "tramos">, crosses = crossings(data)) {
  const signs: Sign[] = [];
  const stops: (Spot & { width: number })[] = [];
  data.vias.forEach(({ puntos, ancho }, via) => {
    const spots = sample(puntos);
    if (spots.length < 6) return;
    const back = (s: Spot): Spot => ({ ...s, east: -s.east, north: -s.north });
    const beside = (s: Spot, kind: SignKind): Sign => ({ ...s, x: s.x + s.north * (ancho / 2 + 0.55), y: s.y - s.east * (ancho / 2 + 0.55), kind });
    const put = (sign: Sign) => { if (!crosses(via, sign.x, sign.y, 0.3)) signs.push(sign); };
    for (const lane of [spots, spots.map(back).reverse()]) {
      const end = lane[lane.length - 1];
      if (crosses(via, end.x, end.y)) {
        // La raya queda en el último punto que aún no toca la otra calle.
        let at = lane.length - 1; // a mano: findLastIndex falta en teléfonos con un navegador anterior a 2022
        while (at >= 0 && crosses(via, lane[at].x, lane[at].y, SETBACK)) at--;
        if (at > 1) { stops.push({ ...lane[at], width: ancho }); put(beside(lane[at], "stop")); }
      }
      if (lane.length * STEP > LONG_STREET) put(beside(lane[Math.floor(lane.length * 0.3)], "40"));
      if (lane.length > 14) put(beside(lane[Math.floor(lane.length * 0.55)], via % 2 ? "noParking" : "crossing"));
    }
  });
  return { signs, stops };
}

/** En la autopista: límite cada 600 m y aviso antes de cada curva cerrada. */
function roadSigns(data: TrackData): Sign[] {
  return data.tramos.flatMap((leg) => {
    const hidden = (i: number) => [...leg.tuneles, ...leg.puentes].some((s) => i >= s.desde - 1 && i <= s.hasta + 1);
    const at = (i: number, kind: SignKind): Sign[] => {
      if (i < 1 || i >= leg.x.length - 1 || hidden(i)) return [];
      const long = Math.hypot(leg.x[i + 1] - leg.x[i - 1], leg.y[i + 1] - leg.y[i - 1]) || 1;
      const [east, north] = [(leg.x[i + 1] - leg.x[i - 1]) / long, (leg.y[i + 1] - leg.y[i - 1]) / long];
      const side = (leg.carriles[i] * 3.5) / 2 + 2.6;
      return [{ x: leg.x[i] + north * side, y: leg.y[i] - east * side, z: leg.z[i] - 0.3, east, north, kind }];
    };
    return [
      ...Array.from({ length: Math.floor(leg.x.length / 60) }, (_, k) => at(k * 60 + 25, leg.ciudad ? "40" : "80")).flat(),
      ...leg.curvas.filter((c) => c.radio < 220).flatMap((c) => at(c.desde - 8, c.lado === "izquierda" ? "bendLeft" : "bendRight")),
    ];
  });
}

const FACE = 256;
const paintSign = (kind: SignKind) => canvasTexture(FACE, FACE, (g) => {
  const text = (words: string, size: number, y: number) => { g.font = `700 ${size}px Arial`; g.textAlign = "center"; g.fillText(words, 128, y); };
  const shape = (corners: number, radius: number, colour: string, turn = 0) => {
    g.fillStyle = colour;
    g.beginPath();
    for (let k = 0; k < corners; k++) g.lineTo(128 + Math.cos(turn + (k * 2 * Math.PI) / corners) * radius, 128 + Math.sin(turn + (k * 2 * Math.PI) / corners) * radius);
    g.fill();
  };
  if (kind === "stop") {
    shape(8, 126, "#fff", Math.PI / 8); shape(8, 114, "#c4161c", Math.PI / 8);
    g.fillStyle = "#fff"; text("STOP", 78, 156);
  } else if (kind === "40" || kind === "80") {
    shape(48, 124, "#c4161c"); shape(48, 96, "#fff");
    g.fillStyle = "#111"; text(kind, 112, 168);
  } else if (kind === "noParking") {
    shape(48, 124, "#c4161c"); shape(48, 98, "#fff");
    g.fillStyle = "#111"; text("P", 140, 178);
    g.strokeStyle = "#c4161c"; g.lineWidth = 22; g.beginPath(); g.moveTo(58, 58); g.lineTo(198, 198); g.stroke();
  } else {
    shape(4, 126, "#111"); shape(4, 114, "#f6c414");
    g.strokeStyle = g.fillStyle = "#111"; g.lineWidth = 18; g.lineCap = "round"; g.lineJoin = "round";
    if (kind === "crossing") {
      g.beginPath(); g.arc(134, 62, 14, 0, 7); g.fill();
      g.lineWidth = 15;
      g.beginPath(); g.moveTo(130, 88); g.lineTo(124, 132); g.lineTo(148, 160); g.lineTo(152, 192); g.moveTo(124, 132); g.lineTo(106, 188); g.moveTo(98, 120); g.lineTo(130, 94); g.lineTo(160, 122); g.stroke();
    } else {
      if (kind === "bendRight") { g.translate(256, 0); g.scale(-1, 1); }
      g.beginPath(); g.moveTo(158, 196); g.lineTo(158, 130); g.lineTo(100, 92); g.stroke();
      g.beginPath(); g.moveTo(72, 74); g.lineTo(122, 76); g.lineTo(94, 116); g.fill();
    }
  }
});

function addSignPosts(scene: THREE.Scene, data: TrackData, signs: Sign[]) {
  const placed = signs.map((s): Item & { kind: SignKind } => ({ kind: s.kind, at: { x: s.x, y: s.z ?? heightAt(data, s.x, s.y), z: -s.y }, turn: Math.atan2(-s.east, s.north) }));
  const near = { far: 320, chunk: 160 };
  instances(scene, new THREE.CylinderGeometry(0.035, 0.035, 2.75, 8).translate(0, 1.37, -0.03), new THREE.MeshStandardMaterial({ color: 0x9aa0a3, metalness: 0.7, roughness: 0.4 }), placed, near);
  for (const [kind, items] of Map.groupBy(placed, (s) => s.kind)) {
    const face = new THREE.PlaneGeometry(0.8, 0.8).translate(0, 2.45, 0.01);
    instances(scene, face, new THREE.MeshStandardMaterial({ map: paintSign(kind), alphaTest: 0.5, roughness: 0.45, side: THREE.DoubleSide }), items, near);
  }
}

/** Mallas por zona: lo que queda lejos no se dibuja. */
function ribbons(data: TrackData, lift: number) {
  const zones = new Map<string, number[]>();
  const corner = (s: Spot, side: number, ahead = 0): [number, number, number] => {
    const [x, y] = [s.x - s.north * side + s.east * ahead, s.y + s.east * side + s.north * ahead];
    return [x, heightAt(data, x, y) + lift, -y];
  };
  return {
    /** Cuadro entre `a` y `b`, de `left` a `right` metros a la izquierda del eje. */
    quad(a: Spot, b: Spot, left: number, right: number, from = 0, to = 0) {
      const key = `${Math.floor(a.x / CHUNK)},${Math.floor(-a.y / CHUNK)}`;
      const zone = zones.get(key) ?? [];
      zones.set(key, zone);
      const [p, q, r, s] = [corner(a, left, from), corner(a, right, from), corner(b, left, to), corner(b, right, to)];
      zone.push(...p, ...q, ...r, ...q, ...s, ...r);
    },
    finish(scene: THREE.Scene, material: THREE.Material, far = Infinity) {
      for (const [key, position] of zones) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
        geometry.computeVertexNormals();
        const mesh = new THREE.Mesh(geometry, material);
        mesh.receiveShadow = true;
        const [x, z] = key.split(",").map((n) => (Number(n) + 0.5) * CHUNK);
        if (far < Infinity) mesh.userData = { far, x, z };
        scene.add(mesh);
      }
    },
  };
}

export function addStreets(scene: THREE.Scene, data: TrackData) {
  const crosses = crossings(data);
  const { signs, stops } = streetSigns(data, crosses);
  const [road, walk, white, yellow] = [ribbons(data, ROAD), ribbons(data, PAVEMENT), ribbons(data, PAINT), ribbons(data, PAINT)];
  data.vias.forEach(({ puntos, ancho }, via) => {
    const spots = sample(puntos);
    const half = ancho / 2;
    for (let i = 1; i < spots.length; i++) {
      const [a, b] = [spots[i - 1], spots[i]];
      road.quad(a, b, half, -half);
      if (crosses(via, a.x, a.y) || crosses(via, b.x, b.y)) continue;
      if (ancho >= 8) { yellow.quad(a, b, 0.2, 0.08); yellow.quad(a, b, -0.08, -0.2); } // avenida: doble raya
      else if (i % DASH) yellow.quad(a, b, 0.07, -0.07);
      for (const side of [1, -1]) {
        white.quad(a, b, side * (half - 0.25) + 0.06, side * (half - 0.25) - 0.06);
        const outer = side * (half + WALK);
        const free = [a, b].every((s) => !crosses(via, s.x - s.north * outer, s.y + s.east * outer));
        if (free) walk.quad(a, b, Math.max(side * half, outer), Math.min(side * half, outer));
      }
    }
  });
  for (const stop of stops) {
    const half = stop.width / 2 - 0.3;
    white.quad(stop, stop, 0, -half, -0.4, 0); // raya de parada en su carril
    for (let side = -half + 0.2; side < half - 0.4; side += 1) white.quad(stop, stop, side + 0.5, side, 1, 3.4); // paso de cebra
  }
  const paint = (colour: number) => new THREE.MeshStandardMaterial({ color: colour, roughness: 0.65, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  road.finish(scene, weathered(new THREE.MeshStandardMaterial({ color: 0x525357, roughness: 0.72, side: THREE.DoubleSide }), 0.3, "asfalto"), 1800);
  walk.finish(scene, weathered(lambert(0xb3ada0, THREE.DoubleSide), 0.7), 900);
  white.finish(scene, paint(0xdedbd0), PAINT_FAR);
  yellow.finish(scene, paint(0xd9a21b), PAINT_FAR);
  addSignPosts(scene, data, [...signs, ...roadSigns(data)]);
}
