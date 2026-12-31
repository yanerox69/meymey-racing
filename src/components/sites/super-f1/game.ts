// Reglas del mundo abierto: tráfico, peatones, policía, misiones y dinero. Nadie muere: los peatones se apartan y la policía multa.
import { CALM, footwork, stepBrawl, type Fighter } from "./brawl";
import { heightAt } from "./landscape";
import { HOTDOGS, HOTEL, HOTEL_DOOR, STRAWBERRIES } from "./places";
import type { Friend } from "./friends";
import { friendOf, ROSTER, type CharacterId } from "./roster";
import { ENDING, INSIDE } from "./song";
import { finishers, newPack, newRace, nextMark, ordinal, placeIn, PODIUM, RESCUE, standings, stepPack, stepRace, type Race } from "./race";
import { TRACKS } from "./tracks";
import { along, angleTo, freeGround, groundAt, joinKey, legAt, nearestSpot, newCar, stepCar, stepWalker, type Body, type Car, type World, withTrack } from "./world";

export type Who = CharacterId;
export type Input = { x: number; y: number; view: number; run: boolean; jump: boolean };
type Rider = { id: number; path: number; s: number; way: 1 | -1; lane: number; speed: number; cruise: number; stun: number; /** Metros que se ha corrido de su carril al centro de la calle, y si lo está haciendo por un golpe. */ aside: number; dodge: boolean; /** Segundos que lleva tocando a quien juega. */ held: number; colour: number; x: number; y: number; z: number; heading: number };
type Walker = { id: number; path: number; s: number; way: 1 | -1; side: 1 | -1; dodge: number; pace: number; colour: number; x: number; y: number; z: number; heading: number; /** Solo mientras pelea o huye. */ fight?: Fighter };
export type Game = {
  who: Who; /** Quien acompaña. */ pal: Who; me: Body; mate: Body; driving: number | null; crouch: boolean; fight: Fighter;
  /** Segundos que quedan de la escena `act`; mientras dura, nadie se mueve. */ ceremony: number; act: Act | null;
  cars: Car[]; traffic: Rider[]; walkers: Walker[]; race: Race | null; /** Orden de llegada de la última copa. */ order: Who[];
  wanted: number; hidden: number; calm: number; caught: number;
  money: number; mission: number | null; /** Si la última misión se cumplió. */ won: boolean; /** Desafío del recorrido guiado; `MISSIONS.length` al terminarlo. */ tour: number | null; /** El recorrido es el corto. */ express: boolean; /** Pista de `TRACKS` que está puesta sobre el mar. */ grand: number | null; step: number; left: number | null; done: string[];
  notice: string; noticeFor: number; nextId: number; time: number;
  /** Los once que corren también por la autopista a Caracas. */ pack: Race | null; /** Y los que van con quien juega en el paseo libre. */ friends: Friend[];
  /** Último coche que se pasó rozando: cada uno se cobra una vez. */ passed: number | null;
  /** Desafíos empezados, para notar que se repite el mismo. */ begun: number; /** Veces que el juego ha recolocado el coche: ese frenazo no es un choque. */ placed: number;
};
export type Act = "copa" | "fresas" | "hotdog" | "hotel";
type Goal = { text: string; place?: [x: number, y: number]; leg?: [id: string, metres: number]; limit?: number; /** Una vuelta al circuito contra los otros onve. */ race?: true; /** En el recorrido guiado: segundos y, si empieza cerca, a cuántos metros de la meta. */ short?: { metres?: number; limit: number }; /** Se cumple a pie en ese punto exacto, con una escena. */ act?: Act };
/** `face`: hacia dónde miran los dos, en radianes. */
export const ACTS: Record<Act, { seconds: number; text: string; face: number }> = {
  copa: { seconds: 18, text: "You made it to the Grand Cup podium!", face: 0 },
  fresas: { seconds: 7, text: "Strawberries and cream, delicious!", face: Math.PI / 2 },
  hotdog: { seconds: 7, text: "Enjoy your hot dog!", face: Math.PI / 2 },
  hotel: { seconds: INSIDE + 4, /* 4 s en la puerta y luego, el karaoke */ text: "Karaoke night at El Arroyo!", face: HOTEL.turn + Math.PI / 2 },
};
export type Mission = { id: string; title: string; about: string; reward: number; goals: Goal[]; /** Pista de `TRACKS` donde se corre, sobre el mar. */ track?: number };

const STORY: Mission[] = [
  { id: "colonia", title: "Trip to Colonia Tovar", about: "The treat: strawberries, cream and a hot dog with your friend, up in the mountains.", reward: 400, goals: [
    { text: "Strawberries and cream in Colonia Tovar", place: STRAWBERRIES, act: "fresas" }, { text: "Now a hot dog, at the stall next door", place: HOTDOGS, act: "hotdog" }] },
  { id: "hotel", title: "Karaoke in Caracas", about: "Drive up the highway and through the tunnels to the capital, against the clock. Tonight there is karaoke at El Arroyo, on Lecuna Avenue.", reward: 800, goals: [
    { text: "Take the highway to Caracas", leg: ["subida", 60] }, { text: "Reach Caracas", leg: ["subida", -200], limit: 360, short: { metres: 2000, limit: 180 } },
    { text: "Karaoke at El Arroyo, on Lecuna Avenue", place: HOTEL_DOOR, act: "hotel" }] },
  { id: "carrera", title: "The La Guaira Grand Cup", about: "The grand finale. One full lap against the other eleven: race down to La Guaira, make the U-turn and climb back up. Finish in the top three and lift the cup.", reward: 250, goals: [
    { text: "One full lap: finish in the top three", race: true }] },
];

/** Se llama como su playa. */
const grandPrix = TRACKS.map(({ id, title, about, reward }, track): Mission => ({ id, title, about, reward, track, goals: [{ text: `${title}: one lap, finish in the top three`, race: true }] }));
/** El recorrido: uno o dos grandes premios antes de cada escena de la historia, y la carrera de la copa como final. */
export const MISSIONS = STORY.flatMap((mission) => [...grandPrix.filter((_, n) => TRACKS[n].prize === mission.id), mission]);
/** Recorrido corto, de unos cinco minutos: carrera, persecución con karaoke y copa. */
export const EXPRESS = ["pista-vasito", "hotel", "carrera"].map((id) => MISSIONS.findIndex((m) => m.id === id));
const [EXPRESS_RACE, EXPRESS_WANTED, EXPRESS_ROLL] = [2200, 3, 25]; // m finales de cada carrera, patrullas de la persecución y m/s con que empieza
/** El desafío que sigue en el recorrido; al terminar, `MISSIONS.length`. */
export const nextTour = (game: Pick<Game, "tour" | "express">) => (game.express ? EXPRESS[EXPRESS.indexOf(game.tour ?? -1) + 1] ?? MISSIONS.length : (game.tour ?? 0) + 1);
/** El mundo con la pista que toca. */
export const worldOf = (world: World, game: Game) => withTrack(world, game.grand === null ? null : TRACKS[game.grand]);

const SEE = 380; // m: más lejos no hay tráfico ni peatones
const [RIDERS, WALKERS] = [16, 16];
const FEW = 6; // coches en la persecución del recorrido corto, para que se pueda correr
const [REACH, GATE] = [11, 18]; // m; los controles de carrera y las metas de paso se cruzan a toda velocidad
const SLOW = 9; // m/s a los que ya vale una meta de parar
const [ASIDE, ASIDE_SPEED] = [3.4, 3]; // m y m/s con que un coche golpeado deja pasar
const HELD = 1.2; // s tocándose; después ya no frena, para que nadie quede atascado
const SEEN = 110; // m a los que te ve una patrulla
const SEEN_LOW = 40; // m si va a pie y agachado
const LOST = 3; // s
const FRESH = 0.5; // s sin verte: después, en la autopista ya no sale otra detrás, o a 400 km/h nunca se perderían
const BEHIND = 60; // m a los que aparece una patrulla en la autopista
export const DOOR = 7; // m para poder subir a un coche
export const FINE = 100;
const TOW = 80;
const PAINTS = [0xd8dadc, 0x23262b, 0xa32020, 0x23508c, 0xe0b52c, 0x7d8388, 0x2f6b46, 0xf3f3ef, 0x8c9aa3, 0xb9b3a6, 0x5a1420, 0x1d3a3f];
const SHIRTS = [0xc0392b, 0x2980b9, 0xf1c40f, 0x27ae60, 0xecf0f1, 0x8e44ad, 0xe67e22, 0x34495e];
const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const some = <T,>(list: T[], random: () => number) => list[Math.floor(random() * list.length)];
const say = (game: Game, notice: string, noticeFor = 4): Game => ({ ...game, notice, noticeFor });

export function newGame(world: World, saved: { money: number; done: string[] }, who: Who = "meymey"): Game {
  const costa = world.paths[world.data.tramos.findIndex((t) => t.id === "costa")];
  const at = along(world, costa, costa.length - 90);
  const beside = (ahead: number, left: number) => ({
    x: at.x + Math.cos(at.heading) * ahead - Math.sin(at.heading) * left, y: at.y + Math.sin(at.heading) * ahead + Math.cos(at.heading) * left, z: at.z, heading: at.heading,
  });
  const body = (p: ReturnType<typeof beside>): Body => ({ ...p, vz: 0, speed: 0 });
  return {
    who, pal: friendOf(who), me: body(beside(-3, 1.6)), mate: body(beside(-4.4, 2.6)), driving: null, crouch: false, fight: CALM, ceremony: 0, act: null,
    cars: [newCar(1, "f1", beside(2, -1)), newCar(2, "normal", beside(-11, -1.4), 0xe0b52c)],
    traffic: [], walkers: [], race: null, order: [], wanted: 0, hidden: 0, calm: 0, caught: 0,
    money: saved.money, mission: null, won: false, tour: null, express: false, grand: null, step: 0, left: null, done: saved.done, notice: "", noticeFor: 0, nextId: 10, time: 0, pack: null, friends: [], passed: null, begun: 0, placed: 0,
  };
}

export const NEAR = 60; // m: desde aquí se deja el coche y se sigue a pie
/** Lugar de la meta actual, sobre la calle más cercana. */
export function goalSpot(world: World, game: Game) {
  const goal = game.mission === null ? null : MISSIONS[game.mission].goals[game.step];
  if (goal?.act && goal.place) {
    const [x, y] = goal.place;
    return { x, y, z: groundAt(world, x, y, heightAt(world.data, x, y) + 1, 2)?.z ?? 0, heading: 0 };
  }
  if (goal?.race && world.circuit) return along(world, world.circuit.path, game.race ? nextMark(game.race) : world.circuit.marks[world.circuit.marks.length - 1]);
  if (goal?.place) return nearestSpot(world, ...goal.place);
  if (!goal?.leg) return null;
  const n = world.data.tramos.findIndex((t) => t.id === goal.leg?.[0]);
  const [path, leg] = [world.paths[n], world.data.tramos[n]];
  const metres = goal.leg[1] === -1 ? (leg.parada ?? 0) * 10 : goal.leg[1];
  return along(world, path, metres < 0 ? path.length + metres : metres);
}
export function startMission(before: Game, mission: number): Game {
  const [goal] = MISSIONS[mission].goals;
  return say({ ...before, begun: before.begun + 1, ceremony: 0, act: null, won: false, tour: null, race: null, pack: null, grand: MISSIONS[mission].track ?? null, mission, step: 0, left: goal.limit ?? null, hidden: 0 }, MISSIONS[mission].title);
}
export const giveUp = (game: Game): Game => say({ ...game, race: null, pack: null, mission: null, step: 0, left: null }, "Challenge cancelled");

const AWAY = 250; // m: en el recorrido, más lejos que esto se empieza cerca
const LEAD = 160; // m que se manejan hasta la meta
/** Punto más cercano de una calle con sitio para llegar manejando. */
const longSpot = (world: World, to: { x: number; y: number }) => world.spots.filter((s) => world.paths[s.path].length > LEAD).reduce((a, b) => (far(b, to) < far(a, to) ? b : a));
/** Pone el F1, con los dos dentro, en la calle de la meta y mirando hacia ella. */
function bringNear(world: World, game: Game, lead = LEAD): Game {
  const spot = goalSpot(world, game);
  const goal = game.mission === null ? null : MISSIONS[game.mission].goals[game.step];
  const near = spot ? longSpot(world, spot) : { path: world.data.tramos.findIndex((t) => t.id === "regreso"), s: 700 };
  const n = goal?.leg ? world.data.tramos.findIndex((t) => t.id === goal.leg?.[0]) : near.path;
  const path = world.paths[n];
  const s = goal?.leg && spot ? (goal.leg[1] < -1 ? path.length + goal.leg[1] : goal.leg[1] === -1 ? (world.data.tramos[n].parada ?? 0) * 10 : goal.leg[1]) : near.s;
  const back = !path.oneWay && s < lead && path.length - s > s; // por el otro lado hay más calle
  const p = along(world, path, back ? Math.min(path.length, s + lead) : Math.max(0, s - lead));
  return seat(game, { x: p.x, y: p.y, z: p.z, heading: back ? p.heading + Math.PI : p.heading });
}
/** Los dos dentro del F1, parado en ese sitio. */
function seat(game: Game, spot: { x: number; y: number; z: number; heading: number }): Game {
  const at = { ...spot, vz: 0, speed: 0 };
  const f1 = game.cars.find((c) => c.kind === "f1") ?? newCar(1, "f1", at);
  return { ...game, placed: game.placed + 1, me: at, mate: at, driving: f1.id, crouch: false, hidden: 0, caught: 0, traffic: [], walkers: [], cars: [{ ...f1, ...at, vx: 0, vy: 0, pitch: 0 }] };
}
/** Quita la pista y deja el coche en la calle más cercana a su playa. */
export function leaveGrand(given: World, game: Game): Game {
  if (game.grand === null) return game;
  return { ...seat(giveUp(game), nearestSpot(withTrack(given, null), TRACKS[game.grand].x, TRACKS[game.grand].y)), grand: null, tour: null, notice: "", noticeFor: 0 };
}
/** Los doce salen ya lanzados hacia Caracas; en el recorrido corto, con las patrullas detrás. */
function climb(world: World, game: Game, step: number, goal: Goal): Game {
  const placed = bringNear(world, { ...game, step, left: goal.short?.limit ?? null }, goal.short?.metres);
  const roll = { speed: EXPRESS_ROLL, vx: Math.cos(placed.me.heading) * EXPRESS_ROLL, vy: Math.sin(placed.me.heading) * EXPRESS_ROLL };
  const path = world.paths[world.data.tramos.findIndex((t) => t.id === goal.leg?.[0])];
  const finish = path.length + (goal.leg?.[1] ?? 0);
  const pack = newPack(world, path, finish - (goal.short?.metres ?? 0), finish, game.who, EXPRESS_ROLL);
  return say({ ...placed, pack, wanted: game.express ? EXPRESS_WANTED : 0, me: { ...placed.me, speed: EXPRESS_ROLL }, cars: placed.cars.map((c) => (c.id === placed.driving ? { ...c, ...roll } : c)) }, game.express ? "All twelve race to Caracas! Beat the patrol cars" : "All twelve race to Caracas!");
}
/** Empieza el desafío `n` del recorrido; pasado el último, el recorrido queda terminado. */
export function tourMission(given: World, game: Game, n: number, express = false): Game {
  if (n >= MISSIONS.length) return { ...giveUp(leaveGrand(given, game)), tour: MISSIONS.length, wanted: 0, notice: "", noticeFor: 0 };
  const begun = startMission({ ...game, wanted: 0 }, n);
  const world = worldOf(given, begun);
  const near = { ...begun, tour: n, express, notice: "", noticeFor: 0 };
  const uphill = MISSIONS[n].goals.findIndex((g) => g.short?.metres);
  if (uphill >= 0) return climb(world, near, uphill, MISSIONS[n].goals[uphill]);
  const race = MISSIONS[n].goals[0].race ? newRace(world, express ? EXPRESS_RACE : undefined, game.who) : null;
  return race ? { ...seat(near, along(world, race.path, race.s)), race } : bringNear(world, near);
}
/** Por dónde empezar: el primero sin cumplir, o desde el principio si están todos. */
export const tourStart = (game: Game) => Math.max(0, MISSIONS.findIndex((m) => !game.done.includes(m.id)));

/** El paseo libre: las playas de las siete pistas y el aeropuerto que queda detrás. Metros del mapa. */
export const BEACHES = { west: -6200, east: -350, south: 5000, north: 7500 };
const BEACH_START = [-2476, 5780] as const; // en la bajada a Playa Candilejas
const STRAY = 60; // m fuera de las playas: más lejos, se vuelve a la salida
/** ¿Está en el paseo libre? */
export const roaming = (game: Game) => game.mission === null && game.tour === null && game.grand === null && game.ceremony <= 0;
/** ¿Están merendando en los puestos de la Colonia? */
export const snacking = (game: Pick<Game, "act" | "ceremony">) => game.ceremony > 0 && (game.act === "fresas" || game.act === "hotdog");
/** ¿Van los otros once con quien juega? En el paseo libre y en el viaje a la Colonia Tovar. */
export const accompanied = (game: Game) => roaming(game) || snacking(game) || (game.mission !== null && MISSIONS[game.mission].id === "colonia");
/** Sin desafío, nadie sale de las playas: en el borde el coche se frena, y quien venga de otra parte aparece en la bajada. */
export function keepToBeaches(world: World, game: Game): Game {
  if (!roaming(game)) return game;
  const { x, y } = game.me;
  const [inX, inY] = [Math.min(BEACHES.east, Math.max(BEACHES.west, x)), Math.min(BEACHES.north, Math.max(BEACHES.south, y))];
  if (inX === x && inY === y) return game;
  if (Math.hypot(inX - x, inY - y) > STRAY) return { ...seat(game, nearestSpot(world, ...BEACH_START)), wanted: 0 };
  const hold = <T extends Body>(body: T): T => ({ ...body, x: inX, y: inY, speed: 0 });
  const cars = game.cars.map((c) => (c.id === game.driving ? { ...hold(c), vx: inX === x ? c.vx : 0, vy: inY === y ? c.vy : 0 } : c));
  return say({ ...game, placed: game.placed + 1, me: hold(game.me), mate: game.driving === null ? game.mate : hold(game.mate), cars }, "The beaches end here. Turn around!", 2);
}

/** Acaba la escena; la del hotel salta al «Fin del día». */
export const canSkip = (game: Game) => game.ceremony > (game.act === "hotel" ? ENDING : 0);
export const skipAct = (game: Game): Game => (!canSkip(game) ? game : game.act === "hotel" ? { ...game, ceremony: ENDING } : { ...game, ceremony: 0, act: null });

/** Agachado va lento, pero las patrullas lo ven desde menos lejos. */
export const toggleCrouch = (game: Game): Game => (game.driving === null ? { ...game, crouch: !game.crouch } : game);

/** Se pasa a llevar al otro de la pareja; en plena carrera no. */
export function switchPerson(game: Game): Game {
  if (game.race && game.mission !== null) return say(game, "Finish the race first", 2);
  const swapped = game.driving === null ? { me: game.mate, mate: game.me } : {};
  return say({ ...game, who: game.pal, pal: game.who, ...swapped }, `Now you are ${ROSTER[game.pal].name}`, 2);
}
/** Elige con quién se juega; el amigo cambia si hace falta. */
export const choose = (game: Game, who: CharacterId): Game => (who === game.who ? game : { ...game, who, pal: friendOf(who) });
/** Subir al coche más cercano, propio o del tráfico, o bajarse. */
export function useCar(world: World, game: Game): Game {
  if (game.race && game.mission !== null) return say(game, "Finish the race first", 2);
  const { me } = game;
  if (game.driving !== null) {
    const car = game.cars.find((c) => c.id === game.driving);
    if (!car) return { ...game, driving: null };
    if (Math.abs(car.speed) > 6) return say(game, "Stop before you get out", 2);
    const out = (left: number): Body => {
      const [x, y] = [car.x - Math.sin(car.heading) * left, car.y + Math.cos(car.heading) * left];
      return { x, y, z: groundAt(world, x, y, car.z, 1)?.z ?? car.z, vz: 0, heading: car.heading, speed: 0 };
    };
    // Pegado a una pared, los dos bajan por el lado libre.
    const [left, right] = [1.9, -1.9].map((side) => { const spot = out(side); return freeGround(world, spot.x, spot.y, car.z, 0.35, 1) ? spot : null; });
    return { ...game, driving: null, me: left ?? right ?? out(0), mate: right ?? left ?? out(0), cars: game.cars.map((c) => (c === car ? { ...c, vx: 0, vy: 0, speed: 0 } : c)) };
  }
  const own = game.cars.filter((c) => c.kind !== "policia" && far(c, me) < DOOR).sort((a, b) => far(a, me) - far(b, me))[0];
  if (own) return { ...game, driving: own.id, crouch: false };
  const other = game.traffic.filter((r) => far(r, me) < DOOR && Math.abs(r.z - me.z) < 3).sort((a, b) => far(a, me) - far(b, me))[0];
  if (!other) return say(game, "No car nearby", 2);
  const car = newCar(game.nextId, "normal", other, other.colour);
  const taken = { ...game, driving: car.id, crouch: false, nextId: game.nextId + 1, cars: [...game.cars, car], traffic: game.traffic.filter((r) => r !== other) };
  return say({ ...taken, wanted: Math.max(1, game.wanted) }, "You borrowed a car. The police are looking for it");
}
/** Vuelve a la vía más cercana con el coche, si va en uno. */
export function recover(world: World, game: Game): Game {
  const at = game.race && game.mission !== null ? along(world, game.race.path, game.race.s) : nearestSpot(world, game.me.x, game.me.y);
  const back = { x: at.x, y: at.y, z: at.z, heading: at.heading, vz: 0, speed: 0 };
  return { ...game, placed: game.placed + 1, me: back, mate: { ...back, x: back.x + 1.5 }, cars: game.cars.map((c) => (c.id === game.driving ? { ...c, ...back, vx: 0, vy: 0, pitch: 0 } : c)) };
}

/** Saca a quien camina de dentro de un coche, por el lado más cercano. */
function outOfCars(body: Body, cars: { x: number; y: number; z: number; heading: number }[]): Body {
  for (const car of cars) {
    const [c, s] = [Math.cos(car.heading), Math.sin(car.heading)];
    const [dx, dy] = [body.x - car.x, body.y - car.y];
    const [ahead, left] = [dx * c + dy * s, -dx * s + dy * c];
    if (Math.abs(ahead) > 2.6 || Math.abs(left) > 1.25 || Math.abs(car.z - body.z) > 1.5) continue;
    const side = left < 0 ? -1.25 : 1.25;
    const [a, l] = 2.6 - Math.abs(ahead) < 1.25 - Math.abs(left) ? [ahead < 0 ? -2.6 : 2.6, left] : [ahead, side];
    return { ...body, x: car.x + c * a - s * l, y: car.y + s * a + c * l };
  }
  return body;
}

function spotAround(world: World, me: Body, from: number, random: () => number, streets: boolean) {
  const near = world.spots.filter((s) => {
    const d = far(s, me);
    return d > from && d < SEE - 40 && (!streets || !world.paths[s.path].oneWay || world.data.tramos[s.path].ciudad);
  });
  return near.length ? some(near, random) : null;
}
/** Metros a la izquierda del eje de la calle a los que va un coche. */
const laneOf = (world: World, r: Rider) => (world.paths[r.path].oneWay ? r.lane * 1.75 : -world.paths[r.path].width / 4);
/** Mueve el tráfico por su carril; frena si tiene algo delante y elige calle al llegar a un cruce. */
function moveRider(world: World, rider: Rider, solid: { x: number; y: number; z: number }[], dt: number, random: () => number): Rider | null {
  const path = world.paths[rider.path];
  const [c, s] = [Math.cos(rider.heading), Math.sin(rider.heading)];
  const blocked = solid.some((o) => {
    const [dx, dy] = [o.x - rider.x, o.y - rider.y];
    const front = dx * c + dy * s;
    return front > 0.5 && front < 7 + rider.speed * 0.9 && Math.abs(-dx * s + dy * c) < 1.9 && Math.abs(o.z - rider.z) < 3;
  });
  const stun = Math.max(0, rider.stun - dt);
  const wanted = blocked || stun > 0 ? 0 : rider.cruise;
  const speed = rider.speed + Math.max(-14 * dt, Math.min(4 * dt, wanted - rider.speed));
  const at = rider.s + rider.way * speed * dt;
  let next = { ...rider, s: at, speed, stun };
  if (at < 0 || at > path.length) {
    const i = at < 0 ? 0 : path.x.length - 1;
    const exits = (world.joins.get(joinKey(path.x[i], path.y[i])) ?? []).filter((j) => j.path !== rider.path && !(world.paths[j.path].oneWay && j.end === 1));
    if (exits.length) {
      const exit = some(exits, random);
      next = { ...next, path: exit.path, way: exit.end ? -1 : 1, s: exit.end ? world.paths[exit.path].length : 0 };
    } else if (path.oneWay) return null;
    else next = { ...next, way: rider.way === 1 ? -1 : 1, s: Math.min(path.length, Math.max(0, at)) };
  }
  const p = along(world, world.paths[next.path], next.s);
  const heading = next.way === 1 ? p.heading : p.heading + Math.PI;
  const lane = laneOf(world, next);
  // Gira poco a poco para que en los cruces no salte de rumbo.
  const smooth = rider.heading + angleTo(rider.heading, heading) * Math.min(1, 6 * dt);
  // Golpeado, se aparta hacia el centro, donde siempre hay calle; vuelve a su carril cuando no tiene a nadie al lado.
  const step = ASIDE_SPEED * dt;
  const goal = stun > 0 ? (next.dodge ? ASIDE : next.aside) : solid.some((o) => far(o, rider) < 6) ? next.aside : 0;
  const aside = next.aside + Math.max(-step, Math.min(step, goal - next.aside));
  next = { ...next, aside, dodge: next.dodge && stun > 0, held: stun > 0 ? next.held : 0 };
  const side = lane - Math.sign(lane) * aside;
  const [x, y] = [p.x - Math.sin(smooth) * side, p.y + Math.cos(smooth) * side];
  // La altura es la de su carril: en ladera, un lado de la calle queda más bajo que el centro.
  return { ...next, x, y, z: groundAt(world, x, y, p.z, 1.6)?.z ?? p.z, heading: smooth };
}
const FLEE = 4.6; // m/s de quien huye de una pelea
function moveWalker(world: World, w: Walker, danger: { x: number; y: number; speed: number } | null, me: Body, dt: number): Walker {
  if (w.fight && (w.fight.mood === "angry" || w.fight.hurt || w.fight.down)) return w;
  const path = world.paths[w.path];
  const scared = danger !== null && Math.abs(danger.speed) > 3 && far(danger, w) < 5 + Math.abs(danger.speed) * 0.7;
  // Huye calle arriba o calle abajo, por donde se aleje; en la punta de la calle ya no elige.
  const running = w.fight?.mood === "afraid";
  const open = running && w.s > 3 && w.s < path.length - 3 ? along(world, path, w.s).heading : null;
  const wayOut = open === null ? w.way : (w.x - me.x) * Math.cos(open) + (w.y - me.y) * Math.sin(open) < 0 ? -1 : 1;
  const s = w.s + wayOut * (running ? FLEE : w.pace * (scared ? 2.4 : 1)) * dt;
  const way = s < 0 ? 1 : s > path.length ? -1 : wayOut;
  const dodge = w.dodge + ((scared ? 3 : 0) - w.dodge) * Math.min(1, (scared ? 9 : 1.5) * dt);
  const p = along(world, path, s);
  const side = w.side * (path.width / 2 + 1.1 + dodge);
  const [x, y] = [p.x - Math.sin(p.heading) * side, p.y + Math.cos(p.heading) * side];
  return { ...w, s: Math.min(path.length, Math.max(0, s)), way, dodge, x, y, z: groundAt(world, x, y, p.z, 1.5)?.z ?? p.z, heading: way === 1 ? p.heading : p.heading + Math.PI };
}
const [BESIDE, SPACING] = [2.9, 17]; // m: una patrulla se pone al lado y las demás detrás de la cámara, para no taparla
const FURY = 2.4; // cuánto más corren en el recorrido corto: el F1 las dejaría atrás en segundos
/** `n`: puesto de la patrulla en la persecución. */
function chase(world: World, cop: Car, target: Body, dt: number, n: number, boost: number): Car {
  const [road, mine] = [legAt(world, target), legAt(world, cop)];
  if (road && mine && road.leg === mine.leg && world.paths[road.leg].oneWay) {
    const gap = road.s - mine.s;
    const late = gap - n * SPACING;
    const wanted = Math.max(0, target.speed + Math.max(-12, Math.min(25, late * 0.6)));
    // Al llegar elige el lado con más sitio; ya a la altura del otro no cambia, o se le cruzaría delante.
    const right = Math.abs(gap) < 9 ? mine.left < road.left : road.left > 0;
    const side = (right ? -1 : 1) * (n % 2 ? -1 : 1) * Math.min(BESIDE, road.half - 1.2);
    const p = along(world, world.paths[road.leg], mine.s + 8 + cop.speed * 0.5);
    const aim = Math.atan2(p.y + Math.cos(p.heading) * side - cop.y, p.x - Math.sin(p.heading) * side - cop.x);
    return stepCar(world, cop, { gas: cop.speed < wanted ? 1 : cop.speed > wanted + 2 ? -1 : 0, steer: Math.max(-1, Math.min(1, angleTo(cop.heading, aim) * 2.5)), hand: false }, dt, boost).car;
  }
  const turn = angleTo(cop.heading, Math.atan2(target.y - cop.y, target.x - cop.x));
  const away = far(cop, target);
  const gas = away < 9 ? (cop.speed > Math.abs(target.speed) + 1 ? -1 : 0) : Math.abs(turn) > 1.2 && cop.speed > 9 ? -0.6 : 1;
  return stepCar(world, cop, { gas, steer: Math.max(-1, Math.min(1, turn * 2.2)), hand: false }, dt).car;
}
/** En el recorrido guiado los golpes no suman patrullas: quien juega por primera vez no saldría de ahí. */
const crime = (game: Game, text: string): Game => (game.calm > 0 || game.tour !== null ? game : say({ ...game, wanted: Math.min(3, game.wanted + 1), hidden: 0, calm: 5 }, text));

function populate(world: World, game: Game, random: () => number): Game {
  if (game.race) return { ...game, traffic: [], walkers: [] }; // la autopista está cerrada para la carrera
  const { me } = game;
  let id = game.nextId;
  const from = game.time < 1 ? 25 : 120;
  const traffic = game.traffic.filter((r) => far(r, me) < SEE);
  const walkers = game.walkers.filter((w) => far(w, me) < SEE / 2);
  const most = game.pack || game.friends.length ? 0 : game.express && game.wanted ? FEW : RIDERS; // con los doce corriendo no cabe nadie más
  for (let tries = 0; traffic.length < most && tries < 2; tries++) {
    const spot = spotAround(world, me, from, random, false);
    if (!spot) break;
    const path = world.paths[spot.path];
    const p = along(world, path, spot.s);
    const way = path.oneWay || random() < 0.5 ? 1 : -1;
    if (traffic.some((r) => far(r, p) < 14)) continue;
    traffic.push({ id: id++, path: spot.path, s: spot.s, way, lane: random() < 0.5 ? 1 : -1, speed: 6, cruise: path.oneWay ? (world.data.tramos[spot.path].ciudad ? 13 : 22) + random() * 4 : 6 + random() * 4, stun: 0, aside: 0, dodge: false, held: 0, colour: some(PAINTS, random), ...p, heading: way === 1 ? p.heading : p.heading + Math.PI });
  }
  if (walkers.length < WALKERS) {
    const near = world.spots.filter((s) => (!world.paths[s.path].oneWay || world.data.tramos[s.path].ciudad) && far(s, me) > (game.time < 1 ? 8 : 60) && far(s, me) < SEE / 2 - 20);
    if (near.length) {
      const spot = some(near, random);
      walkers.push({ id: id++, path: spot.path, s: spot.s, way: random() < 0.5 ? 1 : -1, side: random() < 0.5 ? 1 : -1, dodge: 0, pace: 0.9 + random() * 0.8, colour: some(SHIRTS, random), ...along(world, world.paths[spot.path], spot.s) });
    }
  }
  // Patrullas: una por estrella; las que se quedan lejos vuelven a aparecer cerca.
  let cars = game.cars.filter((c) => c.id === game.driving || c.kind === "f1" || (c.kind === "policia" ? game.wanted > 0 && far(c, me) < 260 : far(c, me) < 900));
  // Tras unos segundos sin verte no llegan más, o nunca habría forma de perderlas.
  const cops = cars.filter((c) => c.kind === "policia").length;
  if (game.hidden < LOST && cops < game.wanted) {
    const road = game.driving === null ? null : legAt(world, me);
    const s = road ? road.s - BEHIND - cops * SPACING : -1;
    // En la autopista salen por detrás y lanzadas: desde la otra calzada no podrían pasar.
    if (road && s > 0 && !world.data.tramos[road.leg].ciudad) {
      if (game.hidden > FRESH) return { ...game, traffic, walkers, cars, nextId: id };
      const p = along(world, world.paths[road.leg], s);
      const speed = Math.max(0, me.speed);
      return { ...game, traffic, walkers, nextId: id + 1, cars: [...cars, { ...newCar(id, "policia", p), speed, vx: Math.cos(p.heading) * speed, vy: Math.sin(p.heading) * speed }] };
    }
    const spot = spotAround(world, me, SEEN, random, false);
    if (spot && far(spot, me) < 200) {
      const p = along(world, world.paths[spot.path], spot.s);
      if (Math.abs(p.z - me.z) < 25) cars = [...cars, newCar(id++, "policia", { ...p, heading: Math.atan2(me.y - p.y, me.x - p.x) })];
    }
  }
  return { ...game, traffic, walkers, cars, nextId: id };
}

/** Choques del coche propio con el tráfico y las patrullas. */
function bumps(world: World, game: Game, dt: number): Game {
  const mine = game.cars.find((c) => c.id === game.driving);
  if (!mine) return game;
  const touch = (o: { x: number; y: number; z: number }) => far(o, mine) < 3.1 && Math.abs(o.z - mine.z) < 2;
  const rider = game.traffic.find((r) => r.held < HELD && touch(r));
  const parked = game.cars.find((c) => c !== mine && touch(c));
  const other = rider ?? parked;
  if (!other) return game;
  const away = far(other, mine) || 1;
  const [nx, ny] = [(mine.x - other.x) / away, (mine.y - other.y) / away];
  const into = -(mine.vx * nx + mine.vy * ny);
  const pushed = { ...mine, x: mine.x + nx * (3.1 - away), y: mine.y + ny * (3.1 - away), ...(into > 0 && { vx: mine.vx + nx * into * 1.3, vy: mine.vy + ny * into * 1.3 }) };
  // Si quien golpea ya pasa por el lado del centro, el otro no se le cruza.
  const passing = rider ? ((rider.x - mine.x) * Math.sin(rider.heading) - (rider.y - mine.y) * Math.cos(rider.heading)) * -Math.sign(laneOf(world, rider)) > 1.5 : false;
  const hit = {
    ...game,
    cars: game.cars.map((c) => (c === mine ? pushed : c === parked && into > 0 ? { ...c, vx: c.vx - nx * into * 0.6, vy: c.vy - ny * into * 0.6 } : c)),
    traffic: rider ? game.traffic.map((r) => (r === rider ? { ...r, stun: 4, speed: 0, held: r.held + dt, dodge: r.dodge || !passing } : r)) : game.traffic,
  };
  return into > 7 ? crime(hit, parked?.kind === "policia" ? "You bumped into a patrol car" : "Crash! The police are coming") : hit;
}
export const NEAR_MISS = 10; // $
const [SHAVE, FASTER] = [3.9, 20]; // m de lado y m/s más que el otro
/** Pasar a otro coche rozándolo a toda velocidad da un premio pequeño. */
export function shave(game: Game): Game {
  const mine = game.cars.find((c) => c.id === game.driving);
  if (!mine || game.race) return game;
  const [c, s] = [Math.cos(mine.heading), Math.sin(mine.heading)];
  const rider = game.traffic.find((r) => {
    const [dx, dy] = [r.x - mine.x, r.y - mine.y];
    const ahead = dx * c + dy * s;
    return r.id !== game.passed && !r.held && !r.stun && ahead < 0 && ahead > -6 && Math.abs(dy * c - dx * s) < SHAVE && Math.abs(r.z - mine.z) < 2 && mine.speed - r.speed * Math.cos(r.heading - mine.heading) > FASTER;
  });
  if (!rider) return game;
  const paid = { ...game, passed: rider.id, money: game.money + NEAR_MISS };
  return game.noticeFor > 0 ? paid : say(paid, `Wow, that was close! +${NEAR_MISS}`, 1.2);
}
function police(world: World, game: Game, dt: number): Game {
  if (!game.wanted) return game;
  const cops = game.cars.filter((c) => c.kind === "policia");
  const seen = cops.some((c) => far(c, game.me) < (game.crouch && game.driving === null ? SEEN_LOW : SEEN));
  const hidden = seen ? 0 : game.hidden + dt;
  const caught = cops.some((c) => far(c, game.me) < 9 && Math.abs(c.z - game.me.z) < 3) && Math.abs(game.me.speed) < 3 ? game.caught + dt : 0;
  if (caught > 2.5) {
    const fine = Math.min(game.money, FINE * game.wanted);
    return say(recover(world, { ...game, wanted: 0, hidden: 0, caught: 0, money: game.money - fine, cars: game.cars.filter((c) => c.kind !== "policia") }), `The police caught you: ${fine} coin fine`, 5);
  }
  if (hidden > 9) return say({ ...game, wanted: game.wanted - 1, hidden: 0, caught }, game.wanted > 1 ? "They are losing you" : "The police stopped following you");
  return { ...game, hidden, caught };
}
/** Segundos de la entrega de la copa en que se levanta la copa, sale el confeti, la cámara pasa detrás y se acaba la lluvia. */
export const CONFETTI = { grab: 7.4, pop: 9, behind: 11, end: 16.8 };
/** Los otros once, corran por el podio, de camino a Caracas o de paseo. */
export const rivalsIn = (game: Pick<Game, "race" | "pack" | "friends">) => (game.race ?? game.pack)?.rivals ?? game.friends.filter((f) => Number.isFinite(f.x)); // sin hueco donde aparecer, aún no se ve
/** Segundos que van de la entrega de la copa. */
export const filmed = (game: Game) => ACTS.copa.seconds - game.ceremony;
export const STEP_HIGH = 0.95; // m del escalón de quien gana
const PODIUM_AHEAD = 9; // m después de la meta
export function podiumSpot(world: World) {
  if (!world.circuit) throw new Error("Sin circuito no hay podio");
  const { path, marks } = world.circuit;
  const p = along(world, path, marks[marks.length - 1]);
  const [x, y] = [p.x + Math.cos(p.heading) * PODIUM_AHEAD, p.y + Math.sin(p.heading) * PODIUM_AHEAD];
  return { x, y, z: groundAt(world, x, y, p.z, 1.6)?.z ?? p.z, heading: p.heading };
}
/** Bajan del coche y suben al podio. */
function podium(world: World, game: Game, race: Race): Game {
  const f1 = seat(game, along(world, race.path, race.finish));
  const { x, y, z, heading } = podiumSpot(world);
  const beside = (left: number): Body => ({ x: x - Math.sin(heading) * left, y: y + Math.cos(heading) * left, z: z + STEP_HIGH, vz: 0, heading, speed: 0 });
  return { ...f1, driving: null, me: beside(0.42), mate: beside(-0.42), ceremony: ACTS.copa.seconds, act: "copa", order: standings(race, game.who), race: { ...race, s: race.finish } };
}
/** Coloca a los dos para la escena y la empieza. */
function playAct(world: World, game: Game, act: Act, spot: { x: number; y: number; z: number }): Game {
  const { seconds, face } = ACTS[act];
  const put = (body: Body, x: number, y: number, heading: number): Body => ({ ...body, x, y, z: groundAt(world, x, y, spot.z + 0.5, 1)?.z ?? spot.z, vz: 0, heading, speed: 0 });
  const begun = { ...game, ceremony: seconds, act, wanted: 0, crouch: false };
  const beside = (left: number) => [spot.x - Math.sin(face) * left, spot.y + Math.cos(face) * left] as const;
  return { ...begun, me: put(game.me, ...beside(0.42), face), mate: put(game.mate, ...beside(-0.42), face) };
}
function missions(world: World, current: Game, dt: number): Game {
  let game = current;
  if (game.mission === null) {
    // En el recorrido, leído el aviso, sigue el próximo; si falló, repite el mismo.
    if (game.tour === null || game.tour >= MISSIONS.length || game.ceremony > 0 || game.noticeFor > 0) return game;
    return tourMission(world, game, game.won ? nextTour(game) : game.tour, game.express);
  }
  const mission = MISSIONS[game.mission];
  const goal = mission.goals[game.step];
  // En el recorrido las escenas son el premio: empiezan solas, sin tener que llegar a pie.
  if (goal.act && game.tour !== null && !game.ceremony) {
    const stage = goalSpot(world, game);
    if (stage) game = { ...game, driving: null, me: { ...game.me, ...stage, vz: 0, speed: 0 }, mate: { ...game.mate, ...stage, vz: 0, speed: 0 }, cars: game.cars.map((c) => (c.id === game.driving ? { ...c, vx: 0, vy: 0, speed: 0 } : c)) };
  }
  const left = game.left === null ? null : game.left - dt;
  const full = game.race !== null && finishers(game.race) >= PODIUM; // ya no queda sitio en el podio
  if (left !== null && left <= 0) return say({ ...game, pack: null, mission: null, step: 0, left: null }, `Time is up: ${mission.title}${game.tour === null ? "" : ". Try again!"}`, 5);
  const spot = goalSpot(world, game);
  const racing = Boolean(goal.leg || goal.race);
  const reached = goal.race && game.race ? game.race.s >= game.race.finish : goal.act ? game.driving === null && spot && far(spot, game.me) < 2.8 : spot && far(spot, game.me) < (racing ? GATE : REACH) && Math.abs(spot.z - game.me.z) < 6 && (racing || Math.abs(game.me.speed) < SLOW);
  if (!reached && full && game.race) return say({ ...game, mission: null, step: 0, left: null }, `You finished ${ordinal(Math.max(PODIUM + 1, placeIn(game.race)))}. Try again!`, 5);
  if (!reached) return { ...game, left };
  const next = mission.goals[game.step + 1];
  const scene = goal.act && ACTS[goal.act];
  if (goal.act && spot) game = playAct(world, game, goal.act, spot);
  if (goal.race && game.race && mission.track === undefined) game = podium(world, game, game.race);
  if (next) {
    const on = say({ ...game, pack: null, step: game.step + 1, left: next.limit ?? null }, scene ? scene.text : next.text);
    if (game.tour === null) return on;
    const to = goalSpot(world, on);
    return !next.limit && to && far(to, on.me) > AWAY ? bringNear(world, on) : on;
  }
  const paid = say({ ...game, mission: null, won: true, step: 0, left: null, money: game.money + mission.reward, done: [...new Set([...game.done, mission.id])] }, `${scene ? scene.text : mission.track !== undefined && game.race ? `${ordinal(Math.min(PODIUM, placeIn(game.race)))} at ${mission.title}!` : goal.race ? ACTS.copa.text : `Challenge complete: ${mission.title}`} (+${mission.reward} coins)`, 6);
  if (!game.express || game.tour === null || mission.track === undefined) return paid;
  // En el recorrido corto, de la meta se sale en el acto hacia Caracas.
  const on = tourMission(world, paid, nextTour(paid), true);
  return say(on, `${paid.notice} ${on.notice}`, 6);
}

export function stepGame(world: World, before: Game, asked: Input, dt: number, random: () => number = Math.random): Game {
  const input = before.ceremony > 0 ? { ...asked, x: 0, y: 0, jump: false } : (before.race?.wait ?? 0) > 0 ? { ...asked, x: 0, y: 0, jump: true } : asked;
  let game: Game = { ...before, ceremony: Math.max(0, before.ceremony - dt), act: before.ceremony > dt ? before.act : null, time: before.time + dt, calm: Math.max(0, before.calm - dt), noticeFor: Math.max(0, before.noticeFor - dt) };
  const mine = game.cars.find((c) => c.id === game.driving);
  if (mine) {
    const { car, crash, sunk } = stepCar(world, mine, { gas: input.y, steer: -input.x, hand: input.jump }, dt);
    const me: Body = { x: car.x, y: car.y, z: car.z, vz: 0, heading: car.heading, speed: car.speed };
    game = { ...game, me, mate: me, cars: game.cars.map((c) => (c === mine ? car : c)) };
    if (sunk) game = say(recover(world, { ...game, money: Math.max(0, game.money - TOW) }), `The crane pulled you out of the sea: ${Math.min(TOW, before.money)} coins`);
    else if (crash > 22) game = say(game, "What a bump!", 1.5);
  } else {
    const [c, s] = [Math.cos(input.view), Math.sin(input.view)];
    const steps = footwork(game);
    game = { ...game, me: stepWalker(world, game.me, steps ? { ...steps, run: false, jump: false } : { dx: c * input.y + s * input.x, dy: s * input.y - c * input.x, run: input.run, jump: input.jump, crouch: game.crouch }, dt) };
    // Va al lado, no detrás: ahí taparía a quien juega.
    const [hc, hs] = [Math.cos(game.me.heading), Math.sin(game.me.heading)];
    const side = { x: game.me.x - hs * 1.3 - hc * 0.4, y: game.me.y + hc * 1.3 - hs * 0.4 };
    const gap = far(side, game.mate);
    // Quien acompaña sigue a un paso; si se queda atrás, reaparece al lado.
    if (gap > 30) game = { ...game, mate: { ...game.me, x: game.me.x - Math.cos(game.me.heading) * 1.8, y: game.me.y - Math.sin(game.me.heading) * 1.8 } };
    else {
      const go = gap > 0.35 ? 1 : 0;
      game = { ...game, mate: stepWalker(world, game.mate, { dx: ((side.x - game.mate.x) / (gap || 1)) * go, dy: ((side.y - game.mate.y) / (gap || 1)) * go, run: gap > 2.5, jump: false }, dt) };
    }
    const near = [...game.cars, ...game.traffic, ...game.friends].filter((c) => far(c, game.me) < 8);
    game = { ...game, me: outOfCars(game.me, near), mate: outOfCars(game.mate, near) };
  }
  if (before.ceremony > 0) game = { ...game, me: before.me, mate: before.mate };
  if (game.race) {
    const mine = game.cars.find((c) => c.id === game.driving);
    const { race, car } = stepRace(world, game.race, game.me, mine, dt);
    const me = car && !game.ceremony && { ...game.me, x: car.x, y: car.y, heading: car.heading, speed: car.speed };
    game = { ...game, race, ...(me && { me, mate: me, cars: game.cars.map((c) => (c === mine ? car : c)) }) };
  }
  if (game.pack && !game.ceremony) {
    const mine = game.cars.find((c) => c.id === game.driving);
    const { race: pack, car } = stepPack(world, game.pack, game.me, mine, dt);
    const me = car && { ...game.me, x: car.x, y: car.y, heading: car.heading, speed: car.speed };
    game = { ...game, pack, ...(me && { me, mate: me, cars: game.cars.map((c) => (c === mine ? car : c)) }) };
  }
  if (game.race && game.mission !== null && game.race.off > RESCUE) game = say({ ...recover(world, game), race: { ...game.race, off: 0 } }, "Back on track!", 2);
  game = populate(world, game, random);
  const brawl = stepBrawl(game, dt);
  game = brawl.struck ? crime(brawl.game, "That is not nice! The police are coming") : brawl.game;
  const solid = [game.me, ...game.cars, ...game.traffic];
  const threat = game.driving === null ? null : game.me;
  const cops = game.cars.filter((c) => c.kind === "policia");
  game = {
    ...game,
    traffic: game.traffic.flatMap((r) => moveRider(world, r, solid.filter((o) => o !== r), dt, random) ?? []),
    walkers: game.walkers.map((w) => moveWalker(world, w, threat, game.me, dt)),
    cars: game.cars.map((c) => (c.id === game.driving ? c : c.kind === "policia" ? chase(world, c, game.me, dt, cops.indexOf(c), game.express ? FURY : 1) : Math.hypot(c.vx, c.vy) > 0.2 ? stepCar(world, c, { gas: 0, steer: 0, hand: true }, dt).car : c)),
  };
  if (threat && Math.abs(threat.speed) > 12 && game.walkers.some((w) => far(w, threat) < 2.6 && Math.abs(w.z - threat.z) < 2)) game = crime(game, "Watch out for people! The police are coming");
  return missions(world, police(world, shave(bumps(world, game, dt)), dt), dt);
}
