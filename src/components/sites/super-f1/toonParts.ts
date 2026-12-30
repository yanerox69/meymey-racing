// Piezas de figuras y coches: formas con color por vértice y acabados de peluche, piel, laca, goma y metal.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Vec = [number, number, number];

/** Deja la forma lista para unirla con las demás: sin índices ni textura, y con su color. */
export function tint(geometry: THREE.BufferGeometry, colour: THREE.ColorRepresentation): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const name of Object.keys(flat.attributes)) if (name !== "position" && name !== "normal") flat.deleteAttribute(name);
  const { r, g, b } = new THREE.Color(colour);
  const count = flat.getAttribute("position").count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colours.set([r, g, b], i * 3);
  flat.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  flat.setAttribute("fluff", new THREE.BufferAttribute(new Float32Array(count).fill(1), 1));
  return flat;
}
const at = (geometry: THREE.BufferGeometry, [x, y, z]: Vec, [rx, ry, rz]: Vec = [0, 0, 0]) =>
  geometry.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));

/** Caras según el tamaño: lo pequeño no necesita las de una cabeza. */
const facets = (radius: number, least = 8, most = 24) => Math.round(Math.min(most, Math.max(least, 6 + radius * 52)));
export const ball = (size: number | Vec, where: Vec, colour: THREE.ColorRepresentation, turn?: Vec, wanted?: number) => {
  const [x, y, z] = typeof size === "number" ? [size, size, size] : size;
  const detail = wanted ?? facets(Math.min(Math.max(x, y), Math.max(y, z), Math.max(x, z)));
  return tint(at(new THREE.SphereGeometry(1, detail, Math.ceil(detail * 0.7)).scale(x, y, z), where, turn), colour);
};
/** Entre esfera y caja: cuanto mayor `square`, más cuadrada. */
export const bean = ([x, y, z]: Vec, where: Vec, colour: THREE.ColorRepresentation, square = 2.8, detail = 36) => {
  const solid = new THREE.SphereGeometry(1, detail, Math.round(detail * 0.7));
  const position = solid.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const [a, b, c] = [position.getX(i), position.getY(i), position.getZ(i)];
    const out = (Math.abs(a) ** square + Math.abs(b) ** square + Math.abs(c) ** square) ** (-1 / square);
    position.setXYZ(i, a * out * x, b * out * y, c * out * z);
  }
  solid.computeVertexNormals();
  return tint(at(solid, where), colour);
};
/** Media esfera hacia arriba. */
export const dome = (size: Vec, where: Vec, colour: THREE.ColorRepresentation, turn?: Vec, open = 0.5) =>
  tint(at(new THREE.SphereGeometry(1, 22, 12, 0, Math.PI * 2, 0, Math.PI * open).scale(...size), where, turn), colour);
export const cone = (radius: number, tall: number, where: Vec, colour: THREE.ColorRepresentation, turn?: Vec) => tint(at(new THREE.ConeGeometry(radius, tall, facets(radius)), where, turn), colour);
export const rod = (top: number, bottom: number, tall: number, where: Vec, colour: THREE.ColorRepresentation, turn?: Vec) => tint(at(new THREE.CylinderGeometry(top, bottom, tall, facets(Math.max(top, bottom), 7)), where, turn), colour);
export const pill = (radius: number, long: number, where: Vec, colour: THREE.ColorRepresentation, turn?: Vec, detail = facets(radius, 8)) => tint(at(new THREE.CapsuleGeometry(radius, long, Math.max(2, Math.round(detail / 3)), detail), where, turn), colour);
export const hoop = (radius: number, thick: number, where: Vec, colour: THREE.ColorRepresentation, turn?: Vec, arc = Math.PI * 2) => tint(at(new THREE.TorusGeometry(radius, thick, facets(thick, 5, 12), facets(radius, 14, 30), arc), where, turn), colour);
export const block = ([l, h, w]: Vec, where: Vec, colour: THREE.ColorRepresentation, turn?: Vec, round = 0.05) =>
  tint(at(new RoundedBoxGeometry(l, h, w, Math.min(l, h, w) < 0.05 ? 1 : 2, Math.min(round, l / 2.01, h / 2.01, w / 2.01)), where, turn), colour);
/** Tubo que pasa por esos puntos. */
export const cord = (points: Vec[], radius: number, colour: THREE.ColorRepresentation) =>
  tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 4 * (points.length - 1), radius, 6), colour);
/** Silueta plana con bordes redondos; se dibuja en el plano x-y y se gira. */
export const cutout = (draw: (shape: THREE.Shape) => void, thick: number, where: Vec, colour: THREE.ColorRepresentation, turn?: Vec) => {
  const shape = new THREE.Shape();
  draw(shape);
  const solid = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelSize: thick * 0.4, bevelThickness: thick * 0.4, bevelSegments: 1, curveSegments: 8 }).translate(0, 0, -thick / 2);
  return tint(at(solid, where, turn), colour);
};
export const heart = (size: number) => (shape: THREE.Shape) => {
  const s = size;
  shape.moveTo(0, -s);
  shape.bezierCurveTo(-s * 1.5, 0, -s * 1.1, s * 1.1, 0, s * 0.45);
  shape.bezierCurveTo(s * 1.1, s * 1.1, s * 1.5, 0, 0, -s);
};

/** Pelo corto de peluche: hebras que mueven la luz y un halo a contraluz. Donde `fluff` vale 0 (ojos y nariz) queda liso y brillante. */
export function plush(strength: number) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  material.onBeforeCompile = (shader) => plushShader(shader, strength);
  material.customProgramCacheKey = () => `peluche-${strength}`;
  return material;
}
export function plushShader(shader: { vertexShader: string; fragmentShader: string }, strength: number) {
  shader.vertexShader = `attribute float fluff;\nvarying float vFluff;\nvarying vec3 vFur;\n${shader.vertexShader}`.replace("#include <begin_vertex>", "#include <begin_vertex>\n vFluff = fluff; vFur = position;");
  shader.fragmentShader = `varying float vFluff;\nvarying vec3 vFur;
    float furHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float furNoise(vec3 x) {
      vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(furHash(i), furHash(i + vec3(1, 0, 0)), f.x), mix(furHash(i + vec3(0, 1, 0)), furHash(i + vec3(1, 1, 0)), f.x), f.y),
        mix(mix(furHash(i + vec3(0, 0, 1)), furHash(i + vec3(1, 0, 1)), f.x), mix(furHash(i + vec3(0, 1, 1)), furHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
    }
    ${shader.fragmentShader}`
    .replace("#include <color_fragment>", `#include <color_fragment>
      vec3 strandAt = vFur * vec3(250.0, 80.0, 250.0) + 160.0;
      float hairy = ${strength.toFixed(2)} * smoothstep(0.93, 1.0, vFluff) * (1.0 - smoothstep(0.35, 1.3, length(fwidth(strandAt)))); // de lejos no centellea
      float strand = furNoise(strandAt);
      diffuseColor.rgb *= mix(1.0, 0.68 + 0.6 * strand, hairy);
      float woven = smoothstep(0.86, 0.9, vFluff) * (1.0 - smoothstep(0.92, 0.95, vFluff)) * (1.0 - smoothstep(0.4, 1.4, length(fwidth(vFur * 420.0))));
      diffuseColor.rgb *= 1.0 - 0.16 * woven * (0.5 + 0.5 * sin(vFur.y * 420.0) * sin((vFur.x + vFur.z) * 420.0));
      vec3 scaleTilt = vec3(0.0);
      if (vFluff > 0.44 && vFluff < 0.46) { // escamas: celdas abombadas con un surco entre ellas
        vec3 plate = vFur * vec3(24.0, 27.0, 24.0) + 40.0;
        vec3 home = floor(plate), nearest = vec3(0.0);
        float first = 9.0, second = 9.0;
        for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int c = -1; c <= 1; c++) {
          vec3 cell = home + vec3(a, b, c);
          vec3 away = cell + 0.5 + 0.7 * (vec3(furHash(cell), furHash(cell + 9.1), furHash(cell + 21.7)) - 0.5) - plate;
          float d = dot(away, away);
          if (d < first) { second = first; first = d; nearest = away; } else if (d < second) second = d;
        }
        float rim = 1.0 - smoothstep(0.02, 0.2, sqrt(second) - sqrt(first));
        float seen = 1.0 - smoothstep(0.4, 1.2, length(fwidth(plate)));
        diffuseColor.rgb *= 1.0 - 0.3 * rim * seen;
        scaleTilt = -nearest * 0.55 * seen;
      }`)
    .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor = mix(0.1, roughnessFactor, min(1.0, vFluff));")
    .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      normal = normalize(normal + (vec3(strand, furNoise(strandAt + 17.3), furNoise(strandAt + 41.7)) - 0.5) * 0.9 * hairy + (viewMatrix * vec4(scaleTilt, 0.0)).xyz);`)
    .replace("#include <opaque_fragment>", `outgoingLight += diffuseColor.rgb * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0) * ${(0.5 * strength).toFixed(2)} * smoothstep(0.55, 1.0, vFluff);
      #include <opaque_fragment>`);
}
/** `figura`: el de los personajes, donde cada pieza dice con `fluff` si es ojo, piel, tela o pelo. */
export type Finish = "figura" | "peluche" | "piel" | "laca" | "goma" | "metal";
let shared: Record<Finish, THREE.Material> | null = null;
/** Acabados comunes a todas las figuras y coches. */
export function finishes() {
  shared ??= {
    figura: plush(1), peluche: plush(1), piel: plush(0.16),
    laca: new THREE.MeshPhysicalMaterial({ color: 0xc4c4c4, vertexColors: true, roughness: 0.46, specularIntensity: 0.45, clearcoat: 0.32, clearcoatRoughness: 0.05 }),
    goma: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.75 }),
  };
  return shared;
}
/** Une las piezas en una sola malla con su acabado. */
export function toonMesh(pieces: THREE.BufferGeometry[], finish: Finish = "piel"): THREE.Mesh {
  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  const mesh = new THREE.Mesh(geometry, finishes()[finish]);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
/** Forma lisa y brillante, sin pelo: ojos y nariz. */
export function sleek(geometry: THREE.BufferGeometry) {
  (geometry.getAttribute("fluff") as THREE.BufferAttribute).array.fill(0);
  return geometry;
}
/** Corte de una carrocería: sitio a lo largo, alto del centro, medio alto, medio ancho y cuánto se acerca a un rectángulo. */
export type Cut = [x: number, y: number, high: number, wide: number, square?: number, z?: number];
/** Carrocería continua que pasa por todos los cortes, de atrás hacia delante. */
export function loft(cuts: Cut[], colour: THREE.ColorRepresentation) {
  const [ROUND, BETWEEN] = cuts.length > 3 ? [26, 4] : [18, 3];
  const path = new THREE.CatmullRomCurve3(cuts.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, "centripetal");
  const mix = (n: number, k: 2 | 3 | 4 | 5, or: number) => {
    const [i, t] = [Math.min(cuts.length - 2, Math.floor(n)), n - Math.min(cuts.length - 2, Math.floor(n))];
    const smooth = t * t * (3 - 2 * t);
    return (cuts[i][k] ?? or) * (1 - smooth) + (cuts[i + 1][k] ?? or) * smooth;
  };
  const rings = (cuts.length - 1) * BETWEEN;
  const [position, index]: [number[], number[]] = [[], []];
  for (let r = 0; r <= rings; r++) {
    const n = r / BETWEEN;
    const at = path.getPoint(r / rings);
    const [high, wide, square, z] = [mix(n, 2, 0), mix(n, 3, 0), mix(n, 4, 2.6), mix(n, 5, 0)];
    for (let k = 0; k < ROUND; k++) {
      const [c, s] = [Math.cos((k / ROUND) * Math.PI * 2), Math.sin((k / ROUND) * Math.PI * 2)];
      position.push(at.x, at.y + Math.sign(s) * Math.abs(s) ** (2 / square) * high, z + Math.sign(c) * Math.abs(c) ** (2 / square) * wide);
      if (r < rings) { const [a, b] = [r * ROUND + k, r * ROUND + ((k + 1) % ROUND)]; index.push(a, a + ROUND, b, b, a + ROUND, b + ROUND); }
    }
  }
  for (const [r, turn] of [[0, 1], [rings, -1]]) {
    const middle = position.length / 3;
    const at = path.getPoint(r / rings);
    position.push(at.x, at.y, mix(r / BETWEEN, 5, 0));
    for (let k = 0; k < ROUND; k++) { const [a, b] = [r * ROUND + k, r * ROUND + ((k + 1) % ROUND)]; index.push(...(turn > 0 ? [middle, a, b] : [middle, b, a])); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return tint(geometry, colour);
}
/** Pieza de torno con el eje en z: [radio, z] de cada punto del perfil. */
export const lathe = (profile: [number, number][], colour: THREE.ColorRepresentation) =>
  tint(new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), 32).rotateX(Math.PI / 2), colour);
