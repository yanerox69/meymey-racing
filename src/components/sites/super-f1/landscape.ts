// Paisaje real alrededor de la pista: relieve, edificios con su planta, playas, plazas, iglesias y aeropuerto.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { addBeaches, addSea, addUmbrellas, contains, sandHeight, shoreOf } from "./beach";
import { addHuts, addRocks, addStalls, umbrellaRow, vendorsOf } from "./coast";
import { addFacades, type Roof, type Wall } from "./facades";
import { houseMaterial, ledge, STYLE, STYLE_STEP } from "./houses";
import { CANDILEJAS } from "./places";
import { addPalms, addTrees } from "./plants";
import { addStreets } from "./streets";
import type { PlaceKind, TrackData } from "./track";

type Point = { x: number; y: number; z: number };
export type Item = { at: Point; scale?: [number, number, number]; turn?: number; colour?: number };

const PLOT = 48; // celdas de lado de cada parcela del terreno
const CHUNK = 700; // m; agrupa objetos para no dibujar lo que queda lejos o detrás
const FLOOR = 2.9;
const [OLD, CHURCH, AIRPORT] = [1, 2, 3];
// Colores tomados de fotos reales de los cerros, de Maiquetía y del casco de La Guaira.
const BARRIO = [0xd9cfb8, 0xe6dfd0, 0xc4b498, 0xb9b4aa, 0xc98f63, 0xb5765a, 0xd4bd86, 0x8fa3a6, 0x9db09a, 0xddd5c6, 0xa9a196];
const PLASTER = new THREE.Color(0xd2c8b6);
const COLONIAL = [0xf1ece0, 0xf6f1e4, 0xe9dfc8, 0x7fd0bd, 0xe5b9a0, 0xead08c, 0xf4efe6];
const BLOCKS = [0xc9c2b2, 0xe0d9ca, 0xb3b5ac, 0xcdbba6, 0xd8cdb9];
const BRICK = [0xf4ece2, 0xe2d8cc, 0xd0c8be];
const BIG = 450; // m²: desde aquí es un bloque de apartamentos

/** Aleatorio repetible: el paisaje sale igual en cada visita. */
export function randomFrom(seed: number) {
  let n = seed;
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}
const pickFrom = <T,>(list: T[], random: () => number) => list[Math.floor(random() * list.length)];
export const lambert = (color: number | string, side: THREE.Side = THREE.FrontSide) => new THREE.MeshLambertMaterial({ color, side });

export function canvasTexture(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d");
  if (g) draw(g);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

let stains: THREE.Texture | undefined;
/** Manchas suaves que se repiten sin costura; una para toda la página. */
export function stainMap() {
  if (stains) return stains;
  const random = randomFrom(77);
  stains = canvasTexture(512, 512, (g) => {
    g.fillStyle = "#808080";
    g.fillRect(0, 0, 512, 512);
    for (const [many, size, alpha] of [[70, 90, 0.2], [260, 34, 0.17], [1500, 9, 0.16]]) {
      for (let i = 0; i < many; i++) {
        const [x, y, r] = [random() * 512, random() * 512, size * (0.4 + random())];
        const v = random() > 0.5 ? 255 : 0;
        for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) {
          if (x + dx + r < 0 || x + dx - r > 512 || y + dy + r < 0 || y + dy - r > 512) continue;
          const spot = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
          spot.addColorStop(0, `rgba(${v},${v},${v},${alpha})`);
          spot.addColorStop(1, `rgba(${v},${v},${v},0)`);
          g.fillStyle = spot;
          g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
        }
      }
    }
  }, true);
  stains.colorSpace = THREE.NoColorSpace;
  stains.anisotropy = 4; // sin esto, el suelo visto de lado sale en rayas
  return stains;
}
const photos = new Map<string, THREE.Texture>();
/** Foto de una superficie real (ambientCG, CC0), ya neutra: se multiplica por el color. */
function surfacePhoto(name: "asfalto" | "enlucido" | "hierba") {
  const known = photos.get(name);
  if (known) return known;
  const photo = new THREE.TextureLoader().load(`/sites/super-f1/modelos/${name}.jpg`);
  photo.wrapS = photo.wrapT = THREE.RepeatWrapping;
  photo.anisotropy = 8;
  photos.set(name, photo);
  return photo;
}
/** Desgaste según el lugar del mundo: ninguna pared ni calle se ve de un solo color ni repetida. */
export function weathered<M extends THREE.Material>(material: M, strength: number, surface: "asfalto" | "enlucido" | "hierba" = "enlucido"): M {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.stains = { value: stainMap() };
    shader.uniforms.stainStrength = { value: strength };
    shader.uniforms.photoPunch = { value: surface === "asfalto" ? 1.9 : 1 }; // la gravilla se tiene que notar
    shader.uniforms.photo = { value: surfacePhoto(surface) };
    shader.vertexShader = `varying highp vec3 vPlace;\n${shader.vertexShader}`.replace("#include <project_vertex>", `#include <project_vertex>
      vec4 place = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        place = instanceMatrix * place;
      #endif
      vPlace = (modelMatrix * place).xyz;`);
    shader.fragmentShader = `uniform sampler2D stains;\nuniform sampler2D photo;\nuniform float stainStrength;\nuniform float photoPunch;\nvarying highp vec3 vPlace;\n${shader.fragmentShader}`.replace("#include <map_fragment>", `#include <map_fragment>
      highp vec2 stainAt = vPlace.xz + vPlace.y * vec2(0.62, 0.41);
      float stain = texture2D(stains, stainAt * 0.031).r + texture2D(stains, stainAt * 0.23).r;
      diffuseColor.rgb *= max(0.25, 1.0 + (stain - 1.0) * 1.7 * stainStrength);
      // La foto se proyecta según hacia dónde mira la cara. Sin cargar vale 0 en alfa y no oscurece.
      vec3 facing = abs(cross(dFdx(vPlace), dFdy(vPlace)));
      highp vec2 photoAt = facing.y > max(facing.x, facing.z) ? vPlace.xz : facing.x > facing.z ? vPlace.zy : vPlace.xy;
      vec4 real = texture2D(photo, photoAt * 0.4);
      diffuseColor.rgb *= mix(vec3(1.0), max(vec3(0.2), 1.0 + (real.rgb * 2.0 - 1.0) * photoPunch), real.a);`);
  };
  return material;
}

export function heightAt({ terreno: t }: TrackData, px: number, py: number) {
  const c = Math.min(t.columnas - 1.001, Math.max(0, (px - t.x) / t.celda));
  const r = Math.min(t.filas - 1.001, Math.max(0, (py - t.y) / t.celda));
  const [c0, r0] = [Math.floor(c), Math.floor(r)];
  const [fc, fr] = [c - c0, r - r0];
  const h = (a: number, b: number) => t.alturas[b * t.columnas + a];
  // Mismos dos triángulos que dibuja la malla, para que nada flote.
  return fc + fr <= 1
    ? h(c0, r0) + (h(c0 + 1, r0) - h(c0, r0)) * fc + (h(c0, r0 + 1) - h(c0, r0)) * fr
    : h(c0 + 1, r0 + 1) + (h(c0, r0 + 1) - h(c0 + 1, r0 + 1)) * (1 - fc) + (h(c0 + 1, r0) - h(c0 + 1, r0 + 1)) * (1 - fr);
}

/** Las copias encogen hasta desaparecer al llegar a `far`; si no, saltan a la vista de golpe. */
function vanish(material: THREE.Material, far: number) {
  if (material.userData.vanish) return;
  material.userData.vanish = far;
  const [before, key] = [material.onBeforeCompile, material.customProgramCacheKey()];
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace("#include <project_vertex>", `#ifdef USE_INSTANCING
      transformed *= clamp((${far.toFixed(1)} - distance(instanceMatrix[3].xyz, cameraPosition)) / ${(far * 0.15).toFixed(1)}, 0.0, 1.0);
    #endif
    #include <project_vertex>`);
  };
  material.customProgramCacheKey = () => `${key} lejos ${far}`;
}

/** Copias de una pieza, en grupos por zona: Three.js descarta los grupos que la cámara no ve. */
export function instances(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, items: Item[], { shadow = true, far = Infinity, chunk = CHUNK } = {}) {
  const helper = new THREE.Object3D();
  const colour = new THREE.Color();
  if (far < Infinity) vanish(material, far);
  for (const group of Map.groupBy(items, ({ at }) => `${Math.floor(at.x / chunk)},${Math.floor(at.z / chunk)}`).values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, group.length);
    group.forEach(({ at, scale = [1, 1, 1], turn = 0, colour: c }, i) => {
      helper.position.set(at.x, at.y, at.z);
      helper.rotation.set(0, turn, 0);
      helper.scale.set(...scale);
      helper.updateMatrix();
      mesh.setMatrixAt(i, helper.matrix);
      if (c !== undefined) mesh.setColorAt(i, colour.set(c));
    });
    mesh.castShadow = mesh.receiveShadow = shadow;
    if (far < Infinity) {
      const box = new THREE.Box3().setFromPoints(group.map(({ at }) => at));
      const { x, z } = box.getCenter(new THREE.Vector3());
      mesh.userData = { far: far + Math.hypot(box.max.x - x, box.max.z - z), x, z }; // el grupo se quita cuando ya no queda ninguna copia a la vista
    }
    parent.add(mesh);
  }
}

export const TUNNEL_RADIUS = 6.6; // m
/** Tramos de túnel donde el cerro es más bajo que el techo: ahí el terreno asomaría dentro. */
export function bores(data: TrackData) {
  return data.tramos.flatMap((leg) => leg.tuneles.flatMap(({ desde, hasta }) => {
    const pokes = Array.from({ length: hasta - desde }, (_, k) => desde + k).filter((i) => {
      const [dx, dy] = [leg.x[i + 1] - leg.x[i], leg.y[i + 1] - leg.y[i]];
      const long = Math.hypot(dx, dy) || 1;
      const up = [0, 0.5, 1].flatMap((t) => [-1, -0.5, 0, 0.5, 1].map((side) =>
        heightAt(data, leg.x[i] + dx * t - (dy / long) * side * TUNNEL_RADIUS, leg.y[i] + dy * t + (dx / long) * side * TUNNEL_RADIUS) - leg.z[i] - (leg.z[i + 1] - leg.z[i]) * t));
      return Math.max(...up) > -1 && Math.min(...up) < TUNNEL_RADIUS + 1;
    });
    return pokes.map((i) => [i, i + 1].map((k) => new THREE.Vector3(leg.x[k], leg.z[k], -leg.y[k])));
  }));
}
/** Mete un punto `at` del mundo 3D en el túnel más cercano, a `gap` metros de la pared; fuera de los túneles no lo toca. */
export function keepInTunnel(data: TrackData, at: THREE.Vector3, gap: number) {
  let [least, outX, outZ] = [TUNNEL_RADIUS * 1.6, 0, 0]; // más lejos no es este túnel
  for (const leg of data.tramos) for (const { desde, hasta } of leg.tuneles) for (let i = desde; i < hasta; i++) {
    const [dx, dz] = [leg.x[i + 1] - leg.x[i], leg.y[i] - leg.y[i + 1]];
    const [gx, gz] = [at.x - leg.x[i], at.z + leg.y[i]];
    const t = (gx * dx + gz * dz) / (dx * dx + dz * dz);
    if (t < 0 || t > 1 || Math.abs(at.y - leg.z[i]) > TUNNEL_RADIUS + 2) continue;
    const [ox, oz] = [gx - dx * t, gz - dz * t];
    const away = Math.hypot(ox, oz);
    if (away < least) [least, outX, outZ] = [away, ox, oz]; // los dos tubos van casi pegados
  }
  const extra = Math.max(0, 1 - (TUNNEL_RADIUS - gap) / (Math.hypot(outX, outZ) || 1));
  at.x -= outX * extra;
  at.z -= outZ * extra;
}
function addTerrain(scene: THREE.Scene, data: TrackData) {
  const { x, y, celda, columnas, filas, alturas } = data.terreno;
  const position = new Float32Array(columnas * filas * 3);
  const uv = new Float32Array(columnas * filas * 2);
  const index = new Uint32Array((columnas - 1) * (filas - 1) * 6);
  for (let i = 0; i < columnas * filas; i++) {
    const c = i % columnas;
    const r = Math.floor(i / columnas);
    position.set([x + c * celda, alturas[i], -(y + r * celda)], i * 3);
    uv.set([c / (columnas - 1), r / (filas - 1)], i * 2);
  }
  const holes = bores(data);
  const cut = new Set(holes.flat().flatMap((p) => [-1, 0, 1].flatMap((dr) => [-1, 0, 1].map((dc) => (Math.floor((-p.z - y) / celda) + dr) * columnas + Math.floor((p.x - x) / celda) + dc))));
  const cells = Array.from({ length: (filas - 1) * (columnas - 1) }, (_, k) => Math.floor(k / (columnas - 1)) * columnas + (k % (columnas - 1)));
  cells.forEach((a, k) => index.set([a, a + 1, a + columnas, a + 1, a + columnas + 1, a + columnas], k * 6));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeVertexNormals();

  const photo = new THREE.TextureLoader().load("/sites/super-f1/terreno.jpg");
  photo.colorSpace = THREE.SRGBColorSpace;
  photo.anisotropy = 8;
  const material = new THREE.MeshLambertMaterial({ map: photo });
  const bored = new THREE.MeshLambertMaterial({ map: photo });
  // El satélite da 10 m por píxel: de cerca se le suma la foto de hierba real.
  material.onBeforeCompile = (shader) => {
    shader.uniforms.grain = { value: surfacePhoto("hierba") };
    shader.uniforms.stains = { value: stainMap() };
    shader.uniforms.grainScale = { value: new THREE.Vector2(((columnas - 1) * celda) / 3.5, ((filas - 1) * celda) / 3.5) };
    shader.fragmentShader = `uniform sampler2D grain;\nuniform sampler2D stains;\nuniform vec2 grainScale;\n${shader.fragmentShader}`.replace(
      "#include <map_fragment>",
      `#include <map_fragment>
      vec4 blades = texture2D(grain, vMapUv * grainScale);
      vec3 fine = mix(vec3(1.0), blades.rgb + texture2D(grain, vMapUv * grainScale * 0.13).rgb, blades.a);
      // El satélite trae manchas borrosas y sombras negras: se mezcla con monte seco, matorral y tierra a trozos.
      float patchy = texture2D(stains, vMapUv * grainScale * 0.011).r * 0.6 + texture2D(stains, vMapUv * grainScale * 0.083).r * 0.4;
      vec3 scrub = mix(vec3(0.085, 0.1, 0.035), vec3(0.23, 0.185, 0.095), smoothstep(0.36, 0.62, patchy));
      diffuseColor.rgb = mix(diffuseColor.rgb, scrub, 0.5);
      diffuseColor.rgb *= (0.2 + fine * 0.8) * vec3(1.3, 1.22, 0.95);`,
    );
  };
  bored.onBeforeCompile = (shader, renderer) => {
    material.onBeforeCompile(shader, renderer);
    shader.uniforms.bore = { value: holes.flat() };
    shader.vertexShader = `varying highp vec3 vSpot;\n${shader.vertexShader}`.replace("#include <project_vertex>", "#include <project_vertex>\nvSpot = transformed;");
    shader.fragmentShader = `varying highp vec3 vSpot;\nuniform highp vec3 bore[${holes.length * 2}];\n${shader.fragmentShader}`.replace("#include <map_fragment>", `
      for (int i = 0; i < ${holes.length * 2}; i += 2) {
        vec3 leg = bore[i + 1] - bore[i];
        vec3 gone = vSpot - bore[i];
        float t = dot(gone.xz, leg.xz) / dot(leg.xz, leg.xz);
        if (t < -0.02 || t > 1.02) continue;
        float up = gone.y - leg.y * t;
        if (up > -1.0 && length(vec2(length(gone.xz - leg.xz * t), max(0.0, up) / 0.95)) < ${TUNNEL_RADIUS.toFixed(2)}) discard;
      }
      #include <map_fragment>`);
  };
  // Por parcelas, para no dibujar el cerro que queda detrás. Las celdas con túnel van aparte: solo ellas pagan el recorte.
  const plots = Map.groupBy(cells, (a) => `${Math.floor(a / columnas / PLOT)},${Math.floor((a % columnas) / PLOT)},${cut.has(a)}`);
  for (const plot of plots.values()) {
    const piece = new THREE.BufferGeometry();
    for (const name of ["position", "normal", "uv"]) piece.setAttribute(name, geometry.getAttribute(name));
    piece.setIndex(plot.flatMap((a) => [a, a + 1, a + columnas, a + 1, a + columnas + 1, a + columnas]));
    const corner = new THREE.Vector3();
    piece.boundingBox = plot.reduce((box, a) => [a, a + 1, a + columnas, a + columnas + 1].reduce((b, v) => b.expandByPoint(corner.fromArray(position, v * 3)), box), new THREE.Box3());
    piece.boundingSphere = piece.boundingBox.getBoundingSphere(new THREE.Sphere()); // la calculada sola abarcaría todo el terreno
    const mesh = new THREE.Mesh(piece, cut.has(plot[0]) ? bored : material);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

const facade = (kind: "colonial" | "nave") =>
  canvasTexture(1024, 1024, (g) => {
    g.scale(4, 4);
    const random = randomFrom(kind.length);
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(60,45,30,${random() * 0.07})`;
      g.fillRect(random() * 256, random() * 256, 3 + random() * 14, 2 + random() * 9);
    }
    if (kind === "nave") {
      // Franja de vidrio por piso, como una terminal.
      g.fillStyle = "#4d6f86"; g.fillRect(0, 60, 256, 140);
      g.fillStyle = "rgba(210,232,244,.35)"; g.fillRect(0, 60, 256, 50);
      g.fillStyle = "#e8ebec";
      for (let x = 0; x < 256; x += 64) g.fillRect(x, 60, 7, 140);
      return;
    }
    g.fillStyle = "#c9a184"; g.fillRect(0, 226, 256, 30);
    g.fillStyle = "#2f5f8f"; g.fillRect(84, 52, 88, 168);
    g.fillStyle = "#1b2a36"; g.fillRect(94, 64, 68, 146);
    g.fillStyle = "#3b6f9f";
    for (let x = 100; x < 162; x += 14) g.fillRect(x, 64, 4, 146);
    g.fillRect(94, 132, 68, 5);
    for (const [x, w] of [[86, 7], [163, 7]]) for (let y = 58; y < 214; y += 5) { g.fillStyle = "rgba(10,20,34,.45)"; g.fillRect(x, y, w, 1.4); } // celosías
    g.fillStyle = "rgba(255,255,255,.14)"; g.beginPath(); g.moveTo(96, 66); g.lineTo(126, 66); g.lineTo(98, 128); g.lineTo(96, 128); g.fill();
    g.fillStyle = "rgba(0,0,0,.28)"; g.fillRect(84, 220, 88, 3); g.fillRect(84, 49, 88, 3);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(60,45,30,${random() * 0.12})`; g.fillRect(random() * 256, 200 + random() * 56, 1 + random() * 3, 1 + random() * 6); }
  }, true);
/** Teja criolla vista desde arriba: 2 × 2 m, con canales, solapes y piezas de distinto tono. */
const ROOF_TILE = 2;
const tiles = () => canvasTexture(256, 256, (g) => {
  const random = randomFrom(29);
  const [columns, rows] = [8, 5];
  const [w, h] = [256 / columns, 256 / rows];
  for (let c = 0; c < columns; c++) for (let r = 0; r < rows; r++) {
    const v = 150 + random() * 90;
    const round = g.createLinearGradient(c * w, 0, (c + 1) * w, 0);
    round.addColorStop(0, "#2e2a28");
    round.addColorStop(0.3, `rgb(${v},${v * 0.96},${v * 0.92})`);
    round.addColorStop(0.6, `rgb(${v * 0.85},${v * 0.8},${v * 0.76})`);
    round.addColorStop(1, "#2e2a28");
    g.fillStyle = round;
    g.fillRect(c * w, r * h, w + 1, h + 1);
    g.fillStyle = "rgba(20,14,10,.55)";
    g.fillRect(c * w, (r + 1) * h - 5, w, 5);
  }
}, true);

type Mesh = { position: number[]; normal: number[]; uv: number[]; colour: number[] };
const emptyMesh = (): Mesh => ({ position: [], normal: [], uv: [], colour: [] });
function geometryOf({ position, normal, uv, colour }: Mesh) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colour, 3));
  if (normal.length) geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  else geometry.computeVertexNormals();
  return geometry;
}
/** Vértices en orden antihorario, con el norte arriba. */
export function ringOf(flat: number[]) {
  const ring: THREE.Vector2[] = [];
  for (let i = 0; i < flat.length; i += 2) ring.push(new THREE.Vector2(flat[i], flat[i + 1]));
  return THREE.ShapeUtils.isClockWise(ring) ? ring.reverse() : ring;
}

/** Lado de las manzanas, en metros: llevan relieve las de la ruta y las que la tocan. */
const STREET_BLOCK = 40;
function addBuildings(scene: THREE.Scene, data: TrackData) {
  const random = randomFrom(11);
  const looks = randomFrom(97); // aparte, para no mover pisos ni colores
  const materials = {
    barrio: houseMaterial(),
    colonial: weathered(new THREE.MeshLambertMaterial({ map: facade("colonial"), vertexColors: true }), 0.7),
    nave: new THREE.MeshLambertMaterial({ map: facade("nave"), vertexColors: true }),
    techo: weathered(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 0.75),
    tejas: weathered(new THREE.MeshLambertMaterial({ map: tiles(), vertexColors: true, side: THREE.DoubleSide }), 0.6),
  };
  const chunks = new Map<string, Record<keyof typeof materials, Mesh>>();
  const colour = new THREE.Color();
  const steeples: Item[] = [];
  const crosses: Item[] = [];
  const [walled, roofs]: [Wall[], Roof[]] = [[], []];
  const block = (x: number, y: number) => `${Math.floor(x / STREET_BLOCK)},${Math.floor(y / STREET_BLOCK)}`;
  const beside = new Set<string>();
  for (const leg of data.tramos) leg.x.forEach((x, i) => { for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) beside.add(block(x + a * STREET_BLOCK, leg.y[i] + b * STREET_BLOCK)); });
  for (const house of data.casas) {
    const ring = ringOf(house.planta);
    const centre = ring.reduce((sum, p) => sum.add(p), new THREE.Vector2()).divideScalar(ring.length);
    const area = Math.abs(THREE.ShapeUtils.area(ring));
    const key = `${Math.floor(centre.x / CHUNK)},${Math.floor(centre.y / CHUNK)}`;
    const chunk = chunks.get(key) ?? { barrio: emptyMesh(), colonial: emptyMesh(), nave: emptyMesh(), techo: emptyMesh(), tejas: emptyMesh() };
    chunks.set(key, chunk);
    const old = house.tipo === OLD || house.tipo === CHURCH;
    // OSM casi nunca trae los pisos aquí: sin dato se estiman por tamaño.
    const floors = house.pisos || (house.tipo === AIRPORT ? 4 : house.tipo === CHURCH ? 3 : old ? 1 + Math.floor(random() * 2) : area > BIG ? 4 + Math.floor(random() * 5) : 1 + Math.floor(random() * 3));
    const grounds = ring.map((p) => heightAt(data, p.x, p.y));
    const ground = Math.max(...grounds);
    const base = Math.min(...grounds) - 1;
    const top = ground + floors * FLOOR;
    const walls = house.tipo === AIRPORT ? chunk.nave : old ? chunk.colonial : chunk.barrio;
    const big = !old && house.tipo !== AIRPORT && area > BIG;
    const style = big ? (looks() < 0.55 ? STYLE.balcones : STYLE.torre) : looks() < 0.42 ? STYLE.ladrillo : STYLE.casa;
    colour.set(house.tipo === AIRPORT ? 0xd9dde0 : house.tipo === CHURCH ? 0xf6f0dd : pickFrom(old ? COLONIAL : big ? BLOCKS : style === STYLE.ladrillo ? BRICK : BARRIO, random));
    if (!old && house.tipo !== AIRPORT) colour.lerp(PLASTER, 0.2); // pintura gastada por el sol
    let along = old || house.tipo === AIRPORT ? 0 : style * STYLE_STEP;
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      const length = a.distanceTo(b);
      const [nx, nz] = [(b.y - a.y) / (length || 1), (b.x - a.x) / (length || 1)];
      const windows = Math.max(1, Math.round(length / 3.2));
      const corner = (p: THREE.Vector2, h: number, u: number) => {
        walls.position.push(p.x, h, -p.y);
        walls.normal.push(nx, 0, nz);
        walls.uv.push(u, (h - ground) / FLOOR);
        walls.colour.push(colour.r, colour.g, colour.b);
      };
      const [u0, u1] = [along, along + windows];
      if (house.tipo < CHURCH && beside.has(block((a.x + b.x) / 2, (a.y + b.y) / 2))) {
        walled.push({ a, b, bays: windows, ground, foot: heightAt(data, (a.x + b.x) / 2 + nx, (a.y + b.y) / 2 - nz), floors, height: FLOOR, old, deep: style === STYLE.balcones && !old, colour: colour.getHex() });
      }
      // Balcones corridos en las torres: dan silueta y sombra aunque se vean desde el mar.
      if (style === STYLE.balcones && !old && house.tipo !== AIRPORT && length > 9) for (let floor = 1; floor < floors; floor++) {
        ledge(walls, a, b, [1.2 / length, 1 - 1.2 / length], [ground + floor * FLOOR - 0.16, ground + floor * FLOOR + 0.82], 1.1, colour);
      }
      if (big && length > 4) ledge(walls, a, b, [0, 1], [top - 0.35, top + 0.7], 0.22, colour);
      corner(a, base, u0); corner(b, base, u1); corner(b, top, u1);
      corner(a, base, u0); corner(b, top, u1); corner(a, top, u0);
      along = u1;
    });
    if (!old && house.tipo !== AIRPORT && area > 30 && beside.has(block(centre.x, centre.y))) roofs.push({ at: ring[0].clone().lerp(centre, 0.6), top });
    const roof = old ? chunk.tejas : chunk.techo;
    const tile = colour.set(old ? pickFrom([0xb06a4a, 0xa05c40, 0xba7654], random) : house.tipo === AIRPORT ? 0xaeb6bb : pickFrom([0x9a978f, 0x8a867e, 0xa8a49a, 0x9c5f48], random));
    const put = (px: number, h: number, py: number, u = 0, v = 0) => {
      roof.position.push(px, h, -py);
      roof.uv.push(u, v);
      roof.colour.push(tile.r, tile.g, tile.b);
    };
    if (old) {
      const rise = Math.min(4, 0.9 + Math.sqrt(area) * 0.13);
      const eave = ring.map((p) => p.clone().sub(centre).multiplyScalar(1 + 0.9 / Math.sqrt(area)).add(centre));
      eave.forEach((a, i) => {
        const b = eave[(i + 1) % eave.length];
        const [width, slope] = [a.distanceTo(b) / ROOF_TILE, Math.hypot(rise, centre.distanceTo(a.clone().add(b).multiplyScalar(0.5))) / ROOF_TILE];
        put(a.x, top - 0.1, a.y); put(b.x, top - 0.1, b.y, width); put(centre.x, top + rise, centre.y, width / 2, slope);
      });
    } else {
      for (const face of THREE.ShapeUtils.triangulateShape(ring, [])) for (const v of face) put(ring[v].x, top, ring[v].y);
    }
    if (big) { // cuarto de máquinas y tanque
      const cabin = ring.map((p) => p.clone().sub(centre).multiplyScalar(0.28).add(centre));
      cabin.forEach((a, i) => ledge(walls, a, cabin[(i + 1) % cabin.length], [0, 1], [top, top + 3], 0.1, colour.set(0xb8b0a2)));
      for (const face of THREE.ShapeUtils.triangulateShape(cabin, [])) for (const v of face) put(cabin[v].x, top + 3, cabin[v].y);
    }
    if (house.tipo === CHURCH) {
      const corner = ring[0].clone().lerp(centre, 0.25);
      steeples.push({ at: { x: corner.x, y: base, z: -corner.y }, scale: [4, top - base + 7, 4] });
      crosses.push({ at: { x: corner.x, y: top + 7, z: -corner.y } });
    }
  }
  for (const chunk of chunks.values()) {
    for (const key of ["barrio", "colonial", "nave", "techo", "tejas"] as const) {
      if (!chunk[key].position.length) continue;
      const mesh = new THREE.Mesh(geometryOf(chunk[key]), materials[key]);
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }
  addFacades(scene, walled, roofs);
  instances(scene, new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), lambert(0xf6f0dd), steeples);
  instances(scene, new THREE.ConeGeometry(3.1, 3.4, 4).rotateY(Math.PI / 4).translate(0, 1.7, 0), lambert(0xa44a2a), crosses);
  instances(scene, mergeGeometries([new THREE.BoxGeometry(0.2, 2.2, 0.2).translate(0, 4.4, 0), new THREE.BoxGeometry(1.2, 0.2, 0.2).translate(0, 4.8, 0)]), lambert(0x2b2b2b), crosses);
}

function addPlants(scene: THREE.Scene, data: TrackData) {
  const random = randomFrom(23);
  const taken = new Set<string>();
  const cell = (x: number, y: number) => `${Math.floor(x / 18)},${Math.floor(y / 18)}`;
  for (const leg of data.tramos) leg.x.forEach((x, i) => { for (const a of [-13, 0, 13]) for (const b of [-13, 0, 13]) taken.add(cell(x + a, leg.y[i] + b)); });
  for (const { planta } of data.casas) for (let i = 0; i < planta.length; i += 2) taken.add(cell(planta[i], planta[i + 1]));
  for (const { puntos } of data.vias) {
    for (let i = 1; i < puntos.length; i++) for (let t = 0; t <= 1; t += 0.1) taken.add(cell(puntos[i - 1][0] + (puntos[i][0] - puntos[i - 1][0]) * t, puntos[i - 1][1] + (puntos[i][1] - puntos[i - 1][1]) * t));
  }
  const greens = [0xb9c795, 0xa9bd88, 0xc8cc98, 0x9fb684, 0xd3c795]; // la hoja ya es verde: esto solo la matiza
  const trees: Item[] = [];
  for (const leg of data.tramos) {
    const perPoint = leg.ciudad ? 9 : 11;
    for (let i = 0; i < leg.x.length; i++) {
      for (let k = 0; k < perPoint; k++) {
        // Más densidad cerca de la calzada, que es lo que se ve de cerca.
        const reach = 26 + 330 * random() ** 1.7;
        const angle = random() * Math.PI * 2;
        const [x, y] = [leg.x[i] + Math.cos(angle) * reach, leg.y[i] + Math.sin(angle) * reach];
        const h = heightAt(data, x, y);
        if (h < 2 || taken.has(cell(x, y))) continue;
        const size = 4 + random() * 8;
        trees.push({ at: { x, y: h - 0.6, z: -y }, scale: [size * 1.2, size, size * 1.2], turn: random() * 6, colour: pickFrom(greens, random) });
      }
    }
  }
  addTrees(scene, trees);

  const palms: Item[] = [];
  const umbrellas: Item[] = [];
  for (const area of data.superficies) {
    const ring = ringOf(area.borde);
    const size = Math.abs(THREE.ShapeUtils.area(ring));
    const box = new THREE.Box2().setFromPoints(ring);
    const shape = new THREE.Shape(ring);
    const wanted = Math.min(70, area.tipo === "playa" ? size / 130 : size / 160);
    const polygon = shape.getPoints();
    const shore = area.tipo === "playa" ? shoreOf(data, area.borde) : [];
    for (let i = 0; i < wanted * 2; i++) {
      const p = new THREE.Vector2(box.min.x + random() * (box.max.x - box.min.x), box.min.y + random() * (box.max.y - box.min.y));
      if (!contains(polygon, p)) continue;
      const beach = area.tipo === "playa";
      const y = beach ? Math.max(sandHeight(shore, p.x, p.y), heightAt(data, p.x, p.y)) : heightAt(data, p.x, p.y);
      // Nada en la arena mojada ni donde esperan Lucy y sus maletas.
      if (beach && (y < 0.9 || Math.hypot(p.x - CANDILEJAS[0], p.y - CANDILEJAS[1]) < 6)) continue;
      const at = { x: p.x, y, z: -p.y };
      if (beach && random() > 0.3) continue; // en la playa hay pocas palmas: las sombrillas van en fila
      palms.push({ at, scale: [1, 0.8 + random() * 0.5, 1], turn: random() * 6 });
    }
  }
  // Como en las fotos de satélite: en hilera, a la misma distancia del agua y mirando al mar.
  for (const { x, y, z, turn } of umbrellaRow(data)) umbrellas.push({ at: { x, y: z, z: -y }, turn: turn + (random() - 0.5) * 0.2, colour: pickFrom([0xe5483b, 0xf2c230, 0x2f7fc1, 0xffffff, 0x2f9e6b], random) });
  addPalms(scene, palms);
  addUmbrellas(scene, umbrellas);
  return umbrellas;
}
function addSurfaces(scene: THREE.Scene, data: TrackData) {
  const speckle = (base: string, dots: string) =>
    canvasTexture(256, 256, (g) => {
      const random = randomFrom(base.length + dots.length);
      g.fillStyle = base;
      g.fillRect(0, 0, 256, 256);
      g.fillStyle = dots;
      for (let i = 0; i < 2600; i++) g.fillRect(random() * 256, random() * 256, 2, 2);
    }, true);
  const materials: Record<string, THREE.MeshLambertMaterial> = {
    plaza: new THREE.MeshLambertMaterial({ map: speckle("#c4b7a2", "#a3937d"), side: THREE.DoubleSide }),
    parque: new THREE.MeshLambertMaterial({ map: speckle("#64853e", "#4d6d2f"), side: THREE.DoubleSide }),
  };
  for (const { tipo, borde } of data.superficies) {
    const material = materials[tipo];
    if (!material) continue; // las rampas del aeropuerto ya se ven en la imagen satelital; las playas van aparte
    const ring = ringOf(borde);
    const top = Math.max(...ring.map((p) => heightAt(data, p.x, p.y))) + 0.25;
    const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(ring), { depth: 5, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2).translate(0, top - 5, 0);
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 8, uv.getY(i) / 8);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  // Pedestal y estatua, como en la foto de la Plaza Lourdes.
  const statues = data.lugares.filter((l) => l.tipo === "plaza").map(({ x, y }) => ({ at: { x, y: heightAt(data, x, y), z: -y } }));
  instances(scene, new THREE.CylinderGeometry(1.3, 2.1, 7, 4).translate(0, 3.5, 0), lambert(0xd9d6cd), statues);
  instances(scene, mergeGeometries([new THREE.CylinderGeometry(0.25, 0.6, 2.1, 8).translate(0, 8, 0), new THREE.SphereGeometry(0.28, 8, 6).translate(0, 9.3, 0)]), lambert(0xf2f1ec), statues);
}

/** Cinta de calle apoyada sobre el terreno. */
export function drape(height: (x: number, y: number) => number, position: number[], points: [number, number][], width: number, lift: number) {
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 1) continue;
    const parts = Math.ceil(length / 4); // más largos, se separan del relieve y los coches parecen hundidos
    const [nx, ny] = [(-(b[1] - a[1]) / length) * (width / 2), ((b[0] - a[0]) / length) * (width / 2)];
    const corner = (t: number, side: number) => {
      const [x, y] = [a[0] + (b[0] - a[0]) * t + nx * side, a[1] + (b[1] - a[1]) * t + ny * side];
      return [x, height(x, y) + lift, -y];
    };
    for (let k = 0; k < parts; k++) {
      const [p, q] = [k / parts, (k + 1) / parts];
      position.push(...corner(p, 1), ...corner(p, -1), ...corner(q, 1), ...corner(p, -1), ...corner(q, -1), ...corner(q, 1));
    }
  }
}
export function drapedMesh(scene: THREE.Scene, position: number[], colour: number, surface: "asfalto" | "enlucido" = "enlucido") {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, surface === "asfalto"
    ? weathered(new THREE.MeshStandardMaterial({ color: colour, roughness: 0.72, side: THREE.DoubleSide }), 0.4, surface) // como la calle: si no, se ve un parche
    : weathered(lambert(colour, THREE.DoubleSide), 0.55));
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function addAirport(scene: THREE.Scene, data: TrackData) {
  const [runway, taxiway, paint]: number[][] = [[], [], []];
  const land = (x: number, y: number) => heightAt(data, x, y);
  for (const strip of data.pistas) {
    drape(land, strip.pista ? runway : taxiway, strip.puntos, strip.ancho, strip.pista ? 0.7 : 0.45);
    if (strip.pista) drape(land, paint, strip.puntos, 1, 0.95);
  }
  drapedMesh(scene, taxiway, 0x77787a, "asfalto");
  drapedMesh(scene, runway, 0x4b4d51, "asfalto");
  drapedMesh(scene, paint, 0xe8e8e2);
  const wing = new THREE.Shape([[2, 0], [-3, 16], [-5.5, 16], [-4, 0], [-5.5, -16], [-3, -16]].map(([x, y]) => new THREE.Vector2(x, y)));
  const flat = (shape: THREE.Shape, depth: number) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).rotateX(-Math.PI / 2);
  const plane = mergeGeometries([
    new THREE.CylinderGeometry(1.9, 1.9, 28, 12).rotateZ(Math.PI / 2).translate(0, 4, 0).toNonIndexed(),
    new THREE.SphereGeometry(1.9, 12, 8).scale(1.8, 1, 1).translate(14, 4, 0).toNonIndexed(),
    new THREE.ConeGeometry(1.9, 7, 12).rotateZ(Math.PI / 2).translate(-17.5, 4.4, 0).toNonIndexed(),
    flat(wing, 0.4).translate(1, 3.2, 0),
    flat(wing, 0.3).scale(0.38, 1, 0.38).translate(-17, 5, 0),
    new THREE.CylinderGeometry(1, 0.9, 4, 10).rotateZ(Math.PI / 2).translate(2, 2, 5.5).toNonIndexed(),
    new THREE.CylinderGeometry(1, 0.9, 4, 10).rotateZ(Math.PI / 2).translate(2, 2, -5.5).toNonIndexed(),
  ]);
  const tail = flat(new THREE.Shape([[0, 0], [5, 0], [0.5, 6], [-1.8, 6]].map(([x, y]) => new THREE.Vector2(x, y))), 0.35).rotateX(Math.PI / 2).translate(-19, 5, 0.17);
  const random = randomFrom(3);
  // shortcut: aviones quietos en puestos reales, no el tráfico del día; ocupa 6 de cada 10.
  const parked = data.aviones.filter(() => random() < 0.6).map(([x, y, angle]) => ({ at: { x, y: heightAt(data, x, y), z: -y }, turn: angle, colour: pickFrom([0xd5392f, 0x2558a6, 0xf08a24, 0x1f8f6a], random) }));
  instances(scene, plane, lambert(0xf3f4f5), parked.map(({ at, turn }) => ({ at, turn })));
  instances(scene, tail, lambert(0xffffff, THREE.DoubleSide), parked);
}

function addPowerLines(scene: THREE.Scene, data: TrackData) {
  const TOWER = 32;
  const towerAt = (x: number, y: number) => ({ x, y: heightAt(data, x, y), z: -y });
  const towers = data.torres.map(([x, y]) => ({ at: towerAt(x, y) }));
  instances(scene, new THREE.CylinderGeometry(0.5, 3, TOWER, 4, 6).translate(0, TOWER / 2, 0), new THREE.MeshBasicMaterial({ color: 0x5d6468, wireframe: true }), towers, { shadow: false });
  instances(scene, mergeGeometries([TOWER - 3, TOWER - 8].map((h) => new THREE.BoxGeometry(13, 0.4, 0.4).translate(0, h, 0))), lambert(0x5d6468), towers);
  const wire: number[] = [];
  for (const line of data.cables) {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [towerAt(...line[i - 1]), towerAt(...line[i])];
      for (let k = 0; k < 8; k++) {
        for (const t of [k / 8, (k + 1) / 8]) wire.push(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + TOWER - 3 - 28 * t * (1 - t), a.z + (b.z - a.z) * t);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(wire, 3));
  scene.add(new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0x3c4245 })));
}

function addLabels(scene: THREE.Scene, data: TrackData) {
  const colours: Record<PlaceKind, string> = { hotel: "#5b3f8c", farmacia: "#b3261e", panaderia: "#a8680f", gasolinera: "#33475b", playa: "#0f6d8c", iglesia: "#7a3b20", plaza: "#4c5a2a", parque: "#2f6a34", aeropuerto: "#24507a", historico: "#8a2f2a" };
  for (const place of data.lugares) {
    const map = canvasTexture(512, 64, (g) => {
      g.font = "600 29px Arial";
      const width = Math.min(500, g.measureText(place.nombre).width + 30);
      g.fillStyle = colours[place.tipo];
      g.fillRect(256 - width / 2, 7, width, 50);
      g.fillStyle = "#fff";
      g.textAlign = "center";
      g.fillText(place.nombre, 256, 42, 480);
    });
    const shop = ["farmacia", "panaderia", "gasolinera"].includes(place.tipo);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, depthTest: !shop }));
    label.scale.set(shop ? 24 : 44, shop ? 3 : 5.5, 1);
    label.position.set(place.x, Math.max(0, heightAt(data, place.x, place.y)) + (shop ? 12 : place.tipo === "iglesia" ? 26 : 20), -place.y);
    label.userData = { far: place.tipo === "aeropuerto" ? 3000 : shop ? 350 : 700, x: label.position.x, z: label.position.z };
    scene.add(label);
  }
}

export function addLandscape(scene: THREE.Scene, data: TrackData) {
  addTerrain(scene, data);
  const moveSea = addSea(scene, data);
  addBuildings(scene, data);
  const umbrellas = addPlants(scene, data);
  addSurfaces(scene, data);
  addBeaches(scene, data);
  addAirport(scene, data);
  addPowerLines(scene, data);
  addLabels(scene, data);
  addStreets(scene, data);
  addRocks(scene, data);
  addHuts(scene, data);
  addStalls(scene, vendorsOf(data));

  let distant: THREE.Object3D[] | undefined; // al primer cuadro: calles y defensas se añaden después
  const nearby = new THREE.Group();
  scene.add(nearby);
  let seconds = 0;
  const update = (camera: THREE.Vector3, elapsed: number) => {
    seconds += elapsed;
    moveSea(seconds);
    if (!distant) {
      distant = scene.children.filter((o) => o.userData.far);
      scene.children = scene.children.filter((o) => !o.userData.far);
      for (const o of distant) o.parent = nearby;
    }
    // Lo lejano sale de la escena: miles de piezas ocultas también cuestan tiempo en cada cuadro.
    nearby.children = distant.filter((o) => Math.hypot(o.userData.x - camera.x, o.userData.z - camera.z) < o.userData.far);
  };
  /** Devuelve a la escena lo que está lejos, para liberarlo con el resto. */
  const gather = () => { if (distant) nearby.children = distant; };
  return { update, gather, umbrellas };
}
