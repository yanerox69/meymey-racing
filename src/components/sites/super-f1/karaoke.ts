// La sala del Hotel El Arroyo en noche de karaoke: escena aparte, con sus luces, para no dibujar la calle mientras cantan.
// Techo de vigas, paredes blancas y suelo de barro salen de las fotos del restaurante; la tarima y las pantallas son inventadas.
import * as THREE from "three";
import { growFur } from "./fur";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { canvasTexture, lambert, randomFrom } from "./landscape";
import type { CharacterId } from "./roster";
import { beatAt, CHORUS, lyricAt, SONG, SONG_SECONDS, voiceAt } from "./song";
import { buildToon, extras, PALM, speak } from "./toon";


const [BACK, FRONT, SIDE, TALL, STAGE] = [-2, 8.5, 5, 3.5, 0.28]; // m
/** x, z y alto de cada cantante: quien juega y su pareja en el centro, y cuatro detrás sobre una grada. */
const RISER = 0.6; // m
const PLACES = [[0.4, -0.45, 0], [0.4, 0.45, 0], [0.35, -1.35, 0], [0.35, 1.35, 0], [0.25, -2.25, 0], [0.25, 2.25, 0], [-0.6, -0.9, RISER], [-0.6, 0.9, RISER], [-0.6, -1.8, RISER], [-0.6, 1.8, RISER], [-0.6, 0, RISER], [-0.6, 2.7, RISER]];
/** Pantalla con el título o el verso que toca, barras que saltan con el compás y lo que queda de canción. */
function songScreen() {
  const [width, height] = [1024, 576];
  let pen: CanvasRenderingContext2D | null = null;
  const map = canvasTexture(width, height, (g) => { pen = g; });
  let shown = -1;
  const show = (time: number) => {
    const frame = Math.floor(beatAt(time) * 4); // cuatro dibujos por pulso bastan
    if (frame === shown || !pen) return;
    shown = frame;
    const g: CanvasRenderingContext2D = pen;
    const sky = g.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, "#1b1140");
    sky.addColorStop(1, "#7a2350");
    g.fillStyle = sky;
    g.fillRect(0, 0, width, height);
    g.textBaseline = "middle";
    g.textAlign = "center";
    g.fillStyle = "#ffd9a0";
    g.font = "700 44px Arial";
    g.fillText("KARAOKE · EL ARROYO", width / 2, 80);
    g.fillStyle = "#ffffff";
    const lyric = lyricAt(time);
    g.font = lyric ? "800 58px Arial" : "800 100px Arial";
    g.fillText(lyric ?? SONG.title, width / 2, 205, width - 60);
    const fall = 1 - (((frame % 4) + 4) % 4) / 5;
    for (let n = 0; n < 24; n++) {
      const tall = 24 + 150 * fall * (0.35 + 0.65 * Math.abs(Math.sin(n * 1.7 + Math.floor(frame / 4) * 2.1)));
      g.fillStyle = n % 2 ? "#ff5f9e" : "#ffb13d";
      g.fillRect(92 + n * 35, 460 - tall, 25, tall);
    }
    g.fillStyle = "rgba(255,255,255,.25)";
    g.fillRect(92, 500, 840, 14);
    g.fillStyle = "#ffd23f";
    g.fillRect(92, 500, 840 * Math.min(1, time / SONG_SECONDS), 14);
    map.needsUpdate = true;
  };
  return { map, show };
}

function addRoom(scene: THREE.Scene, screen: THREE.Texture) {
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const deep = FRONT - BACK;
  const middle = (FRONT + BACK) / 2;
  const tiles = canvasTexture(256, 256, (g) => {
    const random = randomFrom(4);
    g.fillStyle = "#5e3424";
    g.fillRect(0, 0, 256, 256);
    for (let n = 0; n < 16; n++) { g.fillStyle = ["#a5583a", "#98502f", "#ad6242", "#a05236"][Math.floor(random() * 4)]; g.fillRect((n % 4) * 64 + 2, Math.floor(n / 4) * 64 + 2, 60, 60); }
  }, true);
  tiles.repeat.set(deep / 1.4, (SIDE * 2) / 1.4);
  add(new THREE.PlaneGeometry(deep, SIDE * 2).rotateX(-Math.PI / 2).translate(middle, 0, 0), new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.45 }));
  add(mergeGeometries([
    new THREE.PlaneGeometry(SIDE * 2, TALL).rotateY(Math.PI / 2).translate(BACK, TALL / 2, 0),
    new THREE.PlaneGeometry(SIDE * 2, TALL).rotateY(-Math.PI / 2).translate(FRONT, TALL / 2, 0),
    ...[1, -1].map((s) => new THREE.PlaneGeometry(deep, TALL).rotateY(s > 0 ? Math.PI : 0).translate(middle, TALL / 2, s * SIDE)),
  ]), lambert(0xe6d8bd));
  const wood = lambert(0x4a2b1a);
  add(mergeGeometries([
    new THREE.PlaneGeometry(deep, SIDE * 2).rotateX(Math.PI / 2).translate(middle, TALL, 0),
    ...Array.from({ length: 9 }, (_, n) => new THREE.BoxGeometry(0.16, 0.24, SIDE * 2).translate(BACK + 0.7 + n * 1.15, TALL - 0.12, 0)),
    ...[1, -1].map((s) => new THREE.BoxGeometry(deep, 0.9, 0.06).translate(middle, 0.45, s * (SIDE - 0.03))), // zócalo
  ]), wood);
  const frames: THREE.BufferGeometry[] = [];
  const lit = new THREE.MeshBasicMaterial({ map: screen, toneMapped: false });
  // La del fondo es la que leen los que cantan: sale en el plano del público.
  add(new THREE.PlaneGeometry(2.7, 1.52).rotateY(-Math.PI / 2).translate(FRONT - 0.1, 2.5, -2.6), lit);
  frames.push(new THREE.BoxGeometry(0.06, 1.64, 2.82).translate(FRONT - 0.04, 2.5, -2.6));
  for (const side of [1, -1]) {
    const tilt = -side * 0.22; // giradas hacia el centro de la sala
    // Tamaño y sitio medidos con SHOTS: el verso cabe entero en las dos mientras se canta.
    add(new THREE.PlaneGeometry(1.9, 1.07).rotateY(Math.PI / 2 + tilt).translate(BACK + 0.42, 2.6, side * 1.7), lit);
    frames.push(new THREE.BoxGeometry(0.06, 1.19, 2.02).rotateY(tilt).translate(BACK + 0.36, 2.6, side * 1.7));
    frames.push(new THREE.BoxGeometry(0.5, 1.15, 0.55).translate(BACK + 0.6, STAGE + 0.57, side * 3.6)); // altavoces
  }
  add(mergeGeometries(frames), lambert(0x121214));
  add(new THREE.BoxGeometry(3, STAGE, 7.8).translate(BACK + 1.5, STAGE / 2, 0), lambert(0x6b3f24)).castShadow = true;
  add(new THREE.BoxGeometry(0.8, RISER, 6.2).translate(-0.6, STAGE + RISER / 2, 0), lambert(0x54301b)).castShadow = true;
  add(new THREE.BoxGeometry(0.03, 0.05, 7.8).translate(BACK + 3.02, STAGE - 0.03, 0), new THREE.MeshBasicMaterial({ color: 0xff4f8b }));

  // Mesas con mantel y sus velas.
  const tables = [[4.4, -2.9], [4.4, 2.9], [6.4, -2.2], [6.4, 2.2]];
  add(mergeGeometries(tables.map(([x, z]) => new THREE.CylinderGeometry(0.5, 0.56, 0.74, 24).translate(x, 0.37, z))), lambert(0xf1ece0)).castShadow = true;
  add(mergeGeometries(tables.map(([x, z]) => new THREE.CylinderGeometry(0.035, 0.035, 0.1, 10).translate(x, 0.8, z))), new THREE.MeshBasicMaterial({ color: 0xffc46b }));
  // Guirnalda de bombillas sobre la tarima.
  add(mergeGeometries(Array.from({ length: 17 }, (_, n) => new THREE.SphereGeometry(0.045, 8, 6).translate(BACK + 2.9, TALL - 0.4 - 0.16 * Math.sin((((n * 4) % 16) / 16) * Math.PI), (n - 8) * 0.55))), new THREE.MeshBasicMaterial({ color: 0xffdf9e }));
}

function addLights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight(0xffd9b0, 0x5a3020, 0.75));
  const spot = new THREE.SpotLight(0xfff0dc, 85, 14, 0.62, 0.6);
  spot.position.set(5, 3.3, 0.6);
  spot.target.position.set(-0.4, 1.1, 0);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.002;
  scene.add(spot, spot.target);
  const party = [0xff3d8b, 0x3d7bff].map((colour) => new THREE.PointLight(colour, 14, 9));
  scene.add(...party);
  return (time: number, beat: number) => party.forEach((light, n) => {
    const turn = time * 0.9 + n * Math.PI;
    light.position.set(1 + Math.cos(turn) * 1.6, 2.9, Math.sin(turn) * 3.4);
    light.intensity = 10 + 8 * Math.max(0, 1 - (beat - Math.floor(beat)) * 1.6); // golpe en cada pulso
  });
}

function microphone() {
  const mic = new THREE.Group();
  mic.add(
    new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.013, 0.14, 14), lambert(0xe8548f)),
    new THREE.Mesh(new THREE.SphereGeometry(0.04, 20, 14).translate(0, 0.09, 0), new THREE.MeshStandardMaterial({ color: 0xe2e4e8, metalness: 0.2, roughness: 0.45 })),
  );
  mic.scale.setScalar(1.8); // a la medida de sus manos
  return mic;
}

const LOW = 0.45; // m que baja la cámara: los personajes son bajitos
type Shot = { until: number; from: [number, number, number]; to: [number, number, number]; look: [number, number, number] };
const SHOTS: Shot[] = [
  { until: 8, from: [7.4, 2, 1.2], to: [5.6, 1.95, 0.4], look: [0, 1.75, 0] }, // la sala
  { until: 21, from: [3.4, 1.8, -1.9], to: [3.4, 1.8, 1.9], look: [0, 1.75, 0] }, // de lado a lado, de cerca
  { until: 33, from: [4.8, 2.1, 1.6], to: [4.6, 2, 0], look: [0, 1.75, 0] },
  { until: CHORUS, from: [5, 1.9, -0.6], to: [4.4, 1.9, 0.6], look: [0, 1.75, 0] }, // estribillo: los doce
  { until: 48, from: [2.6, 1.7, 2.4], to: [2.8, 1.75, 1], look: [0.1, 1.7, -0.5] },
  { until: 53, from: [2.8, 1.75, -1], to: [2.6, 1.7, -2.4], look: [0.1, 1.7, 0.5] },
  { until: Infinity, from: [4.6, 1.9, 0], to: [7.2, 2.1, -0.7], look: [0, 1.7, 0] },
];

/** Cantan los doce; `duo`, en el centro. */
export function buildKaraoke(duo: [CharacterId, CharacterId]) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0708);
  const { map, show } = songScreen();
  addRoom(scene, map);
  const moveLights = addLights(scene);

  const singer = (id: CharacterId, n: number) => {
    const person = buildToon(id);
    growFur(person.figure);
    const [x, z, up] = PLACES[n];
    person.figure.position.set(x, STAGE + up, z);
    const mic = microphone();
    scene.add(person.figure, mic);
    return { id, person, mic, z };
  };
  const singers = [...duo, ...extras(duo, PLACES.length - duo.length)].map(singer);
  const hand = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const target = new THREE.Vector3();
  /** Coloca a todos en el segundo `time` de la canción. */
  const update = (time: number, camera: THREE.PerspectiveCamera) => {
    show(time);
    moveLights(time, beatAt(time));
    const beat = beatAt(time) * Math.PI;
    const over = time > SONG_SECONDS;
    const together = THREE.MathUtils.smoothstep(time, CHORUS, CHORUS + 2.5); // en el estribillo se miran
    singers.forEach(({ id, person, mic, z }, n) => {
      const { figure, right, left } = person;
      const sway = Math.sin(beat / 2 + n * 0.5);
      figure.rotation.y = z * (0.1 + 0.16 * together) + sway * 0.06;
      figure.position.z = z + sway * 0.035;
      right.shoulder.rotation.set(-0.2, 0, over ? 0.5 : 0.68);
      right.elbow.rotation.z = over ? 1.3 : 2;
      // La mano libre acompaña; al terminar, los dos la alzan.
      left.shoulder.rotation.set(0.25 + 0.12 * sway, 0, over ? 2.7 : 0.5 + 0.35 * Math.sin(beat / 4 + n * 2));
      left.elbow.rotation.z = over ? 0.2 : 0.8 + 0.3 * sway;
      figure.updateMatrixWorld(true);
      speak(person, voiceAt(time, id));
      mic.position.copy(right.elbow.localToWorld(hand.set(PALM[0], PALM[1] - 0.08, PALM[2])));
      mic.position.x += Math.cos(figure.rotation.y) * 0.1; // por delante de los dedos y de la cara
      mic.position.z -= Math.sin(figure.rotation.y) * 0.1;
      mic.rotation.set(0, figure.rotation.y, 0.25);
    });
    const at = SHOTS.findIndex((shot) => time < shot.until);
    const shot = SHOTS[at];
    const start = at ? SHOTS[at - 1].until : 0;
    const part = THREE.MathUtils.smootherstep(time, start, Math.min(shot.until, SONG_SECONDS + 3));
    eye.set(...shot.from).lerp(target.set(...shot.to), part);
    target.set(...shot.look);
    for (const spot of [eye, target]) spot.y -= LOW;
    camera.position.copy(eye);
    camera.lookAt(target);
    const angle = camera.aspect < 1 ? 70 : 50; // en vertical se abre para que quepan los dos
    if (camera.fov !== angle) { camera.fov = angle; camera.updateProjectionMatrix(); }
  };
  return { scene, update };
}
