// Fachadas de barrios y bloques: cuatro estilos con vidrio que refleja el cielo, y balcones con volumen que se ven de lejos.
import * as THREE from "three";
import { canvasTexture, randomFrom, weathered } from "./landscape";
import { SUN } from "./sky";

/** Fila del atlas de cada estilo. */
export const STYLE = { torre: 0, balcones: 1, casa: 2, ladrillo: 3 } as const;
/** Se suma a la `u` de la pared: así el dibujo sabe el estilo sin gastar otro atributo. */
export const STYLE_STEP = 1000;
const [ROWS, CELL] = [4, 256];
const WINDOW = { top: 62, bottom: 168 }; // px de la celda; encajan con las rejas y alféizares de `facades.ts`
/** Punto liso de la pared, para piezas sin ventana. */
const PLAIN = [0.03, 0.9] as const;

type Pen = CanvasRenderingContext2D;
/** El vidrio lleva menos opacidad: el dibujo la lee para saber dónde refleja. */
function glass(g: Pen, x: number, y: number, w: number, h: number) {
  const pane = g.createLinearGradient(x, y, x + w * 0.4, y + h);
  pane.addColorStop(0, "#3a4750");
  pane.addColorStop(0.5, "#1b242b");
  pane.addColorStop(1, "#10161b");
  g.fillStyle = pane;
  g.fillRect(x, y, w, h);
}
const mark = (g: Pen, x: number, y: number, w: number, h: number) => {
  g.save();
  g.globalCompositeOperation = "destination-out";
  g.fillStyle = "rgba(0,0,0,.4)";
  g.fillRect(x, y, w, h);
  g.restore();
};
/** Chorreras de lluvia y polvo bajo un borde. */
function rain(g: Pen, random: () => number, x: number, y: number, w: number, many: number) {
  for (let k = 0; k < many; k++) {
    const long = 20 + random() * 70;
    const run = g.createLinearGradient(0, y, 0, y + long);
    run.addColorStop(0, "rgba(48,38,28,.38)");
    run.addColorStop(1, "rgba(48,38,28,0)");
    g.fillStyle = run;
    g.fillRect(x + random() * w, y, 3 + random() * 9, long);
  }
}
function plaster(g: Pen, random: () => number) {
  g.fillStyle = "#f4f1ea";
  g.fillRect(0, 0, CELL, CELL);
  for (let i = 0; i < 220; i++) {
    g.fillStyle = `rgba(66,52,38,${random() * 0.07})`;
    g.fillRect(random() * CELL, random() * CELL, 4 + random() * 22, 3 + random() * 14);
  }
}
function curtain(g: Pen, n: number, x: number, y: number, w: number, h: number) {
  g.fillStyle = ["#a89672", "#8d9a9e", "#b0a89a", "#7c6a5c"][n % 4];
  if (n % 4 === 0) g.fillRect(x, y, w * 0.34, h);
  if (n % 4 === 1) { g.fillRect(x, y, w * 0.2, h); g.fillRect(x + w * 0.76, y, w * 0.24, h); }
  if (n % 4 === 2) for (let k = 0; k < h * 0.55; k += 6) g.fillRect(x, y + k, w, 4); // persiana a medias
}
function conditioner(g: Pen, x: number, y: number) {
  g.fillStyle = "rgba(20,15,10,.35)"; g.fillRect(x + 4, y + 5, 46, 34);
  g.fillStyle = "#c9c7be"; g.fillRect(x, y, 46, 34);
  g.fillStyle = "#4b4e50"; g.beginPath(); g.arc(x + 17, y + 17, 12, 0, 7); g.fill();
}
/** Ventana con hondura: sombra del dintel y del costado, marco y vidrio. */
function opening(g: Pen, n: number, x: number, w: number, panes: number, frame: string) {
  const { top, bottom } = WINDOW;
  const h = bottom - top;
  glass(g, x, top, w, h);
  curtain(g, n, x, top, w, h);
  mark(g, x, top, w, h);
  g.fillStyle = "rgba(0,0,0,.55)"; g.fillRect(x, top, w, 12); g.fillRect(x, top, 7, h);
  g.fillStyle = frame;
  for (let k = 0; k <= panes; k++) g.fillRect(x + (w * k) / panes - 2, top, 4, h);
  g.fillRect(x, bottom - 4, w, 4);
  g.fillStyle = "#cfc9bc"; g.fillRect(x - 8, bottom, w + 16, 8);
  g.fillStyle = "rgba(0,0,0,.4)"; g.fillRect(x - 8, bottom + 8, w + 16, 5);
}

const DRAW: ((g: Pen, random: () => number, n: number) => void)[] = [
  // Torre: ventanal corrido con antepecho de otro tono y losa a la vista.
  (g, random, n) => {
    plaster(g, random);
    g.fillStyle = "rgba(70,62,54,.3)"; g.fillRect(24, WINDOW.bottom, 208, 74);
    opening(g, n, 26, 204, 3, "#b9bcbc");
    rain(g, random, 26, WINDOW.bottom + 12, 200, 7);
    if (n === 1) conditioner(g, 150, 188);
    g.fillStyle = "#b5afa3"; g.fillRect(0, 0, CELL, 14);
    g.fillStyle = "rgba(0,0,0,.42)"; g.fillRect(0, 14, CELL, 9);
  },
  // Balcón hondo: el hueco queda en sombra detrás del antepecho.
  (g, random, n) => {
    plaster(g, random);
    const dark = g.createLinearGradient(0, 26, 0, 200);
    dark.addColorStop(0, "#15110e");
    dark.addColorStop(1, "#5d5146");
    g.fillStyle = dark; g.fillRect(12, 26, 232, 180);
    glass(g, 40, 52, 176, 154);
    curtain(g, n, 40, 52, 176, 154);
    mark(g, 40, 52, 176, 154);
    g.fillStyle = "#8f9291"; for (const x of [40, 98, 156, 213]) g.fillRect(x, 52, 4, 154);
    if (n === 2) for (let k = 0; k < 6; k++) { g.fillStyle = ["#a8483a", "#d9d3c4", "#40617f", "#c39a45"][Math.floor(random() * 4)]; g.fillRect(34 + k * 30, 118, 22, 40 + random() * 22); }
    if (n === 3) for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${40 + random() * 40},${70 + random() * 50},30,.9)`; g.fillRect(24 + random() * 60, 130 + random() * 60, 9, 7); }
    g.fillStyle = "#b5afa3"; g.fillRect(0, 0, CELL, 22);
    rain(g, random, 0, 210, CELL, 8);
  },
  // Casa frisada: ventana con reja, a veces aire acondicionado o ropa.
  (g, random, n) => {
    plaster(g, random);
    if (n === 3) for (let k = 0; k < 16; k++) { g.fillStyle = `rgba(150,88,60,${0.35 + random() * 0.4})`; g.fillRect(random() * 90, 180 + random() * 70, 12 + random() * 26, 9); } // friso caído
    opening(g, n, 66, 124, 2, "#6e6a62");
    g.fillStyle = "#dcd8cd";
    for (let k = 8; k < 124; k += 14) g.fillRect(66 + k, WINDOW.top - 4, 3, 112);
    for (const y of [WINDOW.top + 30, WINDOW.top + 72]) g.fillRect(60, y, 136, 3);
    if (n === 1) conditioner(g, 200, 150);
    if (n === 2) for (let k = 0; k < 5; k++) { g.fillStyle = ["#9c4438", "#dcd6c8", "#3c6184"][k % 3]; g.fillRect(64 + k * 25, 186, 19, 30 + random() * 16); }
    rain(g, random, 60, WINDOW.bottom + 12, 130, 6);
    g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(0, 0, CELL, 7);
  },
  // Bloque de arcilla sin frisar, con columnas y vigas de concreto.
  (g, random, n) => {
    g.fillStyle = "#8b7566"; g.fillRect(0, 0, CELL, CELL);
    for (let r = 0; r < 15; r++) for (let c = -1; c < 11; c++) {
      const [v, x] = [0.8 + random() * 0.35, c * 25.6 + (r % 2) * 12.8];
      g.fillStyle = `rgb(${168 * v},${118 * v},${92 * v})`;
      g.fillRect(x + 1, r * 17.1 + 1, 23.6, 15);
      g.fillStyle = "rgba(40,20,12,.2)"; for (const line of [5, 10]) g.fillRect(x + 1, r * 17.1 + line, 23.6, 1);
    }
    if (n !== 2) opening(g, n, 78, 100, 2, "#4c4a46");
    g.fillStyle = "#a39d92"; g.fillRect(0, 0, 22, CELL); g.fillRect(0, 0, CELL, 24);
    g.fillStyle = "rgba(0,0,0,.4)"; g.fillRect(22, 24, 5, CELL); g.fillRect(22, 24, CELL, 6);
    rain(g, random, 0, 24, CELL, 9);
  },
];

function atlas() {
  const texture = canvasTexture(CELL * 2 * ROWS, CELL * 2 * ROWS, (g) => {
    g.scale(2, 2);
    const random = randomFrom(19);
    DRAW.forEach((draw, style) => {
      for (let n = 0; n < ROWS; n++) {
        g.save();
        g.translate(n * CELL, (ROWS - 1 - style) * CELL);
        g.beginPath(); g.rect(0, 0, CELL, CELL); g.clip();
        draw(g, random, n);
        g.restore();
      }
    });
  });
  return texture;
}

/** Pared de barrio o bloque: elige la ventana de cada hueco, refleja en el vidrio y oscurece el pie. */
export function houseMaterial() {
  const material = weathered(new THREE.MeshLambertMaterial({ map: atlas(), vertexColors: true }), 0.5);
  const worn = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    worn(shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <map_fragment>", `
        highp vec2 bay = vMapUv;
        float style = floor((bay.x + 0.01) / ${STYLE_STEP.toFixed(1)});
        bay.x -= style * ${STYLE_STEP.toFixed(1)};
        vec2 cell = floor(bay);
        float luck = fract(sin(dot(cell + vColor.rg * 37.0, vec2(12.9898, 78.233))) * 43758.5453);
        vec4 wall = textureGrad(map, (vec2(floor(luck * ${ROWS}.0), style) + clamp(fract(bay), 0.006, 0.994)) / ${ROWS}.0, dFdx(vMapUv) / ${ROWS}.0, dFdy(vMapUv) / ${ROWS}.0);
        if (cell.y < 0.0) wall = vec4(0.5, 0.47, 0.43, 1.0); // base de concreto
        float pane = 1.0 - smoothstep(0.65, 0.95, wall.a);
        diffuseColor.rgb *= wall.rgb * mix(0.6, 1.0, smoothstep(-0.1, 0.9, bay.y));`)
      .replace("#include <color_fragment>", "diffuseColor.rgb *= mix(vColor.rgb, vec3(1.0), pane);")
      .replace("#include <opaque_fragment>", `
        vec3 gaze = normalize(vPlace - cameraPosition);
        vec3 out_ = normalize(cross(dFdx(vPlace), dFdy(vPlace)));
        vec3 bounce = reflect(gaze, out_);
        vec3 mirrored = mix(vec3(0.9, 0.6, 0.42), vec3(0.16, 0.27, 0.46), smoothstep(0.0, 0.55, bounce.y)) * smoothstep(-0.25, 0.05, bounce.y);
        mirrored += vec3(1.0, 0.7, 0.4) * pow(max(dot(bounce, vec3(${SUN.toArray().map((v) => v.toFixed(4)).join(", ")})), 0.0), 90.0) * 9.0;
        outgoingLight = mix(outgoingLight, mirrored, pane * (0.22 + 0.7 * pow(1.0 - abs(dot(gaze, out_)), 3.0)));
        outgoingLight += pane * step(0.9, fract(luck * 7.31)) * vec3(0.95, 0.5, 0.2) * wall.g * 2.4; // alguna luz ya encendida
        #include <opaque_fragment>`);
  };
  return material;
}

type Mesh = { position: number[]; normal: number[]; uv: number[]; colour: number[] };
/** Caja pegada a la pared de `a` a `b`: de `from` a `to` a lo largo, de `low` a `high`, y sale `out` metros. */
export function ledge(mesh: Mesh, a: THREE.Vector2, b: THREE.Vector2, [from, to]: [number, number], [low, high]: [number, number], out: number, colour: THREE.Color) {
  const length = a.distanceTo(b) || 1;
  const [nx, nz] = [(b.y - a.y) / length, (b.x - a.x) / length];
  const [ax, az] = [(b.x - a.x) / length, -(b.y - a.y) / length];
  type Corner = [along: number, away: number, up: number];
  const side = (normal: [number, number, number], shade: number, corners: [Corner, Corner, Corner, Corner]) => {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const [along, away, up] = corners[k];
      mesh.position.push(a.x + (b.x - a.x) * along + nx * away, up, -(a.y + (b.y - a.y) * along) + nz * away);
      mesh.normal.push(...normal);
      mesh.uv.push(STYLE.torre * STYLE_STEP + PLAIN[0], 1 + PLAIN[1]);
      mesh.colour.push(colour.r * shade, colour.g * shade, colour.b * shade);
    }
  };
  side([nx, 0, nz], 1, [[from, out, low], [to, out, low], [to, out, high], [from, out, high]]);
  side([0, 1, 0], 0.8, [[from, out, high], [to, out, high], [to, 0, high], [from, 0, high]]);
  side([0, -1, 0], 0.55, [[from, 0, low], [to, 0, low], [to, out, low], [from, out, low]]);
  side([-ax, 0, -az], 0.95, [[from, 0, low], [from, out, low], [from, out, high], [from, 0, high]]);
  side([ax, 0, az], 0.95, [[to, out, low], [to, 0, low], [to, 0, high], [to, out, high]]);
}
