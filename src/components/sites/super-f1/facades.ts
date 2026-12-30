// Relieve de las casas cercanas a la ruta: marcos, rejas, balcones, puertas, comercios y azoteas.
// La textura ya pinta las ventanas de las 18.000 casas; esto solo añade volumen donde se ve de cerca.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { instances, lambert, randomFrom, weathered, type Item } from "./landscape";
import { addShops, SHOPS, type Shop } from "./shops";

const BAY = 3.2; // m de pared por ventana
const DETAIL = { chunk: 140, far: 260 };
const THIN = { chunk: 140, far: 140 }; // barrotes y molduras de centímetros: más lejos no llegan a un píxel
const LEVEL = 0.9; // m: con más desnivel, una puerta quedaría en el aire

/** Pared de `a` a `b` en el mapa, vista desde fuera. */
export type Wall = { a: THREE.Vector2; b: THREE.Vector2; bays: number; ground: number; /** Suelo real al pie. */ foot: number; floors: number; height: number; old: boolean; /** Con balcones hondos: sin alféizares ni rejas de ventana. */ deep: boolean; colour: number };
export type Roof = { at: THREE.Vector2; top: number };

type Block = [width: number, height: number, depth: number, x: number, y: number, z: number];
/** Pieza hecha de bloques: x a lo largo de la pared, y desde el suelo del piso, z hacia la calle. */
const blocks = (...list: Block[]) => mergeGeometries(list.map(([w, h, d, x, y, z]) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)));
const row = (many: number, width: number, make: (x: number) => Block) => Array.from({ length: many }, (_, i) => make(((i + 0.5) / many - 0.5) * width));

const PIECES = {
  marco: () => blocks([0.12, 2, 0.14, -0.6, 1.36, 0.05], [0.12, 2, 0.14, 0.6, 1.36, 0.05], [1.5, 0.17, 0.24, 0, 2.42, 0.08], [1.5, 0.11, 0.3, 0, 0.36, 0.12]),
  postigos: () => blocks([0.52, 1.88, 0.05, -0.93, 1.36, 0.08], [0.52, 1.88, 0.05, 0.93, 1.36, 0.08], ...[-0.93, 0.93].flatMap((x) => [0.75, 1.36, 1.97].map((y): Block => [0.4, 0.48, 0.03, x, y, 0.115]))),
  rejaColonial: () => blocks(...row(8, 1.2, (x) => [0.025, 1.95, 0.025, x, 1.36, 0.3]), ...[0.42, 1.36, 2.3].map((y): Block => [1.24, 0.04, 0.3, 0, y, 0.17])),
  balcon: () => blocks([BAY, 0.13, 1, 0, 0.02, 0.5], [BAY, 0.08, 0.09, 0, 1, 0.94], [BAY, 0.05, 0.06, 0, 0.2, 0.94], ...row(12, BAY, (x) => [0.045, 0.8, 0.045, x, 0.6, 0.94]), [0.11, 2.6, 0.11, -BAY / 2, 1.35, 0.94], [0.1, 0.22, 0.9, -BAY / 2 + 0.05, -0.14, 0.45]),
  tejadillo: () => new THREE.BoxGeometry(BAY, 0.1, 1.3).rotateX(0.24).translate(0, 2.72, 0.58),
  puerta: () => blocks([1.26, 2.5, 0.1, 0, 1.25, 0.04], ...[-0.31, 0.31].flatMap((x) => [0.5, 1.25, 2].map((y): Block => [0.44, 0.58, 0.04, x, y, 0.11]))),
  portal: () => blocks([0.2, 2.7, 0.2, -0.75, 1.35, 0.07], [0.2, 2.7, 0.2, 0.75, 1.35, 0.07], [1.9, 0.24, 0.3, 0, 2.72, 0.1], [1.7, 0.16, 0.5, 0, 0.05, 0.25]),
  moldura: () => new THREE.BoxGeometry(1, 0.16, 0.18).translate(0, 0, 0.06),
  zocalo: () => new THREE.BoxGeometry(1, 0.7, 0.08).translate(0, 0.35, 0.03),
  alfeizar: () => blocks([1.75, 0.1, 0.24, 0, 0.98, 0.1], [1.75, 0.12, 0.3, 0, 2.24, 0.12]),
  reja: () => blocks(...row(9, 1.6, (x) => [0.022, 1.2, 0.022, x, 1.6, 0.24]), ...[1.02, 1.6, 2.18].map((y): Block => [1.64, 0.035, 0.24, 0, y, 0.13])),
  aire: () => blocks([0.8, 0.52, 0.32, 1.12, 0.62, 0.2], [0.5, 0.4, 0.02, 1.05, 0.62, 0.37], [0.9, 0.04, 0.36, 1.12, 0.33, 0.18]),
  santamaria: () => blocks([2.7, 2.35, 0.06, 0, 1.18, 0.04], ...Array.from({ length: 12 }, (_, i): Block => [2.66, 0.06, 0.05, 0, 0.12 + i * 0.19, 0.08]), [2.9, 0.32, 0.36, 0, 2.5, 0.16]),
  toldo: () => mergeGeometries([new THREE.BoxGeometry(2.9, 0.05, 1.35).rotateX(0.36).translate(0, 2.55, 0.68), new THREE.BoxGeometry(2.9, 0.24, 0.04).translate(0, 2.2, 1.3)]),
  placa: () => blocks([BAY, 0.14, 0.95, 0, 0, 0.47], [BAY, 0.05, 0.05, 0, 0.98, 0.9], [BAY, 0.04, 0.04, 0, 0.55, 0.9], ...row(9, BAY, (x) => [0.03, 0.9, 0.03, x, 0.53, 0.9])),
  pretil: () => new THREE.BoxGeometry(1, 0.6, 0.16).translate(0, 0.3, -0.07),
};
type Piece = keyof typeof PIECES;

const WOOD = [0x4a2f1d, 0x5b3a22, 0x2f4f3f, 0x2d4c6b, 0x46291f];
const CLOTH = [0xb5342b, 0x2f6b8f, 0x3f7a4a, 0xd0a032, 0xe4ddcc];
const METAL = [0x8d9296, 0x5f7f8f, 0xa5a194, 0x7a3f33];

export function addFacades(scene: THREE.Scene, walls: Wall[], roofs: Roof[]) {
  const random = randomFrom(53);
  const pick = (list: number[]) => list[Math.floor(random() * list.length)];
  const placed = new Map((Object.keys(PIECES) as Piece[]).map((piece): [Piece, Item[]] => [piece, []]));
  const put = (piece: Piece, item: Item) => { placed.get(piece)?.push(item); };
  const shops: Shop[] = [];
  const luck = randomFrom(71); // aparte, para no mover el resto del relieve
  const open = (base: { at: Item["at"]; turn: number }, wide: number) => shops.push({ ...base.at, turn: base.turn, wide, shop: Math.floor(luck() * SHOPS.length) });

  for (const wall of walls) {
    const { a, b, bays, ground, old, deep, floors, height, colour } = wall;
    const length = a.distanceTo(b);
    if (length < 2.2) continue;
    const turn = Math.atan2(b.y - a.y, b.x - a.x);
    const spot = (along: number, y: number) => ({ x: a.x + (b.x - a.x) * along, y, z: -(a.y + (b.y - a.y) * along) });
    const whole = (piece: Piece, y: number, tint: number) => put(piece, { at: spot(0.5, y), scale: [length + 0.12, 1, 1], turn, colour: tint });
    const level = ground - wall.foot < LEVEL;
    const [wood, trim] = [pick(WOOD), old ? 0xf3ead6 : 0xa9a59b];
    const balconies = old ? length > 5 && random() < 0.55 : random() < 0.2;
    const door = level && old ? Math.floor(random() * bays) : -1;

    for (let floor = 1; floor <= floors; floor++) whole("moldura", ground + floor * height - 0.06, trim);
    if (old && level) whole("zocalo", ground, 0x9a6a4c);
    if (!old) whole("pretil", ground + floors * height, colour);

    for (let floor = 0; floor < floors; floor++) for (let bay = 0; bay < bays; bay++) {
      const base = { at: spot((bay + 0.5) / bays, ground + floor * height), turn };
      const fit: Item["scale"] = [length / bays / BAY, 1, 1]; // lo que recorre la pared encaja con el vano
      const add = (piece: Piece, tint: number, scale?: Item["scale"]) => put(piece, { ...base, scale, colour: tint });
      if (old) {
        if (floor === 0 && bay === door) { add("puerta", wood); add("portal", trim); continue; }
        if (floor === 0 && level && luck() < 0.22) { open(base, fit[0]); continue; }
        add("marco", trim);
        if (floor === 0) add("rejaColonial", 0x2a2a2c);
        else if (balconies) { add("balcon", wood, fit); add("tejadillo", 0xa8512f, fit); }
        else add("postigos", wood);
        continue;
      }
      if (floor === 0 && level && random() < 0.3) {
        if (luck() < 0.7) open(base, fit[0]); // los demás, con la santamaría bajada
        else add("santamaria", pick(METAL), fit);
        if (random() < 0.5) add("toldo", pick(CLOTH), fit);
        continue;
      }
      if (deep) continue;
      add("alfeizar", trim);
      if (floor < 2 || random() < 0.35) add("reja", random() < 0.6 ? 0xe2dfd6 : 0x3a3a3c);
      if (random() < 0.16) add("aire", 0xd6d5cd);
      if (floor > 0 && balconies) add("placa", 0xb1aca0, fit);
    }
  }
  addShops(scene, shops, DETAIL.chunk, DETAIL.far);
  const casts = new Set<Piece>(["balcon", "tejadillo", "toldo", "placa", "aire", "moldura", "pretil"]);
  const thin = new Set<Piece>(["reja", "rejaColonial", "postigos", "alfeizar", "marco", "aire", "puerta"]);
  const [finish, fine] = [weathered(lambert(0xffffff), 0.45), weathered(lambert(0xffffff), 0.45)]; // cada material lleva su distancia
  for (const [piece, items] of placed) instances(scene, PIECES[piece](), thin.has(piece) ? fine : finish, items, { ...(thin.has(piece) ? THIN : DETAIL), shadow: casts.has(piece) });

  // Azoteas: tanque de agua, cabillas a la espera de otro piso y antena.
  const items = roofs.map(({ at, top }) => ({ at: { x: at.x, y: top, z: -at.y }, turn: random() * 6 }));
  const some = (share: number, colours: number[]) => items.filter(() => random() < share).map((item) => ({ ...item, colour: pick(colours) }));
  const tank = mergeGeometries([new THREE.CylinderGeometry(0.62, 0.68, 1.25, 14).translate(0, 1.05, 0), new THREE.CylinderGeometry(0.25, 0.6, 0.2, 14).translate(0, 1.77, 0), new THREE.BoxGeometry(1.5, 0.42, 1.5).translate(0, 0.21, 0)]);
  const bars = blocks(...[-0.12, 0.12].flatMap((x) => [-0.12, 0.12].map((z): Block => [0.03, 1.1, 0.03, x + 1.6, 0.55, z])), [0.32, 0.4, 0.32, 1.6, 0.2, 0]);
  const dish = mergeGeometries([new THREE.CylinderGeometry(0.03, 0.03, 1.3, 6).translate(-1.4, 0.65, 0), new THREE.SphereGeometry(0.45, 12, 5, 0, Math.PI * 2, 0, 0.9).rotateX(-1).translate(-1.4, 1.3, -0.25)]);
  instances(scene, tank, lambert(0xffffff), some(0.5, [0x2f6fae, 0x20242a, 0xd9d6cc]), DETAIL);
  instances(scene, bars, lambert(0xffffff), some(0.4, [0x7c5a46]), THIN);
  instances(scene, dish, lambert(0xffffff, THREE.DoubleSide), some(0.35, [0xb9bcbd]), DETAIL);
}
