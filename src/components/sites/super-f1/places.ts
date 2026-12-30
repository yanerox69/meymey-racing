// Lo que el mapa real no trae y las misiones necesitan: el acceso a Playa Candilejas y una Colonia Tovar en pequeño.
import type { TrackData } from "./track";

type Point = [x: number, y: number];
/** Los trazados salen de buscar terreno libre entre la vía y el destino; no son carreteras reales. */
const BEACH_ROAD: Point[] = [[-2580, 4632], [-2580, 4677], [-2595, 4719], [-2602, 4828], [-2604, 5066], [-2608, 5273], [-2616, 5384], [-2616, 5453], [-2610, 5510], [-2580, 5592], [-2538, 5636], [-2520, 5667], [-2509, 5699], [-2503, 5742], [-2476, 5780], [-2440, 5817], [-2431, 5845], [-2442, 5874], [-2463, 5905], [-2455, 5940], [-2476, 5964], [-2491, 5981], [-2504, 5997], [-2526, 6018], [-2541, 6044], [-2545, 6086], [-2565, 6116], [-2593, 6122], [-2599, 6141], [-2578, 6156], [-2554, 6161]];
export const HILL_ROAD: Point[] = [[3708, -4764], [3696, -4776], [3396, -4764], [3384, -4776], [3060, -4776], [3048, -4788], [2556, -4788], [2544, -4800], [2472, -4800], [2388, -4884], [2292, -4884], [2256, -4920], [2148, -4920], [2088, -4980], [2040, -4980], [1992, -5028], [1944, -5040], [1872, -5112], [1824, -5112], [1788, -5148], [1572, -5148], [1536, -5112], [1512, -5112]];

export const CANDILEJAS: Point = [-2538, 6176];
export const CHURCH_DOOR: Point = [4779.6, 5106];
export const STRAWBERRIES: Point = [1536, -5101];
export const HOTDOGS: Point = [1520, -5101];
/** El puesto queda delante de quien pide, hacia el norte. */
export const COUNTER = 2.6;

/** El Hotel El Arroyo, donde acaba el día. La avenida Lecuna real queda 1 km al este del mapa; aquí va en una avenida de la entrada a Caracas. */
export const HOTEL = { x: 3147.6, y: -4642.8, long: 20, deep: 12, turn: 1.475 };
/** Hacia la avenida, desde el centro del hotel. */
const [outX, outY] = [Math.sin(HOTEL.turn), -Math.cos(HOTEL.turn)];
/** Un punto de la avenida: metros a lo largo y hacia el otro lado, desde el centro del hotel. */
export const onLecuna = (along: number, out: number): Point => [HOTEL.x + outX * out - outY * along, HOTEL.y + outY * out + outX * along];
export const HOTEL_DOOR = onLecuna(1.4, 7.8);
/** Edificios de la avenida; el primero es el hotel. */
export const LECUNA = [[0, 0], ...[-3, -2, -1, 1, 2].map((n) => [n, 0]), ...[-3, -2, -1, 0, 1, 2].map((n) => [n, 1])].map(([n, across]) => ({ along: n * 23, out: across * 32.8, across }));
const LECUNA_WALLS = LECUNA.map(({ along, out }) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].flatMap(([a, b]) => onLecuna(along + (a * HOTEL.long) / 2, out + (b * HOTEL.deep) / 2)));

type Block = { x: number; y: number; long: number; deep: number };
/** Casas a los dos lados de la calle del pueblo. */
export const COTTAGES: Block[] = [0, 1, 2, 3, 4, 5].flatMap((n) => [14, -14].map((side) => ({ x: 1592 + n * 23, y: -5148 + side, long: 11, deep: 9 })));
const STALLS: Block[] = [STRAWBERRIES, HOTDOGS].map(([x, y]) => ({ x, y: y + COUNTER, long: 3.4, deep: 1.4 }));
export const EXTRA_WALLS = [...LECUNA_WALLS, ...[...COTTAGES, ...STALLS].map(({ x, y, long, deep }) => [x - long / 2, y - deep / 2, x + long / 2, y - deep / 2, x + long / 2, y + deep / 2, x - long / 2, y + deep / 2])];

/** Las calles reales del casco antiguo son tan estrechas que el F1 se atasca: aquí se ensanchan y las casas se apartan. */
const OLD_TOWN = { x: 4806, y: 5111, reach: 450 };
const [STREET, BEACH_WIDTH, PAVEMENT] = [10, 12, 1.2]; // m
const BLOCK = 60; // m de lado de la cuadrícula para buscar calles cercanas

type Centre = { x: number; y: number; clear: number };
const centresOf = (vias: TrackData["vias"]): Centre[] => vias.flatMap(({ puntos, ancho }) => puntos.slice(1).flatMap(([bx, by], i) => {
  const [ax, ay] = puntos[i];
  const parts = Math.ceil(Math.hypot(bx - ax, by - ay) / 2) || 1;
  return Array.from({ length: parts + 1 }, (_, k) => ({ x: ax + ((bx - ax) * k) / parts, y: ay + ((by - ay) * k) / parts, clear: ancho / 2 + PAVEMENT }));
}));
/** Metros de un punto a la pared más cercana; negativos si está dentro de la casa. */
function gapTo(planta: number[], x: number, y: number) {
  let [least, inside] = [Infinity, false];
  for (let i = 0, j = planta.length - 2; i < planta.length; j = i, i += 2) {
    const [ax, ay, bx, by] = [planta[j], planta[j + 1], planta[i], planta[i + 1]];
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
    least = Math.min(least, Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t));
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside ? -least : least;
}
const middle = (planta: number[], from: number) => planta.reduce((sum, v, i) => (i % 2 === from ? sum + v : sum), 0) / (planta.length / 2);
/** Aparta la casa de la calle; `null` si no cabe en ningún lado. */
function asideOf(planta: number[], centres: Map<string, Centre[]>): number[] | null {
  const [mx, my] = [middle(planta, 0), middle(planta, 1)];
  const reach = Math.max(...planta.map((v, i) => Math.abs(v - (i % 2 ? my : mx)))) * 1.5 + 30;
  const near: Centre[] = [];
  for (let gx = Math.floor((mx - reach) / BLOCK); gx <= (mx + reach) / BLOCK; gx++) {
    for (let gy = Math.floor((my - reach) / BLOCK); gy <= (my + reach) / BLOCK; gy++) near.push(...(centres.get(`${gx},${gy}`) ?? []));
  }
  if (!near.length) return planta;
  let moved = planta;
  for (let tries = 0; tries < 12; tries++) {
    const worst = near.map((c) => ({ ...c, over: c.clear - gapTo(moved, c.x, c.y) })).reduce((a, b) => (b.over > a.over ? b : a), { x: 0, y: 0, clear: 0, over: 0 });
    if (worst.over < 0.05) return moved;
    const [dx, dy] = [middle(moved, 0) - worst.x, middle(moved, 1) - worst.y];
    const far = Math.hypot(dx, dy) || 1;
    moved = moved.map((v, i) => v + ((i % 2 ? dy : dx) / far) * (worst.over + 0.1));
  }
  return null;
}
function widen(data: TrackData): Pick<TrackData, "vias" | "casas"> {
  const beach = { ancho: BEACH_WIDTH, puntos: BEACH_ROAD };
  const isOld = (via: TrackData["vias"][number]) => via.ancho < 8 && via.puntos.some(([x, y]) => Math.hypot(x - OLD_TOWN.x, y - OLD_TOWN.y) < OLD_TOWN.reach);
  const wide = [...data.vias.filter(isOld).map((v) => ({ ...v, ancho: STREET })), beach];
  const centres = Map.groupBy(centresOf(wide), (c) => `${Math.floor(c.x / BLOCK)},${Math.floor(c.y / BLOCK)}`);
  const casas = data.casas.flatMap((casa) => {
    if (casa.tipo === 2) return [casa]; // las iglesias no se mueven
    const planta = asideOf(casa.planta, centres);
    return planta ? [planta === casa.planta ? casa : { ...casa, planta }] : [];
  });
  return { casas, vias: [...data.vias.map((v) => (isOld(v) ? { ...v, ancho: STREET } : v)), beach, { ancho: 8, puntos: HILL_ROAD }] };
}

export const withPlaces = (data: TrackData): TrackData => ({
  ...data,
  ...widen(data),
  lugares: [...data.lugares, { x: 1545, y: -5085, nombre: "Colonia Tovar", tipo: "historico" }, { x: HOTEL.x, y: HOTEL.y, nombre: "Hotel El Arroyo", tipo: "hotel" }],
});
