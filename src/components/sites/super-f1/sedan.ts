// Coches de calle genéricos, sin marca: sedán, compacto, camioneta, pickup y cupé. x hacia delante, y arriba, z hacia la derecha. Metros.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const tinted = (geometry: THREE.BufferGeometry, colour: number) => {
  const c = new THREE.Color(colour);
  const n = geometry.getAttribute("position").count;
  return geometry.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
};

type Vec = THREE.Vector3Tuple;
type Model = {
  /** Metros que sube todo menos las ruedas. */ lift: number;
  /** Línea de los hombros: pares [x, altura]. */ shoulder: [number, number][];
  /** Techo: base del parabrisas, borde delantero, borde trasero y base de la luneta. */ cabin: [base: number, front: number, back: number, tail: number];
  roof: number; wheel: number; cladding: boolean; /** Radios de la llanta. */ spokes: number; /** Caja trasera con lona. */ bed?: true;
};
const MODELS: Model[] = [
  { lift: 0, shoulder: [[-2.28, 0.9], [-1.9, 0.98], [-0.5, 0.95], [1, 0.92], [1.7, 0.84], [2.28, 0.7]], cabin: [1.14, 0.24, -1.05, -1.9], roof: 1.43, wheel: 0.33, cladding: false, spokes: 5 },
  { lift: 0.03, shoulder: [[-2.28, 0.98], [-1.7, 1], [0, 0.96], [1.05, 0.95], [1.75, 0.87], [2.28, 0.74]], cabin: [1.25, 0.4, -1.72, -2.16], roof: 1.5, wheel: 0.33, cladding: false, spokes: 9 },
  { lift: 0.14, shoulder: [[-2.28, 1.02], [-1.7, 1.04], [0, 1.01], [1, 1.02], [1.8, 0.98], [2.28, 0.86]], cabin: [1.12, 0.42, -1.75, -2.14], roof: 1.62, wheel: 0.375, cladding: true, spokes: 6 },
  { lift: 0.2, shoulder: [[-2.28, 1.04], [-1.7, 1.05], [-0.6, 1.04], [1, 1.02], [1.8, 1], [2.28, 0.9]], cabin: [1.12, 0.45, -0.5, -0.74], roof: 1.6, wheel: 0.39, cladding: true, spokes: 6, bed: true },
  { lift: -0.02, shoulder: [[-2.28, 0.9], [-1.7, 0.92], [-0.6, 0.86], [0.8, 0.84], [1.6, 0.78], [2.28, 0.62]], cabin: [1.02, 0.06, -0.8, -1.8], roof: 1.29, wheel: 0.345, cladding: false, spokes: 10 },
];
export const KINDS = MODELS.length;

const [END, AXLE, BOTTOM, NOSE] = [2.28, 1.36, 0.2, 0.62]; // NOSE: medio ancho del morro
const { lerp, smoothstep, clamp } = THREE.MathUtils;
function between(pairs: [number, number][], at: number) {
  const i = clamp(pairs.findIndex(([x]) => x >= at), 1, pairs.length - 1);
  const [[a, va], [b, vb]] = [pairs[i - 1], pairs[i]];
  return lerp(va, vb, smoothstep(at, a, b));
}
/** Malla de filas y columnas; el material pinta las dos caras y corrige la luz. `hole`: casillas que se dejan abiertas. */
function grid(rows: number, columns: number, point: (r: number, c: number) => Vec, hole: (r: number, c: number) => boolean = () => false) {
  const [position, index]: number[][] = [[], []];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= columns; c++) {
    position.push(...point(r / rows, c / columns));
    if (r === rows || c === columns || hole((r + 0.5) / rows, (c + 0.5) / columns)) continue;
    const a = r * (columns + 1) + c;
    index.push(a, a + 1, a + columns + 1, a + 1, a + columns + 2, a + columns + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
const bare = (geometry: THREE.BufferGeometry) => { geometry.deleteAttribute("uv"); return geometry; };

/** Costado: ancho de la chapa según la altura, con una arista a media puerta. */
const FLANK: [number, number][] = [[0.2, 0.92], [0.3, 0.97], [0.45, 0.968], [0.6, 0.99], [0.65, 1.004], [0.7, 0.972], [1.1, 0.925]];
function bodyOf({ lift, shoulder, cabin, roof, wheel }: Model) {
  const top = (x: number) => between(shoulder, x);
  const plan = (x: number) => NOSE + (0.9 - NOSE) * Math.sqrt(Math.max(0, 1 - (Math.max(0, Math.abs(x) - 1.8) / (END - 1.8)) ** 2));
  /** Morro y cola se inclinan hacia dentro arriba y abajo. */
  const lean = (x: number, y: number) => x - Math.sign(x) * smoothstep(Math.abs(x), 1.6, END) * (0.5 * Math.max(0, y - 0.5) ** 1.6 + 0.5 * Math.max(0, 0.36 - y));
  const arch = wheel + 0.06;
  /** Aletas: la chapa sale un poco alrededor de cada rueda. */
  const flare = (x: number, y: number) => 0.03 * Math.exp(-(((Math.hypot(Math.abs(x) - AXLE, y + lift - wheel) - arch) / 0.1) ** 2));
  const side = (x: number, y: number, s: number, out = 0): Vec => [lean(x, y) + (Math.abs(x) > 1.9 ? Math.sign(x) * out : 0), y + lift, s * (plan(x) * between(FLANK, y) + flare(x, y) + out)];
  /** Punto del capó o del maletero: `across` va de -1 a 1. */
  const deck = (x: number, across: number, out = 0): Vec => {
    const at = Math.max(1, DECK.findIndex(([, a]) => a <= Math.abs(across)));
    const [[r0, a0], [r1, a1]] = [DECK[at - 1], DECK[at]];
    const y = top(x) + lerp(r1, r0, clamp((Math.abs(across) - a1) / (a0 - a1), 0, 1));
    return [lean(x, y), y + lift + out, plan(x) * between(FLANK, y) * across];
  };
  const low = (x: number) => {
    const from = Math.abs(Math.abs(x) - AXLE);
    return from < arch ? Math.max(BOTTOM, wheel - lift + Math.sqrt(arch ** 2 - from ** 2)) : BOTTOM;
  };
  /** Cabina: `angle` da la vuelta y `t` sube de la cintura al techo. */
  const waist = Math.min(0.9, top(-0.4) - 0.04);
  const cab = (angle: number, t: number, out = 0): Vec => {
    const round = (v: number) => Math.sign(v) * Math.abs(v) ** 0.36;
    const [front, back, half] = [lerp(cabin[0], cabin[1], t), lerp(cabin[3], cabin[2], t), lerp(0.79, 0.59, t ** 1.25) + out];
    return [(front + back) / 2 + ((front - back) / 2 + out) * round(Math.cos(angle)), lerp(waist, roof, t) + lift, half * round(Math.sin(angle))];
  };
  /** Ángulo de la cabina que cae a la distancia `u` del centro (-1 atrás, 1 delante). */
  const angleAt = (u: number) => Math.acos(Math.sign(u) * Math.abs(u) ** (1 / 0.36));
    /** Ventanas: tramo de ángulos y de alturas. Va una por hueco, dando la vuelta desde el parabrisas. */
  const [screen, corner, middle, back] = [Math.asin(0.86 ** (1 / 0.36)), angleAt(0.86), angleAt(0.02), angleAt(-0.05)];
  const panes = [
    [-screen, screen, 0.1, 0.92], [corner, middle, 0.16, 0.88], [back, Math.PI - corner, 0.18, 0.88], [Math.PI - screen, Math.PI + screen, 0.2, 0.9],
    [Math.PI + corner, Math.PI * 2 - back, 0.18, 0.88], [Math.PI * 2 - middle, Math.PI * 2 - corner, 0.16, 0.88],
  ];
  /** Montantes y marcos de la cabina, con las ventanas abiertas. */
  const frame = (out = 0) => {
    const turns = [...new Set(panes.flatMap(([from, to], n) => { const next = panes[n + 1]?.[0] ?? Math.PI * 2 - screen; return [...Array.from({ length: 9 }, (_, i) => lerp(from, to, i / 8)), (to + next) / 2, next]; }))].sort((a, b) => a - b);
    const heights = [0, 0.1, 0.16, 0.18, 0.2, 0.4, 0.65, 0.88, 0.9, 0.92, 1];
    const [angle, height] = [(c: number) => turns[Math.floor(c * (turns.length - 1) + 1e-6)], (r: number) => heights[Math.floor(r * (heights.length - 1) + 1e-6)]];
    const half = [0.5 / (turns.length - 1), 0.5 / (heights.length - 1)];
    return grid(heights.length - 1, turns.length - 1, (r, c) => cab(angle(c), height(r), out), (r, c) => {
      const [a, t] = [(angle(c - half[0]) + angle(c + half[0])) / 2, (height(r - half[1]) + height(r + half[1])) / 2];
      return panes.some(([from, to, low, high]) => a > from && a < to && t > low && t < high);
    });
  };
  return { top, side, low, lean, plan, cab, angleAt, arch, deck, panes, frame, corner };
}

const LEVELS = [0.2, 0.27, 0.35, 0.45, 0.55, 0.61, 0.645, 0.665, 0.7, 0.78];
const DECK: [rise: number, across: number][] = [[-0.035, 0.985], [-0.008, 0.95], [0.008, 0.87], [0.022, 0.6], [0.032, 0.3], [0.036, 0]];

export function paintGeometry(kind = 0) {
  const model = MODELS[kind];
  const { top, side, low, lean, plan, cab, arch, frame } = bodyOf(model);
  // Más cortes en los pasos de rueda y en las esquinas, que es donde curva.
  const cuts = [...new Set([
    ...Array.from({ length: 11 }, (_, i) => -0.9 + i * 0.18),
    ...[1, -1].flatMap((s) => [...Array.from({ length: 13 }, (_, i) => s * AXLE + arch * Math.sin(((i - 6) / 6) * (Math.PI / 2))), ...Array.from({ length: 7 }, (_, i) => s * (1.7 + (END - 1.7) * Math.sin(((i + 1) / 7) * (Math.PI / 2)))), s * (AXLE + arch + 0.002), s * (AXLE - arch - 0.002)]),
  ].map((x) => Math.round(x * 1e4) / 1e4))].sort((a, b) => a - b);
  const section = (x: number): Vec[] => {
    const y = top(x);
    // Donde el morro baja, las filas altas se juntan poco a poco: cortarlas de golpe abolla la aleta.
    const squeeze = Math.min(1, (y - 0.05 - 0.45) / (0.78 - 0.45));
    const flank = LEVELS.map((level) => side(x, Math.max(low(x), level < 0.45 ? level : 0.45 + (level - 0.45) * squeeze), 1));
    const deck = DECK.map(([rise, across]): Vec => [lean(x, y + rise), y + rise + model.lift, plan(x) * between(FLANK, y) * across]);
    const half = [...flank, ...deck];
    return [...half, ...half.slice(0, -1).reverse().map(([a, b, c]): Vec => [a, b, -c])];
  };
  const sections = cuts.map(section);
  const shell = grid(cuts.length - 1, sections[0].length - 1, (r, c) => sections[Math.round(r * (cuts.length - 1))][Math.round(c * (sections[0].length - 1))]);
  const cap = (points: Vec[]) => { // cierra morro y cola uniendo un lado con el otro
    const half = (points.length - 1) / 2;
    return grid(half, 6, (r, c) => { const [x, y, z] = points[Math.round(r * half)]; return [x + Math.sign(x) * 0.03 * (1 - (2 * c - 1) ** 2), y, z * (1 - 2 * c)]; });
  };
  const roof: [number, number][] = [[0, 1], [0.022, 0.93], [0.036, 0.75], [0.044, 0.4], [0.046, 0]];
  return mergeGeometries([
    shell, cap(sections[0]), cap(sections[sections.length - 1]),
    frame(),
    grid(roof.length - 1, 48, (r, c) => {
      const [rise, shrink] = roof[Math.round(r * (roof.length - 1))];
      const [x, y, z] = cab(c * Math.PI * 2, 1);
      const middle = (model.cabin[1] + model.cabin[2]) / 2;
      return [middle + (x - middle) * shrink, y + rise, z * shrink];
    }),
    ...[1, -1].map((s) => bare(new THREE.SphereGeometry(0.105, 14, 10).scale(0.62, 0.62, 1.05).translate(...mirrorAt(model, s)))),
    bare(new THREE.ConeGeometry(0.03, 0.09, 8).scale(2.4, 1, 0.6).translate(model.cabin[2] + 0.18, model.roof + model.lift + 0.075, 0)), // antena
  ]);
}
const mirrorAt = ({ cabin, lift, shoulder }: Model, s: number): Vec => [cabin[0] - 0.42, between(shoulder, cabin[0] - 0.42) + 0.06 + lift, s * 0.97];

export function glassGeometry(kind = 0) {
  const { cab, panes } = bodyOf(MODELS[kind]);
  return mergeGeometries(panes.map(([from, to, low, high]) => grid(3, 12, (r, c) => cab(lerp(from, to, c), lerp(low, high, r), -0.006))));
}

const [RUBBER, BLACK, CHROME, LENS] = [0x121315, 0x0b0c0e, 0xc4c8cc, 0x4a080b];
/** Brillo de cada pieza, para `partsMaterial`: goma y plástico, barnizado, metal pulido. */
const [MATTE, GLOSS, METAL] = [0, 0.5, 1];
const part = (geometry: THREE.BufferGeometry, colour: number, shine = MATTE) => {
  bare(tinted(geometry, colour));
  return geometry.setAttribute("shine", new THREE.Float32BufferAttribute(new Float32Array(geometry.getAttribute("position").count).fill(shine), 1));
};

/** Rueda suelta, centrada en su eje y con la cara hacia +z: la escena la gira y la coloca. */
export function wheelGeometry(kind = 0) {
  const { wheel: radius, spokes, cladding } = MODELS[kind];
  const rim = radius * (cladding ? 0.68 : 0.73);
  const tyre = new THREE.LatheGeometry([[rim, -0.1], [radius * 0.92, -0.108], [radius * 0.985, -0.092], [radius, -0.07], [radius, -0.03], [radius - 0.008, -0.026], [radius - 0.008, -0.018], [radius, -0.014], [radius, 0.014], [radius - 0.008, 0.018], [radius - 0.008, 0.026], [radius, 0.03], [radius, 0.07], [radius * 0.985, 0.092], [radius * 0.92, 0.108], [rim, 0.1]].map(([r, h]) => new THREE.Vector2(r, h)), 28).rotateX(Math.PI / 2);
  const barrel = new THREE.LatheGeometry([[rim, 0.1], [rim * 0.95, 0.092], [rim * 0.92, 0.05], [rim * 0.88, -0.09]].map(([r, h]) => new THREE.Vector2(r, h)), 28).rotateX(Math.PI / 2);
  const dark = cladding ? 0x24272a : spokes === 5 ? 0x5c6166 : 0x777c81;
  /** Radio que se ensancha hacia fuera y se hunde en el centro. */
  const spoke = (turn: number, wide: number) => grid(3, 2, (r, c) => {
    const along = lerp(0.03, rim * 0.95, r);
    const across = (c - 0.5) * wide * (0.8 + 0.45 * r);
    return [Math.cos(turn) * along - Math.sin(turn) * across, Math.sin(turn) * along + Math.cos(turn) * across, 0.058 + 0.03 * r ** 2 - (c === 0.5 ? 0 : 0.016)];
  });
  const wide = Math.min(0.075, 0.42 / spokes);
  return mergeGeometries([
    part(tyre, RUBBER), part(barrel, dark, METAL),
    ...Array.from({ length: spokes }, (_, n) => (n / spokes) * Math.PI * 2).flatMap((a) => (spokes === 5 ? [spoke(a - 0.13, 0.036), spoke(a + 0.13, 0.036)] : [spoke(a, wide)]).map((s) => part(s, dark, METAL))),
    part(new THREE.CylinderGeometry(0.04, 0.052, 0.03, 14).rotateX(Math.PI / 2).translate(0, 0, 0.066), dark, METAL),
    part(new THREE.CylinderGeometry(rim * 0.72, rim * 0.72, 0.022, 24).rotateX(Math.PI / 2).translate(0, 0, -0.02), 0x74787c, METAL), // disco de freno
    ...Array.from({ length: 5 }, (_, n) => (n / 5) * Math.PI * 2 + 0.3).map((a) => part(new THREE.CylinderGeometry(0.008, 0.008, 0.014, 6).rotateX(Math.PI / 2).translate(Math.cos(a) * 0.03, Math.sin(a) * 0.03, 0.082), 0x33363a, METAL)),
  ]);
}
/** Centro de cada rueda y hacia qué lado mira. */
export const hubsOf = (kind: number) => [AXLE, -AXLE].flatMap((x) => [1, -1].map((s) => ({ x, y: MODELS[kind].wheel, z: s * 0.79, s })));
export const wheelRadius = (kind: number) => MODELS[kind].wheel;

/** Lámina de frente en el morro (1) o la cola (-1). */
const faceOf = (kind: number) => {
  const { lean } = bodyOf(MODELS[kind]);
  return (end: number, y0: number, y1: number, half: number, out = 0.012, middle = 0) => grid(1, 8, (r, c) => { const y = lerp(y0, y1, r); const z = middle + (2 * c - 1) * half; return [lean(end * END, y) + end * (0.03 * (1 - (z / NOSE) ** 2) + out), y + MODELS[kind].lift, z]; });
};
/** Lámina pegada a la chapa, que sigue su curva. */
const patchOf = (kind: number) => {
  const { side } = bodyOf(MODELS[kind]);
  return (x0: number, x1: number, y0: number, y1: number, s: number, out = 0.006) => grid(2, 8, (r, c) => side(lerp(x0, x1, c), lerp(y0, y1, r), s, out));
};

/** Lo que alumbra: tiras de día y pilotos. El rojo cambia de fuerza al frenar, ver `lampMaterial`. */
export function lampGeometry(kind = 0) {
  const { top } = bodyOf(MODELS[kind]);
  const [patch, face] = [patchOf(kind), faceOf(kind)];
  const [nose, tail] = [top(2.2), top(-2.2)];
  const [WHITE, RED] = [0xfff6e4, 0xff1408];
  return mergeGeometries([
    ...[1, -1].flatMap((s) => [
      tinted(patch(1.88, 2.27, nose - 0.092, nose - 0.08, s, 0.013), WHITE),
      tinted(patch(-1.92, -2.27, tail - 0.135, tail - 0.115, s, 0.013), RED), tinted(patch(-2.1, -2.27, tail - 0.21, tail - 0.195, s, 0.013), RED),
    ]),
    tinted(face(-1, tail - 0.135, tail - 0.115, 0.6, 0.02), RED),
  ].map(bare));
}

export function trimGeometry(kind = 0) {
  const model = MODELS[kind];
  const { lift, wheel, cladding, cabin, roof, bed } = model;
  const { top, side, low, arch, deck, cab, frame, angleAt, corner } = bodyOf(model);
  const [patch, face] = [patchOf(kind), faceOf(kind)];
  const [nose, tail] = [top(2.2), top(-2.2)];
  const plastic = 0x15171a;
  /** Junta fina sobre el capó o el maletero, de un punto a otro. */
  const seam = ([x0, a0]: number[], [x1, a1]: number[], wide = 0.005) => grid(1, 12, (r, c) => deck(lerp(x0, x1, c) + (a0 === a1 ? 0 : (r - 0.5) * wide), lerp(a0, a1, c) + (a0 === a1 ? (r - 0.5) * wide : 0), 0.004));
  const cover = (x0: number, x1: number, across: number, out: number) => grid(4, 8, (r, c) => deck(lerp(x0, x1, r), lerp(-across, across, c), out));
  const seat = (x: number, z: number) => [
    part(new THREE.CapsuleGeometry(0.2, 0.12, 4, 10).scale(0.34, 1, 1).translate(x - 0.06, roof + lift - 0.42, z), 0x2b2724),
    part(new THREE.CapsuleGeometry(0.075, 0.09, 4, 8).rotateX(Math.PI / 2).scale(0.55, 1, 1).translate(x - 0.1, roof + lift - 0.16, z), 0x2b2724),
  ];
  const rows = bed ? [-0.12] : [-0.12, -0.92];
  return mergeGeometries([
    ...[AXLE, -AXLE].flatMap((x) => [0.79, -0.79].flatMap((z) => [
      // Hueco oscuro detrás de la rueda, y la pinza del freno, que no gira.
      part(new THREE.CylinderGeometry(arch, arch, 0.5, 24, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).translate(x, wheel, z * 0.78), BLACK),
      part(new THREE.CircleGeometry(arch, 24).translate(x, wheel, z * 0.62), BLACK),
      part(new THREE.BoxGeometry(0.07, 0.15, 0.05).translate(x - Math.sign(x) * wheel * 0.42, wheel + 0.02, z + Math.sign(z) * 0.01), kind === 4 ? 0xb01217 : 0x3a3d41, GLOSS),
    ])),
    part(new THREE.BoxGeometry(4.1, 0.06, 1.3).translate(0, 0.24 + lift, 0), BLACK),
    // Interior: forro, techo, bandeja, salpicadero, asientos y volante.
    part(frame(-0.014), 0x1a1b1d),
    part(grid(1, 32, (r, c) => { const [x, y, z] = cab(c * Math.PI * 2, 0.985, -0.01); const middle = (cabin[1] + cabin[2]) / 2; return [middle + (x - middle) * r, y, z * r]; }), 0x3a3733),
    part(grid(4, 32, (r, c) => { const [px, , pz] = cab(c * Math.PI * 2, 0.06, -0.02); const middle = (cabin[0] + cabin[3]) / 2; const at = middle + (px - middle) * r; return [at, top(at) + lift + 0.042, pz * r]; }), 0x161617),
    part(new THREE.CapsuleGeometry(0.09, 1.1, 4, 10).rotateX(Math.PI / 2).scale(1.7, 0.8, 1).translate(cabin[0] - 0.42, top(cabin[0] - 0.42) + lift + 0.04, 0), 0x1f2023),
    part(new THREE.TorusGeometry(0.17, 0.014, 6, 20).rotateY(Math.PI / 2).rotateZ(-0.35).translate(cabin[0] - 0.72, top(0.3) + lift + 0.07, -0.36), 0x101113, GLOSS),
    ...rows.flatMap((x) => [0.36, -0.36].flatMap((z) => seat(x + (cabin[1] - 0.24) * 0.6, z))),
    // Juntas del capó y del maletero, base del parabrisas y limpiaparabrisas.
    ...[0.84, -0.84].flatMap((a) => [part(seam([cabin[0] + 0.12, a], [2.12, a]), BLACK), ...(bed ? [] : [part(seam([-2.14, a], [cabin[3] - 0.03, a]), BLACK)])]),
    part(seam([2.12, -0.84], [2.12, 0.84]), BLACK),
    ...(bed ? [part(cover(-2.16, cabin[3] - 0.06, 0.86, 0.012), 0x1b1c1e)] : [part(seam([-2.14, -0.84], [-2.14, 0.84]), BLACK)]),
    part(cover(cabin[0] - 0.02, cabin[0] + 0.05, 0.82, 0.006), plastic),
    ...[-0.42, 0.12].map((a) => part(grid(1, 6, (r, c) => cab(a + c * 0.42, 0.105 + c * 0.05 + r * 0.02, 0.01)), BLACK)),
    ...[1, -1].flatMap((s) => {
      const [mx, my, mz] = mirrorAt(model, s);
      return [
        part(patch(1.84, 2.275, nose - 0.18, nose - 0.07, s), 0x08090b, GLOSS), // faro
        part(patch(2.17, 2.26, nose - 0.16, nose - 0.11, s, 0.01), 0x8d959b, METAL), part(patch(2.06, 2.15, nose - 0.16, nose - 0.11, s, 0.01), 0x8d959b, METAL),
        part(patch(-1.88, -2.275, tail - 0.235, tail - 0.09, s), LENS, GLOSS), // piloto
        part(patch(1.98, 2.25, 0.28, 0.4, s), BLACK), part(patch(2.03, 2.2, 0.325, 0.35, s, 0.012), CHROME, METAL),
        part(patch(-2.05, -2.25, 0.33, 0.36, s, 0.01), 0x7a0d12, GLOSS), // reflector
        part(patch(AXLE - arch - 0.02, -AXLE + arch + 0.02, BOTTOM, cladding ? 0.34 : 0.25, s, 0.012), plastic),
        ...(bed ? [0.86, -0.12, -0.7] : [0.86, -0.12, -0.98]).map((x) => part(patch(x - 0.0028, x + 0.0028, 0.28, top(x) - 0.05, s, 0.003), BLACK)), // juntas de las puertas
        ...(bed ? [0.05, -0.6] : [0.05, -0.83]).map((x) => { const [px, py, pz] = side(x, Math.min(0.77, top(x) - 0.1), s, 0.016); return part(new THREE.CapsuleGeometry(0.013, 0.15, 3, 8).rotateZ(Math.PI / 2).translate(px, py, pz), cladding ? 0x1b1d20 : CHROME, cladding ? GLOSS : METAL); }),
        // Moldura bajo las ventanas, montante negro entre puertas y espejo.
        part(grid(1, 20, (r, c) => cab(s * lerp(corner, angleAt(-0.9), c), 0.12 + r * 0.03, 0.006)), cladding ? BLACK : CHROME, cladding ? GLOSS : METAL),
        part(grid(3, 2, (r, c) => cab(s * lerp(angleAt(0.02), angleAt(-0.05), c), lerp(0.16, 0.88, r), 0.004)), BLACK, GLOSS),
        part(new THREE.BoxGeometry(0.05, 0.025, 0.16).translate(mx + 0.02, my - 0.05, mz - s * 0.12), BLACK),
        part(new THREE.CircleGeometry(0.058, 16).scale(1.55, 0.9, 1).rotateY(-Math.PI / 2).translate(mx - 0.066, my, mz), 0xdfe6ea, METAL),
        ...(cladding ? [AXLE, -AXLE].map((x) => part(grid(1, 24, (r, c) => { const a = c * Math.PI; const px = x + Math.cos(a) * (arch + r * 0.06); const [sx, , sz] = side(px, Math.max(low(px), 0.4), s, 0.02); return [sx, wheel + Math.sin(a) * (arch + r * 0.06), sz]; }), plastic)) : []),
        ...(cladding && !bed ? [part(new THREE.CapsuleGeometry(0.016, 1.7, 4, 8).rotateZ(Math.PI / 2).translate((cabin[1] + cabin[2]) / 2, roof + lift + 0.075, s * 0.5), CHROME, METAL)] : []), // barras del techo
      ];
    }),
    // Morro: parrilla con lamas, toma de aire y labio.
    part(face(1, nose - 0.3, nose - 0.1, 0.5), BLACK, GLOSS),
    ...Array.from({ length: 6 }, (_, n) => part(face(1, nose - 0.285 + n * 0.031, nose - 0.274 + n * 0.031, 0.48, 0.02), cladding ? 0x1f2124 : 0x3b3e42, METAL)),
    part(new THREE.CylinderGeometry(0.045, 0.045, 0.014, 20).rotateZ(Math.PI / 2).translate(...((): Vec => { const at = face(1, nose - 0.2, nose - 0.2, 0.01, 0.028).getAttribute("position"); return [at.getX(4), at.getY(4), 0]; })()), CHROME, METAL),
    part(face(1, 0.235, 0.35, 0.52), BLACK), part(face(1, 0.2, 0.225, 0.62, 0.035), plastic, GLOSS),
    part(face(1, 0.38, 0.47, 0.23, 0.02), 0xe9e8e0, GLOSS), part(face(-1, tail - 0.38, tail - 0.28, 0.23, 0.02), 0xe9e8e0, GLOSS), // matrículas
    part(face(-1, tail - 0.18, tail - 0.09, 0.61, 0.012), LENS, GLOSS),
    part(face(-1, 0.2, 0.36, 0.56), plastic), ...[-0.24, -0.08, 0.08, 0.24].map((z) => part(face(-1, 0.21, 0.31, 0.008, 0.035, z), BLACK)),
    ...[1, -1].map((s) => part(new THREE.CylinderGeometry(0.036, 0.036, 0.12, 14, 1, true).rotateZ(Math.PI / 2).translate(-2.24, 0.26 + lift, s * 0.42), CHROME, METAL)),
    ...(kind === 4 ? [part(grid(2, 14, (r, c) => { const [x, y, z] = deck(-2.1 - r * 0.14, (2 * c - 1) * 0.86, 0.02 + r * 0.05); return [x, y, z]; }), plastic, GLOSS)] : []), // alerón
  ]);
}

/** Quien conduce el tráfico: se ve tras el cristal oscuro, de los hombros para arriba. */
export function driverGeometry() {
  return mergeGeometries([
    tinted(new THREE.SphereGeometry(0.17, 14, 12).translate(0.02, -0.2, 0), 0xc98a55),
    ...[1, -1].flatMap((s) => [
      tinted(new THREE.SphereGeometry(0.055, 8, 6).translate(0, -0.06, s * 0.12), 0xc98a55), tinted(new THREE.SphereGeometry(0.022, 6, 5).translate(0.17, -0.18, s * 0.065), 0x241a2b),
      tinted(new THREE.CapsuleGeometry(0.042, 0.26, 3, 8).rotateZ(Math.PI / 2 - 0.12).translate(0.2, -0.47, s * 0.17), 0xc98a55),
    ]),
    tinted(new THREE.SphereGeometry(0.05, 8, 6).translate(0.17, -0.25, 0), 0xffe3bd),
    tinted(new THREE.CapsuleGeometry(0.13, 0.2, 4, 12).rotateX(Math.PI / 2).scale(0.8, 1, 1).translate(0, -0.46, 0), 0x2ec4b6),
  ].map(bare));
}/** Techo por dentro, sobre el asiento de quien conduce. */
export const driverSeat = (kind: number): Vec => [-0.1 + (MODELS[kind].cabin[1] - 0.24) * 0.6, MODELS[kind].roof + MODELS[kind].lift, -0.36];

/** El mapa del cielo no tiene suelo: lo que se refleja hacia abajo debe ser asfalto, no cielo. */
const GROUND = `#include <lights_fragment_end>
      float down = 1.0 - smoothstep(-0.14, 0.1, inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix).y);
      reflectedLight.indirectSpecular *= mix(1.0, 0.2, down);
      #ifdef USE_CLEARCOAT
        clearcoatSpecularIndirect *= mix(0.85, 0.12, down);
      #endif`;
const AT = "varying vec3 vAt;\n";
const locate = (shader: { vertexShader: string }) => { shader.vertexShader = AT + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;"); };

/** Laca sobre pintura metalizada: el color se apaga de canto y el polvo se junta en los bajos. */
export function paintMaterial() {
  const material = new THREE.MeshPhysicalMaterial({ metalness: 0.3, roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.035, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    locate(shader);
    shader.fragmentShader = `${AT}float grit(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
    ${shader.fragmentShader}`
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
      float dust = (1.0 - smoothstep(0.22, 0.62, vAt.y + 0.16 * grit(vAt.xy * 9.0))) * (0.12 + 0.4 * grit(vAt.xy * 38.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.21, 0.17, 0.125), dust);
      roughnessFactor = mix(roughnessFactor, 0.9, dust);`)
      .replace("#include <lights_fragment_end>", GROUND)
      .replace("#include <lights_physical_fragment>", `diffuseColor.rgb *= diffuseColor.rgb * 0.35 + 0.65; // más hondo
      diffuseColor.rgb *= mix(0.62, 1.1, abs(dot(normal, normalize(vViewPosition))));
      #include <lights_physical_fragment>
      material.clearcoat *= 1.0 - dust;`);
  };
  return material;
}

/** Cristal tintado: deja ver el interior de frente y de canto refleja el cielo. */
export function glassMaterial() {
  const material = new THREE.MeshStandardMaterial({ color: 0x0b1114, metalness: 0, roughness: 0.04, transparent: true, depthWrite: false, forceSinglePass: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_end>", GROUND).replace("#include <opaque_fragment>", `
      float edge = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0);
      outgoingLight += radiance * edge * mix(0.5, 0.1, down);
      diffuseColor.a = clamp(0.5 + 0.45 * edge + dot(outgoingLight, vec3(0.3)), 0.0, 1.0);
      #include <opaque_fragment>`);
  };
  return material;
}

/** Goma, plástico, barniz y metal en una sola malla: `shine` dice cuál es cada pieza. */
export function partsMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float shine;\nvarying float vShine;\n${shader.vertexShader}`.replace("#include <begin_vertex>", "#include <begin_vertex>\nvShine = shine;");
    shader.fragmentShader = `varying float vShine;\n${shader.fragmentShader}`
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(0.82, 0.16, smoothstep(0.0, 0.5, vShine));")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = smoothstep(0.5, 1.0, vShine) * 0.92;")
      .replace("#include <lights_fragment_end>", GROUND);
  };
  return material;
}

/** El color de cada copia es la fuerza de sus luces rojas; las blancas no cambian. */
export function lampMaterial() {
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <color_vertex>", "vColor = vec4(color * (color.g < 0.5 ? instanceColor.r : 1.6), 1.0);");
  };
  return material;
}