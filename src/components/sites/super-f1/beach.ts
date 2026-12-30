// Playas y mar: arena que baja hasta el agua, orilla mojada, olas que rompen y sombrillas con tumbonas.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { canvasTexture, heightAt, instances, lambert, randomFrom, ringOf, stainMap, type Item } from "./landscape";
import { SUN } from "./sky";
import type { TrackData } from "./track";

export const BEACH_HEIGHT = 1.5;
const [WATERLINE, SLOPE, SEA] = [-0.45, 16, -0.3]; // alto de la arena en la costa, metros que tarda en subir, nivel del mar

/** Trozos de costa cerca de un contorno: [ax, ay, bx, by, …]. */
export function shoreOf({ costa }: TrackData, borde: number[]) {
  const span = (axis: number) => { const v = borde.filter((_, i) => i % 2 === axis); return [Math.min(...v) - 40, Math.max(...v) + 40]; };
  const [[x0, x1], [y0, y1]] = [span(0), span(1)];
  const shore: number[] = [];
  for (let i = 2; i < costa.length; i += 2) {
    const [ax, ay, bx, by] = costa.slice(i - 2, i + 2);
    if (Math.max(ax, bx) > x0 && Math.min(ax, bx) < x1 && Math.max(ay, by) > y0 && Math.min(ay, by) < y1) shore.push(ax, ay, bx, by);
  }
  return shore;
}
function distanceTo(lines: number[], x: number, y: number) {
  let best = Infinity;
  for (let i = 0; i < lines.length; i += 4) {
    const [ax, ay, dx, dy] = [lines[i], lines[i + 1], lines[i + 2] - lines[i], lines[i + 3] - lines[i + 1]];
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return best;
}
const profile = (inland: number) => {
  const t = Math.min(1, inland / SLOPE);
  return WATERLINE + (BEACH_HEIGHT - WATERLINE) * t * t * (3 - 2 * t);
};
/** Altura de la arena dentro de una playa. La usan el dibujo y los pies de quien camina. */
export const sandHeight = (shore: number[], x: number, y: number) => profile(distanceTo(shore, x, y));

export const contains = (ring: THREE.Vector2[], p: THREE.Vector2) =>
  ring.reduce((inside, a, i) => {
    const b = ring[(i + 1) % ring.length];
    return a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x ? !inside : inside;
  }, false);

function sandMaterial() {
  const random = randomFrom(61);
  const grain = canvasTexture(512, 512, (g) => {
    // Un color por píxel: granos claros, tostados y alguno negro de cuarzo o concha.
    const image = g.createImageData(512, 512);
    for (let i = 0; i < 512 * 512; i++) {
      const light = 1 + (random() + random() - 1) * 0.3 - (random() < 0.012 ? 0.4 : 0) + (random() < 0.01 ? 0.2 : 0);
      image.data.set([205 * light, 190 * light, 160 * light * (0.95 + random() * 0.1), 255], i * 4);
    }
    g.putImageData(image, 0, 0);
  }, true);
  // Pisadas y montoncitos: solo relieve.
  const dents = canvasTexture(512, 512, (g) => {
    g.fillStyle = "#808080";
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 420; i++) {
      const [x, y, r, v] = [random() * 512, random() * 512, 10 + random() * 26, i % 2 ? 255 : 0];
      for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) {
        const dent = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        dent.addColorStop(0, `rgba(${v},${v},${v},.4)`);
        dent.addColorStop(1, `rgba(${v},${v},${v},0)`);
        g.fillStyle = dent;
        g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
  }, true);
  dents.colorSpace = THREE.NoColorSpace;
  const material = new THREE.MeshStandardMaterial({ map: grain, bumpMap: dents, bumpScale: 1.6, roughness: 1, vertexColors: true, transparent: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.stains = { value: stainMap() };
    shader.vertexShader = `varying highp vec3 vSand;\n${shader.vertexShader}`.replace("#include <begin_vertex>", "#include <begin_vertex>\nvSand = position;");
    shader.fragmentShader = `uniform sampler2D stains;\nvarying highp vec3 vSand;\n${shader.fragmentShader}`
      .replace("#include <map_fragment>", `#include <map_fragment>
        float patches = texture2D(stains, vSand.xz * 0.021).r;
        float wet = 1.0 - smoothstep(0.02, 0.5, vSand.y + (patches - 0.5) * 0.5);
        // La misma arena girada y a otra escala: así no se ve el azulejo.
        diffuseColor.rgb *= 0.35 + texture2D(map, mat2(0.8, 0.6, -0.6, 0.8) * vMapUv * 0.23).rgb * 1.25;
        diffuseColor.rgb *= (0.72 + patches * 0.5) * mix(vec3(1.0), vec3(0.52, 0.47, 0.42), wet);`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.22, wet);")
      .replace("#include <normal_fragment_maps>", "vec3 smoothSand = normal;\n#include <normal_fragment_maps>\nnormal = normalize(mix(normal, smoothSand, wet * 0.85));");
  };
  return material;
}

const GRID = 3; // m
const FADE = 5; // m que tarda la arena en perderse en la tierra
const HIGHEST = 7; // m; más arriba el contorno ya es ladera
export function addBeaches(scene: THREE.Scene, data: TrackData) {
  const material = sandMaterial();
  for (const { tipo, borde } of data.superficies) {
    if (tipo !== "playa") continue;
    const ring = ringOf(borde);
    const shore = shoreOf(data, borde);
    const edges = ring.flatMap((a, i) => { const b = ring[(i + 1) % ring.length]; return [a.x, a.y, b.x, b.y]; });
    const box = new THREE.Box2().setFromPoints(ring).expandByScalar(FADE + GRID);
    const [columns, rows] = [Math.ceil((box.max.x - box.min.x) / GRID), Math.ceil((box.max.y - box.min.y) / GRID)];
    const [position, colour, uv, index]: number[][] = [[], [], [], []];
    const p = new THREE.Vector2();
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= columns; c++) {
      p.set(box.min.x + c * GRID, box.min.y + r * GRID);
      const outside = contains(ring, p) ? 0 : distanceTo(edges, p.x, p.y);
      const land = heightAt(data, p.x, p.y);
      const seaward = outside > 0 && land < 0;
      // Donde el terreno sube más que la playa, la arena lo cubre.
      position.push(p.x, seaward ? WATERLINE - outside * 0.12 : Math.max(sandHeight(shore, p.x, p.y), land + 0.12), -p.y);
      colour.push(1, 1, 1, seaward ? 1 : Math.max(0, 1 - outside / FADE) * THREE.MathUtils.clamp((HIGHEST - land) / 2, 0, 1));
      uv.push(p.x / 1.7, p.y / 1.7);
      if (r === rows || c === columns) continue;
      const a = r * (columns + 1) + c;
      index.push(a, a + 1, a + columns + 1, a + 1, a + columns + 2, a + columns + 1);
    }
    const seen = index.filter((_, i) => { const t = i - (i % 3); return [0, 1, 2].some((k) => colour[index[t + k] * 4 + 3] > 0); });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colour, 4));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(seen);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.renderOrder = -3; // antes que el agua de la orilla y los letreros
    scene.add(mesh);
  }
}

const [INLAND, OFFSHORE] = [12, 84]; // m que cubre la franja de orilla a cada lado de la costa
/** Franja que sigue la costa real: agua clara, rompientes y la lengua de espuma que sube por la arena. */
function addShore(scene: THREE.Scene, data: TrackData, ripples: { value: THREE.Texture }) {
  const points: THREE.Vector2[] = [];
  for (let i = 0; i < data.costa.length; i += 2) {
    const next = new THREE.Vector2(data.costa[i], data.costa[i + 1]);
    if (!points.length || points[points.length - 1].distanceTo(next) > 0.5) points.push(next);
  }
  const normals = points.map((_, i) => {
    const along = points[Math.min(points.length - 1, i + 1)].clone().sub(points[Math.max(0, i - 1)]).normalize();
    return new THREE.Vector2(along.y, -along.x); // hacia el mar
  });
  const PIECE = 40; // puntos por trozo, para no dibujar toda la costa a la vez
  // Columnas juntas donde rompen las olas, para que la cresta se levante de verdad.
  const outs = [-INLAND, 0, ...Array.from({ length: 34 }, (_, k) => 1.5 + k * 1.5), 58, 68, OFFSHORE];
  const uniforms = { stains: { value: stainMap() }, clock: { value: 0 }, edge: { value: 3 }, ripples };
  const material = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `attribute vec2 coast;\nuniform sampler2D stains;\nuniform highp float clock;\nvarying highp vec2 vCoast;\nvarying float vBend;\nvarying float vRise;\nvarying highp vec3 vWater;\n${shader.vertexShader}`.replace("#include <begin_vertex>", `#include <begin_vertex>
      vCoast = coast;
      vBend = texture2D(stains, vec2(coast.x * 0.0016, clock * 0.003)).r;
      // La ola crece al acercarse, rompe y se deshace en la orilla.
      float phase = fract(coast.y / 24.0 + clock * 0.085 + vBend * 0.9);
      float swell = phase > 0.62 ? smoothstep(0.62, 1.0, phase) : exp(-phase * 6.5);
      float uneven = 0.55 + 0.9 * texture2D(stains, vec2(coast.x * 0.004, 0.37)).r;
      vRise = swell * uneven * smoothstep(1.0, 11.0, coast.y) * smoothstep(${OFFSHORE.toFixed(1)}, 34.0, coast.y);
      transformed.y += vRise * 1.6;
      vWater = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = `uniform sampler2D stains;\nuniform highp float clock;\nuniform float edge;\nvarying highp vec2 vCoast;\nvarying float vBend;\nvarying float vRise;\nvarying highp vec3 vWater;\nuniform sampler2D ripples;\n${RIPPLES}\n${shader.fragmentShader}`.replace("#include <opaque_fragment>", `
      // El cielo se refleja más cuanto más de lado se mira: sin esto el agua parece plástico.
      vec3 gaze = normalize(vWater - cameraPosition);
      vec2 tilt = slopeAt(vWater.xz, length(vWater - cameraPosition), clock);
      vec3 face_ = normalize(vec3(-tilt.x, 1.0, -tilt.y));
      vec3 bounce = reflect(gaze, face_);
      vec3 low = mix(vec3(0.2, 0.27, 0.36), vec3(0.8, 0.5, 0.3), pow(max(0.0, dot(normalize(bounce.xz), normalize(vec2(${SUN.x.toFixed(4)}, ${SUN.z.toFixed(4)})))), 3.0)); // cálido solo hacia el sol
      vec3 mirrored = mix(low, vec3(0.1, 0.2, 0.38), smoothstep(0.0, 0.6, bounce.y));
      mirrored += vec3(1.0, 0.72, 0.42) * pow(max(dot(bounce, vec3(${SUN.toArray().map((v) => v.toFixed(4)).join(", ")})), 0.0), 260.0) * 14.0;
      outgoingLight = mix(outgoingLight, mirrored, (1.0 - foam) * (0.03 + 0.55 * pow(1.0 - max(0.0, -dot(gaze, face_)), 5.0)));
      #include <opaque_fragment>`).replace("#include <map_fragment>", `#include <map_fragment>
      // vCoast: metros a lo largo de la costa y metros mar adentro.
      highp float out_ = vCoast.y;
      float bend = vBend;
      float broken = texture2D(stains, vec2(vCoast.x * 0.004, floor(out_ / 24.0 + clock * 0.085 + bend * 0.9) * 0.37)).r;
      float lace = texture2D(stains, vec2(vCoast.x * 0.07, out_ * 0.09 + clock * 0.03)).r * 0.55 + texture2D(stains, vec2(vCoast.x * 0.23 - clock * 0.02, out_ * 0.27)).r * 0.45;
      float wave = fract(out_ / 24.0 + clock * 0.085 + bend * 0.9);
      float close = smoothstep(62.0, 26.0, out_) * smoothstep(-4.0, 3.0, out_); // dos o tres filas de olas, como en el satélite
      float crest = smoothstep(0.0, 0.04, wave) * smoothstep(0.42, 0.05, wave) * smoothstep(0.43, 0.6, lace + (0.2 - wave) * 0.5) * close * smoothstep(0.42, 0.56, broken);
      float face = smoothstep(0.86, 0.99, wave) * close;
      float tongue = smoothstep(-edge - 0.5, -edge + 0.4, out_ + (bend - 0.5) * 3.0);
      float lip = tongue * smoothstep(-edge + 5.5, -edge + 0.3, out_ + (bend - 0.5) * 3.0) * smoothstep(0.34, 0.56, lace);
      // Encaje de espuma vieja que queda flotando entre ola y ola.
      float vein = 1.0 - smoothstep(0.0, 0.11, abs(texture2D(stains, vec2(vCoast.x * 0.045 + bend, out_ * 0.05 + clock * 0.012)).r - 0.5 + (lace - 0.5) * 0.16));
      float net = vein * vein * smoothstep(0.36, 0.66, texture2D(stains, vec2(vCoast.x * 0.61, out_ * 0.67 + clock * 0.02)).r); // rota en burbujas: seguida parecía una red dibujada
      float foam = clamp(crest + lip + net * (0.06 + 0.34 * smoothstep(0.42, 0.62, lace)) * close * smoothstep(0.75, 0.2, wave), 0.0, 1.0);
      float ripple = texture2D(stains, vec2(vCoast.x * 0.09 + clock * 0.01, out_ * 0.31 + clock * 0.05)).r * 0.6 + texture2D(stains, vec2(vCoast.x * 0.31, out_ * 0.83 + clock * 0.09)).r * 0.4;
      // Metros de agua hasta la arena; el rojo se pierde primero, por eso lo bajo es turquesa y lo hondo, verde azulado.
      float depth = max(0.0, out_ + 2.0) * 0.085 + vRise * 0.5;
      vec2 seen = vec2(vCoast.x, out_) * 0.16 + (vec2(ripple, lace) - 0.5) * 0.22; // el fondo tiembla con el rizo
      float bed = texture2D(stains, seen).r;
      float rays = 1.0 - smoothstep(0.0, 0.2, abs(texture2D(stains, seen * 1.7 + vec2(clock * 0.021, -clock * 0.016)).r - texture2D(stains, seen * 1.3 - vec2(clock * 0.017, clock * 0.02)).r));
      vec3 sand = vec3(0.5, 0.4, 0.26) * (0.62 + bed * 0.6) * (1.0 + rays * rays * 0.6 * smoothstep(0.0, 0.35, depth) * (1.0 - smoothstep(1.2, 3.2, depth)));
      vec3 through = exp(-depth * vec3(1.15, 0.24, 0.3));
      vec3 water = (sand * through + vec3(0.008, 0.1, 0.105) * (1.0 - through)) * (1.0 - face * 0.35) * (0.72 + 0.56 * ripple);
      water += vec3(0.03, 0.2, 0.14) * vRise * smoothstep(0.55, 0.95, wave); // la luz atraviesa la pared de la ola
      diffuseColor.rgb = mix(water * vec3(0.55, 0.8, 0.85), vec3(0.8, 0.82, 0.8), foam); // el sol bajo es naranja: sin esto el turquesa se vuelve arena
      diffuseColor.a = tongue * max(foam * 0.92, 0.96 * smoothstep(-edge, 0.5, out_) * smoothstep(${OFFSHORE.toFixed(1)}, 15.0, out_));`);
  };
  const group = new THREE.Group();
  let along = 0;
  for (let from = 0; from < points.length - 1; from += PIECE) {
    const [position, coast, index]: number[][] = [[], [], []];
    const to = Math.min(points.length - 1, from + PIECE);
    for (let i = from; i <= to; i++) {
      if (i > from) along += points[i].distanceTo(points[i - 1]);
      outs.forEach((out, c) => {
        position.push(points[i].x + normals[i].x * out, 0, -(points[i].y + normals[i].y * out));
        coast.push(along, out);
        if (i === to || c === outs.length - 1) return;
        const a = (i - from) * outs.length + c;
        index.push(a, a + 1, a + outs.length, a + 1, a + outs.length + 1, a + outs.length);
      });
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    geometry.setAttribute("coast", new THREE.Float32BufferAttribute(coast, 2));
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.renderOrder = -2;
    group.add(mesh);
  }
  scene.add(group);
  return (seconds: number) => {
    // El agua sube y baja unos centímetros: sobre la arena inclinada son varios metros de lengua.
    group.position.y = SEA + 0.2 + Math.sin(seconds * 0.75) * 0.15;
    uniforms.clock.value = seconds;
    let inland = 0;
    while (inland < SLOPE && profile(inland) < group.position.y) inland += 0.1;
    uniforms.edge.value = inland;
  };
}

/** Rizo del agua como mapa de normales que se repite sin costura: suma de ondas con frecuencias enteras. */
function rippleMap() {
  const random = randomFrom(9);
  const [SIZE, many] = [256, 34];
  const waves = Array.from({ length: many }, (_, i) => {
    const [angle, turns] = [(random() - 0.5) * 2.3, 2 + (i / many) * 19];
    const [fx, fy] = [Math.round(Math.sin(angle) * turns), Math.round(Math.cos(angle) * turns)];
    return { fx, fy, phase: random() * 6.283, high: 1 / Math.max(1.5, Math.hypot(fx, fy)) ** 0.75 };
  });
  const map = canvasTexture(SIZE, SIZE, (g) => {
    const image = g.createImageData(SIZE, SIZE);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      let [dx, dy] = [0, 0];
      for (const { fx, fy, phase, high } of waves) {
        const slope = Math.cos(((x * fx + y * fy) / SIZE) * 6.28318 + phase) * high;
        const long = Math.hypot(fx, fy) || 1;
        dx += (slope * fx) / long;
        dy += (slope * fy) / long;
      }
      image.data.set([128 + dx * 46, 128 + dy * 46, 255, 255], (y * SIZE + x) * 4);
    }
    g.putImageData(image, 0, 0);
  }, true);
  map.colorSpace = THREE.NoColorSpace;
  return map;
}
/** Pendiente del agua en un sitio; el rizo fino se apaga de lejos para que no centellee. */
const RIPPLES = `
  vec2 slopeAt(highp vec2 p, float away, highp float time) {
    vec2 big = texture2D(ripples, p / 173.0 + time * vec2(0.006, 0.011)).xy - 0.5;
    vec2 mid = texture2D(ripples, mat2(0.8, 0.6, -0.6, 0.8) * p / 47.0 + time * vec2(-0.012, 0.021)).xy - 0.5;
    vec2 low = texture2D(ripples, mat2(0.6, -0.8, 0.8, 0.6) * p / 13.0 + time * vec2(0.03, 0.041)).xy - 0.5;
    vec2 fine = texture2D(ripples, p / 4.1 + time * vec2(-0.07, 0.09)).xy - 0.5;
    return big * 0.34 + mid * 0.42 * exp(-away / 1400.0) + low * 0.42 * exp(-away / 330.0) + fine * 0.3 * exp(-away / 80.0);
  }`;

export function addSea(scene: THREE.Scene, data: TrackData) {
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(50_000, 50_000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0a4a55, roughness: 0.1, metalness: 0 }));
  const shared = { drift: { value: 0 }, ripples: { value: rippleMap() } };
  sea.material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { stains: { value: stainMap() } });
    shader.vertexShader = `varying highp vec3 vSea;\n${shader.vertexShader}`.replace("#include <begin_vertex>", "#include <begin_vertex>\nvSea = position;");
    shader.fragmentShader = `uniform sampler2D stains;\nuniform sampler2D ripples;\nuniform highp float drift;\nvarying highp vec3 vSea;\n${RIPPLES}\n${shader.fragmentShader}`
      .replace("#include <map_fragment>", `#include <map_fragment>
      float away = length(vViewPosition);
      vec2 slope = slopeAt(vSea.xz, away, drift);
      float deep = texture2D(stains, vSea.xz * 0.0011 + drift * 0.0006).r;
      diffuseColor.rgb *= 0.55 + deep * 0.9;
      float gust = texture2D(stains, vSea.xz * vec2(0.006, 0.013) + vec2(0.0, drift * 0.006)).r;
      float caps = smoothstep(0.66, 0.74, texture2D(stains, vSea.xz * vec2(0.021, 0.047) + vec2(drift * 0.004, drift * 0.011)).r) * smoothstep(0.54, 0.64, gust) * exp(-away / 1500.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.86, 0.84), caps * 0.5);`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(0.07, 0.3, 1.0 - exp(-away / 900.0)) + caps * 0.4;")
      .replace("#include <normal_fragment_maps>", "normal = normalize((viewMatrix * vec4(-slope.x, 1.0, -slope.y, 0.0)).xyz);");
  };
  sea.position.y = SEA;
  scene.add(sea);
  const moveShore = addShore(scene, data, shared.ripples);
  return (seconds: number) => {
    shared.drift.value = seconds;
    moveShore(seconds);
  };
}

/** Sombrilla de gajos, dos tumbonas y una toalla. El color va en los gajos pares. */
export function addUmbrellas(scene: THREE.Scene, umbrellas: Item[]) {
  const PANELS = 10;
  const panels = (odd: number) => mergeGeometries(Array.from({ length: PANELS / 2 }, (_, k) => {
    const [from, size] = [((k * 2 + odd) * Math.PI * 2) / PANELS, (Math.PI * 2) / PANELS];
    return mergeGeometries([
      new THREE.ConeGeometry(1.55, 0.55, 1, 2, true, from, size).translate(0, 2.35, 0),
      new THREE.CylinderGeometry(1.55, 1.57, 0.16, 1, 1, true, from, size).translate(0, 2, 0),
    ]);
  }));
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, tilt = 0) => new THREE.BoxGeometry(w, h, d).rotateZ(tilt).translate(x, y, z);
  const lounger = (z: number) => [box(1.25, 0.06, 0.6, 0.25, 0.32, z), box(0.75, 0.06, 0.6, -0.66, 0.52, z, -0.6), ...[-0.3, 0.8].flatMap((x) => [-0.25, 0.25].map((s) => box(0.05, 0.32, 0.05, x, 0.16, z + s)))];
  instances(scene, panels(0), lambert(0xffffff, THREE.DoubleSide), umbrellas, { far: 1500 });
  instances(scene, panels(1), lambert(0xf1ece0, THREE.DoubleSide), umbrellas.map(({ at, turn }) => ({ at, turn })), { far: 1500 });
  const plain = umbrellas.map(({ at, turn }) => ({ at, turn }));
  instances(scene, mergeGeometries([new THREE.CylinderGeometry(0.03, 0.03, 2.6, 6).translate(0, 1.3, 0), ...[-1, 1].flatMap(lounger)]), lambert(0xe4dfd3), plain, { far: 500 });
  instances(scene, box(1.25, 0.02, 0.5, 0.25, 0.36, 1), lambert(0xffffff), umbrellas, { far: 300, shadow: false });
}
