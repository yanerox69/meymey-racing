// Cabezas de los doce personajes, según sus láminas. El origen es el cuello y miran hacia +x; su derecha es +z.
import * as THREE from "three";
import { lock, parted, quiff, SHEEN } from "./hair";
import { ball, bean, block, cone, cord, cutout, dome, hoop, pill, rod, type Vec } from "./toonParts";
import { carve, CLOTH, eye, type Lump, type Paint } from "./sculpt";
import type { CharacterId } from "./roster";

type Shape = THREE.BufferGeometry;
type Colour = number;
/** Hacia dónde queda la boca y su color: se mueve aparte cuando alguien habla. */
export type Head = { shapes: Shape[]; mouth: { at: Vec; colour: Colour } };
/** Alto del centro de la cabeza sobre el cuello. */
const MIDDLE = 0.31;
const M = MIDDLE;
/** Acabados de la piel: pelo, plástico, escamas, piel y cuero. */
export const [PLASTIC, SCALES, LEATHER, SKIN] = [0.3, 0.45, 0.5, 0.62];
export const both = <T>(make: (side: 1 | -1) => T[]) => [...make(1), ...make(-1)];
/** Da a una pieza su acabado: 0 brilla, 0,9 es tela y más de 1, pelo. */
export function wear(fluff: number, ...shapes: Shape[]) {
  for (const shape of shapes) (shape.getAttribute("fluff") as THREE.BufferAttribute).array.fill(fluff);
  return shapes;
}
/** Luz propia: el color se pasa de blanco. */
function glow(...shapes: Shape[]) {
  for (const shape of shapes) { const { array } = shape.getAttribute("color"); for (let i = 0; i < array.length; i++) array[i] *= 1.7; }
  return wear(0.5, ...shapes);
}
export const FUR_COLOURS = { ink: 0x1b191c, snow: 0xf4f1ee, smoke: 0x8d8994, bear: 0x935022, cream: 0xe6d0a2, squirrel: 0xb0551f, sand: 0xdcc6a0, gold: 0xd9a441, dragon: 0xdd7426, mushroom: 0xe4d0a9, apricot: 0xe9b569, tan: 0xdf8433 };
const { ink, snow, smoke, bear, cream, squirrel, sand, gold, dragon, mushroom, apricot, tan } = FUR_COLOURS;

type Look = {
  lumps: Lump[]; paints?: Paint[]; melt?: number; detail?: number;
  eyes?: { iris: Colour; size: number; y: number; z: number; lid: Colour; turn?: number };
  nose?: { colour: Colour; y: number; size: number }; smile?: { y: number; wide: number; lift: number; colour: Colour }; blush?: Colour; mouth: Colour;
};
/** Una cara: la piel fundida en una pieza y, posados sobre ella, ojos, nariz y sonrisa. */
function face({ lumps, paints = [], melt, detail = 46, eyes, nose, smile, blush, mouth }: Look, more: (front: (y: number, z: number) => number) => Shape[] = () => []): Head {
  const flesh = carve([0, M, 0], lumps, melt);
  const { front } = flesh;
  const sockets = eyes ? both<Paint>((side) => [{ at: [front(eyes.y, side * eyes.z), eyes.y, side * eyes.z], size: [0.12, eyes.size * 1.35, eyes.size * 1.3], fluff: 0.8, soft: 0.25 }]) : [];
  const rouge = blush === undefined ? [] : both<Paint>((side) => [{ at: [front(M - 0.08, side * 0.2), M - 0.08, side * 0.2], size: [0.09, 0.055, 0.07], colour: blush, soft: 0.8, much: 0.6 }]);
  const lipY = smile?.y ?? M - 0.14;
  const lips: Paint[] = smile ? [{ at: [front(lipY, 0), lipY, 0], size: [0.08, 0.034, smile.wide * 0.9], fluff: 0.8, soft: 0.3 }] : [];
  return {
    shapes: [
      flesh.skin([...paints, ...rouge, ...sockets, ...(lumps.some(({ fluff = 1.3 }) => fluff > 1) ? lips : [])], detail),
      ...(eyes ? both((side) => eye([front(eyes.y, side * eyes.z) - eyes.size * 0.2, eyes.y, side * eyes.z], eyes.size, eyes.iris, eyes.lid, -side * (eyes.turn ?? 0.16))) : []),
      ...(nose ? [
        ...wear(0.22, ball([nose.size * 0.75, nose.size * 0.78, nose.size * 1.15], [front(nose.y, 0) + nose.size * 0.2, nose.y, 0], nose.colour, undefined, 16)),
        ...both((side) => wear(0.5, ball([nose.size * 0.3, nose.size * 0.2, nose.size * 0.26], [front(nose.y, 0) + nose.size * 0.72, nose.y - nose.size * 0.3, side * nose.size * 0.5], 0x140d0e))),
        ...(smile ? wear(0.6, cord([[front(nose.y - nose.size * 0.7, 0) + 0.004, nose.y - nose.size * 0.7, 0], [front(lipY, 0) + 0.003, lipY, 0]], 0.0045, smile.colour)) : []),
      ] : []),
      ...(smile ? wear(0.6, cord([-1, -0.66, -0.33, 0, 0.33, 0.66, 1].map((k): Vec => { const y = smile.y + smile.lift * k * k; return [front(y, k * smile.wide) + 0.003, y, k * smile.wide]; }), 0.0055, smile.colour)) : []),
      ...more(front),
    ],
    mouth: { at: [front(lipY - 0.012, 0) - 0.01, lipY - 0.012, 0], colour: mouth },
  };
}
const brows = (front: (y: number, z: number) => number, colour: Colour, y: number, z: number, thick: number, long = 0.05, tilt = 0.012) => both((side) => wear(0.85, lock(
  [-1, 0, 1].map((k): Vec => { const [by, bz] = [y + (k ? 0 : 0.012) - k * tilt, side * (z + k * long)]; return [front(by, bz) + 0.004, by, bz]; }), thick, colour, 0.5)));
const bow = (colour: Colour, [x, y, z]: Vec, size: number) => wear(0.35,
  ...both((side) => [
    cutout((s) => { s.moveTo(0, 0); s.bezierCurveTo(size * 0.5, size * 0.9, size * 1.5, size * 0.9, size * 1.35, 0); s.bezierCurveTo(size * 1.5, -size * 0.8, size * 0.5, -size * 0.7, 0, 0); }, size * 0.3, [x, y, z], colour, [0, side > 0 ? -Math.PI / 2 : Math.PI / 2, side * 0.35]),
    cutout((s) => { s.moveTo(0, 0); s.lineTo(size * 0.75, -size * 1.5); s.lineTo(size * 0.45, -size * 1.35); s.lineTo(size * 0.2, -size * 1.6); s.lineTo(-size * 0.1, 0); }, size * 0.08, [x - 0.01, y, z], colour, [0, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0]),
  ]), ball(size * 0.32, [x + size * 0.15, y, z], colour));
const daisy = ([x, y, z]: Vec, size: number, petal: Colour) => wear(CLOTH,
  ...Array.from({ length: 12 }, (_, n) => (n * Math.PI) / 6).map((a) => ball([size * 0.12, size * 0.5, size * 0.19], [x, y + Math.cos(a) * size * 0.62, z + Math.sin(a) * size * 0.62], petal, [a, 0, 0], 6)), ball([size * 0.2, size * 0.3, size * 0.3], [x + size * 0.1, y, z], 0xe2b12c));

const meymey = () => face({
  lumps: [
    { size: [0.32, 0.32, 0.34], at: [0, M, 0], colour: ink, fluff: 1.5 }, { size: [0.13, 0.095, 0.15], at: [0.25, M - 0.1, 0], colour: snow },
    ...both<Lump>((side) => [{ size: [0.15, 0.11, 0.13], at: [0.14, M - 0.17, side * 0.15], colour: snow, fluff: 1.4 }]), { size: [0.08, 0.05, 0.08], at: [0.26, M - 0.2, 0], colour: snow },
  ],
  paints: [{ size: [0.34, 0.42, 0.05], at: [0.24, M + 0.12, 0], colour: snow, soft: 0.3 }],
  eyes: { iris: 0x6b2f1a, size: 0.09, y: M + 0.05, z: 0.142, lid: 0x201c20 }, nose: { colour: 0x19161a, y: M - 0.055, size: 0.046 },
  smile: { y: M - 0.135, wide: 0.105, lift: 0.045, colour: 0x2a1d20 }, mouth: 0xe2787c,
}, () => [
  ...both((side) => [
    ...wear(2, ball([0.12, 0.235, 0.075], [-0.02, M - 0.04, side * 0.375], ink, [side * -0.2, 0, 0.05], 20), ball([0.13, 0.1, 0.1], [-0.02, M + 0.15, side * 0.3], ink, undefined, 16)),
    ...wear(0.3, hoop(0.085, 0.024, [0.2, M + 0.3, side * 0.108], 0xa9713a, [0, Math.PI / 2 - side * 0.3, 0.5])),
    ...wear(0.05, ball([0.03, 0.078, 0.078], [0.195, M + 0.298, side * 0.108], 0x4f8fc4, [0, -side * 0.3, 0.5])),
  ]),
  ...wear(LEATHER, hoop(0.325, 0.024, [-0.02, M + 0.18, 0], 0x7d4a26, [Math.PI / 2, 0.3, 0]), block([0.06, 0.06, 0.08], [0.2, M + 0.275, 0], 0x9a6431, [0, 0, 0.5], 0.02)),
]);
const mimi = () => face({
  lumps: [
    { size: [0.31, 0.31, 0.36], at: [0, M, 0], colour: snow, fluff: 1.5 }, { size: [0.1, 0.07, 0.12], at: [0.265, M - 0.115, 0], colour: snow },
    ...both<Lump>((side) => [{ size: [0.15, 0.12, 0.13], at: [0.12, M - 0.14, side * 0.2], colour: snow, fluff: 1.7 }]),
  ],
  paints: [...both<Paint>((side) => [{ size: [0.36, 0.25, 0.21], at: [0.05, M + 0.2, side * 0.26], colour: smoke, soft: 0.3 }]), { size: [0.3, 0.38, 0.4], at: [-0.3, M + 0.1, 0], colour: smoke, soft: 0.3 }],
  eyes: { iris: 0x3f9bd0, size: 0.09, y: M + 0.02, z: 0.135, lid: 0x9a949c }, nose: { colour: 0xe58c92, y: M - 0.075, size: 0.028 },
  smile: { y: M - 0.13, wide: 0.075, lift: 0.028, colour: 0x8f5a60 }, blush: 0xf2b8c0, mouth: 0xd4727a,
}, () => [
  ...both((side) => [
    ...wear(1.4, cone(0.125, 0.27, [-0.01, M + 0.35, side * 0.22], smoke, [side * 0.32, 0, 0])), ...wear(0.95, cone(0.082, 0.19, [0.055, M + 0.335, side * 0.219], 0xd99a9c, [side * 0.32, 0, 0])),
    ...[0, 1, 2].flatMap((n) => wear(0.5, lock([[0.27, M - 0.085 - n * 0.026, side * 0.09], [0.28, M - 0.07 - n * 0.045, side * 0.22], [0.22, M - 0.09 - n * 0.075, side * 0.37]], 0.003, 0xffffff))),
  ]),
  ...bow(0xee9dbd, [0.13, M + 0.33, 0.21], 0.085),
]);
const toby = () => face({
  lumps: [{ size: [0.32, 0.32, 0.35], at: [0, M, 0], colour: bear, fluff: 1.45 }, { size: [0.13, 0.14, 0.165], at: [0.25, M - 0.1, 0], colour: cream, fluff: 1.05 }],
  nose: { colour: 0x4d2c28, y: M - 0.035, size: 0.056 }, smile: { y: M - 0.135, wide: 0.085, lift: 0.032, colour: 0x3a2420 }, mouth: 0x6b3530, melt: 0.014,
}, (front) => [
  ...both((side) => [
    ...wear(0, ball(0.04, [front(M + 0.055, side * 0.142) + 0.006, M + 0.055, side * 0.142], 0x120a08, undefined, 16), ball([0.006, 0.01, 0.01], [front(M + 0.055, side * 0.142) + 0.042, M + 0.072, side * 0.142 + 0.012], 0xffffff)),
    ...wear(1.45, ball([0.07, 0.115, 0.115], [-0.02, M + 0.27, side * 0.27], bear, undefined, 18)), ...wear(1.02, ball([0.04, 0.075, 0.075], [0.035, M + 0.268, side * 0.268], cream)),
  ]),
  ...brows(front, 0x4a2512, M + 0.155, 0.135, 0.009, 0.034, 0.014),
  ...Array.from({ length: 9 }, (_, n) => 0.35 + n * 0.2).flatMap((a) => wear(0.8, rod(0.004, 0.004, 0.03, [Math.cos(a) * 0.335, M + Math.sin(a) * 0.335, 0], 0x3f210f, [Math.PI / 2, 0, 0]))),
]);
const coco = () => face({
  lumps: [
    { size: [0.3, 0.31, 0.32], at: [0, M + 0.02, 0], colour: squirrel, fluff: 1.35 }, { size: [0.13, 0.08, 0.11], at: [0.26, M - 0.085, 0], colour: cream, fluff: 1.05 },
    ...both<Lump>((side) => [{ size: [0.17, 0.125, 0.15], at: [0.11, M - 0.12, side * 0.2], colour: squirrel, fluff: 1.5 }, { size: [0.13, 0.085, 0.14], at: [0.17, M - 0.2, side * 0.12], colour: cream }]),
  ],
  paints: both<Paint>((side) => [{ size: [0.2, 0.125, 0.11], at: [0.25, M + 0.075, side * 0.15], colour: cream, soft: 0.15 }]),
  eyes: { iris: 0x6d3414, size: 0.08, y: M + 0.07, z: 0.145, lid: 0xd9b27c }, nose: { colour: 0xa9695a, y: M - 0.035, size: 0.04 },
  smile: { y: M - 0.115, wide: 0.1, lift: 0.035, colour: 0x5e3020 }, mouth: 0xb4524c,
}, (front) => [
  ...both((side) => [
    ...wear(1.5, cone(0.078, 0.26, [-0.02, M + 0.37, side * 0.2], squirrel, [side * 0.16, 0, 0]), cone(0.03, 0.13, [-0.02, M + 0.53, side * 0.226], 0x8a3f14, [side * 0.16, 0, 0])),
    ...wear(0.95, cone(0.046, 0.17, [0.032, M + 0.35, side * 0.198], 0xb97a70, [side * 0.16, 0, 0])), ...wear(0.2, block([0.012, 0.03, 0.022], [front(M - 0.135, 0) + 0.002, M - 0.135, side * 0.012], 0xfffbf0, undefined, 0.005)),
  ]),
  ...wear(2, ball([0.08, 0.05, 0.05], [0.02, M + 0.325, 0], squirrel)),
]);
const nina = () => face({
  lumps: [
    { size: [0.31, 0.31, 0.34], at: [0, M, 0], colour: sand, fluff: 1.5 }, { size: [0.1, 0.075, 0.12], at: [0.27, M - 0.1, 0], colour: 0xecdcc0, fluff: 1.05 },
    ...both<Lump>((side) => [{ size: [0.15, 0.11, 0.13], at: [0.14, M - 0.14, side * 0.19], colour: 0xe6d3b0 }]),
  ],
  eyes: { iris: 0x8a4c1c, size: 0.084, y: M + 0.045, z: 0.142, lid: 0xc9ac84 }, nose: { colour: 0xe0979a, y: M - 0.06, size: 0.03 },
  smile: { y: M - 0.13, wide: 0.1, lift: 0.036, colour: 0x8f5a4c }, blush: 0xe9a096, mouth: 0xc4646a,
}, (front) => [
  ...both((side) => [
    ...wear(1.6, ball([0.1, 0.09, 0.15], [-0.03, M + 0.27, side * 0.22], sand, [side * 0.55, 0, 0], 18), ball([0.075, 0.33, 0.1], [-0.03, M - 0.06, side * 0.4], sand, [side * -0.16, 0, 0], 22)),
    ...wear(0.95, ball([0.05, 0.24, 0.06], [0.01, M - 0.12, side * 0.375], 0xcf8f88, [side * -0.16, 0, 0])),
  ]),
  ...brows(front, 0xb08a5c, M + 0.17, 0.14, 0.008, 0.035),
  ...daisy([0.14, M + 0.3, -0.21], 0.085, 0xf3cfe6),
]);
const SKY = 0x58ace0;
function robi(): Head {
  return { mouth: { at: [0.33, M - 0.1, 0], colour: 0x3fd0ff }, shapes: [
    ...wear(PLASTIC, bean([0.31, 0.285, 0.345], [0, M + 0.01, 0], 0xf1f2f4, 2.6), ball([0.07, 0.03, 0.07], [0, M + 0.29, 0], 0xc9ccd6), rod(0.012, 0.014, 0.14, [0, M + 0.36, 0], 0xa9adbb)),
    ...wear(0.05, bean([0.2, 0.19, 0.265], [0.135, M + 0.005, 0], 0x07080c, 3.4)),
    ...glow(ball(0.045, [0, M + 0.45, 0], 0x2a9cff), cord([-1, -0.5, 0, 0.5, 1].map((k): Vec => [0.335, M - 0.095 + 0.03 * k * k, k * 0.055]), 0.011, 0x1fa8dc)),
    ...both((side) => [
      ...glow(ball([0.012, 0.052, 0.045], [0.332, M + 0.035, side * 0.125], 0x1fa8dc)),
      ...wear(PLASTIC, rod(0.13, 0.13, 0.07, [0, M, side * 0.35], SKY, [Math.PI / 2, 0, 0]), rod(0.092, 0.092, 0.08, [0, M, side * 0.355], 0x74bfe9, [Math.PI / 2, 0, 0])),
    ]),
  ] };
}
const honguito = () => face({
  lumps: [{ size: [0.25, 0.36, 0.27], at: [0, M - 0.05, 0], colour: mushroom, fluff: 0.92 }],
  eyes: { iris: 0x4a2412, size: 0.068, y: M - 0.02, z: 0.118, lid: 0xd8c096 }, blush: 0xef8f80, smile: { y: M - 0.12, wide: 0.034, lift: 0.014, colour: 0x5a2420 }, mouth: 0x8e2a2c,
}, () => {
  const CAP: Vec = [0.5, 0.42, 0.52];
  const tilt = 0.24;
  const spots: [number, number, number][] = [[0.35, 0.85, 0.1], [-0.55, 1, 0.1], [1.35, 1.15, 0.075], [2.3, 0.8, 0.1], [3.3, 1.1, 0.085], [4.3, 0.85, 0.105], [5.2, 1.25, 0.06], [0, 0.12, 0.09], [2.9, 0.5, 0.06], [0.45, 1.32, 0.05]];
  const top = [
    ...wear(0.75, dome(CAP, [0, 0, 0], 0xb52a28, undefined, 0.53)), ...wear(CLOTH, ball([0.47, 0.035, 0.49], [0, -0.03, 0], 0xcdb390)),
    ...Array.from({ length: 46 }, (_, n) => (n * Math.PI) / 23).flatMap((a) => wear(CLOTH, block([0.24, 0.03, 0.007], [Math.cos(a) * 0.325, -0.05, Math.sin(a) * 0.34], 0xe2cdab, [0, -a, 0], 0.003))),
    ...spots.flatMap(([turn, down, size]) => {
      const out: Vec = [Math.sin(down) * Math.cos(turn), Math.cos(down), Math.sin(down) * Math.sin(turn)];
      const lie = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(out[0] / CAP[0], out[1] / CAP[1], out[2] / CAP[2]).normalize()));
      return wear(CLOTH, ball([size, 0.016, size], [out[0] * CAP[0], out[1] * CAP[1], out[2] * CAP[2]], 0xead9b8, [lie.x, lie.y, lie.z], 18));
    }),
  ];
  return top.map((shape) => shape.rotateZ(tilt).translate(-0.05, M + 0.15, 0));
});
const naranjito = () => face({
  lumps: [
    { size: [0.3, 0.32, 0.33], at: [0, M, 0], colour: dragon, fluff: SCALES }, { size: [0.17, 0.1, 0.17], at: [0.26, M - 0.09, 0], colour: dragon, fluff: SCALES }, { size: [0.15, 0.08, 0.17], at: [0.2, M - 0.18, 0], colour: 0xe8a457, fluff: SKIN },
    ...both<Lump>((side) => [{ size: [0.09, 0.05, 0.1], at: [0.23, M + 0.17, side * 0.14], colour: dragon, fluff: SCALES }]),
  ],
  eyes: { iris: 0x2f86b4, size: 0.09, y: M + 0.055, z: 0.145, lid: 0xc9621c }, smile: { y: M - 0.145, wide: 0.15, lift: 0.045, colour: 0x7a3210 }, mouth: 0xa8432c,
}, (front) => [
  ...both((side) => [
    ...wear(0.6, ball([0.012, 0.02, 0.016], [front(M - 0.045, side * 0.06), M - 0.045, side * 0.06], 0x4a1a08, [side * 0.4, 0, 0])),
    ...wear(0.4, lock([[-0.02, M + 0.24, side * 0.2], [0, M + 0.35, side * 0.29], [0.03, M + 0.47, side * 0.28]], 0.055, gold)),
    ...wear(SKIN, cutout((s) => { s.moveTo(0, 0.04); s.quadraticCurveTo(0.12, 0.1, 0.19, 0.06); s.quadraticCurveTo(0.13, -0.05, 0, -0.06); }, 0.022, [-0.04, M + 0.08, side * 0.3], dragon, [0, side > 0 ? -2 : 2, 0])),
  ]),
  ...[0.5, 1.05, 1.6, 2.1, 2.6, 3.1].flatMap((a, n) => wear(0.4, cone(0.042, n === 1 ? 0.17 : 0.11, [Math.cos(a) * 0.33, M + Math.sin(a) * 0.35, 0], gold, [0, 0, a - Math.PI / 2]))),
]);
const HUMAN: Lump[] = [{ size: [0.285, 0.3, 0.29], at: [0, M + 0.02, 0], colour: 0, fluff: SKIN }, { size: [0.17, 0.12, 0.17], at: [0.11, M - 0.16, 0], colour: 0, fluff: SKIN }];
const flesh = (colour: Colour, more: Omit<Lump, "colour" | "fluff">[] = []): Lump[] => [...HUMAN, ...more].map((lump) => ({ ...lump, colour, fluff: SKIN }));
/** Nariz de persona: puente, punta y aletas en una sola pieza. */
function noseOf(front: (y: number, z: number) => number, colour: Colour, tip: number, size: number) {
  const x = front(tip, 0);
  return carve([x + size * 0.2, tip + size * 0.5, 0], [
    { size: [size * 0.85, size * 0.8, size * 0.85], at: [x + size * 0.45, tip, 0], colour, fluff: SKIN }, { size: [size * 0.55, size * 1.7, size * 0.5], at: [x + size * 0.05, tip + size * 1.1, 0], colour, fluff: SKIN },
    ...both<Lump>((side) => [{ size: [size * 0.55, size * 0.5, size * 0.5], at: [x + size * 0.1, tip - size * 0.1, side * size * 0.75], colour, fluff: SKIN }]),
  ], size * 0.22).skin([], 20);
}
const earOf = (colour: Colour, z: number) => both((side) => wear(SKIN, ball([0.028, 0.068, 0.045], [-0.01, M - 0.01, side * z], colour, [0, side * -0.5, 0.1], 14), ball([0.012, 0.04, 0.024], [0.014, M - 0.01, side * (z + 0.008)], 0xc0745a, [0, side * -0.5, 0.1])));
function lucy() {
  const [skin, brown, light] = [0xe9ab86, 0x8a6136, 0xb98f55];
  return face({
    lumps: flesh(skin, both((side) => [{ size: [0.09, 0.08, 0.09], at: [0.17, M - 0.09, side * 0.13] }])),
    paints: [{ size: [0.4, 0.3, 0.4], at: [-0.23, M + 0.14, 0], colour: brown, soft: 0.08 }, { size: [0.22, 0.24, 0.3], at: [-0.28, M - 0.03, 0], colour: brown, soft: 0.08 }], blush: 0xe07a68,
    eyes: { iris: 0x6a3616, size: 0.077, y: M + 0.035, z: 0.122, lid: 0xd79473 }, smile: { y: M - 0.148, wide: 0.058, lift: 0.018, colour: 0x9c4a40 }, mouth: 0xc9655c,
  }, (front) => [
    noseOf(front, 0xe59f7e, M - 0.06, 0.026), ...earOf(skin, 0.285), ...brows(front, 0x5e3d20, M + 0.15, 0.12, 0.011, 0.04),
    ...parted([0.3, 0.315, 0.305], [-0.01, M + 0.025, 0], 0.062, [brown, 0x9d7443, light, 0x957043, 0xc9a368]),
    ...both((side) => wear(0.38, lock([[0.2, M + 0.2, side * 0.17], [0.19, M + 0.06, side * 0.285], [0.17, M - 0.12, side * 0.28], [0.2, M - 0.24, side * 0.25]], 0.017, light))),
    ...Array.from({ length: 9 }, (_, n) => {
      const t = n / 8;
      return wear(0.4, ball([0.052 - t * 0.012, 0.07, 0.042 - t * 0.008], [-0.24 + Math.sin(t * 1.5) * 0.36, M - 0.16 - t * 0.42, 0.13 + Math.sin(t * Math.PI * 0.7) * 0.13], [brown, light, 0x9d7443][n % 3], [n % 2 ? 0.75 : -0.75, 0, 0.3], 14));
    }).flat(),
    ...wear(LEATHER, hoop(0.026, 0.014, [0.125, M - 0.62, 0.245], 0x5a2c1c, [Math.PI / 2, 0, 0])), ...wear(0.4, lock([[0.125, M - 0.62, 0.245], [0.135, M - 0.68, 0.247], [0.13, M - 0.76, 0.245]], 0.034, light)),
  ]);
}
function yanero() {
  const [skin, black] = [0xdc9a76, 0x121114];
  return face({
    lumps: flesh(skin, [{ size: [0.09, 0.07, 0.1], at: [0.2, M - 0.23, 0] }]), detail: 60,
    paints: [
      { size: [0.4, 0.3, 0.4], at: [-0.2, M + 0.15, 0], colour: black, fluff: 1.1, soft: 0.06 }, { size: [0.2, 0.2, 0.3], at: [-0.28, M - 0.03, 0], colour: black, fluff: 1.1, soft: 0.1 },
      { size: [0.3, 0.145, 0.34], at: [0.2, M - 0.265, 0], colour: black, fluff: 1.25, soft: 0.1 }, ...both<Paint>((side) => [{ size: [0.13, 0.2, 0.07], at: [0.06, M - 0.1, side * 0.275], colour: black, fluff: 1.12, soft: 0.2 }]),
      { size: [0.12, 0.024, 0.085], at: [0.29, M - 0.112, 0], colour: black, fluff: 1.05, soft: 0.25 }, { size: [0.12, 0.022, 0.06], at: [0.3, M - 0.152, 0], colour: 0xc47a62, fluff: SKIN, soft: 0.25 },
    ],
    eyes: { iris: 0x4a4038, size: 0.066, y: M + 0.045, z: 0.112, lid: 0xc98560 }, smile: { y: M - 0.148, wide: 0.066, lift: 0.014, colour: 0x6e342a }, mouth: 0xb0584c,
  }, (front) => [
    noseOf(front, 0xd98f6c, M - 0.055, 0.033), ...earOf(skin, 0.295), ...brows(front, black, M + 0.143, 0.112, 0.017, 0.05, 0.004),
    ...quiff(carve([-0.03, M + 0.1, 0], [
      { size: [0.12, 0.1, 0.17], at: [0.17, M + 0.31, -0.05], colour: black, fluff: SHEEN }, { size: [0.13, 0.08, 0.13], at: [0.12, M + 0.28, 0.1], colour: black, fluff: SHEEN },
      { size: [0.25, 0.12, 0.25], at: [-0.03, M + 0.24, 0], colour: black, fluff: SHEEN }, { size: [0.2, 0.27, 0.27], at: [-0.13, M + 0.07, 0], colour: black, fluff: SHEEN },
    ], 0.02), [0x1a191d, 0x232228, 0x141316]),
  ]);
}

/** Gorro de punto con dos pompones y un osito cosido. */
function beanie(wool: Colour, fluffy: Colour) {
  const RIM = M + 0.19;
  return [
    ...wear(CLOTH, dome([0.325, 0.31, 0.33], [-0.015, RIM - 0.02, 0], wool)),
    ...Array.from({ length: 44 }, (_, n) => (n * Math.PI) / 22).flatMap((a) => wear(CLOTH, pill(0.027, 0.085, [-0.01 + Math.cos(a) * 0.322, RIM + 0.012, Math.sin(a) * 0.322], wool, undefined, 7))), // vuelta de canalé
    ...both((side) => wear(2, ball(0.105, [-0.03, M + 0.45, side * 0.235], fluffy, undefined, 18))),
    ...wear(CLOTH, ball([0.02, 0.05, 0.055], [0.322, RIM + 0.012, -0.13], gold, [0, 0.38, 0]), ...both((side) => [ball([0.018, 0.02, 0.02], [0.322 + side * 0.016, RIM + 0.056, -0.13 + side * 0.04], gold)]), ball([0.012, 0.018, 0.022], [0.342, RIM - 0.002, -0.137], 0xf3dfb0)),
  ];
}
function akan() {
  const [skin, brown] = [0xf0b795, 0x3a241a];
  return face({
    lumps: flesh(skin, both((side) => [{ size: [0.12, 0.105, 0.12], at: [0.15, M - 0.1, side * 0.15] }])),
    paints: [{ size: [0.4, 0.3, 0.4], at: [-0.24, M + 0.08, 0], colour: brown, soft: 0.08 }], blush: 0xec8a78,
    eyes: { iris: 0x4a2716, size: 0.082, y: M + 0.012, z: 0.125, lid: 0xe09f7e }, smile: { y: M - 0.15, wide: 0.05, lift: 0.02, colour: 0x9c4a40 }, mouth: 0xb9443f,
  }, (front) => [
    noseOf(front, 0xeca684, M - 0.066, 0.023), ...earOf(skin, 0.29), ...brows(front, brown, M + 0.108, 0.12, 0.009, 0.034),
    ...both((side) => wear(0.45, ball([0.05, 0.085, 0.022], [0.085, M + 0.075, side * 0.284], brown, [0, side * 0.3, 0]))),
    ...beanie(0xa9b3c1, 0x6f86a6),
  ]);
}
const puky = () => face({
  lumps: [
    { size: [0.31, 0.3, 0.33], at: [0, M, 0], colour: apricot, fluff: 1.6 }, { size: [0.13, 0.085, 0.13], at: [0.27, M - 0.09, 0], colour: snow, fluff: 1.05 },
    ...both<Lump>((side) => [{ size: [0.18, 0.18, 0.15], at: [0.04, M - 0.13, side * 0.24], colour: 0xf3d9ad, fluff: 1.9 }, { size: [0.13, 0.1, 0.12], at: [0.17, M - 0.16, side * 0.1], colour: snow, fluff: 1.4 }]),
  ],
  paints: both<Paint>((side) => [{ size: [0.14, 0.035, 0.055], at: [0.26, M + 0.155, side * 0.115], colour: snow, soft: 0.4 }]),
  nose: { colour: 0x3a211c, y: M - 0.04, size: 0.046 }, smile: { y: M - 0.13, wide: 0.105, lift: 0.045, colour: 0x3a2420 }, mouth: 0xd9707a,
}, (front) => both((side) => [
  ...wear(0, ball(0.048, [front(M + 0.055, side * 0.145) + 0.004, M + 0.055, side * 0.145], 0x120a08, undefined, 16), ball([0.007, 0.013, 0.013], [front(M + 0.055, side * 0.145) + 0.048, M + 0.075, side * 0.145 + 0.014], 0xffffff)),
  ...wear(1.45, ball([0.055, 0.125, 0.09], [-0.02, M + 0.3, side * 0.215], tan, [side * 0.35, 0, 0], 18)), ...wear(0.95, ball([0.03, 0.082, 0.054], [0.028, M + 0.292, side * 0.212], 0xe7a08a, [side * 0.35, 0, 0])),
]));

const HEADS: Record<CharacterId, () => Head> = { meymey, mimi, toby, coco, nina, robi, honguito, naranjito, lucy, yanero, akan, puky };
export const headOf = (id: CharacterId): Head => HEADS[id]();

const [RED, NAVY] = [0xb81d28, 0x26345f];
const paw = ([x, y, z]: Vec, size: number, colour: Colour, way: 1 | -1) => [ball([size * 0.25, size * 0.4, size * 0.5], [x, y - size * 0.25, z], colour), ...[-0.55, -0.18, 0.18, 0.55].map((k) => ball([size * 0.25, size * 0.24, size * 0.17], [x + way * 0.001, y + size * (Math.abs(k) > 0.4 ? 0.22 : 0.45), z + k * size], colour))];
/** Mochila con tapa, bolsillo y asas. */
const pack = (colour: Colour, dark: Colour, [l, h, w]: Vec) => wear(LEATHER, block([l, h, w], [-0.24, 0.03, 0], colour, undefined, 0.05), block([l * 0.5, h * 0.42, w * 0.7], [-0.24 - l * 0.45, -0.03, 0], colour, undefined, 0.03), block([l * 1.05, 0.022, w * 1.02], [-0.24, 0.07, 0], dark, undefined, 0.01), hoop(0.035, 0.009, [-0.24, 0.03 + h / 2, 0], dark, [0, Math.PI / 2, 0]));
const straps = (colour: Colour) => both((side) => wear(LEATHER, cord([[-0.08, 0.2, side * 0.12], [0.1, 0.17, side * 0.125], [0.19, 0.04, side * 0.135], [0.13, -0.13, side * 0.17], [-0.06, -0.15, side * 0.19]], 0.021, colour)));

/** Lo que cada uno lleva detrás: cola, mochila o alas. Origen en el centro del torso. */
export function backOf(id: CharacterId): Shape[] {
  switch (id) {
    case "meymey": return [
      ...pack(0xb5161f, 0x7c0f16, [0.14, 0.27, 0.3]), ...wear(0.7, ...paw([-0.385, 0, 0], 0.075, 0xffffff, -1)),
      ...wear(1.9, lock([[-0.14, -0.18, 0], [-0.32, -0.2, 0], [-0.46, -0.08, 0], [-0.46, 0.1, 0]], 0.075, ink, 0.9), ball([0.055, 0.09, 0.055], [-0.45, 0.12, 0], snow, [0, 0, -0.1])),
    ];
    case "mimi": return wear(1.8, lock([[-0.12, -0.18, 0], [-0.3, -0.16, 0.03], [-0.38, 0.04, 0.05], [-0.36, 0.24, 0.03]], 0.066, smoke, 0.9), ball([0.056, 0.08, 0.056], [-0.36, 0.26, 0.03], snow));
    case "toby": return wear(1.7, ball(0.078, [-0.23, -0.15, 0], bear));
    case "coco": return [
      ...pack(0xd9a916, 0xa67c0c, [0.13, 0.27, 0.27]),
      ...wear(3, lock([[-0.12, -0.2, 0], [-0.38, -0.2, 0], [-0.5, 0.05, 0], [-0.48, 0.38, 0], [-0.58, 0.6, 0], [-0.76, 0.56, 0], [-0.8, 0.42, 0]], 0.15, 0xb2581f, 1)),
    ];
    case "nina": return wear(2, ball(0.085, [-0.27, -0.15, 0], sand));
    case "akan": return wear(CLOTH, ball([0.1, 0.09, 0.17], [-0.17, 0.15, 0], RED, [0, 0, -0.3], 18), ball([0.07, 0.03, 0.13], [-0.16, 0.225, 0], NAVY));
    case "puky": return wear(2.1, lock([[-0.12, -0.17, -0.04], [-0.24, -0.18, 0.07], [-0.27, -0.09, 0.16], [-0.28, 0.05, 0.13], [-0.28, 0.1, 0.01], [-0.29, 0.03, -0.07], [-0.3, -0.05, -0.01]], 0.078, 0xf3dcb4, 0.9));
    case "robi": return wear(0.6, hoop(0.2, 0.003, [0, -0.03, 0], 0xb9bcc6, [Math.PI / 2, 0, 0]));
    case "naranjito": return [
      ...wear(SCALES, lock([[-0.08, -0.17, 0], [-0.3, -0.27, 0], [-0.52, -0.22, 0.02], [-0.64, -0.02, 0.04]], 0.105, dragon, 0.6)),
      ...[[-0.2, 0.12, 0.5], [-0.215, 0.02, 0.3], [-0.24, -0.08, 0], [-0.34, -0.165, -0.3], [-0.46, -0.165, -0.1], [-0.56, -0.1, 0.4]].flatMap(([x, y, turn]) => wear(0.4, cone(0.034, 0.09, [x, y, 0], gold, [0, 0, 1.2 - turn]))),
      ...both((side) => wear(SKIN, cutout((s) => { s.moveTo(0, 0); s.quadraticCurveTo(0.08, 0.24, 0.2, 0.25); s.quadraticCurveTo(0.36, 0.16, 0.42, -0.06); s.quadraticCurveTo(0.35, 0.02, 0.3, -0.07); s.quadraticCurveTo(0.24, 0.01, 0.18, -0.09); s.quadraticCurveTo(0.12, 0, 0, -0.06); }, 0.016, [-0.16, 0.1, side * 0.09], 0xd9601a, [0, side > 0 ? -2.1 : 2.1, 0]),
        ...[[0.2, 0.25], [0.3, -0.04], [0.18, -0.06]].map(([a, b]) => { const c = Math.cos(2.1); const s = Math.sin(2.1); return cord([[-0.16, 0.1, side * 0.09], [-0.16 + a * c, 0.1 + b, side * (0.09 + a * s)]], 0.009, 0xb54c14); }))),
    ];
    default: return [];
  }
}
/** Lo que llevan al cuello o en el pecho; origen en el centro del torso. */
export function frontOf(id: CharacterId): Shape[] {
  switch (id) {
    case "meymey": return [...straps(0xb5161f), ...wear(LEATHER, hoop(0.15, 0.024, [0.01, 0.2, 0], 0xb5161f, [Math.PI / 2, 0.12, 0])), ...wear(0.2, rod(0.04, 0.04, 0.012, [0.205, 0.115, 0], 0xd0a03a, [0, 0, Math.PI / 2])), ...wear(0.6, ...paw([0.212, 0.115, 0], 0.038, 0x241a12, 1))];
    case "coco": return straps(0xd9a916);
    case "akan": return [
      ...[[0.115, 0.152], [0.045, 0.172], [-0.03, 0.184], [-0.105, 0.184], [-0.175, 0.172]].flatMap(([y, out]) => wear(CLOTH, hoop(out, 0.042, [0, y, 0], RED, [Math.PI / 2, 0, 0]))), // chaqueta acolchada
      ...wear(CLOTH, hoop(0.115, 0.034, [0.01, 0.2, 0], NAVY, [Math.PI / 2, 0.12, 0]), cord([[0.19, 0.15, 0], [0.222, 0.045, 0], [0.232, -0.06, 0], [0.222, -0.2, 0]], 0.009, 0x8f1620)),
      ...wear(CLOTH, cutout((s) => { for (let n = 0; n < 6; n++) { const a = (n * Math.PI) / 3; if (n) s.lineTo(Math.cos(a) * 0.042, Math.sin(a) * 0.042); else s.moveTo(0.042, 0); } }, 0.014, [0.2, 0.062, -0.1], NAVY, [0, Math.PI / 2 + 0.45, 0])),
      ...wear(0.5, ...[[-1, 0.35], [1, -0.35]].map(([way, turn]) => cord([[0.212 - way * 0.007, 0.042, -0.105 - way * 0.015], [0.212, 0.084, -0.105 - turn * 0.004]], 0.0045, 0xdfe4f0)), cord([[0.216, 0.057, -0.096], [0.208, 0.057, -0.114]], 0.004, 0xdfe4f0)), // la A del parche
    ];
    case "puky": return wear(2.2, ball([0.14, 0.2, 0.2], [0.075, 0.06, 0], snow, undefined, 22), ball([0.12, 0.13, 0.15], [0.09, -0.1, 0], snow, undefined, 18));
    case "toby": return [
      ...[0, 1, 2].flatMap((n) => wear(CLOTH, hoop(0.185 - n * 0.012, 0.036, [0, 0.145 + n * 0.042, 0], n % 2 ? 0x7fa374 : 0x8cb081, [Math.PI / 2, 0.1, 0]))), ...wear(CLOTH, block([0.045, 0.25, 0.12], [0.205, 0.02, 0.085], 0x86aa7b, [0, 0, 0.06], 0.02)),
      ...[-0.03, 0, 0.03].flatMap((z) => wear(CLOTH, rod(0.006, 0.006, 0.23, [0.23, 0.02, 0.085 + z], 0x739a68, [0, 0, 0.06]))),
    ];
    case "robi": return [...wear(PLASTIC, block([0.02, 0.11, 0.11], [0.2, 0.09, 0], 0xe5862c, undefined, 0.02), block([0.022, 0.09, 0.09], [0.204, 0.09, 0], 0x55200f, undefined, 0.015)), ...glow(...paw([0.216, 0.09, 0], 0.048, 0xb8660f, 1))];
    case "naranjito": return [-0.16, -0.11, -0.06, -0.01, 0.04, 0.09, 0.14].flatMap((y) => { const wide = 0.115 * Math.sqrt(1 - ((y + 0.02) / 0.24) ** 2); return wear(SKIN, cord([-1, 0, 1].map((k): Vec => [0.187 * Math.sqrt(Math.max(0.05, 1 - (y / 0.25) ** 2 - ((k * wide) / 0.215) ** 2)) + 0.006, y - 0.008 * (1 - k * k), k * wide]), 0.005, 0xc99a5c)); });
    case "nina": return [
      ...wear(CLOTH, hoop(0.115, 0.012, [0.01, 0.2, 0], 0xf0e6d2, [Math.PI / 2, 0, 0]), hoop(0.2, 0.014, [0, -0.06, 0], 0xa384c4, [Math.PI / 2, 0, 0])), ...bow(0xa384c4, [0.21, -0.055, 0], 0.036),
      ...[0.05, 0.11].flatMap((y) => wear(0.3, ball([0.01, 0.015, 0.015], [0.192, y, 0], 0xe0a0a0))),
      ...Array.from({ length: 34 }, (_, n) => { const [a, t] = [n * 2.4, ((n * 7) % 34) / 34]; const out = 0.2 + t * 0.105; return wear(CLOTH, ball([0.013, 0.013, 0.013], [Math.cos(a) * out, -0.1 - t * 0.21, Math.sin(a) * out], [0xeaa6a0, 0x8a5fc0, 0xf0c47a, 0x7f9a62][n % 4], undefined, 5)); }).flat(),
    ];
    case "lucy": return [...wear(LEATHER, hoop(0.11, 0.005, [0.02, 0.19, 0], 0x2c1a14, [Math.PI / 2, 0.35, 0])), ...wear(0.3, block([0.016, 0.05, 0.062], [0.176, -0.15, 0], 0x9b9ba2, undefined, 0.008))];
    case "yanero": return [...wear(0.25, cord([[-0.06, 0.22, 0.1], [0.1, 0.19, 0.1], [0.19, 0.08, 0.02], [0.19, 0.08, -0.02], [0.1, 0.19, -0.1], [-0.06, 0.22, -0.1]], 0.0055, 0xb9bcc4), block([0.012, 0.062, 0.036], [0.202, 0.045, 0], 0xaeb1b9, [0, 0, 0.12], 0.006))];
    default: return [];
  }
}
