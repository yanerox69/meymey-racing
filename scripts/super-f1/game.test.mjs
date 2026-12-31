// node --test scripts/super-f1/game.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";

// El código del sitio importa sin extensión, como pide Next; aquí se añade.
registerHooks({ resolve: (name, context, next) => next(/^\.\/\w+$/.test(name) ? `${name}.ts` : name, context) });
const { along, createWorld, crossesLeg, groundAt, hitsHouse, legAt, nearestSpot, newCar, stepCar, stepWalker } = await import("../../src/components/sites/super-f1/world.ts");
const { accompanied, canSkip, snacking, choose, EXPRESS, giveUp, leaveGrand, worldOf, goalSpot, BEACHES, keepToBeaches, MISSIONS, NEAR_MISS, newGame, nextTour, shave, recover, rivalsIn, roaming, skipAct, startMission, stepGame, switchPerson, toggleCrouch, tourMission, tourStart, useCar } = await import("../../src/components/sites/super-f1/game.ts");
const { placeIn, RACERS, stepRace, tooFast } = await import("../../src/components/sites/super-f1/race.ts");
const { createEffects } = await import("../../src/components/sites/super-f1/effects.ts");
const { stepFriends, table } = await import("../../src/components/sites/super-f1/friends.ts");
const { applauseAt, createSound, cuesBetween } = await import("../../src/components/sites/super-f1/sound.ts");
const { blend, engineLoop, firing, MOTORS, nextGear } = await import("../../src/components/sites/super-f1/engine.ts");
const { LINES, linesBetween, SILENCE, stepSpeech } = await import("../../src/components/sites/super-f1/voices.ts");
const { beatAt, CHORUS, ENDING, INSIDE, lyricAt, LYRICS, SONG_SECONDS, songTime, voiceAt } = await import("../../src/components/sites/super-f1/song.ts");
const { bores, heightAt, keepInTunnel, TUNNEL_RADIUS } = await import("../../src/components/sites/super-f1/landscape.ts");
const { disposeScene } = await import("../../src/components/sites/super-f1/scene.ts");
const { CHARACTERS, ROSTER } = await import("../../src/components/sites/super-f1/roster.ts");
const { ledge } = await import("../../src/components/sites/super-f1/houses.ts");
const { Color, Scene, Vector2 } = await import("three");

const data = JSON.parse(readFileSync("public/sites/super-f1/pista.json", "utf8"));
const world = createWorld(data);
const base = world;
const numberOf = (id) => MISSIONS.findIndex((m) => m.id === id);
const DT = 1 / 30;
const still = { x: 0, y: 0, view: 0, run: false, jump: false };
const seeded = () => { let n = 7; return () => (n = (n * 16807) % 2147483647) / 2147483647; };
const play = (game, input, seconds, random = seeded()) => {
  let state = game;
  for (let t = 0; t < seconds; t += DT) state = stepGame(worldOf(world, state), state, typeof input === "function" ? input(state) : input, DT, random);
  return state;
};
const fresh = () => newGame(world, { money: 0, done: [] });

test("en el túnel se pisa la vía y encima, el cerro", () => {
  const leg = data.tramos.find((t) => t.tuneles.length);
  const i = Math.round((leg.tuneles[0].desde + leg.tuneles[0].hasta) / 2);
  assert.ok(Math.abs(groundAt(world, leg.x[i], leg.y[i], leg.z[i], 1).z - leg.z[i]) < 0.5);
  const hill = heightAt(data, leg.x[i], leg.y[i]);
  assert.ok(hill > leg.z[i] + 5 && Math.abs(groundAt(world, leg.x[i], leg.y[i], hill, 1).z - hill) < 1);
});
test("al cruzar la boca de un túnel el coche no se sube al cerro", () => {
  // Pasaba solo si un cuadro caía justo en la boca: por eso varios ritmos de cuadros.
  for (const dt of [0.022, 0.026, 0.028, 0.035]) {
    let game = tourMission(world, fresh(), MISSIONS.findIndex((m) => m.id === "carrera"));
    for (let t = 0; t < 13; t += dt) {
      const before = game.me.z;
      game = stepGame(world, game, { ...still, y: t > 4 ? 1 : 0, view: game.me.heading }, dt, seeded());
      assert.ok(Math.abs(game.me.z - before) < 0.8, `salto de ${before} a ${game.me.z} a los ${t} s, con pasos de ${dt}`);
    }
  }
});
test("el cerro no asoma dentro del túnel ni la cámara se sale de él", () => {
  assert.ok(bores(data).length > 8 && bores(data).length < 60); // solo las bocas
  for (const leg of data.tramos) for (const { desde, hasta } of leg.tuneles) for (const i of [desde + 2, Math.round((desde + hasta) / 2)]) {
    const turn = Math.atan2(leg.y[i + 1] - leg.y[i], leg.x[i + 1] - leg.x[i]);
    const at = (side) => ({ x: (leg.x[i] + leg.x[i + 1]) / 2 - Math.sin(turn) * side, y: leg.z[i] + 2, z: -((leg.y[i] + leg.y[i + 1]) / 2 + Math.cos(turn) * side) });
    const [out, middle] = [at(8), at(0)];
    keepInTunnel(data, out, 1.4);
    assert.ok(Math.abs(Math.hypot(out.x - middle.x, out.z - middle.z) - (TUNNEL_RADIUS - 1.4)) < 0.05);
    const still = { ...middle };
    keepInTunnel(data, still, 1.4);
    assert.ok(Math.hypot(still.x - middle.x, still.z - middle.z) < 1e-6);
  }
});
test("en Playa Candilejas la arena baja al agua sin escalones", () => {
  const sand = Array.from({ length: 28 }, (_, i) => groundAt(world, -2545, 6165 + i, 9, 0));
  assert.ok(sand[0].z > 1.2 && sand.some((g) => g.z < -0.3 && g.surface === "tierra"));
  const beach = sand.slice(0, sand.findIndex((g) => g.surface === "agua") >>> 0);
  for (let i = 1; i < beach.length; i++) assert.ok(Math.abs(beach[i].z - beach[i - 1].z) < 0.35, `${i}: ${beach[i - 1].z} y ${beach[i].z}`);
});
test("ninguna pared corta la autopista ni las avenidas", () => {
  data.tramos.forEach((leg, n) => leg.x.forEach((x, i) => { const g = groundAt(world, x, leg.y[i], leg.z[i], 0.5); assert.ok(g?.surface === "via" && Math.abs(g.z - leg.z[i]) < (crossesLeg(world, x, leg.y[i], n) ? 0.6 : 0.05), `${leg.id} ${i}`); }));
});
test("las calles no quedan enterradas", () => {
  for (const spot of world.spots) { const p = along(world, world.paths[spot.path], spot.s); assert.ok(groundAt(world, p.x, p.y, p.z, 1.5), `${spot.x},${spot.y}`); }
});
test("en el casco antiguo y camino de la playa cabe el F1 sin rozar casas", () => {
  const wide = world.paths.filter((p) => p.width === 10 || p.width === 12);
  assert.ok(wide.length > 20);
  for (const path of wide) for (let s = 0; s < path.length; s += 4) {
    const at = along(world, path, s);
    for (const side of [-4, 0, 4]) {
      const [x, y] = [at.x - Math.sin(at.heading) * side, at.y + Math.cos(at.heading) * side];
      assert.ok(!hitsHouse(world, x, y, groundAt(world, x, y, at.z, 3)?.z ?? at.z, 0.1), `casa en la calle: ${x.toFixed(0)}, ${y.toFixed(0)}`);
    }
  }
});
test("bajo un elevado se pasa, pero no por dentro del talud de una avenida", () => {
  const costa = data.tramos.find((t) => t.id === "costa");
  const under = heightAt(data, costa.x[340], costa.y[340]) + 0.5; // Elevado de El Cónsul
  assert.ok(groundAt(world, costa.x[340], costa.y[340], under, 1.6)?.z < costa.z[340] - 4);
  const airport = data.tramos.find((t) => t.id === "aeropuerto");
  assert.equal(groundAt(world, airport.x[848], airport.y[848], heightAt(data, airport.x[848], airport.y[848]) + 0.5, 1.6), null);
});
test("las casas frenan a quien camina y al coche", () => {
  const start = fresh();
  const house = world.houses.find(({ box: [a, b, c, d] }) => c - a > 12 && d - b > 12 && Math.hypot(a - start.me.x, b - start.me.y) < 900 && hitsHouse(world, (a + c) / 2, (b + d) / 2, 60, 0.3) && !hitsHouse(world, a - 6, (b + d) / 2, 60, 0.4) && groundAt(world, a - 6, (b + d) / 2, 60, 1).surface === "tierra");
  const cy = (house.box[1] + house.box[3]) / 2;
  let body = { x: house.box[0] - 6, y: cy, z: heightAt(data, house.box[0] - 6, cy) + 0.5, vz: 0, heading: 0, speed: 0 };
  for (let i = 0; i < 200; i++) body = stepWalker(world, body, { dx: 1, dy: 0, run: true, jump: false }, DT);
  assert.ok(!hitsHouse(world, body.x, body.y, body.z, 0.3) && body.x < house.box[2]);
});
test("se sube al coche, acelera, gira y se baja", () => {
  let game = useCar(world, { ...fresh(), me: { ...fresh().me, ...{ x: fresh().cars[0].x, y: fresh().cars[0].y } } });
  assert.equal(game.driving, 1);
  const straight = along(world, world.paths[0], 5000);
  game = { ...game, traffic: [], cars: game.cars.map((c) => (c.id === 1 ? { ...c, ...straight } : c)), me: { ...game.me, ...straight } };
  game = play(game, { ...still, y: 1 }, 2);
  assert.ok(game.me.speed > 15, `velocidad ${game.me.speed}`);
  game = play(game, { ...still, y: -1 }, 1.5);
  assert.equal(useCar(world, { ...game, cars: game.cars.map((c) => ({ ...c, speed: 0 })) }).driving, null);
  const car = newCar(9, "normal", { ...along(world, world.paths[0], 3000) });
  const left = Array.from({ length: 40 }).reduce((c) => stepCar(world, c, { gas: 1, steer: 1, hand: false }, DT).car, car);
  assert.ok(left.heading > car.heading + 0.1);
});
test("el mar flota a la persona y hunde el coche", () => {
  const swimmer = stepWalker(world, { x: 0, y: 6600, z: 0, vz: 0, heading: 0, speed: 0 }, { dx: 1, dy: 0, run: true, jump: false }, DT);
  assert.ok(swimmer.z > -1.5);
  let result = { car: newCar(9, "normal", { x: 0, y: 6600, z: 0, heading: 0 }), sunk: false };
  for (let i = 0; i < 60 && !result.sunk; i++) result = stepCar(world, result.car, { gas: 0, steer: 0, hand: false }, DT);
  assert.ok(result.sunk);
});
test("hay tráfico y gente cerca, se mueven y siguen a la vista", () => {
  const game = play(fresh(), still, 20);
  assert.ok(game.traffic.length > 8 && game.walkers.length > 8, `${game.traffic.length} coches, ${game.walkers.length} peatones`);
  assert.ok(game.traffic.some((r) => r.speed > 4) && game.traffic.every((r) => Number.isFinite(r.x + r.z)));
});
test("cada misión se puede cobrar y su meta está sobre suelo firme", () => {
  MISSIONS.forEach((mission, n) => {
    let game = startMission(fresh(), n);
    const world = worldOf(base, game);
    for (let guard = 0; game.mission !== null && guard < 8; guard++) {
      const spot = goalSpot(world, game);
      if (spot) {
        const ground = groundAt(world, spot.x, spot.y, spot.z, 1.5);
        assert.ok(ground && ground.surface !== "agua", `${mission.id}: meta sin suelo`);
        game = { ...game, me: { ...game.me, x: spot.x, y: spot.y, z: spot.z, speed: 0 } };
      } else game = { ...game, wanted: 0 };
      game = stepGame(world, game, still, DT, seeded());
    }
    assert.equal(game.money, mission.reward, mission.id);
  });
  assert.equal(giveUp(startMission(fresh(), 3)).mission, null);
});
test("el tiempo se acaba y la policía multa a quien se queda quieto", () => {
  const late = stepGame(world, { ...startMission(fresh(), numberOf("hotel")), step: 1, left: 0.01 }, still, DT, seeded());
  assert.equal(late.mission, null);
  const game = play({ ...fresh(), money: 500, wanted: 1 }, still, 60);
  assert.ok(game.wanted === 0, `sigue con ${game.wanted}`);
  const beside = fresh();
  const cop = newCar(50, "policia", { ...beside.me, x: beside.me.x + 5 });
  const fined = play({ ...beside, money: 500, wanted: 1, cars: [...beside.cars, cop] }, still, 4);
  assert.equal(fined.money, 400);
});
test("a toda velocidad se despista a la policía", () => {
  const random = seeded();
  let game = { ...fresh(), wanted: 2, driving: 1 };
  for (let t = 0; t < 60 && game.wanted; t += DT) {
    const at = { ...along(world, world.paths[0], 2000 + t * 70), speed: 70 };
    game = stepGame(world, { ...game, me: { ...game.me, ...at }, cars: game.cars.map((c) => (c.id === 1 ? { ...c, ...at } : c)) }, still, DT, random);
  }
  assert.equal(game.wanted, 0);
});
test("nadie camina por dentro de un coche", () => {
  const start = fresh();
  const [car] = start.cars;
  const game = stepGame(world, { ...start, me: { ...start.me, x: car.x + 0.2, y: car.y } }, still, DT, seeded());
  assert.ok(Math.hypot(game.me.x - car.x, game.me.y - car.y) > 1.2);
});
test("agachado va más lento y la patrulla lo ve desde menos lejos", () => {
  const walk = { ...still, y: 1 };
  const [up, low] = [fresh(), toggleCrouch(fresh())].map((g) => play({ ...g, traffic: [] }, walk, 1).me.speed);
  assert.ok(low > 0.5 && low < up);
  const cop = newCar(50, "policia", { ...fresh().me, x: fresh().me.x + 70 });
  const chased = { ...fresh(), wanted: 1, hidden: 1, cars: [cop] };
  assert.equal(stepGame(world, chased, still, DT, seeded()).hidden, 0);
  assert.ok(stepGame(world, toggleCrouch(chased), still, DT, seeded()).hidden > 1);
});
test("cada suceso tiene su sonido", () => {
  const game = fresh();
  assert.deepEqual(cuesBetween(game, game), []);
  assert.deepEqual(cuesBetween(game, { ...game, driving: 1 }), ["puerta"]);
  assert.deepEqual(cuesBetween(game, { ...game, money: 40 }), ["premio"]);
  assert.deepEqual(cuesBetween(game, { ...game, wanted: 1 }), ["alerta"]);
  assert.deepEqual(cuesBetween(startMission(game, numberOf("colonia")), giveUp(startMission(game, numberOf("colonia")))), []);
  assert.deepEqual(cuesBetween({ ...startMission(game, numberOf("hotel")), step: 1, left: 0.01 }, { ...game, mission: null, left: null }), ["fallo"]);
  const fast = { ...game, driving: 1, me: { ...game.me, speed: 30 } };
  assert.deepEqual(cuesBetween(fast, { ...fast, me: { ...fast.me, speed: -7 } }), ["choque"]);
});
test("cada misión empieza hablando y las frases son cortas", () => {
  for (const [id, { text, seconds }] of Object.entries(LINES)) assert.ok(text && seconds > 0.5 && seconds < 8, id);
  const free = fresh();
  MISSIONS.forEach((m, n) => { const { lines } = linesBetween(free, startMission(free, n)); assert.ok(lines.length && lines.every((id) => LINES[id]), m.id); });
  assert.deepEqual(linesBetween(free, free), { lines: [], cut: false });
  assert.deepEqual(linesBetween({ ...free, driving: 1 }, { ...free, driving: 1, wanted: 1 }).lines, ["policia-1"]);
  assert.deepEqual(linesBetween(free, { ...free, wanted: 1 }).lines, [], "a pie, la policía no habla de un coche");
  assert.deepEqual(linesBetween({ ...free, wanted: 1, caught: 2.49, money: 100 }, free), { lines: ["policia-2"], cut: true });
  for (const money of [0, 60, 200, 300]) assert.deepEqual(linesBetween({ ...free, wanted: 1, caught: 2.49, money }, free), { lines: money <= 100 ? ["policia-2"] : [], cut: true }, `multa de ${money}`);
  assert.deepEqual(linesBetween(startMission(free, 3), giveUp(startMission(free, 3))).lines, []);
  assert.match(linesBetween({ ...startMission(free, numberOf("hotel")), step: 1, left: 0.01 }, free).lines[0], /^pierde/);
  const race = tourMission(world, free, numberOf("carrera"));
  const at = (s) => ({ ...race, race: { ...race.race, s } });
  assert.deepEqual(linesBetween(at(race.race.marks[0] - 330), at(race.race.marks[0] - 310)).lines, ["giro"]);
});
test("las frases van una tras otra, sin pisarse, y saltar la escena las calla", () => {
  const free = fresh();
  const cup = { ...free, act: "copa", ceremony: 18 };
  let speech = stepSpeech(SILENCE, free, cup, DT);
  for (const [id, next] of [["copa-1", "copa-2"]]) {
    for (let t = 0; t < LINES[id].seconds; t += DT) { assert.equal(speech.id, id); speech = stepSpeech(speech, cup, cup, DT); }
    for (let t = 0; t < 0.6; t += DT) speech = stepSpeech(speech, cup, cup, DT);
    assert.equal(speech.id, next);
  }
  assert.ok(["copa-1", "copa-2"].reduce((sum, id) => sum + LINES[id].seconds + 0.4, 0) < 18, "caben en la entrega de la copa");
  assert.equal(stepSpeech(speech, cup, free, DT).id, null);
});
test("el narrador presenta la pista, da la salida, comenta en silencio y canta el resultado", () => {
  let game = tourMission(world, fresh(), numberOf("pista-candilejas"));
  let speech = stepSpeech(SILENCE, fresh(), game, DT);
  const heard = [speech.id];
  for (let t = 0; t < 200 && game.mission !== null; t += DT) {
    const sea = worldOf(base, game);
    const after = stepGame(sea, game, lapDriver(sea, game, 111), DT, seeded());
    speech = stepSpeech(speech, game, after, DT);
    if (speech.id && speech.id !== heard.at(-1)) heard.push(speech.id);
    game = after;
  }
  assert.equal(heard[0], "loc-pista-candilejas");
  assert.ok(heard.includes("mitad") && heard.includes("final") && heard.some((id) => id.startsWith("ya-")), heard.join());
  assert.equal(heard.at(-1), "gana-1");
  assert.ok(["lejos", "cerca", "detras"].includes(heard[heard.indexOf("mitad") + 1]), "la comentarista responde");
  assert.match(linesBetween({ ...game, mission: 1, begun: 1, race: game.race }, { ...game, won: false, begun: 1, race: game.race }).lines[0], /^pierde/);
});
test("al acabar una escena se oye el comienzo del desafío siguiente", () => {
  for (const [id, act] of [["colonia", "hotel"], ["hotel", "hotdog"], ["carrera", "hotel"]]) {
    const n = numberOf(id);
    const before = { ...fresh(), tour: n - 1, won: true, act, ceremony: DT / 2 };
    const after = stepGame(world, before, still, DT, seeded());
    assert.equal(after.mission, n);
    assert.equal(stepSpeech(SILENCE, before, after, DT).id, { carrera: "loc-carrera", hotel: "caracas-inicio" }[id] ?? `${id}-inicio`);
  }
});
test("repetir un desafío desde su primer paso corta la frase y la vuelve a decir", () => {
  const n = numberOf("colonia");
  const begun = tourMission(world, fresh(), n);
  const first = stepSpeech(SILENCE, fresh(), begun, DT);
  const again = stepSpeech(first, begun, tourMission(world, begun, n), DT);
  assert.ok(again.id === "colonia-inicio" && again.at === 0 && again.turn === first.turn + 1);
});
test("en el recorrido las escenas de premio empiezan solas, sin manejar ni caminar", () => {
  for (const id of ["colonia"]) {
    const n = numberOf(id);
    let game = stepGame(world, tourMission(world, fresh(), n), still, DT, seeded());
    assert.equal(game.act, MISSIONS[n].goals[0].act);
    assert.equal(game.driving, null);
    game = play(game, still, 30);
    assert.ok(game.done.includes(id) && game.tour === n + 1, `${id} no acaba sola`);
  }
});
test("marcha atrás en la salida, los metros de carrera no se disparan y se recuperan", () => {
  const begin = tourMission(world, fresh(), numberOf("carrera"));
  let game = { ...begin, race: { ...begin.race, wait: -1 } };
  const { path } = game.race;
  const { heading, x, y, z } = along(world, path, 0);
  const put = (metres) => { // detrás de la salida, en línea recta
    const at = { x: x + Math.cos(heading) * metres, y: y + Math.sin(heading) * metres, z, heading, speed: 0 };
    game = { ...game, race: { ...game.race, ...stepRace(world, game.race, { ...game.me, ...at }, undefined, DT).race, rivals: [] } };
  };
  for (let metres = 0; metres > -60; metres -= 0.3) put(metres);
  for (let i = 0; i < 90; i++) put(-60);
  assert.ok(Math.abs(game.race.s + 60) < 1, `${game.race.s} m`);
  put(5);
  assert.ok(Math.abs(game.race.s - 5) < 1, `${game.race.s} m`);
});
test("recolocar el coche a toda velocidad no suena ni se ve como un choque", () => {
  const base = fresh();
  const fast = { ...base, driving: 1, me: { ...base.me, speed: 60 }, cars: base.cars.map((c) => (c.id === 1 ? { ...c, speed: 60, vx: 60 } : c)) };
  const crash = { ...fast, me: { ...fast.me, speed: -7 }, cars: fast.cars.map((c) => ({ ...c, speed: -7 })) };
  const jolt = (before, after) => {
    const effects = createEffects(new Scene());
    for (const game of [before, after]) effects.drive({ ...game.cars[0], slip: 9, f1: true, paved: true, scrape: 0, placed: game.placed }, DT);
    return effects.jolt();
  };
  assert.deepEqual(cuesBetween(fast, crash), ["choque"]);
  assert.ok(jolt(fast, crash) > 0);
  const race = tourMission(world, fast, numberOf("carrera"));
  const racing = { ...race, me: { ...race.me, speed: 60 }, cars: race.cars.map((c) => ({ ...c, speed: 60 })) };
  for (const [name, before, after] of [["R", fast, recover(world, fast)], ["R en carrera", racing, recover(world, racing)], ["repetir", racing, tourMission(world, racing, numberOf("carrera"))], ["saltar", fast, tourMission(world, { ...fast, tour: 2 }, 3)]]) {
    assert.ok(!cuesBetween(before, after).includes("choque"), name);
    assert.equal(jolt(before, after), 0, name);
  }
});
test("solo se lee en voz alta con una voz en inglés del propio equipo", () => {
  const param = () => ({ value: 0, setTargetAtTime(value) { this.value = value; }, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ gain: param(), frequency: param(), Q: param(), detune: param(), playbackRate: param(), pan: param(), connect: (to) => to, disconnect() {}, start() {}, stop() {} });
  class FakeAudio {
    sampleRate = 8000; currentTime = 0; state = "running"; destination = node();
    createBuffer = (_, length) => ({ duration: length / 8000, copyToChannel() {}, getChannelData: () => new Float32Array(length) });
    createGain = node; createDynamicsCompressor = node; createAnalyser = node; createConvolver = node; createBufferSource = node; createBiquadFilter = node; createOscillator = node; createWaveShaper = node; createStereoPanner = node;
    close = async () => {};
  }
  const names = ["AudioContext", "fetch", "speechSynthesis", "SpeechSynthesisUtterance"];
  const real = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  const spoken = [];
  const voices = [{ lang: "en-GB", localService: false }];
  const fakes = [FakeAudio, () => new Promise(() => {}), { cancel() {}, getVoices: () => voices, speak: (said) => spoken.push(said.text) }, class { constructor(text) { this.text = text; } }];
  names.forEach((name, i) => Object.defineProperty(globalThis, name, { value: fakes[i], configurable: true, writable: true }));
  try {
    const [game, sound] = [fresh(), createSound(data)];
    const say = (id, turn) => sound.update(game, 0, DT, { id, at: 0, turn, next: [] });
    say("giro", 1);
    assert.deepEqual(spoken, [], "una voz de internet no se usa");
    voices.push({ lang: "en-US", localService: true });
    say("giro", 2);
    say("giro", 2);
    assert.deepEqual(spoken, [LINES.giro.text], "se lee una vez");
  } finally {
    names.forEach((name, i) => (real[i] ? Object.defineProperty(globalThis, name, real[i]) : delete globalThis[name]));
  }
});
test("al cerrar el mundo se liberan también el humo y las chispas", () => {
  const scene = new Scene();
  createEffects(scene);
  let freed = 0;
  scene.traverse((o) => o.geometry?.addEventListener("dispose", () => freed++));
  disposeScene(scene, { dispose() {} });
  assert.equal(freed, 4); // humo, fuego, chispas y marcas
});
test("pasar rozando a un coche da premio una sola vez", () => {
  const game = play(useCar(world, fresh()), still, 0.1);
  const mine = game.cars.find((c) => c.id === game.driving);
  const [c, s] = [Math.cos(mine.heading), Math.sin(mine.heading)];
  const quick = { ...game, noticeFor: 0, cars: game.cars.map((k) => (k === mine ? { ...k, vx: c * 45, vy: s * 45, speed: 45 } : k)) };
  const rider = { id: 900, path: 0, s: 50, way: 1, lane: 1, speed: 0, cruise: 0, stun: 0, aside: 0, dodge: false, held: 0, colour: 1, heading: mine.heading, z: mine.z, x: mine.x - c * 2 - s * 3.5, y: mine.y - s * 2 + c * 3.5 };
  assert.equal(shave({ ...quick, traffic: [rider] }).money, quick.money + NEAR_MISS);
  assert.equal(shave(shave({ ...quick, traffic: [rider] })).money, quick.money + NEAR_MISS);
  assert.equal(shave({ ...quick, traffic: [{ ...rider, held: 0.1 }] }).money, quick.money);
  assert.equal(shave({ ...game, traffic: [rider] }).money, game.money);
});
test("los bucles del motor se cruzan sin saltos de volumen", () => {
  for (let hz = 100; hz < 700; hz += 10) {
    const parts = blend([365, 522], hz);
    assert.ok(Math.abs(parts.reduce((a, b) => a + b * b, 0) - 1) < 1e-9, `${hz} Hz`);
  }
  assert.deepEqual(blend([], 300), []);
});
test("el motor sube y baja marchas sin dudar y no pasa del corte", () => {
  for (const spec of Object.values(MOTORS)) {
    const changes = (speeds) => { let [gear, count] = [0, 0]; for (const v of speeds) { const next = nextGear(gear, v, spec.gears); count += next !== gear; gear = next; const hz = firing(spec, v, gear, 1); assert.ok(hz >= spec.idle && hz <= spec.limit); } return [gear, count]; };
    const top = spec.gears.length - 1;
    const up = Array.from({ length: 1000 }, (_, i) => (i / 1000) * spec.gears[top]);
    assert.deepEqual(changes(up), [top, top]);
    assert.deepEqual(changes([...up, ...up.toReversed()]), [0, top * 2]);
    const loop = engineLoop(24000, spec.refs[1], spec, seeded());
    assert.ok(loop.every(Number.isFinite) && Math.max(...loop.map(Math.abs)) < 2);
    assert.ok(Math.abs(loop[0] - loop.at(-1)) < 0.4, "el bucle da un chasquido al repetirse");
  }
});
test("el F1 llega a 400 km/h en una recta, y no más", () => {
  const path = world.paths[data.tramos.findIndex((t) => t.id === "bajada")];
  let [s, car, metres] = [10500, null, 0];
  for (let t = 0; t < 14; t += DT) {
    const p = along(world, path, s);
    const v = car?.speed ?? 0;
    car = stepCar(world, { ...newCar(1, "f1", p), speed: v, vx: Math.cos(p.heading) * v, vy: Math.sin(p.heading) * v }, { gas: 1, steer: 0, hand: false }, DT).car;
    s += car.speed * DT;
    if (car.speed * 3.6 < 399.5) metres = s - 10500;
  }
  assert.equal(Math.round(car.speed * 3.6), 400);
  assert.ok(metres < 1000, `tarda ${metres.toFixed()} m`);
});
test("los caminos nuevos llegan en coche y el pueblo no los pisa", () => {
  for (const path of world.paths.slice(-2)) {
    for (let s = 0; s < path.length; s += 4) { const p = along(world, path, s); assert.ok(!hitsHouse(world, p.x, p.y, p.z + 5, 1.6), `casa en ${p.x},${p.y}`); }
    let car = newCar(1, "normal", along(world, path, 3));
    let s = 3;
    for (let t = 0; t < 400 && s < path.length - 12; t += DT) {
      while (s < path.length && Math.hypot(along(world, path, s).x - car.x, along(world, path, s).y - car.y) < 9) s += 2;
      const to = along(world, path, s);
      const turn = Math.atan2(to.y - car.y, to.x - car.x) - car.heading;
      const off = Math.atan2(Math.sin(turn), Math.cos(turn));
      car = stepCar(world, car, { gas: car.speed < (Math.abs(off) > 0.3 ? 5 : 14) ? 1 : 0, steer: Math.max(-1, Math.min(1, off * 3)), hand: false }, DT).car;
    }
    assert.ok(s >= path.length - 12, `atascado en ${car.x.toFixed()},${car.y.toFixed()} a ${s} de ${path.length.toFixed()}`);
  }
  for (const { box } of world.houses.slice(-14, -2)) assert.equal(world.houses.slice(0, -14).filter((h) => h.box[0] < box[2] && h.box[2] > box[0] && h.box[1] < box[3] && h.box[3] > box[1]).length, 0);
});
test("cada escena se hace a pie, en su sitio, y termina sola", () => {
  for (const [id, step] of [["colonia", 0], ["colonia", 1], ["hotel", 2]]) {
    const begun = { ...startMission(fresh(), numberOf(id)), step };
    const spot = goalSpot(world, begun);
    assert.ok(!hitsHouse(world, spot.x, spot.y, spot.z, 0.5), `${id} dentro de una pared`);
    const near = { ...begun, me: { ...begun.me, ...spot, x: spot.x - 1.5 } };
    assert.equal(stepGame(world, { ...near, driving: 1, cars: near.cars.map((c) => ({ ...c, ...spot })) }, still, DT, seeded()).act, null);
    const scene = stepGame(world, near, still, DT, seeded());
    assert.equal(scene.act, MISSIONS[scene.mission ?? numberOf(id)].goals[step].act);
    const { x, y } = play(scene, { ...still, y: 1 }, 1).me;
    assert.ok(x === scene.me.x && y === scene.me.y);
    assert.equal(play(scene, still, scene.ceremony + 1).act, null);
  }
});
test("en el hotel cantan la canción entera antes del fin del día", () => {
  assert.equal(songTime({ act: "hotel", ceremony: INSIDE + 1 }), null);
  assert.equal(songTime({ act: "fresas", ceremony: 5 }), null);
  assert.equal(songTime({ act: "hotel", ceremony: INSIDE }), 0);
  assert.ok(songTime({ act: "hotel", ceremony: 5 }) >= SONG_SECONDS - 1e-9, "el fundido corta la canción");
  assert.ok(beatAt(0) === 0 && beatAt(SONG_SECONDS) === 96);
  const door = { ...fresh(), act: "hotel", ceremony: INSIDE + 0.01 };
  assert.deepEqual(cuesBetween(door, { ...door, ceremony: INSIDE - 0.01 }), ["karaoke"]);
});
test("al acabar la canción aplauden hasta que vuelve el juego", () => {
  const at = (ceremony) => applauseAt({ act: "hotel", ceremony });
  assert.equal(at(ENDING + 0.5), 0, "tapa la canción");
  assert.equal(at(ENDING - 0.1), 1);
  assert.ok(at(1) > 0 && at(1) < at(2), "no se apaga poco a poco");
  assert.equal(applauseAt({ act: "fresas", ceremony: 3 }), 0);
});
test("las escenas se pueden saltar y la del hotel acaba con el fin del día", () => {
  const game = fresh();
  assert.equal(skipAct(game), game);
  const eating = skipAct({ ...game, act: "fresas", ceremony: 6 });
  assert.ok(eating.act === null && eating.ceremony === 0);
  for (const ceremony of [INSIDE + 3, INSIDE - 20]) { // en la puerta y a media canción
    const before = { ...game, act: "hotel", ceremony };
    const after = skipAct(before);
    assert.ok(after.act === "hotel" && after.ceremony === ENDING && !canSkip(after));
    assert.deepEqual(cuesBetween(before, after), []);
    assert.equal(play(after, still, ENDING + 1).act, null);
  }
});
test("el tráfico va apoyado en su carril, también en ladera", () => {
  let checked = 0;
  for (const [x, y] of [[4380, 4812], [2465, 4350], [512, 4897], [3677, -4323], [1700, -5148]]) {
    const at = nearestSpot(world, x, y);
    const game = play({ ...fresh(), me: { ...fresh().me, ...at } }, still, 4);
    for (const r of game.traffic) { const g = groundAt(world, r.x, r.y, r.z, 0.5); checked++; assert.ok(g && Math.abs(g.z - r.z) < 0.02, `${r.x.toFixed()},${r.y.toFixed()}: ${g?.z} y va a ${r.z}`); }
  }
  assert.ok(checked > 30);
});
test("la defensa de la autopista aguanta por los dos lados", () => {
  for (const id of ["subida", "bajada"]) {
    const n = data.tramos.findIndex((t) => t.id === id);
    const path = world.paths[n];
    for (let s = 200; s < path.length - 400; s += 170) for (const aside of [-0.6, 0.6]) {
      const p = along(world, path, s);
      const i = legAt(world, p).i;
      if (aside > 0 && world.openings[n].some(([from, to]) => i >= from - 14 && i <= to + 1)) continue;
      const heading = p.heading + aside;
      let car = { ...newCar(1, "f1", { ...p, heading }), speed: 60, vx: Math.cos(heading) * 60, vy: Math.sin(heading) * 60 };
      for (let k = 0; k < 40; k++) {
        car = stepCar(world, car, { gas: 1, steer: 0, hand: false }, DT).car;
        assert.ok(legAt(world, car) && groundAt(world, car.x, car.y, car.z, 1)?.surface === "via", `${id}: se salió en ${s} m`);
      }
    }
  }
});
test("un coche golpeado se aparta y no deja atascado a quien empuja", () => {
  let hits = 0;
  for (const [x, y] of [[4380, 4812], [2465, 4350], [512, 4897], [3677, -4323], [-3010, 4608]]) {
    const at = nearestSpot(world, x, y);
    const around = play({ ...fresh(), me: { ...fresh().me, ...at } }, still, 2);
    // Por detrás y cruzado por delante, como en un trompo.
    for (const [rider, from, turn] of around.traffic.slice(0, 4).flatMap((r) => [[r, Math.PI, 0], [r, -0.6, 2.2]])) {
      const [c, s] = [Math.cos(rider.heading + from), Math.sin(rider.heading + from)];
      const behind = { x: rider.x + c * 3.4, y: rider.y + s * 3.4, z: rider.z, heading: rider.heading + turn };
      if (!groundAt(world, behind.x, behind.y, behind.z, 1)) continue;
      const f1 = newCar(1, "f1", behind);
      let game = { ...around, tour: 0, noticeFor: 99, driving: 1, me: { ...around.me, ...behind }, cars: [f1], traffic: [{ ...rider, speed: 0, stun: 3 }] };
      let stuck = 0;
      for (let t = 0; t < 5; t += DT) {
        game = stepGame(world, game, { ...still, y: 1 }, DT, seeded());
        const mine = game.traffic.find((r) => r.id === rider.id);
        if (mine && mine.stun > 3.95) stuck += DT;
      }
      if (stuck) hits++;
      assert.ok(stuck < 2, `pegado ${stuck.toFixed(1)} s en ${rider.x.toFixed()},${rider.y.toFixed()}`);
    }
  }
  assert.ok(hits > 8, `solo ${hits} golpes`);
});
test("se cambia al amigo a pie y se elige a cualquiera de los doce", () => {
  const game = fresh();
  const next = switchPerson(game);
  assert.ok(next.who === game.pal && next.pal === game.who && next.me === game.mate);
  for (const id of CHARACTERS) { const chosen = choose(game, id); assert.ok(chosen.who === id && chosen.pal !== id); }
  const racing = tourMission(world, game, 0);
  assert.equal(switchPerson(racing).who, racing.who, "en plena carrera no");
});
test("Yanero corre contra once bots distintos en todas las pistas y todos se mueven", () => {
  const races = MISSIONS.flatMap((m, n) => (m.goals[0].race ? [n] : []));
  assert.equal(races.length, 8);
  for (const n of races) {
    const begin = tourMission(world, newGame(world, { money: 0, done: [] }, "yanero"), n);
    assert.equal(begin.race.rivals.length, RACERS - 1);
    assert.deepEqual([...begin.race.rivals.map((r) => r.who), "yanero"].toSorted(), [...CHARACTERS].toSorted(), MISSIONS[n].id);
    const all = [begin.me, ...begin.race.rivals];
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 4.6, `${MISSIONS[n].id}: dos coches montados en la salida`)));
    const after = play(begin, still, 15);
    after.race.rivals.forEach((r, i) => assert.ok(r.s - begin.race.rivals[i].s > 60, `${MISSIONS[n].id}: ${r.who} no corre`));
    for (const a of after.race.rivals) for (const b of after.race.rivals) assert.ok(a === b || Math.hypot(a.x - b.x, a.y - b.y) > 1.9, `${MISSIONS[n].id}: ${a.who} encima de ${b.who}`);
  }
});
test("nada menciona anillos, bodas ni marcas reales", () => {
  const texts = JSON.stringify([MISSIONS, LINES, ROSTER]);
  assert.doesNotMatch(texts, /[¡¿ñ]|\b(carrera|pista|vuelta|coche) /i, "queda texto en español");
  assert.doesNotMatch(texts, /anillo|boda|matrimonio|bendici|cura\b|wedding|marriage|bless|\brings?\b|liquor|ferrari|mercedes|red bull|mclaren|f[oó]rmula|grand prix|monza|silverstone|\bf1\b/i);
});
test("un paso de juego cuesta poco", () => {
  let game = play(fresh(), still, 5);
  const before = performance.now();
  for (let i = 0; i < 300; i++) game = stepGame(world, game, still, DT);
  const each = (performance.now() - before) / 300;
  console.log(`paso: ${each.toFixed(2)} ms`);
  assert.ok(each < 8);
});
test("la boca sigue la voz: cerrada en los silencios y abierta al cantar", () => {
  for (const id of CHARACTERS) for (const quiet of [-1, 0.2, 4, 54, SONG_SECONDS, SONG_SECONDS + 3]) assert.equal(voiceAt(quiet, id), 0, `${id}, segundo ${quiet}`);
  const sings = (id, from, to) => { for (let t = from; t < to; t += 0.05) if (voiceAt(t, id) > 0.4) return true; return false; };
  for (const id of CHARACTERS) for (const from of [5, 7.5, 10, 12.5, 22.5, CHORUS, 50]) assert.ok(sings(id, from, from + 2), `${id} canta en el segundo ${from}`);
  assert.deepEqual(CHARACTERS.filter((id) => sings(id, 15.2, 17)).toSorted(), ["meymey", "yanero"], "empiezan dos y se suman los demás");
  for (let t = 0; t < SONG_SECONDS; t += 0.01) for (const id of CHARACTERS) assert.ok(voiceAt(t, id) >= 0 && voiceAt(t, id) <= 1);
  for (const [at, text] of LYRICS) assert.ok(lyricAt(at + 1) === text && CHARACTERS.some((id) => sings(id, at, at + 2)), text);
  for (const quiet of [3, 54, SONG_SECONDS]) assert.equal(lyricAt(quiet), null);
});
const { TRACKS, lapOf, DECK, HALF } = await import("../../src/components/sites/super-f1/tracks.ts");
const { withTrack } = await import("../../src/components/sites/super-f1/world.ts");
const LENGTHS = { "pista-vasito": 5793, "pista-candilejas": 7004, "pista-puerto-viejo": 5891, "pista-yachting": 6201, "pista-mare": 4309, "pista-marina": 3337 * 1.3, "pista-caleta": 4192 }; // m
/** Conduce una vuelta con la vista puesta en las curvas que vienen. */
const lapDriver = (sea, game, top) => {
  const { path, s } = game.race;
  const { me } = game;
  const to = along(sea, path, s + 6 + me.speed * 0.3);
  const angle = Math.atan2(to.y - me.y, to.x - me.x) - me.heading;
  return { ...still, x: Math.max(-1, Math.min(1, -Math.atan2(Math.sin(angle), Math.cos(angle)) * 3)), y: tooFast(sea, game.race, me.speed) ? -1 : me.speed < top ? 1 : 0 };
};
/** Un robot que juega con las mismas teclas: sigue la calle, frena, baja y camina hasta la meta. */
let [road, mark, since, from] = [-1, 0, 0, { x: 0, y: 0 }];
const pilot = (game) => {
  const goal = MISSIONS[game.mission ?? 0].goals[game.step];
  const spot = game.mission === null ? null : goalSpot(world, game);
  const leg = goal.leg ? world.data.tramos.findIndex((t) => t.id === goal.leg[0]) : -1;
  if (game.ceremony || (!spot && !goal.escape)) return still;
  if (game.race) {
    const { path, s } = game.race;
    const { me } = game;
    const to = along(world, path, s + 5 + me.speed * 0.4);
    const angle = Math.atan2(to.y - me.y, to.x - me.x) - me.heading;
    const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
    const bend = Math.max(...[10, 25, 50, 80].map((d) => Math.abs(Math.sin((along(world, path, s + d).heading - along(world, path, s).heading) / 2))));
    return { ...still, x: Math.max(-1, Math.min(1, -turn * 2.5)), y: me.speed < Math.max(8, 60 * (1 - bend * 2.6)) ? 1 : -1 };
  }
  // A pie, si algo le corta el paso (su propio coche), lo rodea.
  since += 1;
  if (since % 30 === 0) from = { x: game.me.x, y: game.me.y, stuck: Math.hypot(game.me.x - from.x, game.me.y - from.y) < 0.6 };
  if (game.driving === null) return { ...still, y: 1, view: Math.atan2(spot.y - game.me.y, spot.x - game.me.x) + (from.stuck ? 1.4 : 0) };
  const n = goal.escape ? world.data.tramos.findIndex((t) => t.id === "regreso") : leg >= 0 ? leg : nearestSpot(world, spot.x, spot.y).path;
  const path = world.paths[n];
  let [at, least] = [0, Infinity];
  const known = road === n && Math.hypot(along(world, path, mark).x - game.me.x, along(world, path, mark).y - game.me.y) < 40;
  for (let s = known ? Math.max(0, mark - 40) : 0; s <= (known ? Math.min(path.length, mark + 40) : path.length); s += 4) { const p = along(world, path, s); const d = Math.hypot(p.x - game.me.x, p.y - game.me.y); if (d < least) [at, least] = [s, d]; }
  [road, mark] = [n, at];
  const away = spot ? Math.hypot(spot.x - game.me.x, spot.y - game.me.y) : 1e4;
  const forward = path.oneWay || Math.cos(game.me.heading - along(world, path, at).heading) > 0;
  const speed = game.me.speed;
  const to = along(world, path, Math.max(0, Math.min(path.length, at + (forward ? 1 : -1) * (7 + speed * 0.55))));
  const aim = away < 14 && spot ? spot : to;
  const turn = Math.atan2(Math.sin(Math.atan2(aim.y - game.me.y, aim.x - game.me.x) - game.me.heading), Math.cos(Math.atan2(aim.y - game.me.y, aim.x - game.me.x) - game.me.heading));
  const bend = Math.max(...[25, 50, 80].map((d) => Math.abs(Math.sin((along(world, path, Math.min(path.length, at + d)).heading - along(world, path, at).heading) / 2))));
  const top = goal.leg || goal.escape ? Math.max(14, 60 * (1 - bend * 2.6)) : Math.min(14, 3 + away * 0.12);
  return { ...still, x: Math.max(-1, Math.min(1, -turn * 2)), y: speed < top ? 1 : -1 };
};
/** Juega un recorrido con el robot. Devuelve cómo acaba, los segundos de cada desafío y las patrullas que llegó a ver. */
const robotTour = (game) => {
  let n = Number(process.env.SEMILLA ?? 7); // otra semilla, otro tráfico
  const random = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const took = MISSIONS.map(() => 0);
  let [quiet, cops, chased] = [0, 0, 0];
  for (let t = 0; t < 1500 && game.tour < MISSIONS.length; t += DT) {
    took[game.tour] += DT;
    if (took[game.tour] > 200) { console.log("atascado", MISSIONS[game.tour].id, game.step, game.me, goalSpot(worldOf(base, game), game)); game = tourMission(base, game, nextTour(game), game.express); continue; }
    const goal = game.mission === null ? null : MISSIONS[game.mission].goals[game.step];
    const world = worldOf(base, game);
    const spot = goal && goalSpot(world, game);
    if (goal?.act && game.driving !== null && !game.ceremony && (Math.hypot(spot.x - game.me.x, spot.y - game.me.y) < 13 || quiet > 3) && Math.abs(game.me.speed) < 6) game = useCar(world, game);
    quiet = game.driving !== null && Math.abs(game.me.speed) < 1 ? quiet + DT : 0;
    if (quiet > 2 && !(game.race?.wait > 0) && game.mission !== null && !MISSIONS[game.mission].goals[game.step].act) [game, quiet] = [recover(world, game), 0]; // la tecla R
    game = stepGame(world, game, game.grand === null ? pilot(game) : lapDriver(world, game, 111), DT, random);
    const near = game.cars.filter((c) => c.kind === "policia" && Math.hypot(c.x - game.me.x, c.y - game.me.y) < 45).length;
    cops = Math.max(cops, near);
    chased += near ? DT : 0;
  }
  console.log(MISSIONS.flatMap((m, n) => (took[n] ? `${m.id} ${Math.round(took[n])} s` : [])).join(", "), "total", Math.round(took.reduce((a, b) => a + b) / 60 * 10) / 10, "min");
  return { game, cops, chased, seconds: took.reduce((a, b) => a + b) };
};
test("un robot juega el recorrido entero seguido", () => {
  const { game } = robotTour(tourMission(world, fresh(), tourStart(fresh())));
  assert.deepEqual(MISSIONS.filter((m) => !game.done.includes(m.id)).map((m) => m.id), []);
  assert.equal(game.tour, MISSIONS.length);
});
test("el recorrido corto dura unos cinco minutos, con persecución, y acaba con la copa", () => {
  const { game, cops, chased, seconds } = robotTour(tourMission(world, fresh(), EXPRESS[0], true));
  assert.deepEqual(game.done, ["pista-vasito", "hotel", "carrera"]);
  assert.equal(game.tour, MISSIONS.length);
  console.log(`persecución: ${cops} patrullas cerca, ${chased.toFixed()} s`);
  assert.ok(cops >= 2 && chased > 25, "la policía aprieta casi todo el camino");
  assert.ok(seconds < 330, `dura ${seconds.toFixed()} s`);
});
test("en el recorrido corto, de la meta se sale en el acto a competir hacia Caracas", () => {
  const begin = tourMission(world, fresh(), EXPRESS[0], true);
  const sea = worldOf(world, begin);
  const end = along(sea, begin.race.path, begin.race.finish - 1);
  const at = { x: end.x, y: end.y, z: end.z, heading: end.heading, speed: 60 };
  let game = { ...begin, me: { ...begin.me, ...at }, cars: begin.cars.map((c) => ({ ...c, ...at, vx: Math.cos(end.heading) * 60, vy: Math.sin(end.heading) * 60 })), race: { ...begin.race, wait: 0, s: begin.race.finish - 1 } };
  for (let t = 0; t < 1 && game.race; t += DT) game = stepGame(sea, game, still, DT, seeded());
  assert.deepEqual([game.mission, game.grand, game.race, game.pack?.rivals.length], [numberOf("hotel"), null, null, 11]);
  assert.ok(game.done.includes("pista-vasito") && game.money > begin.money && game.me.speed > 20 && game.wanted > 0);
  assert.ok(game.pack.finish - game.pack.s > 1500);
});
test("en el recorrido corto los doce corren también hasta Caracas", () => {
  let game = tourMission(world, fresh(), numberOf("hotel"), true);
  let [near, longest] = [0, 0];
  for (let t = 0; t < 200 && !game.act; t += DT) {
    game = stepGame(world, game, pilot(game), DT, seeded());
    if (!game.pack) continue;
    assert.equal(game.pack.rivals.length, 11);
    assert.equal(game.traffic.length, 0);
    longest += DT;
    near = Math.max(near, game.pack.rivals.filter((r) => Math.hypot(r.x - game.me.x, r.y - game.me.y) < 150).length);
  }
  assert.ok(near === 11 && longest > 15, `${near} cerca durante ${longest.toFixed()} s`);
  assert.deepEqual([game.act, game.pack], ["hotel", null]);
});
test("los once rivales llegan a 350 km/h en una recta", () => {
  let game = tourMission(world, fresh(), numberOf("pista-yachting"));
  const sea = worldOf(world, game);
  const fastest = game.race.rivals.map(() => 0);
  for (let t = 0; t < 150 && game.mission !== null; t += DT) {
    game = stepGame(sea, game, lapDriver(sea, game, 111), DT, seeded());
    game.race.rivals.forEach((r, i) => { fastest[i] = Math.max(fastest[i], r.speed * 3.6); });
  }
  console.log("rivales, máxima:", fastest.map(Math.round).join(" "));
  assert.ok(Math.min(...fastest) >= 349 && Math.max(...fastest) <= 350.5);
});
test("el recorrido corto repite lo que se pierde y no cambia el largo", () => {
  const begin = tourMission(world, fresh(), EXPRESS[0], true);
  assert.ok(begin.race.finish - begin.race.s < 2300 && placeIn(begin.race) === RACERS);
  assert.equal(nextTour(begin), numberOf("hotel"));
  const again = play({ ...begin, mission: null, race: null, won: false }, still, 0.1);
  assert.deepEqual([again.tour, again.express], [EXPRESS[0], true]);
  assert.equal(tourMission(world, begin, EXPRESS[0]).race.s, 0, "en el largo la vuelta es entera");
  assert.equal(nextTour({ tour: 0, express: false }), 1);
});
test("en el paseo libre acompañan los otros once, cerca y en tierra firme", () => {
  const begin = keepToBeaches(world, fresh());
  const step = (game, input) => { const next = keepToBeaches(world, stepGame(world, game, input, DT, seeded())); return stepFriends(world, next, roaming(next), DT); };
  const start = step(begin, still);
  assert.deepEqual([start.who, ...start.friends.map((f) => f.who)].toSorted(), CHARACTERS.toSorted());
  for (const [name, drive] of [["recto", () => ({ ...still, y: 1 })], ["zigzag", (t) => ({ ...still, y: t % 9 < 7 ? 0.7 : -1, x: Math.sin(t / 2) })], ["parado", () => still]]) {
    const at = { x: -2500, y: 5265, z: 0, heading: Math.PI }; // en la pista del aeropuerto
    const z = groundAt(world, at.x, at.y, 100, 1).z;
    let game = { ...start, friends: [], me: { ...start.me, ...at, z }, cars: start.cars.map((c) => ({ ...c, ...at, z, vx: 0, vy: 0 })) };
    let [close, ahead, count] = [0, 0, 0];
    for (let t = 0; t < 40; t += DT) {
      game = step(game, drive(t));
      const { me } = game;
      for (const f of game.friends) {
        assert.ok(Number.isFinite(f.x) && f.z > -0.6, `${f.who} en el agua`);
        if (Math.hypot(f.x - me.x, f.y - me.y) < 50) close++;
        if ((f.x - me.x) * Math.cos(me.heading) + (f.y - me.y) * Math.sin(me.heading) > 3) ahead++;
        count++;
      }
    }
    console.log("amigos,", name, "cerca", (close / count).toFixed(2), "delante", (ahead / count).toFixed(2), "recorrido", Math.hypot(game.me.x - at.x, game.me.y - at.y).toFixed());
    assert.ok(close / count > 0.85 && ahead / count > 0.35, name);
  }
  const trip = tourMission(world, start, numberOf("hotel"));
  assert.equal(accompanied(trip), false);
  const racing = stepFriends(world, trip, accompanied(trip), DT);
  assert.deepEqual([racing.friends, rivalsIn(racing).length], [[], 11], "compiten los once, sin los del paseo");
});
test("en el recorrido largo los doce suben juntos a Caracas, sin patrullas", () => {
  let game = tourMission(world, fresh(), numberOf("hotel"));
  assert.deepEqual([game.pack.rivals.length, game.wanted, game.express], [11, 0, false]);
  assert.ok(game.left > 60 && game.me.speed > 20);
  for (let t = 0; t < 200 && !game.act; t += DT) {
    game = stepGame(world, game, pilot(game), DT, seeded());
    assert.equal(game.wanted, 0);
  }
  assert.deepEqual([game.act, game.pack], ["hotel", null]);
});
test("los otros once van también a la Colonia Tovar y meriendan alrededor", () => {
  let game = tourMission(world, fresh(), numberOf("colonia"));
  const acts = new Set();
  for (let t = 0; t < 60 && accompanied(game); t += DT) {
    const next = stepGame(world, game, pilot(game), DT, seeded());
    game = stepFriends(world, next, accompanied(next), DT);
    assert.equal(game.friends.length, accompanied(next) ? 11 : 0);
    if (accompanied(next)) assert.equal(rivalsIn(game).filter((f) => Math.hypot(f.x - game.me.x, f.y - game.me.y) < 70).length, 11);
    if (!snacking(game) || acts.has(game.act)) continue;
    acts.add(game.act);
    const guests = table(world, game, game.friends.map((f) => f.who).filter((who) => who !== game.pal));
    const all = [game.me, game.mate, ...guests];
    assert.equal(all.length, 12);
    for (const [n, a] of all.entries()) {
      assert.ok(!hitsHouse(world, a.x, a.y, a.z, 0.3) && Math.abs(a.z - game.me.z) < 1.5, `${n} no cabe`);
      for (const b of all.slice(n + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 0.6, "dos en el mismo sitio");
    }
  }
  assert.deepEqual([...acts], ["fresas", "hotdog"]);
});
test("el paseo libre no sale de las playas de las pistas", () => {
  const inside = ({ me }) => me.x >= BEACHES.west && me.x <= BEACHES.east && me.y >= BEACHES.south && me.y <= BEACHES.north;
  const begin = keepToBeaches(world, fresh());
  assert.ok(inside(begin) && begin.driving !== null && begin.me.z > 0, "empieza en las playas");
  for (const track of TRACKS) assert.ok(track.x > BEACHES.west && track.x < BEACHES.east, track.title);
  for (const beach of data.superficies.filter((a) => a.tipo === "playa")) assert.ok(beach.borde.every((v, i) => (i % 2 ? v > BEACHES.south && v < BEACHES.north : v > BEACHES.west && v < BEACHES.east)));
  for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    let game = { ...begin, cars: begin.cars.map((c) => ({ ...c, heading })) };
    for (let t = 0; t < 60; t += DT) { game = keepToBeaches(world, stepGame(world, game, { ...still, y: 1 }, DT, seeded())); assert.ok(inside(game)); }
  }
  const edge = { x: -2600, y: BEACHES.south - 1 };
  const held = keepToBeaches(world, { ...begin, me: { ...begin.me, ...edge }, cars: begin.cars.map((c) => ({ ...c, ...edge, vx: 3, vy: -9 })) });
  assert.deepEqual([held.me.y, held.cars[0].y, held.cars[0].vy, held.cars[0].vx], [BEACHES.south, BEACHES.south, 0, 3]);
  const trip = tourMission(world, fresh(), numberOf("hotel"));
  assert.equal(keepToBeaches(world, trip), trip, "los desafíos usan el mapa entero");
});
TRACKS.forEach((track, k) => {
  const n = numberOf(track.id);
  test(`${track.title}: tamaño real, vuelta cerrada y nada que la cruce`, () => {
    const lap = lapOf(track);
    const gaps = lap.map((p, i) => p.distanceTo(lap[(i + 1) % lap.length]));
    const long = gaps.reduce((a, b) => a + b);
    assert.ok(Math.abs(long / LENGTHS[track.id] - 1) < 0.03, `mide ${long.toFixed()} m`);
    assert.ok(Math.max(...gaps) < 7, "la vuelta se cierra sin huecos");
    const sea = withTrack(world, track);
    for (const p of lap) for (const side of [-HALF, 0, HALF]) {
      assert.ok(heightAt(world.data, p.x, p.y + side) < DECK - 1.2, "el cerro no asoma por el tablero");
      assert.ok(!hitsHouse(world, p.x, p.y + side, DECK, 2), "ninguna casa en medio");
      assert.deepEqual(groundAt(sea, p.x, p.y, DECK, 1), { z: DECK, surface: "via" });
    }
    assert.equal(withTrack(sea, null), world, "sin la pista queda el mundo de siempre");
    assert.notEqual(groundAt(world, lap[200].x, lap[200].y, DECK, 1)?.surface, "via", "sin elegirla no hay pista");
  });
  for (const [dt, top] of [[1 / 60, 111], [1 / 30, 111], [1 / 40, 45]]) test(`${track.title}: una vuelta a ${Math.round(top * 3.6)} km/h con pasos de ${dt.toFixed(3)} s se gana sin caer al mar`, () => {
    const random = seeded();
    let game = tourMission(world, fresh(), n);
    const [begin, sea] = [game, worldOf(world, game)];
    let [seconds, low, rescues, fast] = [0, Infinity, 0, 0];
    for (; game.mission !== null && seconds < 400; seconds += dt) {
      const before = game;
      game = stepGame(sea, game, lapDriver(sea, game, top), dt, random);
      low = Math.min(low, game.me.z);
      fast = Math.max(fast, game.me.speed);
      rescues += Number(game.race && game.act === null && game.placed > before.placed);
    }
    console.log(track.id, dt.toFixed(3), `${seconds.toFixed()} s, máxima ${(fast * 3.6).toFixed()} km/h, rescates ${rescues}, ventaja final ${(game.race.finish - Math.max(...game.race.rivals.map((r) => r.s))).toFixed()} m`);
    assert.equal(game.won, true, game.notice);
    assert.equal(rescues, 0);
    assert.ok(low > DECK - 0.3);
    assert.equal(game.act, null, "la copa se guarda para el final");
    assert.ok(game.done.includes(track.id));
    assert.equal(game.money - begin.money, track.reward);
    // Después de la copa se quita la pista y empieza el desafío siguiente.
    const after = play(game, still, 7);
    assert.deepEqual([after.grand, after.tour], [MISSIONS[n + 1].track ?? null, n + 1]);
    assert.notEqual(groundAt(worldOf(world, after), after.me.x, after.me.y, after.me.z, 1)?.surface, "agua");
    const back = leaveGrand(sea, begin);
    assert.deepEqual([back.grand, back.race, worldOf(sea, back)], [null, null, world]);
    assert.notEqual(groundAt(world, back.me.x, back.me.y, back.me.z, 1)?.surface, "agua");
  });
  test(`${track.title}: si gana un rival se repite, y desde ahí se puede ir a un desafío`, () => {
    let game = tourMission(world, fresh(), n);
    let seconds = 0;
    for (; game.mission !== null && seconds < 400; seconds += 0.05) game = stepGame(worldOf(world, game), game, still, 0.05, seeded());
    assert.match(game.notice, /You finished 12th/);
    console.log(track.id, `parado se pierde en ${seconds.toFixed()} s`);
    for (let t = 0; t < 6; t += 0.05) game = stepGame(worldOf(world, game), game, still, 0.05, seeded());
    assert.deepEqual([game.grand, game.mission], [k, n]);
    const story = tourMission(worldOf(world, game), game, numberOf("carrera"));
    assert.deepEqual([story.grand, story.mission, story.tour], [null, numberOf("carrera"), numberOf("carrera")]);
    assert.equal(story.race.path, world.circuit.path);
  });
  test(`${track.title}: el muro aguanta a 400 km/h y las calles no se tocan`, () => {
    const sea = withTrack(world, track);
    const begin = tourMission(world, fresh(), n);
    for (let s = 0; s < begin.race.finish; s += 130) for (const aside of [-0.5, 0.5]) {
      const p = along(sea, begin.race.path, s);
      const heading = p.heading + aside;
      const at = { x: p.x, y: p.y, z: p.z, heading, vz: 0, speed: 111 };
      const car = { ...begin.cars[0], ...at, vx: Math.cos(heading) * 111, vy: Math.sin(heading) * 111 };
      let game = { ...begin, me: at, mate: at, cars: [car], race: { ...begin.race, wait: -1, s } };
      for (let k = 0; k < 45; k++) { game = stepGame(sea, game, still, 1 / 30, seeded()); assert.ok(game.me.z > DECK - 0.5, `cayó en ${s} m`); }
    }
  });
});
test("cada pista va antes de un paseo y el recorrido acaba con la copa", () => {
  assert.deepEqual(MISSIONS.map((m) => m.id), ["pista-vasito", "pista-candilejas", "pista-puerto-viejo", "colonia", "pista-yachting", "pista-mare", "pista-marina", "hotel", "pista-caleta", "carrera"]);
});
test("la carrera espera la salida, se gana llegando primero y se repite si gana un rival", () => {
  const begin = tourMission(world, fresh(), numberOf("carrera"));
  assert.equal(begin.race.rivals.length, 11);
  const held = play(begin, { ...still, y: 1 }, 3);
  assert.ok(Math.hypot(held.me.x - begin.me.x, held.me.y - begin.me.y) < 0.5, "nadie sale antes de tiempo");
  let lost = begin;
  let seconds = 0;
  for (; lost.mission !== null && seconds < 300; seconds += DT) lost = stepGame(world, lost, still, DT, seeded());
  assert.match(lost.notice, /You finished 12th/);
  assert.ok(seconds > 100 && seconds < 260, `parado se pierde en ${seconds.toFixed()} s`);
  const again = play(lost, still, 6);
  assert.deepEqual([again.tour, again.mission], [numberOf("carrera"), numberOf("carrera")]);
  assert.ok(again.race.wait > 0 && again.race.rivals[0].speed === 0, "vuelve a la salida");
  // Alguien prudente, a 120 km/h como mucho, también puede ganar.
  let game = begin;
  let [worst, most] = [1, 0];
  for (let t = 0; game.mission !== null && t < 300; t += DT) {
    const input = pilot(game);
    game = stepGame(world, game, { ...input, y: game.me.speed > 33 ? 0 : input.y }, DT, seeded());
    worst = Math.max(worst, placeIn(game.race));
    for (const r of game.race.rivals) most = Math.max(most, Math.abs(r.side));
  }
  assert.equal(game.won, true, game.notice);
  assert.equal(worst, RACERS);
  assert.deepEqual(game.order.toSorted(), [...CHARACTERS].toSorted());
  assert.ok(game.order.indexOf(game.who) < 3, "quien gana está en el podio");
  assert.equal(game.act, "copa");
  assert.equal(game.driving, null);
  assert.ok(Math.hypot(game.me.x - begin.me.x, game.me.y - begin.me.y) < 12, "el podio está junto a la meta, que es la salida");
  assert.ok(game.me.z - groundAt(world, game.me.x, game.me.y, game.me.z, 2).z > 0.9, "sube al escalón más alto");
  assert.deepEqual(cuesBetween({ ...game, ceremony: game.ceremony - 8.8 }, { ...game, ceremony: game.ceremony - 9.2 }), ["confeti"]);
  assert.ok(world.circuit.marks[2] > 4000, "es una vuelta completa");
  assert.ok(most <= 2.7, "los rivales no se salen de la vía");
  assert.equal(giveUp(game).race, null);
  assert.equal(play(game, still, 40).tour, MISSIONS.length);
  assert.equal(useCar(world, begin).driving, begin.driving);
  // Quien no gira choca con la barrera: no puede seguir de largo.
  for (const wall of world.circuit.walls) {
    const back = 60;
    const at = { x: wall.x - Math.cos(wall.heading) * back, y: wall.y - Math.sin(wall.heading) * back, heading: wall.heading };
    const z = groundAt(world, at.x, at.y, wall.z + 8, 8).z;
    const [car] = begin.cars;
    const fast = { ...car, ...at, z, vx: Math.cos(wall.heading) * 60, vy: Math.sin(wall.heading) * 60, speed: 60 };
    const race = { ...begin.race, wait: -1 };
    const end = play({ ...begin, race, me: { ...begin.me, ...at, z }, cars: [fast] }, { ...still, y: 1 }, 4);
    const ahead = (end.me.x - wall.x) * Math.cos(wall.heading) + (end.me.y - wall.y) * Math.sin(wall.heading);
    assert.ok(ahead < 0 && ahead > -40, `quedó a ${ahead.toFixed(1)} m de la barrera`);
  }
});
test("en el recorrido se repite el desafío fallado y se puede saltar", () => {
  const timed = numberOf("hotel");
  const lost = play({ ...tourMission(world, fresh(), timed), step: 1, left: 0.01 }, still, 6);
  assert.equal(lost.tour, timed);
  assert.equal(lost.mission, timed);
  assert.equal(tourMission(world, lost, timed - 1).mission, timed - 1);
  assert.equal(tourMission(world, lost, MISSIONS.length).mission, null);
  assert.equal(startMission(lost, 0).tour, null);
});
test("en el recorrido un choque no llama a la policía; en juego libre, sí", () => {
  const crash = (tour) => {
    const base = fresh();
    const [f1] = base.cars;
    const wall = newCar(60, "normal", { ...f1, x: f1.x + Math.cos(f1.heading) * 3, y: f1.y + Math.sin(f1.heading) * 3 });
    const fast = { ...f1, speed: 20, vx: Math.cos(f1.heading) * 20, vy: Math.sin(f1.heading) * 20 };
    return stepGame(world, { ...base, tour, noticeFor: 9, driving: f1.id, cars: [fast, wall] }, still, DT, seeded()).wanted;
  };
  assert.equal(crash(null), 1);
  assert.equal(crash(0), 0);
});


test("el balcón sale hacia fuera de la casa y no deja puntos sin número", () => {
  const mesh = { position: [], normal: [], uv: [], colour: [] };
  ledge(mesh, new Vector2(0, 0), new Vector2(10, 0), [0.1, 0.9], [3, 4], 1.1, new Color(0xffffff));
  assert.ok(Object.values(mesh).flat().every(Number.isFinite));
  // Casa al norte de una pared hacia el este: fuera es el sur, que en 3D es +z.
  assert.equal(Math.max(...mesh.position.filter((_, i) => i % 3 === 2)), 1.1);
  assert.equal(Math.min(...mesh.position.filter((_, i) => i % 3 === 2)), 0);
});
