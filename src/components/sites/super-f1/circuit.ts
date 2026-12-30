// Circuito de la carrera: baja por la autopista, gira antes de La Guaira, sube por la otra calzada y vuelve a la salida.
import type { TrackData, TrackLeg } from "./track";

export type Point = { x: number; y: number; z: number };
// Puntos del tramo «bajada», uno cada 10 m. Los retornos están donde las dos calzadas van casi a la misma altura.
const [TOP, BOTTOM, START] = [1387, 1625, 1393];
const AFTER = 40; // puntos de vía después de la meta
const [NEAR_SIDE, FAR_SIDE] = [8, 16]; // m de retorno antes y después de donde empieza el giro
const STRIP = 4; // m
const CLOSED = 2.3; // puntos: dónde se corta la vía después de cada retorno, para que girar sea obligatorio
export const STRIP_HALF = STRIP / 2 + 0.3;

function at(leg: TrackLeg, i: number): Point {
  const n = Math.min(leg.x.length - 2, Math.floor(i));
  const mix = (v: number[]) => v[n] + (v[n + 1] - v[n]) * (i - n);
  return { x: mix(leg.x), y: mix(leg.y), z: mix(leg.z) };
}
/** Punto del tramo `leg` más cercano a `p`, con decimales. */
function facing(leg: TrackLeg, p: Point) {
  let [best, least] = [0, Infinity];
  const look = (from: number, to: number, step: number) => {
    for (let i = from; i <= to; i += step) {
      const q = at(leg, i);
      const away = Math.hypot(q.x - p.x, q.y - p.y);
      if (away < least) [best, least] = [i, away];
    }
  };
  look(0, leg.x.length - 1, 1);
  look(Math.max(0, best - 1), Math.min(leg.x.length - 1, best + 1), 0.05);
  return best;
}
const legsOf = (data: TrackData) => {
  const [down, up] = ["bajada", "subida"].map((id) => data.tramos.find((t) => t.id === id));
  return down && up && down.x.length > BOTTOM ? { down, up } : null;
};
/** Franjas de asfalto que unen las dos calzadas: una lista por retorno. */
export function returnsOf(data: TrackData): [Point, Point][][] {
  const legs = legsOf(data);
  if (!legs) return [];
  // Arriba se llega subiendo: el giro se adelanta hacia el lado contrario.
  return [[BOTTOM, -NEAR_SIDE], [TOP, -FAR_SIDE]].map(([turn, from]) => Array.from({ length: (NEAR_SIDE + FAR_SIDE) / STRIP }, (_, k): [Point, Point] => {
    const a = at(legs.down, turn + (from + STRIP * (k + 0.5)) / 10);
    return [a, at(legs.up, facing(legs.up, a))];
  }));
}
/** Entre qué puntos de cada tramo se abre la defensa del lado izquierdo. */
export function openingsOf(data: TrackData, leg: TrackLeg): [number, number][] {
  const legs = legsOf(data);
  if (!legs || (leg !== legs.down && leg !== legs.up)) return [];
  return returnsOf(data).map((strips) => {
    const ends = [strips[0], strips[strips.length - 1]].map(([a, b]) => (leg === legs.down ? facing(leg, a) : facing(leg, b)));
    return [Math.floor(Math.min(...ends)), Math.ceil(Math.max(...ends))] as [number, number];
  }).sort((a, b) => a[0] - b[0]);
}
/** Media vuelta a la izquierda de `a` a `b`. */
function halfTurn(a: Point, b: Point): Point[] {
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const [rx, ry] = [a.x - middle.x, a.y - middle.y];
  return Array.from({ length: 9 }, (_, k) => {
    const t = (k + 1) / 10;
    const [c, s] = [Math.cos(Math.PI * t), Math.sin(Math.PI * t)];
    return { x: middle.x + rx * c - ry * s, y: middle.y + rx * s + ry * c, z: a.z + (b.z - a.z) * t };
  });
}
export type Wall = Point & { heading: number };
/** Una vuelta entera y algo más. `marks`: puntos de los dos giros y de la meta. `walls`: barreras tras los retornos. */
export function circuitOf(data: TrackData): { points: Point[]; marks: number[]; walls: Wall[] } | null {
  const legs = legsOf(data);
  if (!legs) return null;
  const { down, up } = legs;
  const some = (leg: TrackLeg, from: number, to: number) => Array.from({ length: Math.max(0, Math.ceil(to) - Math.floor(from) - 1) }, (_, k) => at(leg, Math.floor(from) + 1 + k));
  const [low, high] = [at(down, BOTTOM), at(down, TOP)];
  const [upLow, upHigh] = [facing(up, low), facing(up, high)];
  const first = [at(down, START), ...some(down, START, BOTTOM), low];
  const climb = [...halfTurn(low, at(up, upLow)), at(up, upLow), ...some(up, upLow, upHigh), at(up, upHigh)];
  const back = [...halfTurn(at(up, upHigh), high), high, ...some(down, TOP, START), at(down, START)];
  const points = [...first, ...climb, ...back, ...some(down, START, START + AFTER)];
  const wall = (leg: TrackLeg, i: number): Wall => {
    const [p, q] = [at(leg, i), at(leg, i + 1)];
    return { ...p, heading: Math.atan2(q.y - p.y, q.x - p.x) };
  };
  return { points, walls: [wall(down, BOTTOM + CLOSED), wall(up, upHigh + CLOSED)], marks: [first.length + 4, first.length + climb.length + 4, first.length + climb.length + back.length - 1] };
}
