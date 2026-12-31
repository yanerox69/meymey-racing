// Los otros once en el paseo libre y en el viaje a la Colonia: cada uno conduce su F1 alrededor de quien juega.
import type { Game } from "./game";
import { rivalsOf, type CharacterId } from "./roster";
import { angleTo, freeGround, groundAt, newCar, stepCar, type Body, type Car, type World } from "./world";

/** `stuck`: segundos que lleva queriendo avanzar sin poder. */
export type Friend = Car & { who: CharacterId; stuck: number };

/** Sitio de cada uno: metros por delante y a la izquierda de quien juega. El centro queda libre para conducir, y detrás va la cámara. */
const PLACES: readonly [ahead: number, left: number][] = [[9, 4.4], [9, -4.4], [18, 4.4], [18, -4.4], [27, 4.4], [27, -4.4], [1, 5.6], [1, -5.6], [36, 4.4], [36, -4.4], [45, 4.4]];
const LOST = 70; // m: más lejos, reaparece detrás de quien juega
const PATIENCE = 1.5; // s atascado antes de reaparecer
const BOOST = 1.25; // para que puedan volver a su sitio
const NEAR_ENOUGH = 5; // m del sitio a los que se para si quien juega está parado
const WAITS = 25; // m: si quien juega va a pie, esperan mientras no se aleje más
const [LONG, WIDE] = [4.8, 2.2]; // m entre centros a los que dos F1 se tocan
const NUDGE = 0.35; // m por paso que se apartan
const CLIMB = 8; // m de desnivel hasta el sitio

const dry = (world: World, x: number, y: number, z: number, step = CLIMB) => {
  const ground = freeGround(world, x, y, z, 1.5, step);
  return ground && ground.surface !== "agua" ? ground : null;
};
const from = (me: Body, ahead: number, left: number) => {
  const [c, s] = [Math.cos(me.heading), Math.sin(me.heading)];
  return { x: me.x + c * ahead - s * left, y: me.y + s * ahead + c * left };
};
const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** Aparece en el primer hueco libre: en su sitio al empezar, y si no, detrás, donde no se le ve llegar. */
function appear(world: World, me: Body, friend: Friend, others: Friend[], places: readonly (readonly [number, number])[]): Friend {
  for (const [ahead, left] of places) {
    const at = from(me, ahead, left);
    const ground = dry(world, at.x, at.y, me.z);
    if (!ground || others.some((o) => far(o, at) < LONG + 1)) continue;
    const speed = Math.max(0, me.speed);
    return { ...friend, ...at, z: ground.z, vz: 0, heading: me.heading, speed, vx: Math.cos(me.heading) * speed, vy: Math.sin(me.heading) * speed, stuck: 0 };
  }
  return friend;
}
const BEHIND = [16, 22, 28, 35, 42, 49, 56].flatMap((back) => [0, 4, -4].map((left) => [-back, left] as const));

/** Se aparta de los coches que toca; a quien juega nunca se le frena. */
function apart(world: World, friend: Friend, others: Body[]): Friend {
  return others.reduce<Friend>((f, o) => {
    const [c, s] = [Math.cos(o.heading), Math.sin(o.heading)];
    const [dx, dy] = [f.x - o.x, f.y - o.y];
    const [ahead, left] = [dx * c + dy * s, -dx * s + dy * c];
    if (Math.abs(ahead) > LONG || Math.abs(left) > WIDE || Math.abs(f.z - o.z) > 2) return f;
    const [x, y] = [f.x - s * NUDGE * (left < 0 ? -1 : 1), f.y + c * NUDGE * (left < 0 ? -1 : 1)];
    return dry(world, x, y, f.z, 1.6) ? { ...f, x, y } : f;
  }, friend);
}

function follow(world: World, me: Body, onFoot: boolean, friend: Friend, n: number, dt: number): Friend {
  const [ahead, left] = PLACES[n];
  const own = from(me, ahead, left);
  // Si su sitio cae en el mar o en una casa, va en fila detrás.
  const goal = dry(world, own.x, own.y, me.z) ? own : from(me, -16 - 5 * n, 0);
  const [c, s] = [Math.cos(me.heading), Math.sin(me.heading)];
  const late = (goal.x - friend.x) * c + (goal.y - friend.y) * s;
  const away = far(goal, friend);
  const moving = Math.abs(me.speed) > 3 && !onFoot;
  const aim = moving ? { x: goal.x + c * (8 + me.speed * 0.5), y: goal.y + s * (8 + me.speed * 0.5) } : goal;
  const rest = onFoot ? far(me, friend) < WAITS : away < NEAR_ENOUGH;
  const wanted = moving ? Math.max(0, me.speed + Math.max(-12, Math.min(25, late * 0.8))) : rest ? 0 : Math.min(14, away * 0.8);
  const turn = angleTo(friend.heading, Math.atan2(aim.y - friend.y, aim.x - friend.x));
  const fast = Math.abs(turn) > 1 ? Math.min(wanted, 9) : wanted; // para dar la vuelta, despacio
  const { car, sunk } = stepCar(world, friend, { gas: friend.speed < fast ? 1 : friend.speed > fast + 1.5 ? -1 : 0, steer: Math.max(-1, Math.min(1, turn * 2.5)), hand: false }, dt, BOOST);
  const wet = sunk || !dry(world, car.x, car.y, car.z + 0.5, 1.6);
  const next = wet || wanted === 0 && car.speed < 0 ? { ...friend, vx: 0, vy: 0, speed: 0 } : { ...car };
  return { ...friend, ...next, stuck: fast > 4 && Math.abs(next.speed) < 1.5 ? friend.stuck + dt : 0 };
}

export const SNACK_TURN = 1.1; // rad entre la mirada de la pareja y la cámara mientras meriendan
/** Metros detrás de la pareja y hacia un lado, vistos desde la cámara: nadie tapa a nadie. */
const TABLE: readonly [back: number, side: number][] = [[1.3, 1.35], [1.3, -1.35], [1.3, 2.7], [1.3, -2.3], [2.8, 2.75], [2.8, -2.5], [2.8, 4.3], [2.8, -4.3], [4.3, 5.9], [4.3, -5.9]];
/** Dónde meriendan de pie los que acompañan, además de la pareja. */
export function table(world: World, game: Pick<Game, "me" | "mate">, guests: CharacterId[]): (Body & { who: CharacterId })[] {
  const { me, mate } = game;
  const [x, y] = [(me.x + mate.x) / 2, (me.y + mate.y) / 2];
  const turn = me.heading + snackSide(me, mate) * SNACK_TURN;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return guests.slice(0, TABLE.length).map((who, n) => {
    const [back, side] = TABLE[n];
    const at = { x: x - c * back - s * side, y: y - s * back + c * side };
    return { ...at, who, z: groundAt(world, at.x, at.y, me.z + 0.5, 1.5)?.z ?? me.z, vz: 0, speed: 0, heading: me.heading + angleTo(me.heading, turn) * 0.7 };
  });
}
/** De qué lado de la pareja se pone la cámara: del de quien juega. */
export const snackSide = (me: Body, mate: Body) => (Math.sin(Math.atan2(mate.y - me.y, mate.x - me.x) - me.heading) > 0 ? -1 : 1);

/** Un paso de los once; si no acompañan, no están. Durante una escena se quedan donde estaban. */
export function stepFriends(world: World, game: Game, along: boolean, dt: number): Game {
  if (!along) return game.friends.length ? { ...game, friends: [] } : game;
  if (game.ceremony > 0 && game.friends.length) return game;
  const { me } = game;
  const names = rivalsOf(game.who);
  const known = game.friends.length ? game.friends : names.map((who, n): Friend => ({ ...newCar(-1 - n, "f1", { ...me, x: Infinity }), who, stuck: 0 }));
  const onFoot = game.driving === null;
  const friends = known.reduce<Friend[]>((done, old, n) => {
    const friend = { ...old, who: names[n] }; // si se cambia de personaje, cambian los demás
    const others = [...done, ...known.slice(n + 1)];
    if (!Number.isFinite(friend.x)) return [...done, appear(world, me, friend, others, [PLACES[n], ...BEHIND])];
    if (far(friend, me) > LOST || friend.stuck > PATIENCE) return [...done, appear(world, me, { ...friend, stuck: 0 }, others, BEHIND)];
    return [...done, apart(world, follow(world, me, onFoot, friend, n, dt), onFoot ? others : [me, ...others])];
  }, []);
  return { ...game, friends };
}
