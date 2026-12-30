// Construye la pista Caracas - La Guaira con datos abiertos.
// Trazado, casas, salidas y sectores: OpenStreetMap (ODbL). Relieve: Terrain Tiles de AWS.
// Imagen del terreno: Sentinel-2 cloudless 2016 de EOX (CC BY 4.0).
// Uso: node scripts/super-f1/track.mjs   ->  public/sites/super-f1/pista.json
// Las descargas quedan en .local-data/super-f1, así que repetirlo no necesita internet.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const CACHE = ".local-data/super-f1";
const OUT = "public/sites/super-f1/pista.json";
const STEP = 10; // metros entre puntos de la pista
const CELL = 30; // metros entre puntos del terreno
const MARGIN = 900;
const ZOOM = 13;
const PHOTO_ZOOM = 14;
const PHOTO_METRES = 8; // metros por píxel de la imagen del terreno
const TRIM = 5; // puntos que el suavizado deforma en cada extremo
const TILE = 256;
const HOSTS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];
const QUERY = `[out:json][timeout:50];
way["highway"~"^(motorway|trunk|motorway_link|trunk_link)$"](10.49,-67.03,10.62,-66.91);
out tags geom;`;

await mkdir(CACHE, { recursive: true });

async function roads() {
  const file = `${CACHE}/osm.json`;
  if (existsSync(file)) return JSON.parse(await readFile(file, "utf8")).elements;
  for (const host of HOSTS) {
    try {
      const response = await fetch(host, {
        method: "POST", body: new URLSearchParams({ data: QUERY }), headers: { "User-Agent": "local-study" }, signal: AbortSignal.timeout(60_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      const { elements } = JSON.parse(text);
      await writeFile(file, text);
      return elements;
    } catch (error) {
      console.log(`${host}: ${error.message}`);
    }
  }
  throw new Error("No se pudo bajar el trazado. Repite más tarde.");
}

// --- Coordenadas: metros al este (x) y al norte (y) de un origen local ---
const ORIGIN = { lat: 10.555, lon: -66.975 };
const M_LAT = 110_600;
const M_LON = 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
const toXY = ({ lat, lon }) => [(lon - ORIGIN.lon) * M_LON, (lat - ORIGIN.lat) * M_LAT];
const toLatLon = ([x, y]) => ({ lat: ORIGIN.lat + y / M_LAT, lon: ORIGIN.lon + x / M_LON });
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// --- Relieve ---
const tiles = new Map();
async function tile(tx, ty) {
  const key = `${tx}-${ty}`;
  if (!tiles.has(key)) {
    tiles.set(key, (async () => {
      const file = `${CACHE}/relieve-${ZOOM}-${key}.png`;
      if (!existsSync(file)) {
        const response = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${ZOOM}/${tx}/${ty}.png`, { signal: AbortSignal.timeout(60_000) });
        if (!response.ok) throw new Error(`Relieve ${key}: HTTP ${response.status}`);
        await writeFile(file, Buffer.from(await response.arrayBuffer()));
      }
      return sharp(file).removeAlpha().raw().toBuffer();
    })());
  }
  return tiles.get(key);
}
async function pixel(px, py) {
  const data = await tile(Math.floor(px / TILE), Math.floor(py / TILE));
  const i = ((py % TILE) * TILE + (px % TILE)) * 3;
  return data[i] * 256 + data[i + 1] + data[i + 2] / 256 - 32_768;
}
async function ground(point) {
  const { lat, lon } = toLatLon(point);
  const size = TILE * 2 ** ZOOM;
  const phi = (lat * Math.PI) / 180;
  const px = ((lon + 180) / 360) * size - 0.5;
  const py = ((1 - Math.asinh(Math.tan(phi)) / Math.PI) / 2) * size - 0.5;
  const [x, y] = [Math.floor(px), Math.floor(py)];
  const [fx, fy] = [px - x, py - y];
  const [a, b, c, d] = await Promise.all([pixel(x, y), pixel(x + 1, y), pixel(x, y + 1), pixel(x + 1, y + 1)]);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

// --- Trazado ---
const keyOf = (p) => `${p.lat},${p.lon}`;
function graphOf(list, penalty = () => 1) {
  const nodes = new Map();
  const edges = new Map();
  const link = (from, to, way) => {
    const kind = way.tags.tunnel ? "tunel" : way.tags.bridge ? "puente" : "via";
    const length = dist(nodes.get(from), nodes.get(to));
    edges.set(from, [...(edges.get(from) ?? []), { to, length, cost: length * penalty(way), kind, name: way.tags.name, lanes: Number(way.tags.lanes) || 2 }]);
  };
  for (const way of list) {
    way.geometry.forEach((p) => nodes.set(keyOf(p), toXY(p)));
    const twoWay = way.tags.oneway !== "yes" && way.tags.highway !== "trunk" && way.tags.highway !== "motorway";
    for (let i = 1; i < way.geometry.length; i++) {
      const [from, to] = [keyOf(way.geometry[i - 1]), keyOf(way.geometry[i])];
      link(from, to, way);
      if (twoWay) link(to, from, way);
    }
  }
  return { nodes, edges };
}
const highway = graphOf((await roads()).filter((w) => /^Autopista Caracas - La Guaira$|^Túnel Boquerón/.test(w.tags.name ?? "") && !w.tags.highway.endsWith("_link")));

/** Camino más corto respetando el sentido de circulación. */
function route({ edges }, start) {
  const cost = new Map([[start, 0]]);
  const back = new Map();
  const open = new Set([start]);
  while (open.size) {
    const here = [...open].reduce((a, b) => (cost.get(a) <= cost.get(b) ? a : b));
    open.delete(here);
    for (const edge of edges.get(here) ?? []) {
      const next = cost.get(here) + edge.cost;
      if (next >= (cost.get(edge.to) ?? Infinity)) continue;
      cost.set(edge.to, next);
      back.set(edge.to, { from: here, ...edge });
      open.add(edge.to);
    }
  }
  return { cost, back };
}
function pathTo(back, end) {
  const path = [];
  for (let at = end; back.has(at); at = back.get(at).from) path.unshift(back.get(at));
  return path;
}
const nearest = ({ nodes }, point) => [...nodes].reduce((a, b) => (dist(a[1], point) <= dist(b[1], point) ? a : b))[0];
function longest(graph, starts) {
  let best = { length: 0 };
  for (const start of starts) {
    const { cost, back } = route(graph, start);
    for (const [end, length] of cost) if (length > best.length) best = { length, end, back };
  }
  return pathTo(best.back, best.end);
}
const incoming = new Set([...highway.edges.values()].flat().map((e) => e.to));
const sources = [...highway.edges.keys()].filter((k) => !incoming.has(k));
// Salida y meta en Caracas: justo al norte del túnel La Planicie, para que la pista tenga los dos Boquerón.
const down = longest(highway, [nearest(highway, toXY({ lat: 10.5074, lon: -66.9385 }))]);
const up = longest(highway, sources.filter((k) => highway.nodes.get(k)[1] > toXY({ lat: 10.585, lon: 0 })[1]));

// Paseo por la costa: del final de la autopista a la Casa Guipuzcoana y vuelta, por calles reales y en su sentido.
const elementsOf = async (name) => (existsSync(`${CACHE}/${name}`) ? JSON.parse(await readFile(`${CACHE}/${name}`, "utf8")).elements : []);
const COST = { trunk: 1, primary: 1, secondary: 1.3, tertiary: 1.5, unclassified: 3, residential: 4 };
const town = graphOf((await elementsOf("guaira-calles.json")).filter((w) => !w.tags.tunnel), (w) => COST[w.tags.highway.replace("_link", "")] ?? 4);
const oldTown = nearest(town, toXY({ lat: 10.5996, lon: -66.9344 }));
const out = pathTo(route(town, down.at(-1).to).back, oldTown);
const home = pathTo(route(town, oldTown).back, up[0].from);
assert.ok(out.length && home.length, "No hay camino por la costa");

// Misión: del final de la bajada a la Terminal Internacional de Maiquetía y de ahí a la subida, sin contramano.
const airportWays = await elementsOf("aeropuerto-calles.json");
const streets = new Map([...await elementsOf("guaira-calles.json"), ...airportWays].filter((w) => w.tags?.highway && w.geometry && !w.tags.tunnel && !/^(private|no)$/.test(w.tags.access ?? "") && !/^(parking_aisle|driveway)$/.test(w.tags.service ?? "")).map((w) => [w.id, w]));
const access = graphOf([...streets.values()], (w) => COST[w.tags.highway.replace("_link", "")] ?? 4);
const terminal = airportWays.find((e) => e.tags?.name === "Terminal Internacional" && e.tags.aeroway === "terminal");
const door = toXY({ lat: (terminal.bounds.minlat + terminal.bounds.maxlat) / 2, lon: (terminal.bounds.minlon + terminal.bounds.maxlon) / 2 });
const arrive = route(access, down.at(-1).to);
let pickup;
for (const stop of [...arrive.back.keys()].sort((a, b) => dist(access.nodes.get(a), door) - dist(access.nodes.get(b), door)).slice(0, 60)) {
  const back = pathTo(route(access, stop).back, up[0].from);
  if (back.length) { pickup = { stop, path: [...pathTo(arrive.back, stop), ...back] }; break; }
}
assert.ok(pickup, "No hay camino a la terminal");
console.log(`parada a ${dist(access.nodes.get(pickup.stop), door).toFixed(0)} m del centro de la Terminal Internacional`);

const smooth = (values, radius) => values.map((_, i) => {
  let sum = 0;
  let count = 0;
  for (let j = Math.max(0, i - radius); j <= Math.min(values.length - 1, i + radius); j++) { sum += values[j]; count++; }
  return sum / count;
});

async function build(path, { nodes }) {
  const line = [{ point: nodes.get(path[0].from) }, ...path.map((e) => ({ point: nodes.get(e.to), kind: e.kind, name: e.name, lanes: e.lanes }))];
  const samples = [];
  let carry = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1].point, line[i].point];
    const length = dist(a, b);
    for (; carry < length; carry += STEP) {
      const t = carry / length;
      samples.push({ point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], kind: line[i].kind, name: line[i].name, lanes: line[i].lanes });
    }
    carry -= length;
  }
  // OSM dibuja curvas con tramos rectos: promediar unos metros las redondea.
  const x = smooth(smooth(samples.map((s) => s.point[0]), 2), 2);
  const y = smooth(smooth(samples.map((s) => s.point[1]), 2), 2);
  const raw = await Promise.all(samples.map((_, i) => ground([x[i], y[i]])));
  // En túneles y puentes el relieve no es la calzada: se une la altura de sus extremos.
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].kind === "via") continue;
    let end = i;
    while (end + 1 < samples.length && samples[end + 1].kind === samples[i].kind) end++;
    const [z0, z1] = [raw[Math.max(0, i - 3)], raw[Math.min(raw.length - 1, end + 3)]];
    for (let j = i; j <= end; j++) raw[j] = z0 + ((z1 - z0) * (j - i + 1)) / (end - i + 2);
    i = end;
  }
  const z = smooth(smooth(raw, 15), 15);
  const cut = (values) => values.slice(TRIM, -TRIM);
  return { x: cut(x), y: cut(y), z: cut(z), kind: cut(samples.map((s) => s.kind)), name: cut(samples.map((s) => s.name)), lanes: cut(samples.map((s) => s.lanes)) };
}

const turn = (t, i, reach = 3) => {
  if (i < reach || i >= t.x.length - reach) return 0; // sin puntos a ambos lados no se puede medir
  const [a, b, c] = [Math.max(0, i - reach), i, Math.min(t.x.length - 1, i + reach)];
  const before = Math.atan2(t.y[b] - t.y[a], t.x[b] - t.x[a]);
  const after = Math.atan2(t.y[c] - t.y[b], t.x[c] - t.x[b]);
  const angle = Math.atan2(Math.sin(after - before), Math.cos(after - before));
  return angle / (((c - a) * STEP) / 2 || 1); // 1/radio, positivo = izquierda
};

function describe(t) {
  const curvature = smooth(t.x.map((_, i) => turn(t, i)), 1);
  const curves = [];
  for (let i = 0; i < curvature.length; i++) {
    if (Math.abs(curvature[i]) < 1 / 400) continue;
    let end = i;
    while (end + 1 < curvature.length && Math.sign(curvature[end + 1]) === Math.sign(curvature[i]) && Math.abs(curvature[end + 1]) >= 1 / 400) end++;
    const part = curvature.slice(i, end + 1);
    const degrees = Math.abs(part.reduce((sum, k) => sum + k * STEP, 0) * 180) / Math.PI;
    if (degrees >= 15) curves.push({ desde: i, hasta: end, lado: curvature[i] > 0 ? "izquierda" : "derecha", radio: Math.round(1 / Math.max(...part.map(Math.abs))), grados: Math.round(degrees) });
    i = end;
  }
  const spans = (kind) => t.kind.flatMap((k, i) => {
    if (k !== kind || t.kind[i - 1] === kind) return [];
    let end = i;
    while (t.kind[end + 1] === kind) end++;
    return [{ desde: i, hasta: end, nombre: t.name[i] ?? "" }];
  });
  return { curvature, curvas: curves, tuneles: spans("tunel"), puentes: spans("puente") };
}

const round = (values, digits) => values.map((v) => Number(v.toFixed(digits)));
const tracks = {};
for (const [id, nombre, path, graph] of [
  ["bajada", "Autopista, bajada a La Guaira", down, highway],
  ["costa", "Costa hacia el casco antiguo", out, town],
  ["regreso", "Regreso por la costa", home, town],
  ["subida", "Autopista, subida a Caracas", up, highway],
  ["aeropuerto", "Aeropuerto Internacional de Maiquetía", pickup.path, access],
]) {
  const t = await build(path, graph);
  const { curvature, ...info } = describe(t);
  tracks[id] = { id, nombre, ciudad: graph !== highway, x: round(t.x, 1), y: round(t.y, 1), z: round(t.z, 1), curvatura: round(curvature, 5), carriles: t.lanes, ...info };
}

// --- Detalles reales junto a la pista ---
const details = await elementsOf("detalles.json");
const centre = (points) => points.reduce((sum, p) => [sum[0] + p[0] / points.length, sum[1] + p[1] / points.length], [0, 0]);
const pointsOf = (e) => (e.geometry ?? e.members?.flatMap((m) => m.geometry ?? []) ?? [e]).filter((p) => p?.lat).map(toXY);
function closest(t, point) {
  let best = { d: Infinity, i: 0 };
  for (let i = 0; i < t.x.length; i++) {
    const d = Math.hypot(t.x[i] - point[0], t.y[i] - point[1]);
    if (d < best.d) best = { d, i };
  }
  return best;
}
tracks.aeropuerto.parada = closest(tracks.aeropuerto, access.nodes.get(pickup.stop)).i;
const nearTrack = (point) => Math.min(...Object.values(tracks).map((t) => closest(t, point).d));

for (const t of Object.values(tracks)) {
  const named = (filter, limit) => details.filter(filter).map((e) => ({ e, ...closest(t, centre(pointsOf(e))) })).filter((f) => f.d < limit);
  for (const f of named((e) => /^Viaducto/.test(e.tags?.name ?? "") && e.tags.man_made === "bridge", 80)) {
    const bridge = t.puentes.find((b) => f.i >= b.desde - 8 && f.i <= b.hasta + 8);
    if (bridge) bridge.nombre = f.e.tags.name;
  }
  // Un puente sin nombre propio trae el de la autopista: no aporta nada.
  t.puentes = t.puentes.map((b) => ({ ...b, nombre: /^(Viaducto|Elevado)/.test(b.nombre) ? b.nombre : "Puente" }));
  t.salidas = named((e) => e.tags?.highway === "motorway_junction" && e.tags.name, 15)
    .map((f) => ({ en: f.i, nombre: f.e.tags.name, numero: f.e.tags.ref ?? "" })).sort((a, b) => a.en - b.en);
  t.sectores = named((e) => ["suburb", "quarter", "neighbourhood", "hamlet", "locality"].includes(e.tags?.place) && e.tags.name && !/^(Distribuidor|Terraza)/.test(e.tags.name), 350)
    .map((f) => ({ en: f.i, nombre: f.e.tags.name })).sort((a, b) => a.en - b.en);
}

const places = await elementsOf("lugares.json");
const coast = await elementsOf("guaira-costa.json");
const history = await elementsOf("guaira-historia.json");
const shops = [...await elementsOf("comercios.json"), ...details.filter((e) => e.tags?.amenity === "fuel")];
const COASTAL = toXY({ lat: 10.594, lon: 0 })[1]; // el litoral se incluye entero, aunque la pista no pase
const flat = (points) => points.flatMap((p) => p.map((v) => Number(v.toFixed(1))));
const closed = (e) => e.type === "way" && e.geometry?.length > 3 && keyOf(e.geometry[0]) === keyOf(e.geometry.at(-1));

// Casas con su planta real. Tipo: 0 corriente, 1 casco antiguo, 2 iglesia, 3 aeropuerto.
const [NORMAL, OLD, CHURCH, AIRPORT] = [0, 1, 2, 3];
const OLD_TOWN = [...toXY({ lat: 10.5955, lon: -66.9385 }), ...toXY({ lat: 10.603, lon: -66.9285 })];
const isOld = ([x, y]) => x > OLD_TOWN[0] && x < OLD_TOWN[2] && y > OLD_TOWN[1] && y < OLD_TOWN[3];
const houses = new Map();
const addHouse = (e, type) => {
  const points = pointsOf(e).slice(0, -1);
  if (points.length < 3) return;
  const c = centre(points);
  const near = nearTrack(c);
  if (near > 2500 && c[1] < COASTAL) return;
  const guipuzcoana = e.tags.name === "Casa Guipuzcoana"; // queda pegada a la avenida; 3 plantas según las fotos
  const gap = Math.min(near, ...points.map(nearTrack));
  if (guipuzcoana) console.log(`Casa Guipuzcoana a ${gap.toFixed(1)} m del eje`);
  if (gap < 9 && !guipuzcoana && type !== AIRPORT) return; // pisaría la calzada
  houses.set(e.id, { c, tipo: type ?? (isOld(c) ? OLD : NORMAL), pisos: Number(e.tags["building:levels"]) || (guipuzcoana ? 3 : 0), planta: flat(points) });
};
for (const e of places) if (closed(e) && /^(terminal|hangar)$/.test(e.tags.aeroway ?? "")) addHouse(e, AIRPORT);
// Las terminales de pasajeros son relaciones: su contorno está en los miembros exteriores.
for (const e of await elementsOf("terminales.json")) {
  for (const m of e.members.filter((w) => w.role === "outer" && w.geometry)) addHouse({ ...m, id: `${e.id}-${m.ref}`, type: "way", tags: e.tags }, AIRPORT);
}
for (const file of (await readdir(CACHE)).filter((f) => /^casas-\d+\.json$/.test(f))) {
  for (const e of await elementsOf(file)) if (closed(e) && !houses.has(e.id)) addHouse(e);
}
const worship = [...places, ...history].filter((e) => e.tags?.amenity === "place_of_worship" || /^(Iglesia|Catedral)/.test(e.tags?.name ?? ""));
for (const e of worship) {
  const c = centre(pointsOf(e));
  const own = houses.get(e.id) ?? [...houses.values()].map((h) => ({ h, d: dist(h.c, c) })).filter((n) => n.d < 18).sort((a, b) => a.d - b.d)[0]?.h;
  if (own) own.tipo = CHURCH;
  else if (closed(e)) addHouse(e, CHURCH);
}

const kindOf = ({ tags: t }) => {
  if (t.natural === "beach") return "playa";
  if (t.amenity === "pharmacy") return "farmacia";
  if (t.amenity === "fuel") return "gasolinera";
  if (t.shop === "bakery") return "panaderia";
  if (/^(hotel|motel|guest_house|hostel)$/.test(t.tourism ?? "")) return "hotel";
  if (t.amenity === "place_of_worship" || /^(Iglesia|Catedral)/.test(t.name)) return "iglesia";
  if (t.place === "square" || /^plaza/i.test(t.name)) return "plaza";
  if (t.leisure === "park") return "parque";
  if (t.aeroway === "aerodrome") return "aeropuerto";
  if (/^(Casa|Fortín)/.test(t.name)) return "historico";
  return null;
};
const NAMELESS = { farmacia: "Farmacia", panaderia: "Panadería", hotel: "Hotel", gasolinera: "Gasolinera" };
const spots = new Map();
for (const e of [...places, ...history, ...shops]) {
  const tipo = kindOf({ tags: { name: "", ...e.tags } });
  const nombre = e.tags?.name ?? NAMELESS[tipo];
  if (!tipo || !nombre) continue;
  const [x, y] = centre(pointsOf(e)).map(Math.round);
  if (y > COASTAL || nearTrack([x, y]) < 700) spots.set(`${tipo}${nombre}${Math.round(x / 60)}`, { x, y, nombre, tipo });
}
const areasOf = (test) => places.filter((e) => closed(e) && test(e.tags)).map((e) => ({ e, c: centre(pointsOf(e)) }));
const surfaces = [
  ...areasOf((t) => t.natural === "beach").map(({ e }) => ({ tipo: "playa", borde: flat(pointsOf(e).slice(0, -1)) })),
  ...areasOf((t) => t.aeroway === "apron").map(({ e }) => ({ tipo: "rampa", borde: flat(pointsOf(e).slice(0, -1)) })),
  ...areasOf((t) => ["plaza", "parque"].includes(kindOf({ tags: { name: "", ...t } }))).filter(({ c }) => nearTrack(c) < 900)
    .map(({ e }) => ({ tipo: kindOf(e), borde: flat(pointsOf(e).slice(0, -1)) })),
];
const airstrips = places.filter((e) => e.type === "way" && !closed(e) && /^(runway|taxiway)$/.test(e.tags.aeroway ?? ""))
  .map((e) => ({ pista: e.tags.aeroway === "runway", ancho: Number.parseFloat(e.tags.width) || (e.tags.aeroway === "runway" ? 45 : 20), puntos: pointsOf(e).map((p) => p.map(Math.round)) }));
const stands = places.filter((e) => e.tags.aeroway === "parking_position").map((e) => {
  const points = pointsOf(e);
  const [a, b] = [points.at(-2) ?? points[0], points.at(-1)];
  return [Math.round(b[0]), Math.round(b[1]), Number(Math.atan2(b[1] - a[1], b[0] - a[0]).toFixed(2))];
});

/** Línea de costa de este a oeste: OSM deja la tierra a la izquierda. */
const shoreWays = coast.filter((e) => e.tags.natural === "coastline").map((e) => [...e.geometry]);
const shore = shoreWays.splice(shoreWays.findIndex((w) => !shoreWays.some((o) => keyOf(o.at(-1)) === keyOf(w[0]))), 1)[0];
for (let next; (next = shoreWays.findIndex((w) => keyOf(w[0]) === keyOf(shore.at(-1)))) >= 0; ) shore.push(...shoreWays.splice(next, 1)[0].slice(1));
assert.equal(shoreWays.length, 0, "La costa tiene huecos");
const shoreline = shore.map(toXY);
const seaRing = [[shoreline[0][0] + 9000, shoreline[0][1]], ...shoreline, [shoreline.at(-1)[0] - 9000, shoreline.at(-1)[1]], [shoreline.at(-1)[0] - 9000, 20_000], [shoreline[0][0] + 9000, 20_000]];
const within = (ring, [x, y]) => ring.reduce((inside, [ax, ay], i) => {
  const [bx, by] = ring[(i + 1) % ring.length];
  return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !inside : inside;
}, false);
const southShore = Math.min(...shoreline.map((p) => p[1]));

const towers = details.filter((e) => e.tags?.power === "tower").map((e) => toXY(e).map(Math.round)).filter((p) => nearTrack(p) < 900);
const wires = details.filter((e) => e.tags?.power === "line").map((e) => pointsOf(e).map((p) => p.map(Math.round))).filter((l) => l.some((p) => nearTrack(p) < 900));
const sideRoads = [...details.filter((e) => /_link$|^(primary|secondary|tertiary)$/.test(e.tags?.highway ?? "")), ...(await elementsOf("guaira-calles.json")).filter((e) => e.tags.highway !== "trunk")].filter((e) => !e.tags.tunnel && !e.tags.bridge)
  .map((e) => ({ ancho: /_link$|^(residential|unclassified)$/.test(e.tags.highway) ? 6 : 8, puntos: pointsOf(e).map((p) => p.map(Math.round)) }))
  .filter((r) => r.puntos.some((p) => nearTrack(p) < 700));

// --- Terreno: malla regular, ajustada a la calzada para que no la tape ---
const all = Object.values(tracks).flatMap((t) => t.x.map((x, i) => {
  const inside = (spans) => spans.some((s) => i >= s.desde && i <= s.hasta);
  return { x, y: t.y[i], z: t.z[i], kind: inside(t.tuneles) ? "tunel" : inside(t.puentes) ? "puente" : "via" };
}));
const visible = all.filter((p) => p.kind !== "tunel");
const airport = toXY({ lat: 10.59, lon: -67.03 }); // que quepan sus pistas
const box = [Math.min(airport[0], ...all.map((p) => p.x)) - MARGIN, Math.min(...all.map((p) => p.y)) - MARGIN, Math.max(...all.map((p) => p.x)) + MARGIN, Math.max(toXY({ lat: 10.612, lon: 0 })[1], ...all.map((p) => p.y)) + MARGIN];
const cols = Math.ceil((box[2] - box[0]) / CELL) + 1;
const rows = Math.ceil((box[3] - box[1]) / CELL) + 1;
const heights = [];
for (let r = 0; r < rows; r++) {
  heights.push(...await Promise.all(Array.from({ length: cols }, (_, c) => ground([box[0] + c * CELL, box[1] + r * CELL]))));
}
// El relieve de 13 m trae ondas que un aeropuerto no tiene: se alisa alrededor de las pistas.
const stripPoints = airstrips.flatMap(({ puntos }) => puntos.slice(1).flatMap(([bx, by], i) => {
  const [ax, ay] = puntos[i];
  const parts = Math.ceil(Math.hypot(bx - ax, by - ay) / 40) || 1;
  return Array.from({ length: parts + 1 }, (_, k) => [ax + ((bx - ax) * k) / parts, ay + ((by - ay) * k) / parts]);
}));
const paved = new Float32Array(cols * rows);
for (const [x, y] of stripPoints) {
  const [c0, r0] = [Math.round((x - box[0]) / CELL), Math.round((y - box[1]) / CELL)];
  for (let r = Math.max(0, r0 - 6); r <= Math.min(rows - 1, r0 + 6); r++) for (let c = Math.max(0, c0 - 6); c <= Math.min(cols - 1, c0 + 6); c++) {
    paved[r * cols + c] = Math.max(paved[r * cols + c], Math.min(1, Math.max(0, (6 - Math.hypot(r - r0, c - c0)) / 3)));
  }
}
const level = heights.map((h, i) => {
  if (!paved[i]) return h;
  const [c0, r0] = [i % cols, Math.floor(i / cols)];
  let [sum, weight] = [0, 0];
  for (let r = Math.max(0, r0 - 11); r <= Math.min(rows - 1, r0 + 11); r++) for (let c = Math.max(0, c0 - 11); c <= Math.min(cols - 1, c0 + 11); c++) {
    const w = paved[r * cols + c];
    sum += heights[r * cols + c] * w; weight += w;
  }
  return h + (sum / weight - h) * paved[i];
});
const FLAT = CELL * 1.6;
const BLEND = CELL * 3.6;
const carved = level.map((h, i) => {
  const [px, py] = [box[0] + (i % cols) * CELL, box[1] + Math.floor(i / cols) * CELL];
  let near = Infinity;
  let road = 0;
  let lowest = Infinity; // la calzada más baja del entorno manda, o el terreno taparía la otra
  let ceiling = Infinity; // bajo un viaducto se conserva el valle real
  for (const s of visible) {
    const [dx, dy] = [Math.abs(s.x - px), Math.abs(s.y - py)];
    if (dx > BLEND || dy > BLEND) continue;
    const d = Math.hypot(dx, dy);
    if (s.kind === "puente") {
      if (d < FLAT) ceiling = Math.min(ceiling, s.z - 5);
      continue;
    }
    if (d < near) { near = d; road = s.z; }
    if (d < FLAT) lowest = Math.min(lowest, s.z);
  }
  const t = Math.min(1, Math.max(0, (near - FLAT) / (BLEND - FLAT)));
  const base = lowest < Infinity ? lowest : road;
  const mixed = near < Infinity ? (base - 1) * (1 - t) + Math.max(h, -3) * t : Math.max(h, -3);
  const height = Math.min(mixed, ceiling);
  if (py < southShore) return Number(height.toFixed(1));
  // El relieve no distingue bien la orilla: la decide la línea de costa real.
  return Number((within(seaRing, [px, py]) ? -4 : Math.max(1.2, height)).toFixed(1));
});

// --- Imagen satelital del terreno, en la misma cuadrícula ---
const photoWidth = Math.round(((cols - 1) * CELL) / PHOTO_METRES);
const photoHeight = Math.round(((rows - 1) * CELL) / PHOTO_METRES);
const photoTiles = new Map();
async function photoTile(tx, ty) {
  const key = `${tx}-${ty}`;
  if (!photoTiles.has(key)) {
    const file = `${CACHE}/satelite-${PHOTO_ZOOM}-${key}.jpg`;
    if (!existsSync(file)) {
      const response = await fetch(`https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${PHOTO_ZOOM}/${ty}/${tx}.jpg`, { headers: { "User-Agent": "local-study" }, signal: AbortSignal.timeout(60_000) });
      if (!response.ok) throw new Error(`Satélite ${key}: HTTP ${response.status}`);
      await writeFile(file, Buffer.from(await response.arrayBuffer()));
    }
    photoTiles.set(key, await sharp(file).removeAlpha().raw().toBuffer());
  }
  return photoTiles.get(key);
}
const photo = Buffer.alloc(photoWidth * photoHeight * 3);
// Aclara el monte, que viene muy oscuro, sin quemar las zonas urbanas.
const tone = Uint8Array.from({ length: 256 }, (_, v) => Math.round(195 * (v / 255) ** 0.72));
for (let r = 0; r < photoHeight; r++) {
  for (let c = 0; c < photoWidth; c++) {
    const { lat, lon } = toLatLon([box[0] + (c + 0.5) * PHOTO_METRES, box[1] + (photoHeight - r - 0.5) * PHOTO_METRES]);
    const size = TILE * 2 ** PHOTO_ZOOM;
    const px = Math.floor(((lon + 180) / 360) * size);
    const py = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * size);
    const data = await photoTile(Math.floor(px / TILE), Math.floor(py / TILE));
    // El mosaico trae nubes sobre el Ávila: se cambian por el verde del cerro.
    const at = ((py % TILE) * TILE + (px % TILE)) * 3;
    if (lat > 10.538 && lat < 10.585 && lon > -66.985 && data[at + 2] > 62) {
      const shade = 0.85 + ((c * 7 + r * 13) % 10) / 33;
      photo.set([36, 50, 30].map((v) => Math.round(v * shade)), (r * photoWidth + c) * 3);
      continue;
    }
    data.copy(photo, (r * photoWidth + c) * 3, ((py % TILE) * TILE + (px % TILE)) * 3, ((py % TILE) * TILE + (px % TILE)) * 3 + 3);
  }
}

for (const [id, t] of Object.entries(tracks)) {
  const grades = t.z.slice(10).map((z, i) => ((z - t.z[i]) / (10 * STEP)) * 100);
  console.log(`${id}: ${((t.x.length * STEP) / 1000).toFixed(2)} km, altura ${t.z[0]} a ${t.z.at(-1)} m, pendiente ${Math.min(...grades).toFixed(1)} a ${Math.max(...grades).toFixed(1)} %`);
  console.log(`  curvas ${t.curvas.length}, más cerrada ${Math.min(...t.curvas.map((c) => c.radio))} m; calles ${[...new Set(t.puentes.map((b) => b.nombre))].join(", ")}`);
  console.log(`  túneles: ${t.tuneles.map((s) => `${s.nombre} ${(s.hasta - s.desde + 1) * STEP} m (km ${((s.desde * STEP) / 1000).toFixed(1)})`).join(", ")}; puentes ${t.puentes.length}`);
  console.log(`  de ${JSON.stringify(toLatLon([t.x[0], t.y[0]]))} a ${JSON.stringify(toLatLon([t.x.at(-1), t.y.at(-1)]))}`);
  if (t.ciudad) continue;
  assert.ok(t.curvas.every((c) => c.radio > 80), `${id} tiene una curva imposible en una autopista`);
  assert.equal(t.tuneles.length, 2, `${id} debe tener los dos Boquerón`);
  assert.ok(t.x.slice(1).every((x, i) => Math.hypot(x - t.x[i], t.y[i + 1] - t.y[i]) < STEP * 2), `${id} tiene un salto`);
}
assert.ok(tracks.bajada.z[0] - tracks.bajada.z.at(-1) > 500 && tracks.subida.z.at(-1) - tracks.subida.z[0] > 500, "Caracas está mucho más alta que La Guaira");

await mkdir("public/sites/super-f1", { recursive: true });
for (let i = 0; i < photo.length; i++) photo[i] = tone[photo[i]];
await sharp(photo, { raw: { width: photoWidth, height: photoHeight, channels: 3 } }).resize({ width: photoWidth * 2, kernel: "lanczos3" }).modulate({ saturation: 1.25 }).jpeg({ quality: 84 }).toFile("public/sites/super-f1/terreno.jpg");
await writeFile(OUT, JSON.stringify({
  paso: STEP,
  origen: { ...ORIGIN, metrosLat: M_LAT, metrosLon: M_LON },
  tramos: Object.values(tracks),
  casas: [...houses.values()].map(({ tipo, pisos, planta }) => ({ tipo, pisos, planta })),
  lugares: [...spots.values()], superficies: surfaces, pistas: airstrips, aviones: stands, costa: flat(shoreline), torres: towers, cables: wires, vias: sideRoads,
  terreno: { x: box[0], y: box[1], celda: CELL, columnas: cols, filas: rows, alturas: carved },
}));
for (const [id, t] of Object.entries(tracks)) {
  console.log(`${id}: puentes ${t.puentes.map((b) => b.nombre).join(", ")}; salidas ${t.salidas.map((e) => `${e.numero} ${e.nombre}`).join(", ")}`);
  console.log(`  sectores ${t.sectores.map((e) => e.nombre).join(", ")}`);
}
const count = (list) => JSON.stringify(list.reduce((n, k) => ({ ...n, [k]: (n[k] ?? 0) + 1 }), {}));
console.log(`casas por tipo ${count([...houses.values()].map((h) => h.tipo))}; lugares ${count([...spots.values()].map((p) => p.tipo))}; superficies ${count(surfaces.map((p) => p.tipo))}; pistas ${airstrips.length}, aviones ${stands.length}`);
console.log(`casas ${houses.size}, torres ${towers.length}, cables ${wires.length}, vías ${sideRoads.length}, imagen ${photoWidth}x${photoHeight}`);
console.log(`terreno ${cols}x${rows}; guardado ${OUT}`);
