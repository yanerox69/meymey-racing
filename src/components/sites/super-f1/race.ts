// La carrera de los doce: once rivales que siguen el circuito, se respetan entre ellos y ajustan el ritmo a quien juega.
import type { Wall } from "./circuit";
import { CHARACTERS, rivalsOf, type CharacterId } from "./roster";
import { along, groundAt, RAIL_GAP, slide, type Body, type Car, type Path, type World } from "./world";

export type Rival = Body & { id: number; who: CharacterId; lane: number; side: number; s: number; pitch: number };
/** `wait`: segundos hasta la salida; sigue bajando hasta -1 para poder leer «Go!». `s`: metros de quien juega. */
export type Race = { wait: number; /** Segundos que lleva fuera de la vía quien juega. */ off: number; s: number; path: Path; marks: number[]; finish: number; rivals: Rival[] };

export const RACERS = CHARACTERS.length;
/** Hasta este puesto se sube al podio y la carrera cuenta como ganada. */
export const PODIUM = 3;
const COUNTDOWN = 3.6; // s
const ROW = 6; // m entre un puesto de la parrilla y el siguiente
const LANES = [-2.4, 2.4, 0]; // m a la izquierda del centro
const FILE = -2.4; // en la autopista, más estrecha, van en fila por la derecha para que se pueda adelantar
export const RIVAL_PACE = 350 / 3.6; // m/s de cada rival en recta: solo el coche de quien juega llega a 400
// Para que siempre se les pueda alcanzar: m de ventaja que hacen levantar el pie y lo mínimo de su ritmo.
const ON_TRACK = { ease: 110, least: 0.4 };
const ON_ROAD = { ease: 80, least: 0.3 }; // en la autopista, más estrecha, esperan más
const [TAIL, ROOM] = [6.2, 2.1]; // m que deja un rival con el de delante, y de lado a los que ya no le estorba
const [LONG, WIDE] = [4.6, 2]; // m entre centros a los que dos F1 se tocan
const DODGE = 2.6;
const YIELD = 50; // m por delante a los que un rival deja pasar
const [CORNER, BRAKING] = [6.5, 9]; // m/s en los giros en U y m/s² al frenar: como una persona, no como un robot
const CHASE = 60; // m por detrás a los que un rival va a su ritmo
const STRING = 9; // m más atrás para cada rival siguiente: van en fila y no en montón
const RIVAL_GRIP = 18; // m/s²: algo menos que el coche de quien juega
export const RESCUE = 1.5; // s fuera de la vía antes de volver a ella

const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

function place(world: World, path: Path, rival: Rival): Rival {
  const p = along(world, path, rival.s);
  const [x, y] = [p.x - Math.sin(p.heading) * rival.side, p.y + Math.cos(p.heading) * rival.side];
  const ahead = along(world, path, rival.s + 3);
  return { ...rival, x, y, z: groundAt(world, x, y, p.z, 1.6)?.z ?? p.z, heading: rival.heading + turn(rival.heading, p.heading) * 0.2, pitch: Math.atan2(ahead.z - p.z, 3) };
}
/** Los otros once, en dos filas por delante de `from`. */
const grid = (world: World, path: Path, from: number, who: CharacterId, speed: number) => rivalsOf(who).map((racer, n) => {
  const s = from + ROW * (RACERS - 1 - n);
  return place(world, path, { id: -1 - n, who: racer, lane: world.track ? LANES[n % LANES.length] : FILE, side: n % 2 ? 2.4 : -2.4, s, pitch: 0, x: 0, y: 0, z: 0, vz: 0, speed, heading: along(world, path, s).heading });
});
/** Los once acompañan a quien juega por una calle, ya lanzados y sin puestos ni meta que ganar. */
export const newPack = (world: World, path: Path, from: number, finish: number, who: CharacterId, speed: number): Race => ({ wait: -1, off: 0, s: from, path, marks: [finish], finish, rivals: grid(world, path, from, who, speed) });
/** Corren todos menos `who`, que sale el último. `metres`: solo el final de la vuelta; sin él, entera. */
export function newRace(world: World, metres = Infinity, who: CharacterId = "meymey"): Race | null {
  if (!world.circuit) return null;
  const { path, marks } = world.circuit;
  const finish = marks[marks.length - 1];
  const from = Math.max(0, finish - metres);
  return { wait: COUNTDOWN, off: 0, s: from, path, marks, finish, rivals: grid(world, path, from, who, 0) };
}
/** Puesto de quien juega, del 1 al 12. */
export const placeIn = (race: Race) => 1 + race.rivals.filter((r) => r.s > race.s).length;
/** Metros del próximo giro, o de la meta. */
export const nextMark = (race: Race) => race.marks.find((m) => m > race.s) ?? race.finish;
export const ordinal = (n: number) => `${n}${["st", "nd", "rd"][n - 1] ?? "th"}`; // solo del 1 al 12
/** Cuántos rivales han cruzado ya la meta. */
export const finishers = (race: Race) => race.rivals.filter((r) => r.s >= race.finish).length;
/** Los doce por orden de llegada, con quien juega en su puesto. */
export const standings = (race: Race, who: CharacterId): CharacterId[] => [...race.rivals, { who, s: race.s }].sort((a, b) => b.s - a.s).map((r) => r.who);

const [GRIP, STOPPING] = [22, 20]; // m/s²: algo menos de lo que da el coche, para avisar con tiempo
/** ¿Va demasiado rápido para una curva de las que vienen? */
export function tooFast(world: World, { path, s }: Race, speed: number) {
  for (let ahead = 10; ahead < 260; ahead += 10) {
    const bend = Math.abs(turn(along(world, path, s + ahead).heading, along(world, path, s + ahead + 20).heading)) / 20;
    if (speed ** 2 > GRIP / Math.max(bend, 1e-4) + 2 * STOPPING * ahead) return true;
  }
  return false;
}

/** Metros recorridos, buscando cerca de los de antes para no saltar a la calzada contraria. */
function progress(world: World, race: Race, me: Body) {
  const { path } = race;
  const near = clamp(race.s, 0, path.length); // detrás de la salida los metros son negativos
  let [best, least] = [near, Infinity];
  for (let s = Math.max(0, near - 30); s <= Math.min(path.length, near + 30); s += 2) {
    const p = along(world, path, s);
    const away = Math.hypot(p.x - me.x, p.y - me.y);
    if (away < least) [best, least] = [s, away];
  }
  const p = along(world, path, best);
  return best + (me.x - p.x) * Math.cos(p.heading) + (me.y - p.y) * Math.sin(p.heading);
}
/** Lo que un rival puede llevar en una pista: el agarre de cada curva y los metros que quedan para frenar. */
function trackSpeed(world: World, path: Path, s: number) {
  let most = RIVAL_PACE;
  for (let ahead = 0; ahead < 220; ahead += 20) {
    const bend = Math.abs(turn(along(world, path, s + ahead).heading, along(world, path, s + ahead + 20).heading)) / 20;
    most = Math.min(most, Math.sqrt(RIVAL_GRIP / Math.max(bend, 1e-4) + 2 * RIVAL_GRIP * ahead));
  }
  return most;
}
function drive(world: World, race: Race, rival: Rival, me: Body, dt: number): Rival {
  const { path } = race;
  const here = along(world, path, rival.s);
  const bend = Math.max(...[25, 50, 80].map((d) => Math.abs(Math.sin((along(world, path, rival.s + d).heading - here.heading) / 2))));
  // Si va muy por delante levanta el pie y si va muy por detrás aprieta: la carrera sigue abierta para cualquiera.
  const gap = rival.s - race.s;
  const behind = CHASE + STRING * (-1 - rival.id);
  const corner = race.marks.slice(0, -1).reduce((most, m) => (rival.s > m + 12 ? most : Math.min(most, Math.sqrt(CORNER ** 2 + 2 * BRAKING * Math.max(0, m - 12 - rival.s)))), Infinity);
  const parked = race.s >= race.finish; // acabada la carrera, se paran detrás de la meta
  // Se quedan pegados detrás de quien va a buen ritmo, y pasan a quien se duerme.
  const { ease, least } = world.track ? ON_TRACK : ON_ROAD;
  const pace = RIVAL_PACE * clamp(1 - (gap + behind) / ease, least, 1.1);
  const most = world.track ? trackSpeed(world, path, rival.s) : Math.max(CORNER, RIVAL_PACE * (1 - bend * 2.6));
  const wanted = Math.min(pace, corner, most, parked ? Math.max(0, (race.finish - 2 + rival.id * 6 - rival.s) * 1.2) : Infinity);
  // Detrás de otro rival no lo atraviesa: iguala su velocidad y espera su hueco.
  const leader = race.rivals.reduce<Rival | null>((near, r) => (r.s > rival.s && Math.abs(r.side - rival.side) < ROOM && (!near || r.s < near.s) ? r : near), null);
  const queue = leader ? Math.max(0, leader.speed + (leader.s - rival.s - TAIL) * 1.5) : Infinity;
  const speed = rival.speed + clamp(Math.min(wanted, queue) - rival.speed, -22 * dt, 13 * dt);
  const left = (me.x - here.x) * -Math.sin(here.heading) + (me.y - here.y) * Math.cos(here.heading);
  // Alcanza a quien juega: pasa por el lado que deja libre.
  const passing = gap < 0 && gap > -25 && Math.abs(left - rival.side) < WIDE + 0.3 && speed > me.speed;
  // Y si quien juega le llega por detrás, se aparta: los que esperan no hacen tapón.
  const yielding = gap >= 0 && gap < YIELD && Math.abs(left - rival.side) < WIDE + 0.3 && me.speed > speed - 1;
  const lane = passing || yielding ? (left > 0 ? -DODGE : DODGE) : rival.lane;
  return place(world, path, { ...rival, speed, s: Math.min(path.length, rival.s + speed * dt), side: rival.side + clamp(lane - rival.side, -3 * dt, 3 * dt) });
}
/** Separa los dos coches; a un rival no se le puede frenar ni sacar de la vía. */
function part(car: Car, rival: Rival): Car {
  const [c, s] = [Math.cos(rival.heading), Math.sin(rival.heading)];
  const [dx, dy] = [car.x - rival.x, car.y - rival.y];
  const [ahead, left] = [dx * c + dy * s, -dx * s + dy * c];
  if (Math.abs(ahead) > LONG || Math.abs(left) > WIDE || Math.abs(car.z - rival.z) > 2) return car;
  const [long, wide] = [LONG - Math.abs(ahead), WIDE - Math.abs(left)];
  if (ahead < 0 && long < wide) { // topa por detrás: sigue a su ritmo
    const fast = Math.min(0, rival.speed - (car.vx * c + car.vy * s));
    return { ...car, x: car.x - c * long, y: car.y - s * long, vx: car.vx + c * fast, vy: car.vy + s * fast, speed: car.speed + fast };
  }
  const out = (left < 0 ? -1 : 1) * Math.min(wide, 0.15);
  return { ...car, x: car.x - s * out, y: car.y + c * out };
}
/** Las defensas aguantan: el coche las roza, pierde algo de velocidad y sigue. En los retornos no hay. */
function rails(world: World, race: Race, car: Car, dt: number): Car {
  if (race.marks.slice(0, -1).some((m) => Math.abs(m - race.s) < 45)) return car;
  const p = along(world, race.path, race.s);
  const [c, s] = [Math.cos(p.heading), Math.sin(p.heading)];
  const left = -(car.x - p.x) * s + (car.y - p.y) * c;
  const most = race.path.width / 2 - RAIL_GAP;
  if (Math.abs(left) <= most || Math.abs(left) > most + 5) return car;
  return slide(car, { left, heading: p.heading }, most, dt);
}
/** La vía está cortada después de cada retorno: hay que girar. */
function stopAt(car: Car, wall: Wall): Car {
  const [c, s] = [Math.cos(wall.heading), Math.sin(wall.heading)];
  const [dx, dy] = [car.x - wall.x, car.y - wall.y];
  const ahead = dx * c + dy * s;
  if (ahead < -2.6 || ahead > 4 || Math.abs(-dx * s + dy * c) > 7 || Math.abs(car.z - wall.z) > 4) return car;
  const into = Math.max(0, car.vx * c + car.vy * s) * 1.2; // rebota un poco
  const [vx, vy] = [car.vx - c * into, car.vy - s * into];
  return { ...car, x: car.x - c * (ahead + 2.6), y: car.y - s * (ahead + 2.6), vx, vy, speed: vx * Math.cos(car.heading) + vy * Math.sin(car.heading) };
}
/** Un paso de los once cuando solo acompañan. */
export function stepPack(world: World, before: Race, me: Body, car: Car | undefined, dt: number): { race: Race; car: Car | undefined } {
  const race = { ...before, s: progress(world, before, me) };
  const rivals = race.rivals.map((r) => drive(world, race, r, me, dt));
  return { race: { ...race, rivals }, car: car && rivals.reduce(part, car) };
}
/** Un paso de carrera; devuelve también el coche de quien juega, por si se tocan. */
export function stepRace(world: World, before: Race, me: Body, car: Car | undefined, dt: number): { race: Race; car: Car | undefined } {
  const wait = Math.max(-1, before.wait - dt);
  if (wait > 0) return { race: { ...before, wait }, car };
  const off = groundAt(world, me.x, me.y, me.z, 1)?.surface === "via" ? 0 : before.off + dt;
  const race = { ...before, wait, off, s: progress(world, before, me) };
  const rivals = race.rivals.map((r) => drive(world, race, r, me, dt));
  return { race: { ...race, rivals }, car: car && rails(world, race, (world.circuit?.walls ?? []).reduce(stopAt, rivals.reduce(part, car)), dt) };
}
