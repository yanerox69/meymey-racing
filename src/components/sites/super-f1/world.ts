// Mundo abierto: por dónde se puede pisar, contra qué se choca y cómo se mueven personas y coches. Sin dibujo.
import { BEACH_HEIGHT, sandHeight, shoreOf } from "./beach";
import { circuitOf, openingsOf, returnsOf, STRIP_HALF, type Wall } from "./circuit";
import { heightAt } from "./landscape";
import { EXTRA_WALLS, withPlaces } from "./places";
import { widthOf } from "./sim";
import type { TrackData, TrackLeg } from "./track";
import { HALF, lapOf, type Track } from "./tracks";

export type Surface = "via" | "calle" | "tierra" | "agua";
export type Ground = { z: number; surface: Surface };
type Segment = { ax: number; ay: number; az: number; bx: number; by: number; bz: number; half: number; leg: number; slope: boolean };
type Ring = { points: number[]; box: [number, number, number, number]; z: number; /** Costa cercana, solo en las playas: ahí la arena baja. */ shore?: number[] };
/** Recorrido del tráfico; `z` solo en las avenidas y la autopista, el resto va pegado al terreno. */
export type Path = { x: number[]; y: number[]; z: number[] | null; at: number[]; length: number; width: number; oneWay: boolean };
export type World = {
  data: TrackData;
  segments: Segment[]; segmentGrid: Map<number, number[]>;
  houses: Ring[]; houseGrid: Map<number, number[]>;
  areas: Ring[]; areaGrid: Map<number, number[]>;
  /** Por tramo, entre qué puntos no hay defensa a la izquierda. */ openings: [number, number][][];
  paths: Path[]; joins: Map<string, { path: number; end: 0 | 1 }[]>;
  spots: { path: number; s: number; x: number; y: number }[];
  /** La carrera: una vuelta, con los metros de los dos giros y de la meta. */ circuit: { path: Path; marks: number[]; walls: Wall[] } | null;
  /** Pista puesta sobre el mar, y el mundo sin ella. */ track: Track | null; base: World | null;
};
export type Body = { x: number; y: number; z: number; vz: number; heading: number; speed: number };
export type CarKind = "f1" | "normal" | "policia";
export type Car = Body & { id: number; kind: CarKind; vx: number; vy: number; pitch: number; colour: number };
export type Drive = { gas: number; steer: number; hand: boolean };

const CELL = 40;
export const KERB = 2.4;
export const SLOPE = 3; // los taludes de las avenidas bajan 1 m cada 3
export const SLOPE_REACH = 26;
const GRAVITY = 16;
const STREET_LIFT = 0.3;
const WATER = -0.6;
const cellKey = (x: number, y: number) => (Math.floor(x / CELL) + 2000) * 8192 + Math.floor(y / CELL) + 2000;
const add = (grid: Map<number, number[]>, key: number, value: number) => {
  const list = grid.get(key);
  if (!list) grid.set(key, [value]);
  else if (list[list.length - 1] !== value) list.push(value);
};
function ringOf(points: number[], z: number, shore?: number[]): Ring {
  const xs = points.filter((_, i) => i % 2 === 0);
  const ys = points.filter((_, i) => i % 2 === 1);
  return { points, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], z, shore };
}
function gridOf(rings: Ring[], margin: number) {
  const grid = new Map<number, number[]>();
  rings.forEach(({ box: [x0, y0, x1, y1] }, i) => {
    for (let x = Math.floor((x0 - margin) / CELL); x <= Math.floor((x1 + margin) / CELL); x++) {
      for (let y = Math.floor((y0 - margin) / CELL); y <= Math.floor((y1 + margin) / CELL); y++) add(grid, cellKey(x * CELL, y * CELL), i);
    }
  });
  return grid;
}
function pathOf(x: number[], y: number[], z: number[] | null, width: number, oneWay: boolean): Path {
  const at = [0];
  for (let i = 1; i < x.length; i++) at.push(at[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]));
  return { x, y, z, at, length: at[at.length - 1], width, oneWay };
}
/** Las avenidas van sobre un talud, salvo en puentes y túneles. */
export const hasSlope = (leg: TrackLeg, i: number) => leg.ciudad && ![...leg.tuneles, ...leg.puentes].some((s) => i >= s.desde && i <= s.hasta);
export const joinKey = (x: number, y: number) => `${Math.round(x)},${Math.round(y)}`;

/** Función que añade trozos de vía a `segments` y a su cuadrícula. */
function adderTo(segments: Segment[], segmentGrid: Map<number, number[]>) {
  return (s: Segment) => {
    const n = segments.push(s) - 1;
    const reach = s.half + (s.slope ? KERB + SLOPE_REACH : 0);
    const length = Math.hypot(s.bx - s.ax, s.by - s.ay);
    const parts = Math.ceil(length / 20) || 1;
    for (let k = 0; k <= parts; k++) {
      const [x, y] = [s.ax + ((s.bx - s.ax) * k) / parts, s.ay + ((s.by - s.ay) * k) / parts];
      for (let gx = Math.floor((x - reach) / CELL); gx <= Math.floor((x + reach) / CELL); gx++) {
        for (let gy = Math.floor((y - reach) / CELL); gy <= Math.floor((y + reach) / CELL); gy++) {
          const key = cellKey(gx * CELL, gy * CELL);
          if (!segmentGrid.get(key)?.includes(n)) add(segmentGrid, key, n);
        }
      }
    }
  };
}
export function createWorld(map: TrackData): World {
  const data = withPlaces(map);
  const segments: Segment[] = [];
  const segmentGrid = new Map<number, number[]>();
  const put = adderTo(segments, segmentGrid);
  data.tramos.forEach((leg, n) => {
    for (let i = 1; i < leg.x.length; i++) {
      put({ ax: leg.x[i - 1], ay: leg.y[i - 1], az: leg.z[i - 1], bx: leg.x[i], by: leg.y[i], bz: leg.z[i], half: widthOf(leg.carriles[i]) / 2, leg: n, slope: hasSlope(leg, i) });
    }
  });
  returnsOf(data).forEach((strips, n) => strips.forEach(([a, b]) => put({ ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, half: STRIP_HALF, leg: data.tramos.length + n, slope: false })));
  const flat = (points: [number, number][], width: number, lift: number) => {
    for (let i = 1; i < points.length; i++) put({ ax: points[i - 1][0], ay: points[i - 1][1], az: lift, bx: points[i][0], by: points[i][1], bz: lift, half: width / 2, leg: -1, slope: false });
  };
  for (const via of data.vias) flat(via.puntos, via.ancho, STREET_LIFT);
  for (const strip of data.pistas) flat(strip.puntos, strip.ancho, strip.pista ? 0.7 : 0.45);

  const heights = (p: number[]) => p.flatMap((x, i) => (i % 2 ? [] : [heightAt(data, x, p[i + 1])]));
  const houses = [...data.casas.map((c) => c.planta), ...EXTRA_WALLS].map((planta) => ringOf(planta, Math.min(...heights(planta)) - 3));
  const areas = data.superficies.filter((a) => a.tipo !== "rampa").map((a) => ringOf(a.borde, a.tipo === "playa" ? BEACH_HEIGHT : Math.max(...heights(a.borde)) + 0.25, a.tipo === "playa" ? shoreOf(data, a.borde) : undefined));

  const paths = [
    ...data.tramos.map((l) => pathOf(l.x, l.y, l.z, widthOf(Math.min(...l.carriles)), true)),
    ...data.vias.filter((v) => v.puntos.length > 1).map((v) => pathOf(v.puntos.map((p) => p[0]), v.puntos.map((p) => p[1]), null, v.ancho, false)),
  ];
  const joins = new Map<string, { path: number; end: 0 | 1 }[]>();
  const spots: World["spots"] = [];
  const lap = circuitOf(data);
  const lapPath = lap && pathOf(lap.points.map((p) => p.x), lap.points.map((p) => p.y), lap.points.map((p) => p.z), 8.5, true);
  const world: World = { track: null, base: null, circuit: lap && lapPath && { path: lapPath, walls: lap.walls, marks: lap.marks.map((i) => lapPath.at[i]) }, data, segments, segmentGrid, houses, houseGrid: gridOf(houses, 3), areas, areaGrid: gridOf(areas, 0), openings: data.tramos.map((leg) => openingsOf(data, leg)), paths, joins, spots };
  paths.forEach((path, n) => {
    for (const end of [0, 1] as const) {
      const i = end ? path.x.length - 1 : 0;
      const key = joinKey(path.x[i], path.y[i]);
      joins.set(key, [...(joins.get(key) ?? []), { path: n, end }]);
    }
    for (let s = Math.min(15, path.length / 2); s < path.length; s += 35) {
      const p = along(world, path, s);
      spots.push({ path: n, s, x: p.x, y: p.y });
    }
  });
  return world;
}

const PAST = 200; // puntos de pista después de la meta
let latest: World | null = null;
/** El mismo mundo con esa pista sobre el mar, o sin ninguna. Con los mismos datos devuelve el mismo mundo. */
export function withTrack(given: World, track: Track | null): World {
  const base = given.base ?? given;
  if (!track) return base;
  if (latest?.base === base && latest.track === track) return latest;
  const lap = lapOf(track);
  const points = [...lap, ...lap.slice(0, PAST)];
  const path = pathOf(points.map((p) => p.x), points.map((p) => p.y), points.map((p) => p.z), HALF * 2, true);
  const segments = [...base.segments];
  const segmentGrid = new Map([...base.segmentGrid].map(([key, list]) => [key, [...list]]));
  const put = adderTo(segments, segmentGrid);
  const leg = Math.max(...base.segments.map((s) => s.leg)) + 1;
  lap.forEach((a, i) => {
    const b = lap[(i + 1) % lap.length];
    put({ ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, half: HALF + 0.5, leg, slope: false });
  });
  latest = { ...base, base, track, segments, segmentGrid, paths: [...base.paths, path], circuit: { path, marks: [path.at[lap.length]], walls: [] } };
  return latest;
}

/** Punto a `s` metros del comienzo, con el rumbo del recorrido. */
export function along(world: World, path: Path, s: number) {
  let [low, high] = [0, path.at.length - 1];
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (path.at[mid] <= s) low = mid;
    else high = mid;
  }
  const span = path.at[high] - path.at[low] || 1;
  const t = Math.min(1, Math.max(0, (s - path.at[low]) / span));
  const x = path.x[low] + (path.x[high] - path.x[low]) * t;
  const y = path.y[low] + (path.y[high] - path.y[low]) * t;
  return { x, y, z: path.z ? path.z[low] + (path.z[high] - path.z[low]) * t : streetHeight(world, x, y), heading: Math.atan2(path.y[high] - path.y[low], path.x[high] - path.x[low]) };
}
const inRing = (p: number[], x: number, y: number) => {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if (p[i + 1] > y !== p[j + 1] > y && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) inside = !inside;
  }
  return inside;
};
function nearest(s: Segment, x: number, y: number) {
  const [dx, dy] = [s.bx - s.ax, s.by - s.ay];
  const t = Math.min(1, Math.max(0, ((x - s.ax) * dx + (y - s.ay) * dy) / (dx * dx + dy * dy || 1)));
  return { away: Math.hypot(x - s.ax - dx * t, y - s.ay - dy * t), z: s.az + (s.bz - s.az) * t };
}

/** De cada tramo, solo su trozo más cercano: en cuesta, el de al lado está más alto y haría flotar a quien pisa. */
function nearestOfLegs(world: World, x: number, y: number) {
  const legs: { s: Segment; away: number; z: number }[] = [];
  for (const n of world.segmentGrid.get(cellKey(x, y)) ?? []) {
    const s = world.segments[n];
    if (s.leg < 0) continue;
    const found = nearest(s, x, y);
    if (!legs[s.leg] || found.away < legs[s.leg].away) legs[s.leg] = { s, ...found };
  }
  return legs.filter(Boolean);
}
/** ¿Pasa por aquí la calzada de otro tramo? */
export const crossesLeg = (world: World, x: number, y: number, leg: number) =>
  (world.segmentGrid.get(cellKey(x, y)) ?? []).some((n) => { const s = world.segments[n]; return s.leg >= 0 && s.leg !== leg && nearest(s, x, y).away < s.half + KERB; });

/** Altura de una calle: donde la avenida va sobre un talud, la calle sube por él en vez de quedar enterrada. */
export function streetHeight(world: World, x: number, y: number) {
  const land = heightAt(world.data, x, y);
  let top = land + STREET_LIFT;
  for (const { s, away, z } of nearestOfLegs(world, x, y)) {
    if (!s.slope) continue;
    const bank = away <= s.half + KERB ? z : z + 0.2 - (away - s.half - KERB) / SLOPE;
    if (bank - land < SLOPE_REACH / SLOPE) top = Math.max(top, bank);
  }
  return top;
}

const ABOVE = 1.5; // m sobre la vía: desde aquí se pisa el cerro y no el túnel
/** Suelo bajo un punto para quien está a la altura `z` y puede subir `step`. `null`: hay una pared de tierra. */
export function groundAt(world: World, x: number, y: number, z: number, step: number): Ground | null {
  let land = heightAt(world.data, x, y);
  let street = false;
  let road = -Infinity;
  let lift = 0;
  let bank = -Infinity;
  const reach = z + step;
  for (const n of world.segmentGrid.get(cellKey(x, y)) ?? []) {
    const s = world.segments[n];
    if (s.leg >= 0) continue;
    const { away, z: top } = nearest(s, x, y);
    if (away <= s.half) { street = true; lift = Math.max(lift, top); }
  }
  for (const { s, away, z: top } of nearestOfLegs(world, x, y)) {
    if (away <= s.half + (s.slope ? KERB : 0)) {
      if (top <= reach) road = Math.max(road, top);
      else if (s.slope) bank = Math.max(bank, top); // el talud es macizo: no se pasa por dentro
    } else if (s.slope) bank = Math.max(bank, top + 0.2 - (away - s.half - KERB) / SLOPE);
  }
  for (const n of world.areaGrid.get(cellKey(x, y)) ?? []) {
    const area = world.areas[n];
    if (area.z <= land + lift || !inRing(area.points, x, y)) continue;
    land = Math.max(land, (area.shore ? sandHeight(area.shore, x, y) : area.z) - lift);
  }
  // El talud se corta a la distancia máxima que se dibuja.
  if (bank > land + lift && bank - land < SLOPE_REACH / SLOPE) { land = bank; lift = 0; street = false; }
  land += lift;
  const onLand = land <= reach;
  // Sobre un túnel manda el cerro solo para quien ya está arriba: en la boca, el coche se subía a él.
  if (road > -Infinity && !(onLand && land > road + ABOVE && z > road + ABOVE)) return { z: road, surface: "via" };
  if (!onLand) return null;
  return { z: Math.max(land, -4), surface: land < WATER ? "agua" : street ? "calle" : "tierra" };
}

export function hitsHouse(world: World, x: number, y: number, z: number, radius: number) {
  for (const n of world.houseGrid.get(cellKey(x, y)) ?? []) {
    const { box, points: p, z: base } = world.houses[n];
    if (z < base || x < box[0] - radius || y < box[1] - radius || x > box[2] + radius || y > box[3] + radius) continue;
    if (inRing(p, x, y)) return true;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const [dx, dy] = [p[i] - p[j], p[i + 1] - p[j + 1]];
      const t = Math.min(1, Math.max(0, ((x - p[j]) * dx + (y - p[j + 1]) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(x - p[j] - dx * t, y - p[j + 1] - dy * t) < radius) return true;
    }
  }
  return false;
}
/** Suelo libre para un cuerpo de ese radio. Las vías mandan sobre las casas: hay plantas de OSM que las pisan. */
export function freeGround(world: World, x: number, y: number, z: number, radius: number, step: number): Ground | null {
  const ground = groundAt(world, x, y, z, step);
  return ground && (ground.surface === "via" || !hitsHouse(world, x, y, z, radius)) ? ground : null;
}
function fall(z: number, vz: number, ground: number, dt: number) {
  if (z <= ground + 0.35 && vz <= 0) return { z: ground, vz: 0 };
  const speed = vz - GRAVITY * dt;
  const next = z + speed * dt;
  return next <= ground ? { z: ground, vz: 0 } : { z: next, vz: speed };
}

const [WALK, RUN, SWIM, JUMP, CREEP] = [2.6, 7, 1.8, 6, 1.5];
const BODY = 0.35;
/** Camina hacia `dx, dy` (dirección en el mundo, 0 a 1). Resbala por las paredes. */
export function stepWalker(world: World, body: Body, move: { dx: number; dy: number; run: boolean; jump: boolean; crouch?: boolean }, dt: number): Body {
  const push = Math.min(1, Math.hypot(move.dx, move.dy));
  const here = groundAt(world, body.x, body.y, body.z, 0.8);
  const grounded = !here || body.z <= here.z + 0.05;
  const swim = here?.surface === "agua";
  const wanted = push * (swim ? SWIM : move.crouch ? CREEP : move.run ? RUN : WALK);
  const speed = body.speed + (wanted - body.speed) * Math.min(1, 10 * dt);
  const heading = push > 0.05 ? turnTo(body.heading, Math.atan2(move.dy, move.dx), 11 * dt) : body.heading;
  const [mx, my] = push > 0.05 ? [(move.dx / push) * speed * dt, (move.dy / push) * speed * dt] : [Math.cos(heading) * speed * dt, Math.sin(heading) * speed * dt];
  const stuck = !freeGround(world, body.x, body.y, body.z, BODY, 0.8);
  const spot = [[mx, my], [mx, 0], [0, my]].find(([x, y]) => stuck || freeGround(world, body.x + x, body.y + y, body.z, BODY, 0.8)) ?? [0, 0];
  const [x, y] = [body.x + spot[0], body.y + spot[1]];
  const ground = groundAt(world, x, y, body.z, stuck ? 50 : 0.8);
  const floor = ground?.surface === "agua" ? -1.35 : (ground?.z ?? body.z);
  const height = fall(body.z, move.jump && grounded && !swim ? JUMP : body.vz, floor, dt);
  return { x, y, ...height, heading, speed: spot[0] || spot[1] ? speed : 0 };
}
export const angleTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
export const turnTo = (from: number, to: number, most: number) => from + Math.max(-most, Math.min(most, angleTo(from, to)));

export const F1_TOP = 400 / 3.6; // m/s
const SPECS: Record<CarKind, { push: number; top: number; grip: number; long: number }> = {
  f1: { push: 26, top: 125, grip: 27, long: 2.3 }, // llega a F1_TOP en unos 800 m
  normal: { push: 8, top: 46, grip: 12, long: 1.9 },
  policia: { push: 11, top: 58, grip: 15, long: 1.9 },
};
const ROUGH_TOP = 17;
export const newCar = (id: number, kind: CarKind, at: { x: number; y: number; z: number; heading: number }, colour = 0xffffff): Car => ({ id, kind, colour, x: at.x, y: at.y, z: at.z, heading: at.heading, vz: 0, vx: 0, vy: 0, pitch: 0, speed: 0 });

/** Avenida o autopista en la que está ese punto (o el tramo `only`): metros recorridos, metros a la izquierda del eje y media anchura. */
export function legAt(world: World, { x, y, z }: { x: number; y: number; z: number }, margin = 0, only?: number) {
  let best: { leg: number; i: number; s: number; left: number; half: number; heading: number } | null = null;
  let least = Infinity;
  const cells = margin ? [-margin, margin].flatMap((dx) => [-margin, margin].map((dy) => cellKey(x + dx, y + dy))) : [cellKey(x, y)];
  for (const n of new Set(cells.flatMap((key) => world.segmentGrid.get(key) ?? []))) {
    const { ax, ay, bx, by, half, leg } = world.segments[n];
    if (leg < 0 || leg >= world.data.tramos.length || (only !== undefined && leg !== only)) continue;
    const found = nearest(world.segments[n], x, y);
    if (found.away >= least || found.away > half + margin || Math.abs(found.z - z) > 3) continue;
    least = found.away;
    const i = n - world.data.tramos.slice(0, leg).reduce((sum, t) => sum + t.x.length - 1, 0);
    const heading = Math.atan2(by - ay, bx - ax);
    const [c, s] = [Math.cos(heading), Math.sin(heading)];
    best = { leg, i, s: world.paths[leg].at[i] + Math.max(0, (x - ax) * c + (y - ay) * s), left: (y - ay) * c - (x - ax) * s, half, heading };
  }
  return best;
}
export const RAIL_GAP = 1; // m del centro del coche a la defensa
/** Roza una defensa: vuelve a la vía, pierde algo de velocidad y endereza un poco el morro. */
export function slide(car: Car, road: { left: number; heading: number }, most: number, dt: number): Car {
  const [c, s] = [Math.cos(road.heading), Math.sin(road.heading)];
  const side = Math.sign(road.left);
  const out = Math.max(0, (-car.vx * s + car.vy * c) * side);
  const rub = Math.exp(-0.5 * dt);
  const [vx, vy] = [(car.vx + s * out * side) * rub, (car.vy - c * out * side) * rub];
  const extra = Math.abs(road.left) - most;
  const heading = turnTo(car.heading, road.heading, Math.cos(car.heading - road.heading) > 0 ? 1.2 * dt : 0);
  return { ...car, x: car.x + s * extra * side, y: car.y - c * extra * side, heading, vx, vy, speed: vx * Math.cos(heading) + vy * Math.sin(heading) };
}
const [ENDS, BEYOND] = [150, 5]; // m: en las puntas de la autopista se entra y se sale; más allá de la defensa ya no se vuelve
/** Las defensas amarillas de la autopista aguantan a quien va por ella; desde fuera sí se puede entrar. */
function guard(world: World, before: Car, car: Car, dt: number): Car {
  const from = legAt(world, before);
  const road = from && legAt(world, car, BEYOND, from.leg);
  if (!road || Math.abs(road.left) <= road.half - RAIL_GAP || world.data.tramos[road.leg].ciudad) return car;
  if (road.s < ENDS || road.s > world.paths[road.leg].length - ENDS) return car;
  if (road.left > 0 && world.openings[road.leg].some(([first, last]) => road.i >= first && road.i < last)) return car;
  return slide(car, road, road.half - RAIL_GAP, dt);
}

/** Un paso de coche. `boost`: cuánto más corre y agarra de lo normal. `crash`: m/s del golpe contra una pared; `sunk`: cayó al mar. */
export function stepCar(world: World, car: Car, drive: Drive, dt: number, boost = 1): { car: Car; crash: number; sunk: boolean } {
  const own = SPECS[car.kind];
  const spec = { ...own, push: own.push * boost, top: own.top * boost, grip: own.grip * boost };
  const under = groundAt(world, car.x, car.y, car.z, 1.6);
  const inAir = Boolean(under && car.z > under.z + 0.4);
  const [c0, s0] = [Math.cos(car.heading), Math.sin(car.heading)];
  let ahead = car.vx * c0 + car.vy * s0;
  let aside = -car.vx * s0 + car.vy * c0;
  if (!inAir) {
    const slip = drive.hand ? 1.3 : 9;
    if (drive.gas > 0) ahead += (ahead < 0 ? 24 : spec.push * Math.max(0, 1 - ahead / spec.top)) * drive.gas * dt;
    if (drive.gas > 0) ahead = Math.min(ahead, F1_TOP);
    else if (drive.gas < 0) ahead = ahead > 0.5 ? Math.max(0, ahead - 26 * dt) : Math.max(-8, ahead - 6 * dt);
    else ahead *= Math.exp(-0.35 * dt);
    if (drive.hand) ahead *= Math.exp(-0.9 * dt);
    if (under?.surface !== "via" && under?.surface !== "calle" && ahead > ROUGH_TOP) ahead += (ROUGH_TOP - ahead) * Math.min(1, 1.6 * dt);
    aside *= Math.exp(-slip * dt);
  }
  const rate = inAir ? 0 : drive.steer * Math.min(1, Math.abs(ahead) / 6) * Math.min(1.9, spec.grip / Math.max(1, Math.abs(ahead))) * Math.sign(ahead) * (drive.hand ? 1.5 : 1);
  const heading = car.heading + rate * dt;
  // La velocidad conserva su rumbo al girar: con el freno de mano, el coche derrapa.
  const [vx, vy] = [c0 * ahead - s0 * aside, s0 * ahead + c0 * aside];
  const [c, s] = [Math.cos(heading), Math.sin(heading)];
  const fits = (x: number, y: number) => [spec.long, 0, -spec.long].every((o) => freeGround(world, x + c * o, y + s * o, car.z, 0.95, 1.6));
  const stuck = !fits(car.x, car.y);
  const [mx, my] = [vx * dt, vy * dt];
  const spot = stuck || fits(car.x + mx, car.y + my) ? [mx, my, 1] : fits(car.x + mx, car.y) ? [mx, 0, 0.9] : fits(car.x, car.y + my) ? [0, my, 0.9] : null;
  const total = Math.hypot(vx, vy);
  const [x, y] = spot ? [car.x + spot[0], car.y + spot[1]] : [car.x, car.y];
  const kept = spot ? spot[2] : -0.25;
  const lost = !spot ? total : spot[2] < 1 ? Math.hypot(mx - spot[0], my - spot[1]) / dt : 0;
  const ground = groundAt(world, x, y, car.z, stuck ? 50 : 1.6);
  const height = fall(car.z, car.vz, ground?.z ?? car.z, dt);
  const [nose, tail] = [1, -1].map((o) => groundAt(world, x + c * 1.6 * o, y + s * 1.6 * o, height.z, 1.6)?.z ?? height.z);
  const slope = inAir ? car.pitch : Math.atan2(Math.max(-1.6, Math.min(1.6, nose - tail)), 3.2);
  const [nvx, nvy] = spot ? [spot[0] ? vx * kept : 0, spot[1] ? vy * kept : 0] : [vx * kept, vy * kept];
  const moved = { ...car, x, y, ...height, heading, vx: nvx, vy: nvy, speed: nvx * c + nvy * s, pitch: car.pitch + (slope - car.pitch) * Math.min(1, 10 * dt) };
  return {
    car: guard(world, car, moved, dt),
    crash: lost,
    sunk: ground?.surface === "agua" && height.z < -1.5,
  };
}
/** Punto de calle o avenida más cercano. */
export function nearestSpot(world: World, x: number, y: number) {
  let best = world.spots[0];
  let least = Infinity;
  for (const spot of world.spots) {
    const away = (spot.x - x) ** 2 + (spot.y - y) ** 2;
    if (away < least) [best, least] = [spot, away];
  }
  return { ...along(world, world.paths[best.path], best.s), path: best.path, s: best.s };
}
