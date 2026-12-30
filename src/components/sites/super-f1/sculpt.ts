// Escultura de caras y cuerpos: volúmenes que se funden en una sola piel, pintura sobre ella y ojos con iris, pupila y párpados.
import * as THREE from "three";
import { tint, type Vec } from "./toonParts";

/** `fluff`: 0 brilla como un ojo, 0,6 es piel, 0,9 tela y de 1 en adelante, pelo cada vez más largo. */
export type Lump = { size: Vec; at: Vec; colour: number; fluff?: number };
/** Mancha sobre la piel. `soft` es el ancho del borde y `much`, cuánto tapa. Sin color solo cambia el pelo. */
export type Paint = { size: Vec; at: Vec; colour?: number; fluff?: number; soft?: number; much?: number };

export const FUR = 1.3;
export const CLOTH = 0.9;
const FAR = 1.3; // m desde el centro hasta donde empieza a buscarse la superficie

/** Distancia aproximada a un elipsoide; negativa por dentro. */
function toLump({ size, at }: Pick<Lump, "size" | "at">, x: number, y: number, z: number) {
  const [a, b, c] = [(x - at[0]) / size[0], (y - at[1]) / size[1], (z - at[2]) / size[2]];
  const near = Math.hypot(a, b, c);
  return (near * (near - 1)) / Math.max(1e-6, Math.hypot(a / size[0], b / size[1], c / size[2]));
}
const ramp = (from: number, to: number, value: number) => { const t = Math.min(1, Math.max(0, (value - from) / (to - from))); return t * t * (3 - 2 * t); };

/** Funde los volúmenes. `melt` (m) es lo suave que queda la unión. */
export function carve(centre: Vec, lumps: Lump[], melt = 0.022) {
  const distance = (x: number, y: number, z: number) => {
    let sum = 0;
    for (const lump of lumps) sum += Math.exp(-toLump(lump, x, y, z) / melt);
    return -melt * Math.log(Math.max(sum, 1e-30));
  };
  /** Avanza desde fuera hacia dentro hasta tocar la piel. */
  const march = (from: Vec, way: Vec) => {
    let gone = 0;
    for (let n = 0; n < 48 && gone < FAR; n++) {
      const left = distance(from[0] + way[0] * gone, from[1] + way[1] * gone, from[2] + way[2] * gone);
      if (left < 5e-4) break;
      gone += left * 0.9;
    }
    return Math.min(gone, FAR);
  };
  const colours = lumps.map(({ colour }) => new THREE.Color(colour));
  return {
    /** Punto de la superficie en esa dirección desde el centro. */
    reach([x, y, z]: Vec): Vec {
      const long = Math.hypot(x, y, z);
      const way: Vec = [x / long, y / long, z / long];
      const out = FAR - march([centre[0] + way[0] * FAR, centre[1] + way[1] * FAR, centre[2] + way[2] * FAR], [-way[0], -way[1], -way[2]]);
      return [centre[0] + way[0] * out, centre[1] + way[1] * out, centre[2] + way[2] * out];
    },
    /** Hasta dónde llega la cara por delante a esa altura y a ese lado. */
    front: (y: number, z: number) => centre[0] + FAR - march([centre[0] + FAR, y, z], [-1, 0, 0]),
    skin(paints: Paint[] = [], detail = 44) {
      const geometry = new THREE.SphereGeometry(1, detail, Math.round(detail * 0.7));
      const [position, normal] = [geometry.getAttribute("position"), geometry.getAttribute("normal")];
      const [colour, fluff] = [new Float32Array(position.count * 3), new Float32Array(position.count)];
      const inks = paints.map((paint) => (paint.colour === undefined ? null : new THREE.Color(paint.colour)));
      const mixed = new THREE.Color();
      for (let i = 0; i < position.count; i++) {
        const way: Vec = [position.getX(i), position.getY(i), position.getZ(i)];
        const start: Vec = [centre[0] + way[0] * FAR, centre[1] + way[1] * FAR, centre[2] + way[2] * FAR];
        const out = FAR - march(start, [-way[0], -way[1], -way[2]]);
        const [x, y, z] = [centre[0] + way[0] * out, centre[1] + way[1] * out, centre[2] + way[2] * out];
        position.setXYZ(i, x, y, z);
        const E = 0.004;
        const slope = new THREE.Vector3(distance(x + E, y, z) - distance(x - E, y, z), distance(x, y + E, z) - distance(x, y - E, z), distance(x, y, z + E) - distance(x, y, z - E)).normalize();
        normal.setXYZ(i, slope.x, slope.y, slope.z);
        const weights = lumps.map((lump) => Math.exp(-toLump(lump, x, y, z) / (melt * 0.4))); // el color cambia más de golpe que la forma
        const total = weights.reduce((a, b) => a + b, 0) || 1;
        mixed.setRGB(0, 0, 0);
        let hair = 0;
        weights.forEach((w, n) => {
          mixed.r += (colours[n].r * w) / total; mixed.g += (colours[n].g * w) / total; mixed.b += (colours[n].b * w) / total;
          hair += ((lumps[n].fluff ?? FUR) * w) / total;
        });
        paints.forEach((paint, n) => {
          const [a, b, c] = [(x - paint.at[0]) / paint.size[0], (y - paint.at[1]) / paint.size[1], (z - paint.at[2]) / paint.size[2]];
          const soft = paint.soft ?? 0.12;
          const cover = 1 - ramp(1 - soft, 1 + soft, Math.hypot(a, b, c));
          const ink = inks[n];
          if (ink) mixed.lerp(ink, cover * (paint.much ?? 1));
          if (paint.fluff !== undefined) hair += (paint.fluff - hair) * cover;
        });
        colour.set([mixed.r, mixed.g, mixed.b], i * 3);
        fluff[i] = hair;
      }
      geometry.setAttribute("color", new THREE.BufferAttribute(colour, 3));
      geometry.setAttribute("fluff", new THREE.BufferAttribute(fluff, 1));
      geometry.deleteAttribute("uv");
      return geometry.toNonIndexed();
    },
  };
}

/** Anillos del ojo desde la pupila: ángulo, color (o cuánta luz lleva el iris). */
const RINGS: [number, "pupil" | "iris" | "white", number][] = [
  [0, "pupil", 1], [0.39, "pupil", 1], [0.42, "iris", 0.4], [0.5, "iris", 0.85], [0.62, "iris", 1.05], [0.72, "iris", 0.55], [0.76, "iris", 0.14], [0.79, "iris", 0.18], [0.83, "white", 1], [1.1, "white", 0.96], [1.6, "white", 0.78], [1.9, "white", 0.6], // al último anillo de una esfera le faltan caras: queda dentro de la cabeza
];
const COLUMNS = 30;
const place = (geometry: THREE.BufferGeometry, size: Vec, where: Vec, turn: Vec) =>
  geometry.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...where), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(...size)));

/** Globo del ojo mirando hacia +x, con fibras en el iris. */
function eyeball(iris: number) {
  const geometry = new THREE.SphereGeometry(1, COLUMNS, RINGS.length - 1);
  const [position, normal] = [geometry.getAttribute("position"), geometry.getAttribute("normal")];
  const colours = new Float32Array(position.count * 3);
  const [ink, base] = [new THREE.Color(), new THREE.Color(iris)];
  RINGS.forEach(([angle, kind, light], ring) => {
    for (let column = 0; column <= COLUMNS; column++) {
      const i = ring * (COLUMNS + 1) + column;
      const around = (column / COLUMNS) * Math.PI * 2;
      const [x, y, z] = [Math.cos(angle), Math.sin(angle) * Math.sin(around), -Math.sin(angle) * Math.cos(around)];
      position.setXYZ(i, x, y, z);
      normal.setXYZ(i, x, y, z);
      if (kind === "pupil") ink.set(0x050406);
      else if (kind === "white") ink.set(0xfffaf5).multiplyScalar(light);
      else ink.copy(base).multiplyScalar(light * (column % 2 ? 1.14 : 0.88) * (1.12 - 0.34 * Math.sin(around)));
      colours.set([ink.r, ink.g, ink.b], i * 3);
    }
  });
  geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  geometry.setAttribute("fluff", new THREE.BufferAttribute(new Float32Array(position.count), 1));
  geometry.deleteAttribute("uv");
  return geometry.toNonIndexed();
}
/** Párpado: casquete del color de la cara con el borde oscuro de las pestañas. */
function lid(colour: number, open: number, upper: boolean) {
  const [AROUND, DOWN] = [22, 7];
  const geometry = new THREE.SphereGeometry(1, AROUND, DOWN, 0, Math.PI * 2, 0, Math.PI * open);
  const rim = new Set(Array.from({ length: AROUND + 1 }, (_, n) => DOWN * (AROUND + 1) + n));
  const [skin, lash] = [new THREE.Color(colour), new THREE.Color(upper ? 0x1d1213 : colour).multiplyScalar(upper ? 1 : 0.55)];
  const count = geometry.getAttribute("position").count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { const c = rim.has(i) ? lash : skin; colours.set([c.r, c.g, c.b], i * 3); }
  geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  geometry.setAttribute("fluff", new THREE.BufferAttribute(new Float32Array(count).fill(0.7), 1));
  geometry.deleteAttribute("uv");
  return geometry.toNonIndexed();
}
/** Ojo entero en su sitio. `turn` es hacia dónde mira (rad) y `skin`, el color de los párpados. */
export function eye(where: Vec, size: number, iris: number, skin: number, turn: number) {
  const [deep, tall, wide] = [size * 0.72, size * 1.1, size];
  const spark = tint(new THREE.SphereGeometry(1, 8, 6), 0xffffff);
  (spark.getAttribute("fluff") as THREE.BufferAttribute).array.fill(0);
  return [
    place(eyeball(iris), [deep, tall, wide], where, [0, turn, 0]),
    place(lid(skin, 0.235, true), [deep * 1.1, tall * 1.09, wide * 1.09], where, [0, turn, 0.16]),
    place(lid(skin, 0.17, false), [deep * 1.07, tall * 1.07, wide * 1.07], where, [Math.PI, turn, 0]),
    place(spark, [size * 0.05, size * 0.17, size * 0.15], [where[0] + deep * 0.9, where[1] + tall * 0.34, where[2] + size * 0.2], [0, turn, 0.4]),
  ];
}
