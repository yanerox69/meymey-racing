// Los personajes en 3D: cuerpo entero con brazos y piernas que doblan, y medio cuerpo para el monoplaza.
import * as THREE from "three";
import { CHARACTERS, type CharacterId } from "./roster";
import { carve, CLOTH, type Lump, type Paint } from "./sculpt";
import { backOf, both, frontOf, FUR_COLOURS, headOf, LEATHER, PLASTIC, SCALES, SKIN, wear } from "./toonHeads";
import { ball, block, hoop, pill, rod, tint, toonMesh, type Vec } from "./toonParts";

type Arm = { shoulder: THREE.Group; elbow: THREE.Group };
export type Person = { figure: THREE.Group; head: THREE.Group; right: Arm; left: Arm; legs: THREE.Group[]; knees: THREE.Group[]; mouth: THREE.Mesh };

/** Medidas en metros: cadera, centro del torso, hombros y cuello. */
export const HIP = 0.42;
const [TRUNK, SHOULDER, NECK] = [0.63, 0.78, 0.84];
const [UPPER, SHIN] = [0.19, 0.19];
/** Palma de la mano, vista desde el codo. */
export const PALM: Vec = [0.02, -0.21, 0];

const { ink, snow, smoke, bear, squirrel, sand, gold, dragon, mushroom, apricot } = FUR_COLOURS;
type Outfit = {
  /** Acabado de la piel. */ skin: number;
  trunk: number; belly?: number; back?: number; arm: number; hand: number; leg: number; foot: number; belt?: number;
  /** Color de la manga, si lleva. */ sleeve?: number; /** La manga llega a la muñeca. */ long?: true; /** Pantalón de tela y botas. */ trousers?: true; claws?: number;
};
const OUTFITS: Record<CharacterId, Outfit> = {
  meymey: { skin: 1.5, trunk: ink, belly: snow, arm: ink, hand: snow, leg: ink, foot: snow },
  mimi: { skin: 1.6, trunk: snow, back: smoke, arm: snow, hand: snow, leg: snow, foot: snow },
  toby: { skin: 1.45, trunk: bear, arm: bear, hand: bear, leg: bear, foot: bear },
  coco: { skin: 1.35, trunk: squirrel, belly: 0xead8b0, arm: squirrel, hand: 0x8f4418, leg: squirrel, foot: 0x9c4b1a },
  nina: { skin: 1.45, trunk: 0xb69ad8, arm: sand, hand: sand, leg: sand, foot: sand, sleeve: 0xb69ad8 },
  robi: { skin: PLASTIC, trunk: 0xf1f2f4, arm: 0xf1f2f4, hand: 0xf1f2f4, leg: 0xf1f2f4, foot: 0xf1f2f4, belt: 0x58ace0 },
  honguito: { skin: 0.92, trunk: mushroom, arm: mushroom, hand: mushroom, leg: mushroom, foot: mushroom },
  naranjito: { skin: SCALES, trunk: dragon, belly: 0xe9cf9a, arm: dragon, hand: dragon, leg: dragon, foot: dragon, claws: gold },
  lucy: { skin: SKIN, trunk: 0xe9dfc6, arm: 0xe9ab86, hand: 0xe9ab86, leg: 0x94794a, foot: 0x5f301c, belt: 0x4f2817, sleeve: 0xe9dfc6, trousers: true },
  yanero: { skin: SKIN, trunk: 0x2f2d2b, arm: 0xdc9a76, hand: 0xdc9a76, leg: 0x27446f, foot: 0x141416, sleeve: 0x2f2d2b, trousers: true },
  akan: { skin: SKIN, trunk: 0xb81d28, arm: 0xf0b795, hand: 0xf0b795, leg: 0xeee2c4, foot: 0xa9743f, sleeve: 0xb81d28, long: true, trousers: true },
  puky: { skin: 1.7, trunk: apricot, belly: snow, arm: apricot, hand: snow, leg: apricot, foot: snow },
};
const move = (shapes: THREE.BufferGeometry[], y: number) => shapes.map((s) => s.translate(0, y, 0));

/** Falda con vuelo: tubo que se abre y hace pliegues. */
function skirt(colour: number) {
  const [TOP, LONG, FOLDS] = [-0.05, 0.28, 11];
  const cloth = new THREE.CylinderGeometry(1, 1, 1, 66, 5, true);
  const position = cloth.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const down = 0.5 - y;
    const out = 0.185 + down * 0.135 + Math.cos(Math.atan2(z, x) * FOLDS) * 0.012 * down;
    position.setXYZ(i, x * out, TOP - down * LONG, z * out * 1.06);
  }
  cloth.computeVertexNormals();
  return wear(CLOTH, tint(cloth, colour), hoop(0.315, 0.013, [0, TOP - LONG, 0], 0xf0e8d8, [Math.PI / 2, 0, 0]));
}
function trunkOf(id: CharacterId) {
  const { skin, trunk, belly, back, sleeve, belt, trousers, arm, leg } = OUTFITS[id];
  const finish = sleeve === undefined ? skin : CLOTH;
  const wide = id === "lucy" ? 0.88 : 1;
  const lumps: Lump[] = [
    { size: [0.18, 0.2, 0.205 * wide], at: [0, -0.04, 0], colour: trunk, fluff: finish }, { size: [0.14, 0.17, 0.18 * wide], at: [0, 0.07, 0], colour: trunk, fluff: finish }, { size: [0.1, 0.1, 0.12], at: [0, 0.18, 0], colour: trunk, fluff: finish },
  ];
  const paints: Paint[] = [
    ...(belly ? [{ size: [0.16, 0.25, 0.115] as Vec, at: [0.15, -0.01, 0] as Vec, colour: belly, soft: 0.15, ...(id === "naranjito" ? { fluff: SKIN } : {}) }] : []),
    ...(back ? [{ size: [0.17, 0.2, 0.2] as Vec, at: [-0.15, -0.04, 0] as Vec, colour: back, soft: 0.3 }] : []),
    ...(trousers ? [{ size: [0.4, 0.14, 0.4] as Vec, at: [0, -0.3, 0] as Vec, colour: leg, soft: 0.02 }] : []),
  ];
  return [
    carve([0, 0, 0], lumps).skin(paints, 34),
    ...(id === "nina" ? skirt(trunk) : []),
    ...(trousers ? [...wear(SKIN, rod(0.075, 0.085, 0.12, [0, 0.24, 0], arm)), ...wear(CLOTH, hoop(0.092, 0.011, [0, 0.205, 0], trunk, [Math.PI / 2, 0.1, 0]))] : []),
    ...(belt === undefined ? [] : id === "robi"
      ? wear(PLASTIC, hoop(0.1, 0.022, [0, 0.21, 0], belt, [Math.PI / 2, 0, 0]), ...both((side) => [ball(0.075, [0, 0.13, side * 0.17], belt), ball([0.09, 0.07, 0.09], [0, -0.2, side * 0.1], belt)]))
      : wear(LEATHER, hoop(0.158, 0.018, [0, -0.15, 0], belt, [Math.PI / 2, 0, 0]))),
    ...frontOf(id), ...backOf(id),
  ];
}
function headGroup(id: CharacterId) {
  const { shapes, mouth: { at, colour } } = headOf(id);
  const head = new THREE.Group();
  head.add(toonMesh(shapes, "figura"));
  const mouth = toonMesh(wear(0.35, ball([0.012, 0.034, 0.045], [0, 0, 0], colour)), "figura");
  mouth.castShadow = false;
  mouth.position.set(...at);
  mouth.scale.y = CLOSED;
  head.add(mouth);
  return { head, mouth };
}
const CLOSED = 0.28;
/** `open`: de 0 a 1, cuánto abre la boca. */
export const speak = ({ mouth }: Pick<Person, "mouth">, open: number) => { mouth.scale.y = CLOSED + Math.min(1, Math.max(0, open)) * 1.3; };

/** Mano con dedos, colgando hacia abajo. */
function handOf(id: CharacterId, [x, y, z]: Vec, side: 1 | -1) {
  const { hand, skin, trousers, claws, belt } = OUTFITS[id];
  if (trousers) return wear(skin,
    ball([0.036, 0.056, 0.05], [x, y, z], hand), pill(0.016, 0.034, [x + 0.045, y - 0.012, z - side * 0.012], hand, [0, 0, 0.6]),
    ...[-0.036, -0.012, 0.012, 0.036].map((k, n) => pill(0.0135, 0.036 + (n % 3 ? 0.012 : 0), [x + 0.012, y - 0.066, z + k], hand, [0, 0, 0.3])));
  const toes = [-0.036, 0, 0.036];
  return [
    ...wear(skin, ball([0.064, 0.07, 0.064], [x, y, z], hand), ball([0.026, 0.034, 0.024], [x + 0.052, y + 0.01, z - side * 0.02], hand), ...toes.map((k) => ball([0.028, 0.034, 0.023], [x + 0.024, y - 0.05, z + k], hand))),
    ...(claws === undefined ? [] : toes.flatMap((k) => wear(0.35, ball([0.011, 0.018, 0.01], [x + 0.036, y - 0.082, z + k], claws)))),
    ...(id === "robi" ? wear(PLASTIC, hoop(0.056, 0.014, [x, y + 0.06, z], belt ?? hand, [Math.PI / 2, 0, 0])) : []),
  ];
}
function footOf(id: CharacterId) {
  const { foot, skin, trousers, claws, belt } = OUTFITS[id];
  if (trousers) return [
    ...wear(LEATHER, ball([0.1, 0.058, 0.066], [0.055, -0.158, 0], foot), rod(0.066, 0.07, 0.1, [0, -0.12, 0], foot), ...[0, 1, 2].map((n) => pill(0.006, 0.05, [0.066 + n * 0.018, -0.088 - n * 0.013, 0], 0x0c0a0a, [Math.PI / 2, 0, 0]))),
    ...wear(0.8, block([0.225, 0.028, 0.135], [0.042, -0.208, 0], 0x17110e, undefined, 0.012)),
  ];
  const toes = [-0.045, 0, 0.045];
  return [
    ...wear(skin, ball([0.12, 0.062, 0.083], [0.04, -0.165, 0], foot), ...(id === "robi" ? [] : toes.map((k) => ball([0.036, 0.036, 0.029], [0.14 - Math.abs(k) * 0.3, -0.185, k], foot)))),
    ...(claws === undefined ? [] : toes.flatMap((k) => wear(0.35, ball([0.022, 0.014, 0.013], [0.176 - Math.abs(k) * 0.3, -0.196, k], claws)))),
    ...(id === "robi" ? wear(PLASTIC, block([0.25, 0.026, 0.175], [0.04, -0.212, 0], belt ?? foot, undefined, 0.012), hoop(0.072, 0.01, [0, -0.115, 0], belt ?? foot, [Math.PI / 2, 0.2, 0])) : []),
  ];
}
function armOf(figure: THREE.Group, id: CharacterId, side: 1 | -1): Arm {
  const { arm, sleeve, long, skin } = OUTFITS[id];
  const [shoulder, elbow] = [new THREE.Group(), new THREE.Group()];
  shoulder.position.set(0, SHOULDER, side * (id === "lucy" ? 0.18 : 0.2));
  shoulder.add(toonMesh([
    ...wear(skin, pill(id === "yanero" ? 0.058 : 0.054, 0.14, [0, -0.09, side * 0.02], arm)),
    ...(sleeve === undefined ? [] : wear(CLOTH, ball(id === "nina" ? 0.084 : 0.071, [0, -0.005, side * 0.01], sleeve, undefined, 16), rod(id === "nina" ? 0.082 : 0.071, 0.067, 0.12, [0, -0.06, side * 0.014], sleeve), hoop(0.065, 0.009, [0, -0.118, side * 0.022], id === "nina" ? 0xf0e8d8 : sleeve, [Math.PI / 2, 0, 0]))),
  ], "figura"), elbow);
  elbow.position.set(0, -UPPER, side * 0.02);
  elbow.add(toonMesh([...(long ? wear(CLOTH, pill(0.069, 0.1, [0, -0.035, 0], sleeve ?? arm), hoop(0.053, 0.02, [0, -0.135, 0], sleeve ?? arm, [Math.PI / 2, 0, 0])) : wear(skin, pill(0.05, 0.11, [0, -0.075, 0], arm))), ...handOf(id, PALM, side)], "figura"));
  figure.add(shoulder);
  return { shoulder, elbow };
}
function legOf(figure: THREE.Group, id: CharacterId, side: 1 | -1) {
  const { leg, skin, trousers } = OUTFITS[id];
  /** Ositos amarillos del pantalón de Akan. */
  const bears = (spots: [turn: number, y: number][], out: number) => (id === "akan" ? spots.flatMap(([a, y]) => wear(CLOTH, ...[[0, 0, 0.017], [0.02, 0.017, 0.008], [0.02, -0.017, 0.008]].map(([up, aside, size]) => ball(size, [Math.cos(a) * out - Math.sin(a) * aside, y + up, Math.sin(a) * out + Math.cos(a) * aside], gold)))) : []);
  const [hip, knee] = [new THREE.Group(), new THREE.Group()];
  const finish = trousers ? CLOTH : skin;
  hip.position.set(0, HIP, side * (trousers ? 0.092 : 0.105));
  hip.add(toonMesh([...wear(finish, pill(trousers ? 0.084 : 0.088, 0.12, [0, -0.08, 0], leg)), ...bears([[0.3, -0.06], [-0.9, -0.13], [2, -0.05], [3.4, -0.12]], 0.078)], "figura"), knee);
  knee.position.y = -SHIN;
  knee.add(toonMesh([
    ...wear(finish, pill(0.071, 0.09, [0, -0.05, 0], leg)), ...(trousers ? wear(CLOTH, hoop(0.07, 0.01, [0, -0.095, 0], leg, [Math.PI / 2, 0, 0])) : []), ...bears([[-0.2, -0.02], [1.1, -0.07], [2.9, -0.03], [4.4, -0.07]], 0.066), ...footOf(id),
  ], "figura"));
  figure.add(hip);
  return { hip, knee };
}

/** Un personaje de pie, con el suelo en y = 0 y mirando hacia +x. Mide cerca de 1,5 m. */
export function buildToon(id: CharacterId): Person {
  const figure = new THREE.Group();
  figure.name = id;
  const trunk = toonMesh(trunkOf(id), "figura");
  trunk.position.y = TRUNK;
  const { head, mouth } = headGroup(id);
  head.position.set(0.01, NECK, 0);
  figure.add(trunk, head);
  const [right, left] = [armOf(figure, id, 1), armOf(figure, id, -1)];
  const legs = [legOf(figure, id, 1), legOf(figure, id, -1)];
  return { figure, head, mouth, right, left, legs: legs.map((l) => l.hip), knees: legs.map((l) => l.knee) };
}

/** Quien conduce: de la cintura para arriba, con las manos en el volante. El origen es el asiento. */
export function buildDriver(id: CharacterId) {
  const { arm, hand, sleeve, long, skin } = OUTFITS[id];
  const figure = new THREE.Group();
  const body = toonMesh([
    ...move(trunkOf(id), 0.2),
    ...both((side) => [
      ...wear(sleeve === undefined ? skin : CLOTH, pill(0.058, 0.15, [0.1, 0.27, side * 0.21], sleeve ?? arm, [0, 0, 0.95])),
      ...wear(long ? CLOTH : skin, pill(long ? 0.062 : 0.05, 0.13, [0.27, 0.22, side * 0.165], long ? sleeve ?? arm : arm, [side * 0.5, 0, 1.5])),
      ...wear(skin, ball(0.06, [0.37, 0.24, side * 0.115], hand)),
    ]),
    ...wear(LEATHER, hoop(0.13, 0.024, [0.4, 0.23, 0], 0x17161a, [0, Math.PI / 2 - 0.3, 0]), rod(0.02, 0.02, 0.16, [0.46, 0.19, 0], 0x17161a, [0, 0, 1.2])),
  ], "figura");
  const { head, mouth } = headGroup(id);
  head.position.set(0.02, 0.4, 0);
  figure.add(body, head);
  return { figure, head, mouth };
}

const REST = -0.05;
/** Camina, corre o descansa. `speed` en m/s, `phase` en radianes; `crouch` lo agacha. */
export function stepToon({ figure, head, right, left, legs: [a, b], knees }: Person, speed: number, phase: number, clock: number, crouch = false) {
  const reach = Math.min(0.95, speed * 0.24);
  const swing = Math.sin(phase) * reach;
  a.rotation.z = swing;
  b.rotation.z = -swing;
  knees.forEach((knee, i) => { knee.rotation.z = REST - reach * 1.2 * Math.max(0, Math.cos(phase) * (i ? -1 : 1)); });
  right.shoulder.rotation.set(-0.3, 0, -swing);
  left.shoulder.rotation.set(0.3, 0, swing);
  right.elbow.rotation.z = left.elbow.rotation.z = speed > 3.5 ? 1.4 : 0.35;
  const breath = Math.sin(clock * 2.4) * (speed > 0.2 ? 0 : 1);
  figure.position.y += Math.abs(Math.sin(phase)) * reach * 0.07;
  head.rotation.set(Math.sin(phase) * reach * 0.08, 0, breath * 0.02);
  if (!crouch) return;
  figure.position.y -= 0.15;
  a.rotation.z = 1 + swing * 0.5;
  b.rotation.z = 1 - swing * 0.5;
  for (const knee of knees) knee.rotation.z = -1.7;
}
/** Celebra con los brazos arriba y saltitos. */
export function cheer(person: Person, clock: number, n = 0) {
  const beat = clock * 7 + n * 1.3;
  for (const [arm, side] of [[person.right, 1], [person.left, -1]] as const) {
    arm.shoulder.rotation.set(-side * (0.35 + 0.15 * Math.sin(beat)), 0, 2.7);
    arm.elbow.rotation.z = 0.2;
  }
  person.figure.position.y += Math.abs(Math.sin(beat / 2)) * 0.16;
  person.head.rotation.x = Math.sin(beat / 2) * 0.12;
  speak(person, 0.8);
}
/** Personajes para llenar una escena, saltando los que ya están. */
export const extras = (used: CharacterId[], most: number) => CHARACTERS.filter((id) => !used.includes(id)).slice(0, most);
