// Dibujo del mundo abierto: personas, coches, meta y cámara sobre el mismo mapa de la pista.
import * as THREE from "three";
import { growFur } from "./fur";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { addCircuit } from "./circuitScene";
import { buildPodium } from "./podiumScene";
import { buildTrack } from "./trackScene";
import { SNACK_TURN, snackSide, table } from "./friends";
import { filmed, goalSpot, rivalsIn, snacking, worldOf, type Game } from "./game";
import { bodyShape, EARS, folkMaterial, FURS, LEG_HIGH, legShape, SHIRTS, shirtShape } from "./folk";
import { buildMonoplaza, leanDriver, type Monoplaza } from "./monoplaza";
import type { Build, CharacterId } from "./roster";
import { buildToon, speak, stepToon, type Person } from "./toon";
import { canvasTexture, drape, drapedMesh, heightAt, keepInTunnel, lambert, weathered } from "./landscape";
import { buildKaraoke } from "./karaoke";
import { driverGeometry, driverSeat, glassGeometry, glassMaterial, hubsOf, KINDS, lampGeometry, lampMaterial, paintGeometry, paintMaterial, partsMaterial, tinted, trimGeometry, wheelGeometry, wheelRadius } from "./sedan";
import { addPlaces, VENDORS } from "./placesScene";
import { addBathers } from "./bathers";
import { createEffects } from "./effects";
import { DOWN, HURT } from "./brawl";
import { contactShadow, createStage, strip } from "./scene";
import { widthOf } from "./sim";
import { songTime } from "./song";
import { along, crossesLeg, F1_TOP, groundAt, legAt, hasSlope, hitsHouse, KERB, SLOPE, SLOPE_REACH, streetHeight, type Body, type World } from "./world";

const BLOCKS = 4.5; // m de la cámara
const PODIUM_CLEAR = [2, 24]; // m después de la meta sin coches durante la entrega
const [MOST_CARS, MOST_WALKERS] = [48, 24];
const INSIDE = 2.7; // m del centro de otro coche: la cámara estaría dentro
const LAST_STRETCH = 1200; // m
const [MOST_FEET, FEET_FAR] = [32, 45]; // personas con sombra bajo los pies, y hasta cuántos metros
const BEHIND = 25; // m: detrás de la cámara ni el coche ni su sombra se ven
const sirenGeometry = () => mergeGeometries([
  tinted(new THREE.BoxGeometry(0.24, 0.13, 0.5).translate(-0.3, 1.535, 0.3), 0xe02020),
  tinted(new THREE.BoxGeometry(0.24, 0.13, 0.5).translate(-0.3, 1.535, -0.3), 0x1f55ff),
  ...[0.9, -0.9].map((z) => tinted(new THREE.BoxGeometry(1.8, 0.2, 0.03).translate(0, 0.6, z), 0x173a7a)),
]);
const EASE = 4; // m que puede crecer el talud de un punto al siguiente
/** Taludes de las avenidas y calles que suben por ellos: a pie se ven de cerca. */
function addSlopes(scene: THREE.Scene, world: World) {
  const { data } = world;
  const earth = weathered(lambert(0x6f6e4c, THREE.DoubleSide), 0.7, "hierba");
  data.tramos.forEach((leg, n) => {
    for (let from = 0; from < leg.x.length; from++) {
      if (!hasSlope(leg, from)) continue;
      let to = from;
      while (to + 1 < leg.x.length && hasSlope(leg, to + 1)) to++;
      for (const side of [1, -1]) {
        const startOf = (i: number) => widthOf(leg.carriles[i]) / 2 + KERB;
        const reachOf = (i: number) => {
          const start = startOf(i);
          const [a, b] = [Math.max(0, i - 1), Math.min(leg.x.length - 1, i + 1)];
          const length = Math.hypot(leg.x[b] - leg.x[a], leg.y[b] - leg.y[a]) || 1;
          const [east, north] = [(leg.x[b] - leg.x[a]) / length, (leg.y[b] - leg.y[a]) / length];
          let out = 0;
          while (out < SLOPE_REACH) {
            const far = side * (start + out + 2);
            const [x, y] = [leg.x[i] - north * far, leg.y[i] + east * far];
            if (crossesLeg(world, x, y, n)) break; // no tapa la calzada de al lado
            out += 2;
            if (heightAt(data, x, y) > leg.z[i] + 0.2 - out / SLOPE) break;
          }
          return out;
        };
        // El talud se acorta poco a poco: de golpe salían picos retorcidos.
        const reach = Array.from({ length: to - from + 1 }, (_, k) => reachOf(from + k));
        for (let k = 1; k < reach.length; k++) reach[k] = Math.min(reach[k], reach[k - 1] + EASE);
        for (let k = reach.length - 2; k >= 0; k--) reach[k] = Math.min(reach[k], reach[k + 1] + EASE);
        const profile = (i: number): [number, number][] => {
          const [start, out] = [startOf(i), reach[i - from]];
          return [[side * start, 0.2], [side * (start + out), 0.2 - out / SLOPE], [side * (start + out + 0.1), -1.5 - out / SLOPE]];
        };
        if (to > from) {
          const slope = new THREE.Mesh(strip(leg, from, to, profile), earth);
          slope.receiveShadow = true;
          scene.add(slope);
        }
      }
      from = to;
    }
  });
  const raised: number[] = [];
  const height = (x: number, y: number) => streetHeight(world, x, y);
  for (const { puntos, ancho } of data.vias) if (puntos.some(([x, y]) => height(x, y) > heightAt(data, x, y) + 0.4)) drape(height, raised, puntos, ancho, 0.06);
  if (raised.length) drapedMesh(scene, raised, 0x525357, "asfalto");
}

/** `zoom` 0: cámara normal; si no, aumentos de la mira. */
type Look = { yaw: number; tilt: number; zoom: number };
const [VIEW_ANGLE, DRIVE_ANGLE] = [62, 54]; // al volante, más cerrado: el coche pesa y el fondo se acerca
const WIDER = 30; // grados más a la velocidad máxima
const [SNACK_AWAY, SNACK_CLEAR] = [3, 10]; // m de la cámara mientras meriendan, y a los que no se ven los coches de los demás
const RAIL = 1.15; // m del centro del coche a la defensa cuando la roza
/** Libera una sala aparte sin tocar los materiales que comparten los personajes. */
const disposeRoom = (room: THREE.Scene) => room.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
/** `buildOf`: las piezas elegidas para el coche de cada personaje. */
export function createWorldScene(canvas: HTMLCanvasElement, given: World, buildOf: (id: CharacterId) => Build) {
  let world = given;
  const stage = createStage(canvas, world.data, 75);
  const { scene, camera } = stage;
  addSlopes(scene, world);
  const barriers = addCircuit(scene, world);
  const moveBathers = addBathers(scene, world.data, stage.umbrellas);
  const movePlaces = addPlaces(scene, world);

  // Los doce coches y los doce personajes se montan la primera vez que hacen falta.
  const cars = new Map<CharacterId, Monoplaza>();
  const carOf = (id: CharacterId) => {
    const known = cars.get(id);
    if (known) return known;
    const built = buildMonoplaza(id, buildOf(id));
    built.car.add(contactShadow());
    scene.add(built.car);
    cars.set(id, built);
    return built;
  };
  const people = new Map<CharacterId, Person>();
  const personOf = (id: CharacterId) => {
    const known = people.get(id);
    if (known) return known;
    const person = buildToon(id);
    growFur(person.figure);
    scene.add(person.figure);
    people.set(id, person);
    return person;
  };
  const many = (geometry: THREE.BufferGeometry, material: THREE.Material, most: number) => {
    const mesh = new THREE.InstancedMesh(geometry, material, most);
    mesh.count = 0;
    mesh.frustumCulled = false; // las copias se mueven y la caja calculada quedaría vieja
    mesh.castShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const painted = () => new THREE.MeshLambertMaterial({ vertexColors: true });
  const [bodywork, tintedGlass, parts, lit] = [paintMaterial(), glassMaterial(), partsMaterial(), lampMaterial()];
  const fleet = Array.from({ length: KINDS }, (_, kind) => ({
    paint: many(paintGeometry(kind), bodywork, MOST_CARS), glass: many(glassGeometry(kind), tintedGlass, MOST_CARS), trim: many(trimGeometry(kind), parts, MOST_CARS),
    lamps: many(lampGeometry(kind), lit, MOST_CARS), wheels: many(wheelGeometry(kind), parts, MOST_CARS * 4), hubs: hubsOf(kind), seat: driverSeat(kind),
  }));
  const drivers = many(driverGeometry(), painted(), MOST_CARS);
  drivers.castShadow = false;
  /** Lo que ha girado la rueda de cada coche, en radianes. */
  let rolled = new Map<number, number>();
  const [onCar, onAxle] = [new THREE.Matrix4(), new THREE.Object3D()];
  /** El modelo sale del color: así un coche no cambia de forma cuando alguien se sube; 71 reparte bien los de `PAINTS`. */
  const kindOf = (car: { colour: number; kind?: string }) => (car.kind === "policia" ? 0 : (car.colour % 71) % KINDS);
  const blot = contactShadow();
  const contact = many(blot.geometry.scale(0.86, 1, 0.92).translate(0, 0.02, 0), blot.material, MOST_CARS);
  contact.castShadow = false;
  // Lo mismo bajo cada persona: sin esa mancha los pies parecen flotar.
  const soft = canvasTexture(64, 64, (g) => {
    const shade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    shade.addColorStop(0, "rgba(0,0,0,.62)"); shade.addColorStop(0.45, "rgba(0,0,0,.34)"); shade.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = shade; g.fillRect(0, 0, 64, 64);
  });
  const footing = many(new THREE.PlaneGeometry(0.75, 0.75).rotateX(-Math.PI / 2).translate(0.04, 0.05, 0), new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), MOST_FEET);
  footing.castShadow = false;
  const flashing = new THREE.MeshBasicMaterial({ vertexColors: true });
  const siren = many(sirenGeometry(), flashing, 8);
  const shirts = many(shirtShape(), folkMaterial(), MOST_WALKERS);
  const bodies = EARS.map((ears) => many(bodyShape(ears), folkMaterial(), MOST_WALKERS));
  const legs = many(legShape(), folkMaterial(), MOST_WALKERS * 2);
  for (const { trim, glass, lamps, wheels } of fleet) trim.castShadow = glass.castShadow = lamps.castShadow = wheels.castShadow = false; // la chapa ya da la sombra
  for (const mesh of [...fleet.flatMap((f) => [f.paint, f.lamps]), shirts, ...bodies, legs]) mesh.setColorAt(0, new THREE.Color(0xffffff)); // reserva el color antes de compilar

  const goal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.7, 1.3, 260, 28, 1, true).translate(0, 130, 0),
    new THREE.MeshBasicMaterial({ color: 0xffd23f, map: canvasTexture(4, 512, (g) => { // fuerte en el suelo y casi nada arriba: señala sin tapar el paisaje
      const fade = g.createLinearGradient(0, 512, 0, 0);
      fade.addColorStop(0, "rgba(255,255,255,1)"); fade.addColorStop(0.01, "rgba(255,255,255,.42)"); fade.addColorStop(0.035, "rgba(255,255,255,.2)"); fade.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = fade; g.fillRect(0, 0, 4, 512);
    }), transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, fog: false }),
  );
  scene.add(goal);

  const effects = createEffects(scene);
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Luz de lluvia del F1: destella al frenar.
  const rainLight = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.1), new THREE.MeshBasicMaterial({ color: 0xff1a10, toneMapped: false }));
  rainLight.position.set(-2.62, 0.36, 0);
  let [fast, slowing] = [0, 0];
  let [steered, swing] = [0, 0]; // rumbo anterior del coche propio y cuánto se ladea quien conduce
  let [facing, lean] = [0, 0]; // rumbo anterior y cuánto se ladea la cámara en la curva


  const helper = new THREE.Object3D();
  const tint = new THREE.Color();
  helper.rotation.order = "YZX";
  const place = (at: { x: number; y: number; z: number; heading: number }) => {
    helper.position.set(at.x, at.z, -at.y);
    helper.rotation.set(0, at.heading, 0);
    helper.updateMatrix();
  };
  /** Apoya las cuatro ruedas: inclina el coche como el suelo que pisa. */
  const placeCar = (car: { x: number; y: number; z: number; heading: number }, me: Body) => {
    place(car);
    if (Math.hypot(car.x - me.x, car.y - me.y) > 160) return;
    const [c, s] = [Math.cos(car.heading), Math.sin(car.heading)];
    const under = (ahead: number, left: number) => groundAt(world, car.x + c * ahead - s * left, car.y + s * ahead + c * left, car.z, 1.4)?.z ?? car.z;
    const [front, back, left, right] = [under(1.36, 0), under(-1.36, 0), under(0, 0.79), under(0, -0.79)];
    if (car.z > Math.max(front, back) + 0.6) return; // va por el aire
    helper.position.y = Math.max(car.z, (front + back) / 2, (left + right) / 2);
    helper.rotation.set(THREE.MathUtils.clamp(Math.atan2(left - right, 1.58), -0.4, 0.4), car.heading, THREE.MathUtils.clamp(Math.atan2(front - back, 2.72), -0.5, 0.5));
    helper.updateMatrix();
  };
  const strides = new Map<CharacterId, number>();
  const pose = (who: CharacterId, body: Body, seconds: number, crouch = false) => {
    const person = personOf(who);
    const { figure } = person;
    figure.visible = true;
    figure.position.set(body.x, body.z, -body.y);
    figure.rotation.set(0, body.heading, 0);
    const phase = (strides.get(who) ?? 0) + body.speed * seconds * (body.speed > 4 ? 2.4 : 3.6);
    strides.set(who, phase);
    stepToon(person, body.speed, phase, clock, crouch);
    return person;
  };
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  let distance = 5;
  let clock = 0;
  let karaoke: ReturnType<typeof buildKaraoke> | null = null;
  let podium: ReturnType<typeof buildPodium> | null = null;

  /** Acerca la cámara si entre ella y el jugador hay una casa, un cerro o la pared del túnel. */
  const clearDistance = (me: Body, yaw: number, wanted: number) => {
    for (let d = 1; d <= wanted; d += 0.7) {
      const [x, y] = [me.x - Math.cos(yaw) * d, me.y - Math.sin(yaw) * d];
      const ground = groundAt(world, x, y, me.z, 1.8);
      if (!ground || (ground.surface !== "via" && hitsHouse(world, x, y, me.z, 0.3))) return Math.max(1, d - 0.7);
    }
    return wanted;
  };

  let track: ReturnType<typeof buildTrack> = null;
  /** Quita la pista que hubiera sobre el mar y pone la de `next`, si trae. */
  const show = (next: World) => {
    world = next;
    if (track) { scene.remove(track.group); track.dispose(); }
    track = buildTrack(next);
    if (track) scene.add(track.group);
  };

  return {
    /** Cambia las piezas de un coche: se vuelve a montar en el siguiente cuadro. */
    rebuild(id: CharacterId) {
      const built = cars.get(id);
      if (!built) return;
      if (rainLight.parent === built.car) built.car.remove(rainLight);
      scene.remove(built.car);
      built.car.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      cars.delete(id);
    },
    render(game: Game, view: Look, seconds: number, talking: { who: CharacterId; open: number } | null = null) {
      const now = worldOf(world, game);
      if (now !== world) show(now);
      clock += seconds;
      if (game.act === "hotel") karaoke ??= buildKaraoke([game.who, game.pal]); // se prepara mientras están en la puerta
      else if (karaoke) { disposeRoom(karaoke.scene); karaoke = null; }
      const song = songTime(game);
      if (karaoke && song !== null) {
        karaoke.update(song, camera);
        stage.drawRoom(karaoke.scene);
        return;
      }
      const { me } = game;
      const mine = game.cars.find((c) => c.id === game.driving);
      const racer = game.cars.find((c) => c.kind === "f1");
      const open = talking ? talking.open : 0;
      const place3 = (id: CharacterId, at: { x: number; y: number; z: number; heading: number; pitch: number; speed: number }, turning: number) => {
        const built = carOf(id);
        built.car.visible = true;
        built.car.position.set(at.x, at.z + 0.005, -at.y);
        built.car.rotation.set(0, at.heading, 0);
        built.car.rotateZ(at.pitch);
        for (const wheel of built.wheels) wheel.rotation.z -= (at.speed * seconds) / 0.44;
        leanDriver(built, turning, clock);
        speak(built.driver, talking?.who === id ? open : 0);
        return built;
      };
      for (const { car } of cars.values()) car.visible = false;
      if (racer) {
        const turning = seconds ? THREE.MathUtils.clamp(Math.sin(racer.heading - steered) / seconds, -1.2, 1.2) : 0;
        swing += (turning - swing) * Math.min(1, 6 * seconds);
        steered = racer.heading;
        const built = place3(game.who, racer, swing);
        built.driver.figure.visible = mine === racer;
        if (rainLight.parent !== built.car) built.car.add(rainLight);
      }
      const prizes = game.act === "copa"; // los pilotos bajan del coche, y los aparcados sobre el podio se apartan
    for (const rival of rivalsIn(game)) {
      if (!("s" in rival) && (Math.hypot(rival.x - eye.x, rival.y + eye.z) < BLOCKS || (snacking(game) && Math.hypot(rival.x - me.x, rival.y - me.y) < SNACK_CLEAR))) continue; // de paseo, nadie tapa la cámara
      const past = "s" in rival && game.race ? rival.s - game.race.finish : 0;
      if (!prizes || past < PODIUM_CLEAR[0] || past > PODIUM_CLEAR[1]) place3(rival.who, rival, 0).driver.figure.visible = !prizes && !snacking(game) && (mine !== undefined || rival.who !== game.pal); // a pie, la pareja va al lado
    }
      for (const { figure } of people.values()) figure.visible = false;
      if (!mine && game.act !== "copa") {
        pose(game.who, me, seconds, game.crouch);
        if (view.zoom) personOf(game.who).figure.visible = false;
        pose(game.pal, game.mate, seconds);
        for (const id of [game.who, game.pal]) speak(personOf(id), talking?.who === id ? open : 0);
      }
      const company = game.friends.map((f) => f.who).filter((who) => who !== game.pal);
      const unmade = company.find((who) => !people.has(who));
      if (unmade && game.mission !== null) personOf(unmade).figure.visible = false; // de camino, uno por cuadro: la merienda empieza sin tirones
      const guests = snacking(game) ? table(world, game, company.filter((who) => !VENDORS.includes(who))) : [];
      for (const guest of guests) speak(pose(guest.who, guest, seconds), talking?.who === guest.who ? open : 0);
      barriers.visible = game.race !== null && !world.track;
      track?.move(seconds, eye);
      movePlaces(game, [game.who, game.pal, ...guests.map((g) => g.who)].map(personOf), clock);
      if (game.act === "copa" && !podium) podium = buildPodium(scene, world, game.order, Math.random);
      if (game.act === "copa") podium?.update(filmed(game), seconds);
      else if (podium) { podium.dispose(); podium = null; }
      let [n, cops] = [0, 0];
      for (const { paint } of fleet) paint.count = 0;
      drivers.count = 0;
      const turned = new Map<number, number>();
      const [aheadX, aheadY] = [Math.cos(view.yaw), Math.sin(view.yaw)];
      for (const car of [...game.cars.filter((c) => c.kind !== "f1"), ...game.traffic].slice(0, MOST_CARS)) {
        if ((car.x - me.x) * aheadX + (car.y - me.y) * aheadY < -BEHIND) continue;
        if (car !== mine && Math.hypot(car.x - eye.x, car.y + eye.z) < INSIDE && Math.abs(car.z - eye.y) < 2) continue; // se paró detrás y la cámara quedó dentro
        placeCar(car, me);
        contact.setMatrixAt(n++, helper.matrix);
        const kind = kindOf(car);
        const { paint, trim, glass, lamps, wheels, hubs, seat } = fleet[kind];
        const at = paint.count++;
        for (const mesh of [paint, trim, glass, lamps]) mesh.setMatrixAt(at, helper.matrix);
        paint.setColorAt(at, tint.set(car.colour));
        const braking = "cruise" in car ? car.speed < car.cruise - 1.5 : car === mine && slowing > 3;
        lamps.setColorAt(at, tint.setScalar(braking ? 2.6 : 0.55));
        const roll = (rolled.get(car.id) ?? 0) + (car.speed * seconds) / wheelRadius(kind);
        turned.set(car.id, roll);
        hubs.forEach(({ x, y, z, s }, n) => {
          onAxle.position.set(x, y, z);
          onAxle.rotation.set(0, s > 0 ? 0 : Math.PI, -roll * s);
          onAxle.updateMatrix();
          wheels.setMatrixAt(at * 4 + n, onCar.multiplyMatrices(helper.matrix, onAxle.matrix));
        });
        if ("cruise" in car || car === mine || car.kind === "policia") drivers.setMatrixAt(drivers.count++, onCar.makeTranslation(...seat).premultiply(helper.matrix));
        if ("kind" in car && car.kind === "policia" && cops < 8) siren.setMatrixAt(cops++, helper.matrix);
      }
      for (const { paint, trim, glass, lamps, wheels } of fleet) { trim.count = glass.count = lamps.count = paint.count; wheels.count = paint.count * 4; }
      rolled = turned;
      contact.count = n;
      siren.count = cops;
      flashing.color.setScalar(Math.sin(clock * 14) > 0 ? 1.6 : 0.7);
      const strollers = [...game.walkers, ...moveBathers(me, clock)];
      const standing = [...(mine || game.act === "copa" ? [] : [me, game.mate]), ...strollers].filter((p) => Math.hypot(p.x - me.x, p.y - me.y) < FEET_FAR).slice(0, MOST_FEET);
      standing.forEach((p, i) => { place(p); footing.setMatrixAt(i, helper.matrix); });
      footing.count = standing.length;
      for (const mesh of bodies) mesh.count = 0;
      const walkers = strollers.slice(0, MOST_WALKERS);
      walkers.forEach((w, i) => {
        place(w);
        const body = bodies[w.id % EARS.length];
        shirts.setMatrixAt(i, helper.matrix);
        shirts.setColorAt(i, tint.set(SHIRTS[w.id % SHIRTS.length]));
        body.setMatrixAt(body.count, helper.matrix);
        body.setColorAt(body.count++, tint.set(FURS[(w.id * 5) % FURS.length]));
        const swing = Math.sin(w.s * 3.8) * 0.5;
        for (const side of [0, 1]) {
          const out = side ? 0.1 : -0.1;
          helper.position.set(w.x + Math.sin(w.heading) * out, w.z + LEG_HIGH, -(w.y - Math.cos(w.heading) * out));
          helper.rotation.set(0, w.heading, side ? swing : -swing);
          helper.updateMatrix();
          legs.setMatrixAt(i * 2 + side, helper.matrix);
          legs.setColorAt(i * 2 + side, tint.set(FURS[(w.id * 5) % FURS.length]));
        }
      });
      shirts.count = walkers.length;
      legs.count = walkers.length * 2;
      for (const mesh of [...fleet.flatMap((f) => [f.paint, f.trim, f.glass, f.lamps, f.wheels]), drivers, contact, footing, siren, shirts, ...bodies, legs]) {
        if (!mesh.count) continue; // nada que mandar a la gráfica
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
      const spot = goalSpot(world, game);
      // En una pista la meta es la salida: la luz solo se enciende al final de la vuelta.
      goal.visible = spot !== null && !(world.track && (!game.race || game.race.finish - game.race.s > LAST_STRETCH));
      if (spot) {
        goal.position.set(spot.x, spot.z - 1, -spot.y);
        goal.material.opacity = 0.6 + Math.sin(clock * 3) * 0.12;
      }

      const wanted = mine ? 7 + Math.min(2, Math.abs(me.speed) * 0.03) : 4.2;
      const clear = clearDistance(me, view.yaw, wanted);
      distance = clear < distance ? clear : distance + (clear - distance) * Math.min(1, 4 * seconds);
      const flat = distance * Math.cos(view.tilt);
      const top = me.z + (mine ? 0.75 : 1.25);
      const [x, y] = [me.x - Math.cos(view.yaw) * flat, me.y - Math.sin(view.yaw) * flat];
      const floor = groundAt(world, x, y, me.z, 1.8)?.z ?? me.z;
      eye.set(x, Math.max(floor + 0.4, top + distance * Math.sin(view.tilt)), -y);
      // A pie se mira por encima del hombro, para que la figura no tape el camino.
      const shoulder = mine ? 0 : 0.45 * Math.min(1, distance / 3);
      look.set(me.x + Math.cos(view.yaw) * 2 + Math.sin(view.yaw) * shoulder, top + (mine ? 0.75 : 0), -(me.y + Math.sin(view.yaw) * 2 - Math.cos(view.yaw) * shoulder));
      const film = game.act === "copa" && podium ? podium.lens(filmed(game), camera.aspect) : null;
      if (film) { eye.copy(film.eye); look.copy(film.look); }
      if (game.act === "fresas" || game.act === "hotdog") { // de medio perfil, con los dos enteros
        const [midX, midY] = [(me.x + game.mate.x) / 2, (me.y + game.mate.y) / 2];
        const side = me.heading + SNACK_TURN * snackSide(me, game.mate);
        const away = SNACK_AWAY * Math.max(1, 1.2 / camera.aspect);
        eye.set(midX + Math.cos(side) * away, me.z + 1.35, -(midY + Math.sin(side) * away));
        look.set(midX, me.z + 0.95, -midY);
      }
      const angle = film ? film.angle : view.zoom ? VIEW_ANGLE / view.zoom : (mine ? DRIVE_ANGLE : VIEW_ANGLE) + (mine && !calm ? WIDER * Math.min(1, Math.abs(mine.speed) / F1_TOP) : 0);
      if (camera.fov !== angle) { camera.fov = angle; camera.updateProjectionMatrix(); }
      if (view.zoom) {
        const flatLook = Math.cos(view.tilt);
        eye.set(me.x, me.z + (game.crouch ? 0.95 : 1.2), -me.y);
        look.set(me.x + Math.cos(view.yaw) * flatLook, eye.y - Math.sin(view.tilt), -(me.y + Math.sin(view.yaw) * flatLook));
      }
      if (mine) keepInTunnel(world.data, eye, 1.4);
      camera.position.copy(eye);
      camera.lookAt(look);
      if (mine) {
        const { race } = game;
        const line = race && along(world, race.path, race.s);
        const road = race ? null : legAt(world, mine);
        const left = line ? (mine.y - line.y) * Math.cos(line.heading) - (mine.x - line.x) * Math.sin(line.heading) : road?.left ?? 0;
        const half = race ? race.path.width / 2 : road && !world.data.tramos[road.leg].ciudad ? road.half : Infinity;
        const scrape = Math.abs(left) > half - RAIL && Math.abs(left) < half + 1 ? Math.sign(left) : 0;
        effects.drive({ ...mine, slip: Math.abs(mine.vy * Math.cos(mine.heading) - mine.vx * Math.sin(mine.heading)), f1: mine.kind === "f1", paved: groundAt(world, mine.x, mine.y, mine.z, 1)?.surface === "via", scrape, placed: game.placed }, seconds);
        if (seconds) slowing += ((fast - mine.speed) / seconds - slowing) * Math.min(1, 10 * seconds);
        fast = mine.speed;
      }
      for (const rival of rivalsIn(game)) effects.drive({ ...rival, slip: 0, f1: true, paved: "s" in rival || groundAt(world, rival.x, rival.y, rival.z, 1)?.surface !== "tierra", scrape: 0, placed: game.placed }, seconds);
      effects.update(seconds);
      rainLight.visible = mine === racer && slowing > 6 && Math.sin(clock * 30) > 0;
      if (mine && !calm && !view.zoom) {
        const turning = seconds ? Math.sin(mine.heading - facing) / seconds : 0;
        lean += (THREE.MathUtils.clamp(turning * mine.speed * 0.0016, -0.06, 0.06) - lean) * Math.min(1, 4 * seconds);
        camera.rotateZ(lean);
        facing = mine.heading;
        const shake = effects.jolt() * 0.22 + (Math.abs(mine.speed) / F1_TOP) ** 2 * 0.022;
        camera.position.x += Math.sin(clock * 61) * shake;
        camera.position.y += Math.sin(clock * 47) * shake;
        camera.position.z += Math.sin(clock * 53) * shake;
      }
      if (!mine && !calm && !view.zoom) {
        const fresh = [game.fight, ...game.walkers.flatMap((w) => w.fight ?? [])].map((f) => Math.max(f.hurt, f.down - DOWN + HURT) / HURT);
        const shake = Math.max(0, ...fresh) ** 3 * 0.05;
        camera.position.x += Math.sin(clock * 61) * shake;
        camera.position.y += Math.sin(clock * 47) * shake;
      }
      stage.draw(seconds, look, heightAt(world.data, me.x, me.y) > me.z + 5, film !== null);
    },
    resize: stage.resize,
    dispose() {
      track?.dispose();
      podium?.dispose();
      if (karaoke) scene.add(karaoke.scene); // así se libera con el resto
      stage.dispose();
    },
  };
}
