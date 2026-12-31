// El monoplaza, montado por piezas: morro, alerones, costados y adorno. Diseño propio, sin copiar ningún coche real.
import * as THREE from "three";
import { canvasTexture } from "./landscape";
import { ROSTER, type Build, type Character, type CharacterId } from "./roster";
import { buildDriver } from "./toon";
import { ball, block, cone, cord, cutout, dome, heart, hoop, lathe, loft, pill, rod, toonMesh, type Cut, type Vec } from "./toonParts";

type Shape = THREE.BufferGeometry;
type Paint = Character["paint"];
type Maker = (paint: Paint) => Shape[];
const [TYRE, RIM, CARBON] = [0x17171a, 0xd4d8de, 0x17181c];
const [FRONT_AXLE, REAR_AXLE] = [1.62, -1.55];
const [FRONT_RADIUS, REAR_RADIUS] = [0.4, 0.48];
const both = (make: (side: 1 | -1) => Shape[]) => [...make(1), ...make(-1)];
const LYING: Vec = [Math.PI / 2, 0, 0]; // un recorte acostado, visto desde arriba

/** El morro sale de la carrocería con su mismo corte. */
const ROOT: Cut = [1.2, 0.43, 0.2, 0.3, 3];
const NOSES: Record<Build["morro"], Maker> = {
  redondo: ([main, second]) => [loft([ROOT, [1.8, 0.4, 0.17, 0.26, 2.6], [2.3, 0.36, 0.13, 0.21, 2.2], [2.56, 0.34, 0.03, 0.06, 2]], main), ball([0.12, 0.1, 0.17], [2.48, 0.345, 0], second)],
  largo: ([main, second]) => [loft([ROOT, [1.8, 0.4, 0.14, 0.2, 2.6], [2.45, 0.35, 0.08, 0.12, 2.4], [2.86, 0.32, 0.02, 0.04, 2]], main), loft([[1.35, 0.58, 0.03, 0.05], [1.9, 0.52, 0.03, 0.05], [2.6, 0.39, 0.02, 0.03]], second)],
  pala: ([main, second]) => [loft([ROOT, [1.8, 0.37, 0.14, 0.34, 4], [2.35, 0.31, 0.09, 0.4, 5], [2.6, 0.28, 0.04, 0.38, 5]], main), block([0.1, 0.09, 0.8], [2.6, 0.28, 0], second, undefined, 0.04)],
  cohete: ([main, second, detail]) => [loft([ROOT, [1.6, 0.42, 0.19, 0.22, 2], [2.1, 0.4, 0.17, 0.17, 2]], main), loft([[2.08, 0.4, 0.17, 0.17, 2], [2.4, 0.39, 0.12, 0.12, 2], [2.74, 0.38, 0.015, 0.015, 2]], second), hoop(0.172, 0.02, [2.1, 0.4, 0], detail, [0, Math.PI / 2, 0])],
  pico: ([main, second]) => [loft([ROOT, [1.7, 0.43, 0.16, 0.2, 2.2], [2.3, 0.37, 0.09, 0.11, 2], [2.8, 0.25, 0.02, 0.03, 2]], main), loft([[2.42, 0.345, 0.082, 0.1, 2], [2.62, 0.3, 0.055, 0.068, 2], [2.82, 0.243, 0.015, 0.02, 2]], second)],
};
const FRONTS: Record<Build["aleron"], Maker> = {
  nube: ([, second, detail]) => [...[-0.75, -0.38, 0, 0.38, 0.75].map((z, n) => ball([0.24, 0.07, 0.25], [2.42 + (n % 2) * 0.06, 0.2, z], second)), ...both((side) => [ball([0.17, 0.15, 0.06], [2.4, 0.26, side * 0.95], detail)])],
  hueso: ([, second, detail]) => [pill(0.085, 1.45, [2.45, 0.21, 0], second, LYING), ...both((side) => [ball([0.13, 0.12, 0.13], [2.55, 0.23, side * 0.86], second), ball([0.13, 0.12, 0.13], [2.35, 0.23, side * 0.86], second), ball([0.09, 0.04, 0.1], [2.45, 0.33, side * 0.45], detail)])],
  hoja: ([, second, detail]) => both((side) => [
    cutout((s) => { s.moveTo(0, 0); s.quadraticCurveTo(0.45, 0.25, 0.1, 0.98); s.quadraticCurveTo(-0.45, 0.6, 0, 0); }, 0.05, [2.42, 0.22, side * 0.06], second, [side * Math.PI / 2, 0, 0]),
    rod(0.015, 0.022, 0.8, [2.44, 0.28, side * 0.46], detail, LYING),
  ]),
  bigotes: ([, second, detail]) => both((side) => [0, 1, 2].map((n) => cord([[2.3 + n * 0.12, 0.24, side * 0.12], [2.42 + n * 0.12, 0.2 + n * 0.05, side * 0.55], [2.3 + n * 0.14, 0.24 + n * 0.09, side * 0.98]], 0.045, n === 1 ? detail : second))),
  luna: ([, second, detail]) => [cutout((s) => { s.absarc(0, 0, 0.98, -Math.PI / 2, Math.PI / 2, false); s.quadraticCurveTo(0.62, 0, 0, -0.98); }, 0.06, [1.72, 0.21, 0], second, LYING), ...both((side) => [ball([0.16, 0.14, 0.05], [1.82, 0.27, side * 0.97], detail)])],
};
/** Pontón con su toma de aire oscura. */
const pod = (side: 1 | -1, colour: string, cuts: Cut[]) => {
  const [x, y, high, wide, square, z = 0] = cuts[cuts.length - 1];
  return [loft(cuts.map(([a, b, c, d, e, f = 0]) => [a, b, c, d, e, side * f] as Cut), colour), loft([[x - 0.02, y, high * 0.78, wide * 0.8, square, side * z], [x + 0.012, y, high * 0.78, wide * 0.8, square, side * z]], CARBON)];
};
const SIDES: Record<Build["costados"], Maker> = {
  burbuja: ([main, second]) => both((side) => [...pod(side, main, [[-1.65, 0.32, 0.07, 0.07, 2, 0.24], [-1, 0.4, 0.18, 0.2, 2.2, 0.4], [-0.3, 0.43, 0.24, 0.3, 2.3, 0.5], [0.45, 0.45, 0.17, 0.2, 2.4, 0.53]]), hoop(0.17, 0.018, [0.45, 0.45, side * 0.53], second, [0, Math.PI / 2, 0])]),
  turbina: ([main, second, detail]) => both((side) => [...pod(side, main, [[-1.55, 0.4, 0.09, 0.09, 2, 0.3], [-0.9, 0.42, 0.2, 0.2, 2, 0.47], [-0.1, 0.44, 0.24, 0.24, 2, 0.55], [0.42, 0.44, 0.22, 0.22, 2, 0.56]]), hoop(0.215, 0.028, [0.42, 0.44, side * 0.56], second, [0, Math.PI / 2, 0]), cone(0.07, 0.16, [0.47, 0.44, side * 0.56], detail, [0, 0, -Math.PI / 2]),
    ...[0, 1, 2, 3, 4, 5].map((n) => block([0.02, 0.34, 0.035], [0.435, 0.44, side * 0.56], 0x8d93a5, [(n * Math.PI) / 6, 0, 0], 0.008))]),
  caja: ([main, second]) => both((side) => [...pod(side, main, [[-1.6, 0.33, 0.08, 0.1, 3, 0.26], [-0.9, 0.4, 0.18, 0.21, 5, 0.42], [-0.1, 0.44, 0.22, 0.27, 6, 0.52], [0.45, 0.46, 0.19, 0.23, 6, 0.54]]), loft([[-0.95, 0.47, 0.03, 0.01, 4, side * 0.63], [-0.1, 0.5, 0.03, 0.012, 4, side * 0.79], [0.4, 0.51, 0.03, 0.01, 4, side * 0.775]], second)]),
  petalo: ([main, second]) => both((side) => [...pod(side, main, [[-1.6, 0.32, 0.07, 0.07, 2, 0.24], [-0.8, 0.4, 0.19, 0.22, 2.4, 0.42], [0, 0.44, 0.21, 0.26, 2.6, 0.5], [0.45, 0.45, 0.17, 0.2, 2.6, 0.52]]), ...[0, 1, 2].map((n) => ball([0.24, 0.03, 0.12], [0.18 - n * 0.42, 0.65 - n * 0.035, side * (0.5 - n * 0.05)], n === 1 ? main : second, [0, side * 0.35, 0.08]))]),
  aleta: ([main, second]) => both((side) => [...pod(side, main, [[-1.6, 0.32, 0.07, 0.08, 2.4, 0.24], [-0.9, 0.38, 0.15, 0.2, 3, 0.4], [-0.1, 0.42, 0.18, 0.26, 3.4, 0.5], [0.45, 0.43, 0.15, 0.22, 3.4, 0.52]]), ...[0, 1].map((n) => cutout((s) => { s.moveTo(0.25, 0); s.quadraticCurveTo(0, 0.28, -0.32, 0.3); s.quadraticCurveTo(-0.16, 0.12, -0.25, 0); }, 0.022, [-0.1 - n * 0.5, 0.56 - n * 0.05, side * (0.6 - n * 0.06)], second, [side * 0.3, 0, 0]))]),
};
const stays = (colour: string) => both((side) => [rod(0.035, 0.035, 0.55, [-2.08, 0.68, side * 0.24], colour, [0, 0, 0.2])]);
const TAILS: Record<Build["cola"], Maker> = {
  recta: ([main, second, detail]) => [...stays(detail), block([0.42, 0.07, 1.55], [-2.16, 0.95, 0], main, [0, 0, 0.12], 0.03), ...both((side) => [block([0.52, 0.44, 0.06], [-2.14, 0.88, side * 0.78], second, undefined, 0.03)])],
  corazon: ([main, second, detail]) => [...stays(detail), block([0.4, 0.07, 1.45], [-2.16, 0.95, 0], second, [0, 0, 0.12], 0.03), ...both((side) => [cutout(heart(0.3), 0.06, [-2.14, 0.94, side * 0.78], main)])],
  alas: ([, second, detail]) => [...stays(detail), ...both((side) => [cutout((s) => { s.moveTo(0.15, 0); s.quadraticCurveTo(0.12, 0.55, -0.2, 0.95); s.quadraticCurveTo(-0.24, 0.72, -0.34, 0.66); s.quadraticCurveTo(-0.27, 0.45, -0.34, 0.34); s.quadraticCurveTo(-0.24, 0.2, -0.22, 0); }, 0.05, [-2.05, 0.86, side * 0.04], second, [side * 1.2, 0, 0])])],
  arco: ([main, second]) => [hoop(0.72, 0.075, [-2.1, 0.44, 0], main, [0, Math.PI / 2, 0], Math.PI), hoop(0.56, 0.055, [-2.1, 0.44, 0], second, [0, Math.PI / 2, 0], Math.PI)],
  doble: ([main, second, detail]) => [...stays(detail), ...[0, 1].map((n) => block([0.34, 0.065, 1.5 - n * 0.2], [-2.12 - n * 0.06, 0.9 + n * 0.22, 0], n ? second : main, [0, 0, 0.14], 0.03)), ...both((side) => [ball([0.24, 0.27, 0.05], [-2.15, 1, side * 0.75], detail)])],
};
const TOPS: Record<Build["adorno"], Maker> = {
  perro: ([main, second, detail]) => [ball([0.32, 0.24, 0.26], [-0.95, 0.88, 0], main), ...both((side) => [ball([0.13, 0.22, 0.08], [-0.98, 0.9, side * 0.29], detail, [side * 0.35, 0, 0])]), ball([0.05, 0.09, 0.1], [-0.68, 0.96, 0], second)],
  gato: ([main, second]) => [ball([0.32, 0.24, 0.26], [-0.95, 0.86, 0], main), ...both((side) => [cone(0.11, 0.25, [-0.93, 1.13, side * 0.14], main, [side * 0.2, 0, 0]), cone(0.06, 0.15, [-0.88, 1.11, side * 0.14], second, [side * 0.2, 0, 0])])],
  oso: ([main, , detail]) => [ball([0.32, 0.24, 0.28], [-0.95, 0.86, 0], main), ...both((side) => [ball([0.07, 0.12, 0.12], [-0.93, 1.09, side * 0.19], main), ball([0.05, 0.07, 0.07], [-0.88, 1.09, side * 0.19], detail)])],
  ardilla: ([, second, detail]) => [ball([0.3, 0.24, 0.22], [-1, 0.8, 0], second), ball([0.24, 0.32, 0.19], [-1.42, 1, 0], second, [0, 0, 0.3]), ball([0.2, 0.2, 0.17], [-1.38, 1.34, 0], second), ball([0.12, 0.13, 0.11], [-1.2, 1.42, 0], detail)],
  conejo: ([main, second]) => [ball([0.32, 0.24, 0.25], [-0.95, 0.86, 0], main), ...both((side) => [ball([0.07, 0.3, 0.09], [-1.02, 1.24, side * 0.13], main, [side * 0.16, 0, 0.18]), ball([0.05, 0.21, 0.05], [-0.975, 1.23, side * 0.13], second, [side * 0.16, 0, 0.18])])],
  antena: ([main, second, detail]) => [block([0.6, 0.38, 0.46], [-1, 0.84, 0], second, undefined, 0.12), rod(0.025, 0.025, 0.4, [-1, 1.2, 0], main), ball(0.1, [-1, 1.43, 0], detail), ...both((side) => [rod(0.1, 0.1, 0.05, [-1, 0.86, side * 0.24], detail, LYING)])],
  seta: ([main, second]) => [rod(0.14, 0.18, 0.3, [-1, 0.86, 0], main), dome([0.4, 0.33, 0.4], [-1, 0.98, 0], second), ...[[0, 0.32], [0.24, 0.24], [-0.24, 0.24]].map(([x, y]) => ball([0.09, 0.05, 0.09], [-1 + x, 0.98 + y, 0], main, [0, 0, -x * 2.6])), ...both((side) => [ball([0.09, 0.05, 0.08], [-1, 1.2, side * 0.25], main, [side * 0.75, 0, 0])])],
  dragon: ([main, second, detail]) => [ball([0.36, 0.24, 0.25], [-0.98, 0.86, 0], main), ...[0, 1, 2].map((n) => cone(0.09, 0.22, [-0.8 - n * 0.24, 1.1 - n * 0.06, 0], detail, [0, 0, 0.3])), ...both((side) => [cutout((s) => { s.moveTo(0.1, 0); s.quadraticCurveTo(0, 0.42, -0.36, 0.55); s.quadraticCurveTo(-0.3, 0.36, -0.42, 0.24); s.quadraticCurveTo(-0.3, 0.18, -0.3, 0); }, 0.035, [-0.95, 0.88, side * 0.18], second, [side * 0.75, 0, 0])])],
  trenza: ([main, , detail]) => [ball([0.32, 0.24, 0.25], [-0.95, 0.86, 0], main), ...[0, 1, 2, 3].map((n) => ball([0.14, 0.11 - n * 0.012, 0.12 - n * 0.01], [-1.18 - n * 0.17, 0.98 - n * 0.06, 0], detail)), ...both((side) => [ball([0.08, 0.1, 0.13], [-1.88, 0.82, side * 0.11], main, [side * 0.4, 0, 0])])],
  placa: ([main, second, detail]) => [ball([0.34, 0.25, 0.25], [-0.98, 0.86, 0], second), hoop(0.15, 0.022, [-0.72, 0.99, 0], detail, [0, Math.PI / 2, 0]), block([0.05, 0.2, 0.14], [-0.66, 0.84, 0], detail, undefined, 0.02), cutout((s) => { s.moveTo(0.3, 0); s.quadraticCurveTo(-0.05, 0.42, -0.5, 0.44); s.quadraticCurveTo(-0.38, 0.2, -0.42, 0); }, 0.05, [-1.2, 0.96, 0], main)],
  gorro: ([main, second, detail]) => [ball([0.32, 0.27, 0.27], [-0.97, 0.86, 0], main), hoop(0.215, 0.045, [-1.17, 0.86, 0], second, [0, Math.PI / 2, 0]), ball([0.03, 0.06, 0.06], [-0.63, 1, 0.08], detail), ...both((side) => [ball(0.12, [-0.98, 1.16, side * 0.2], main)])],
  rizo: ([main, second, detail]) => [ball([0.34, 0.25, 0.27], [-0.98, 0.86, 0], main), cord([[-1.2, 0.94, 0], [-1.5, 1.1, 0], [-1.56, 1.36, 0], [-1.36, 1.5, 0], [-1.18, 1.38, 0], [-1.24, 1.22, 0]], 0.11, second), ball(0.11, [-1.24, 1.22, 0], second), ...both((side) => [ball([0.07, 0.1, 0.09], [-0.86, 1.1, side * 0.16], detail)])],
};

/** Brazos de suspensión, de la carrocería a la rueda. */
const arms = both((side) => [FRONT_AXLE, REAR_AXLE].flatMap((x) => [[0.36, 0.52], [-0.36, 0.52], [0.36, 0.33], [-0.36, 0.33]].map(([along, y]) => cord([[x + along, y, side * 0.2], [x + along * 0.5, y - 0.005, side * 0.44], [x, y - 0.01, side * 0.72]], 0.019, CARBON))));
/** Alerón de dos planos con derivas, debajo de la pieza elegida. */
const splitter = ([, second]: Paint) => [
  block([0.34, 0.022, 1.84], [2.34, 0.12, 0], CARBON, [0, 0, 0.05], 0.01), block([0.16, 0.02, 1.8], [2.16, 0.18, 0], CARBON, [0, 0, 0.3], 0.01),
  ...both((side) => [block([0.52, 0.2, 0.022], [2.3, 0.2, side * 0.93], second, undefined, 0.01), rod(0.018, 0.018, 0.2, [2.34, 0.23, side * 0.09], CARBON)]),
];
/** Las piezas de un monoplaza sin ruedas, ya pintadas. */
export function shapesOf(build: Build, paint: Paint): Shape[] {
  const [main, second] = paint;
  return [
    block([3.5, 0.035, 1.4], [-0.35, 0.1, 0], CARBON, undefined, 0.015), // suelo
    ...both((side) => [block([2, 0.09, 0.02], [-0.5, 0.15, side * 0.7], CARBON, undefined, 0.008)]),
    ...[-0.45, -0.22, 0, 0.22, 0.45].map((z) => block([0.5, 0.17, 0.018], [-2.1, 0.19, z], CARBON, [0, 0, -0.25], 0.006)), // difusor
    loft([[-2.25, 0.42, 0.09, 0.09, 2], [-1.7, 0.46, 0.17, 0.17, 2.4], [-1.05, 0.5, 0.29, 0.29, 2.8], [-0.4, 0.45, 0.26, 0.42, 3], [0.3, 0.44, 0.23, 0.4, 3], [0.85, 0.435, 0.21, 0.34, 3], ROOT], main),
    loft([[-1.9, 0.6, 0.03, 0.02, 2], [-1.3, 0.72, 0.13, 0.11, 2.2], [-0.78, 0.82, 0.2, 0.2, 2.4], [-0.62, 0.83, 0.18, 0.19, 2.4]], main), // toma de aire y tapa del motor
    ball([0.02, 0.1, 0.12], [-0.6, 0.91, 0], CARBON),
    hoop(0.33, 0.045, [-0.12, 0.68, 0], CARBON, LYING), hoop(0.35, 0.016, [-0.12, 0.72, 0], second, LYING), // borde de la cabina
    ...both((side) => [ball([0.075, 0.05, 0.1], [0.42, 0.79, side * 0.54], main), ball([0.012, 0.036, 0.08], [0.35, 0.79, side * 0.54], 0xcfe4ee), rod(0.012, 0.012, 0.28, [0.42, 0.72, side * 0.43], CARBON, [side * 1.1, 0, 0])]), // espejos
    ...both((side) => [rod(0.055, 0.07, 0.34, [-2.2, 0.5, side * 0.1], 0x8d93a5, [0, 0, Math.PI / 2]), rod(0.045, 0.045, 0.02, [-2.38, 0.5, side * 0.1], CARBON, [0, 0, Math.PI / 2])]), // escapes
    ...arms.map((arm) => arm.clone()), ...splitter(paint),
    ...NOSES[build.morro](paint), ...FRONTS[build.aleron](paint), ...SIDES[build.costados](paint), ...TAILS[build.cola](paint), ...TOPS[build.adorno](paint),
  ];
}
/** Neumático liso con hombros redondos y banda de color, y llanta de metal con diez radios. */
function wheelOf(radius: number, width: number, [main, , detail]: Paint, outwards: 1 | -1) {
  const half = width / 2;
  const edge = outwards * half;
  const dish = [[0.02, -0.7], [0.61, -0.7], [0.61, 0.8], [0.56, 0.82], [0.54, 0.4], [0.02, 0.36]].map(([r, z]): [number, number] => [r * radius, outwards * z * half]);
  const tyre = toonMesh([
    lathe([[0.6, -0.86], [0.74, -1], [0.88, -0.98], [0.965, -0.86], [0.995, -0.66], [1, 0], [0.995, 0.66], [0.965, 0.86], [0.88, 0.98], [0.74, 1], [0.6, 0.86]].map(([r, z]) => [r * radius, z * half]), TYRE),
    hoop(radius * 0.8, 0.009, [0, 0, edge], detail === "#ffffff" ? main : detail),
  ], "goma");
  const rim = toonMesh([
    lathe(outwards > 0 ? dish : dish.reverse(), 0x3a3d44),
    hoop(radius * 0.58, 0.014, [0, 0, edge * 0.86], RIM),
    ...Array.from({ length: 10 }, (_, n) => (n * Math.PI) / 5).map((a) => block([radius * 0.5, 0.03, 0.03], [Math.cos(a) * radius * 0.32, Math.sin(a) * radius * 0.32, edge * 0.7], RIM, [0, 0, a], 0.01)),
    rod(radius * 0.13, radius * 0.13, 0.06, [0, 0, edge * 0.78], detail, LYING),
  ], "metal");
  rim.castShadow = false; // el neumático ya la da
  tyre.add(rim);
  return tyre;
}
/** El dorsal, en un círculo blanco: en el morro y a los lados del alerón. */
const BONNET = 0.632; // alto de la carrocería bajo el dorsal
function numbers(car: THREE.Group, number: number, [main]: Paint) {
  const map = canvasTexture(128, 128, (g) => {
    g.fillStyle = "#ffffff"; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill();
    g.strokeStyle = main; g.lineWidth = 9; g.beginPath(); g.arc(64, 64, 55, 0, 7); g.stroke();
    g.fillStyle = "#2b1b33"; g.font = "900 72px Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(number), 64, 69);
  });
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.4, transparent: true, alphaTest: 0.3, polygonOffset: true, polygonOffsetFactor: -2 });
  const plate = new THREE.CircleGeometry(0.19, 28);
  const spots: [Vec, Vec][] = [[[1, BONNET + 0.012, 0], [-Math.PI / 2, 0, -Math.PI / 2]], [[-0.82, 0.82, 0.235], [0, 0, 0]], [[-0.82, 0.82, -0.235], [0, Math.PI, 0]]];
  for (const [at, turn] of spots) {
    const mesh = new THREE.Mesh(plate, material);
    mesh.position.set(...at);
    mesh.rotation.set(...turn);
    car.add(mesh);
  }
}

/** Un coche completo con su piloto. Mira hacia +x y apoya las ruedas en y = 0. */
export function buildMonoplaza(id: CharacterId, build: Build = ROSTER[id].build) {
  const { paint, number } = ROSTER[id];
  const car = new THREE.Group();
  car.name = `coche-${id}`;
  car.add(toonMesh(shapesOf(build, paint), "laca"));
  const wheels = ([1, -1] as const).flatMap((side) => [[FRONT_AXLE, FRONT_RADIUS, 0.34], [REAR_AXLE, REAR_RADIUS, 0.44]].map(([x, radius, width]) => {
    const wheel = wheelOf(radius, width, paint, side);
    wheel.position.set(x, radius, side * 0.86);
    car.add(wheel);
    return wheel;
  }));
  const driver = buildDriver(id);
  driver.figure.position.set(-0.2, 0.52, 0);
  car.add(driver.figure);
  if (typeof document !== "undefined") numbers(car, number, paint);
  return { car, wheels, driver };
}
export type Monoplaza = ReturnType<typeof buildMonoplaza>;
/** El piloto se inclina en la curva y mira hacia dentro. */
export function leanDriver({ driver }: Monoplaza, turn: number, clock: number) {
  driver.head.rotation.set(-turn * 0.35, -turn * 0.45, Math.sin(clock * 9) * 0.012);
}
