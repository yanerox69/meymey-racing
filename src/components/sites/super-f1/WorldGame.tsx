"use client";

import { Expand, Pause, Star, Trophy, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { accompanied, canSkip, choose, CONFETTI, DOOR, EXPRESS, filmed, giveUp, goalSpot, keepToBeaches, leaveGrand, MISSIONS, NEAR, newGame, nextTour, recover, rivalsIn, skipAct, stepGame, switchPerson, toggleCrouch, tourMission, tourStart, useCar as toggleCar, worldOf, type Game } from "./game";
import { Menu } from "./Menu";
import { stepFriends } from "./friends";
import { nextMark, ordinal, placeIn, RACERS, tooFast } from "./race";
import { ROSTER, type Build, type CharacterId } from "./roster";
import { readSaved, save } from "./saved";
import { songTime } from "./song";
import { createSound } from "./sound";
import type { TrackData } from "./track";
import { useTrack } from "./useTrack";
import { vendorsOf } from "./coast";
import { LINES, nameOf, SILENCE, speakerOf, stepSpeech, type LineId } from "./voices";
import { createWorld, turnTo, type World } from "./world";
import { createWorldScene } from "./worldScene";

const LONGEST_STEP = 1 / 30;
const IDLE = 1000; // ms entre dibujos mientras el menú tapa el juego
const number = (value: number) => Math.round(value).toLocaleString("en-US");
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
/** Boca que se mueve con la frase, sílaba a sílaba. */
const syllables = (at: number) => 0.35 + 0.65 * Math.abs(Math.sin(at * 11)) * Math.abs(Math.sin(at * 4.3 + 1));
/** Radar: solo dibuja los trozos de calle cercanos, con el rumbo de la cámara hacia arriba. */
function createRadar(world: World) {
  const piecesOf = (paths: World["paths"]) => paths.flatMap((path) => {
    const list: { points: [number, number][]; box: number[]; main: boolean; width: number }[] = [];
    for (let i = 0; i < path.x.length - 1; i += 20) {
      const points = path.x.slice(i, i + 21).map((x, k): [number, number] => [x, path.y[i + k]]);
      const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
      list.push({ points, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], main: path.oneWay, width: path.width });
    }
    return list;
  });
  const streets = piecesOf(world.paths);
  const tracks = new Map<number, typeof streets>();
  return (canvas: HTMLCanvasElement, game: Game, yaw: number) => {
    const here = worldOf(world, game);
    if (game.grand !== null && here.circuit && !tracks.has(game.grand)) tracks.set(game.grand, piecesOf([here.circuit.path]));
    const pieces = game.grand === null ? streets : [...streets, ...(tracks.get(game.grand) ?? [])];
    const g = canvas.getContext("2d");
    if (!g) return;
    const { me } = game;
    const reach = 130 + Math.abs(me.speed) * 5;
    const size = canvas.width / 2;
    const scale = size / reach;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#a6dd7f";
    g.fillRect(0, 0, size * 2, size * 2);
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    // Adelante es arriba y la derecha de la cámara es la derecha del radar.
    const at = (x: number, y: number) => [size + ((x - me.x) * s - (y - me.y) * c) * scale, size - ((x - me.x) * c + (y - me.y) * s) * scale] as const;
    const far = reach * 1.5;
    g.lineJoin = g.lineCap = "round";
    for (const main of [false, true]) {
      g.strokeStyle = main ? "#ff9f1c" : "#ffffff";
      for (const p of pieces) {
        if (p.main !== main || p.box[0] > me.x + far || p.box[2] < me.x - far || p.box[1] > me.y + far || p.box[3] < me.y - far) continue;
        g.lineWidth = Math.max(2.5, p.width * scale);
        g.beginPath();
        for (const [x, y] of p.points) g.lineTo(...at(x, y));
        g.stroke();
      }
    }
    const dot = (x: number, y: number, r: number, colour: string) => {
      g.fillStyle = colour;
      g.beginPath();
      g.arc(...at(x, y), r, 0, 7);
      g.fill();
    };
    for (const car of game.cars) if (car.id !== game.driving) dot(car.x, car.y, 6, car.kind === "policia" ? "#ff4d4d" : "#7fd0ff");
    for (const rival of rivalsIn(game)) dot(rival.x, rival.y, 7, ROSTER[rival.who].paint[0]);
    const goal = goalSpot(here, game);
    if (goal) {
      const [x, y] = at(goal.x, goal.y);
      const away = Math.hypot(x - size, y - size);
      const k = Math.min(1, (size - 14) / (away || 1)); // lejos, se queda en el borde señalando el rumbo
      g.fillStyle = "#ffd23f";
      g.strokeStyle = "#0b1322";
      g.lineWidth = 3;
      g.beginPath();
      g.arc(size + (x - size) * k, size + (y - size) * k, 10, 0, 7);
      g.fill();
      g.stroke();
    }
    g.translate(size, size);
    g.rotate(yaw - me.heading);
    g.fillStyle = "#fff";
    g.strokeStyle = "#0b1322";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, -13); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath();
    g.fill();
    g.stroke();
  };
}

const panel = "rounded-2xl border-4 border-white bg-white/90 px-4 font-bold text-[#3a2a5a]";
const button = "flex min-h-12 min-w-12 items-center justify-center gap-2 rounded-2xl border-4 border-white bg-[#ffd23f] px-3 font-extrabold text-[#3a2a5a] active:translate-y-0.5 focus-visible:outline-4 focus-visible:outline-[#3a2a5a]";

type Stick = { x: number; y: number };
function Joystick({ onMove }: { onMove: (stick: Stick) => void }) {
  const [knob, setKnob] = useState<Stick>({ x: 0, y: 0 });
  const set = (stick: Stick) => { onMove(stick); setKnob(stick); };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const [x, y] = [(e.clientX - box.left) / box.width * 2 - 1, 1 - (e.clientY - box.top) / box.height * 2];
    const long = Math.max(1, Math.hypot(x, y));
    set({ x: x / long, y: y / long });
  };
  const drop = () => set({ x: 0, y: 0 });
  return (
    <div
      className="absolute bottom-4 left-4 hidden size-32 touch-none rounded-full border-2 border-white/40 bg-black/25 pointer-coarse:block" aria-hidden
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e); }}
      onPointerUp={drop} onPointerCancel={drop}
    >
      <span className="absolute left-1/2 top-1/2 -ml-6 -mt-6 size-12 rounded-full bg-white/60" style={{ transform: `translate(${knob.x * 40}px, ${-knob.y * 40}px)` }} />
    </div>
  );
}

/** Mando de consola: palanca y gatillos, y los botones recién pulsados. */
function readPad(held: ReadonlySet<number>, driving: boolean) {
  const found = navigator.getGamepads?.().find((p) => p?.mapping === "standard");
  if (!found) return null;
  const tilt = (value: number) => (Math.abs(value) > 0.15 ? value : 0);
  const down = new Set(found.buttons.flatMap((b, i) => (b.pressed ? [i] : [])));
  return {
    x: tilt(found.axes[0]), y: driving ? found.buttons[7].value - found.buttons[6].value : -tilt(found.axes[1]),
    jump: down.has(0), run: down.has(1), down, fresh: (n: number) => down.has(n) && !held.has(n),
  };
}

/** Vista por la mira: círculo, cruz y escala de distancia. */
const Scope = ({ zoom }: { zoom: number }) => (
  <div className="pointer-events-none absolute inset-0">
    <svg viewBox="-160 -90 320 180" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden>
      <path d="M-900 -900H900V900H-900Z M0 -84A84 84 0 1 0 0 84A84 84 0 1 0 0 -84Z" fillRule="evenodd" fill="#050608" />
      <circle r="84" fill="none" stroke="#000" strokeOpacity=".55" strokeWidth="6" />
      <path d="M-84 0H-14M14 0H84M0 -84V-14M0 14V84" stroke="#0b0d10" strokeWidth=".8" />
      <path d="M-84 0H-55M55 0H84M0 55V84" stroke="#0b0d10" strokeWidth="2" />
      <circle r=".8" fill="#e0352b" />
      {[1, 2, 3, 4].map((n) => <path key={n} d={`M${-20 + n * 3} ${14 + n * 9}H${20 - n * 3}`} stroke="#0b0d10" strokeWidth="1" strokeDasharray="1 3" />)}
    </svg>
    <p className="absolute right-4 top-20 rounded-md bg-[#0b1322]/85 px-3 py-1 tabular-nums">{zoom.toLocaleString("en-US", { maximumFractionDigits: 1 })}×</p>
  </div>
);

/** Qué tecla toca ahora, para quien juega por primera vez. */
function hint(world: World, game: Game, away: number | null) {
  const goal = game.mission === null ? null : MISSIONS[game.mission].goals[game.step];
  if (!goal || game.ceremony) return "";
  if (goal.act && away !== null && away < NEAR) return game.driving === null ? "Walk with W to the yellow light" : "Brake with Space and get out with E";
  if (game.driving === null) return "Get in the car with E";
  if (game.race && nextMark(game.race) < game.race.finish && nextMark(game.race) - game.race.s < 260) return "Brake! U-turn to the left at the yellow light";
  if (game.grand !== null && game.race && tooFast(world, game.race, game.me.speed)) return "Brake! Tight corner ahead";
  return "W to go, A and D to steer, R to return to the track";
}

function Play({ data }: { data: TrackData }) {
  const [stored] = useState(readSaved);
  const base = useMemo(() => createWorld(data), [data]);
  const drawRadar = useMemo(() => createRadar(base), [base]);
  const vendors = useMemo(() => vendorsOf(base.data), [base]);
  const [hud, setHud] = useState(() => keepToBeaches(base, newGame(base, stored, stored.who)));
  const world = worldOf(base, hud); // con la pista del gran premio, si hay una puesta
  const [paused, setPaused] = useState(true);
  const [noWebgl, setNoWebgl] = useState(false);
  const game = useRef(hud);
  const speech = useRef(SILENCE);
  const [line, setLine] = useState<LineId | null>(null);
  const live = useRef(paused);
  const held = useRef<ReadonlySet<string>>(new Set());
  const stick = useRef<Stick>({ x: 0, y: 0 });
  const look = useRef({ yaw: hud.me.heading, tilt: 0.2, still: 9, zoom: 0 });
  const [zoom, setZoom] = useState(0);
  const pad = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const radar = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);

  const [builds, setBuilds] = useState(stored.builds);
  const buildsNow = useRef(builds);
  const scene3d = useRef<ReturnType<typeof createWorldScene> | null>(null);
  const act = (change: (g: Game) => Game) => { game.current = change(game.current); setHud(game.current); };
  // Durante una escena no se sube al coche ni se cambia de persona.
  const play = (change: (g: Game) => Game) => { if (!game.current.ceremony) { game.current = change(game.current); setHud(game.current); } };
  const sound = useRef<ReturnType<typeof createSound> | null>(null);
  const [muted, setMuted] = useState(stored.muted);
  const halt = useCallback(() => {
    live.current = true;
    held.current = new Set();
    setPaused(true);
    sound.current?.pause(true);
  }, []);
  const resume = () => {
    live.current = false;
    held.current = new Set();
    setPaused(false);
    if (!sound.current) {
      // El navegador solo deja sonar después de una pulsación, por eso se crea al empezar.
      try {
        sound.current = createSound(data);
        sound.current.mute(muted);
      } catch (error) {
        console.error("Este navegador no dio sonido", error);
      }
    }
    sound.current?.pause(false);
  };
  const keep = useCallback((muted: boolean) => { const { who, money, done } = game.current; save({ who, builds: buildsNow.current, money, done, muted }); }, []);
  const pickWho = (who: CharacterId) => { act((g) => choose(g, who)); keep(muted); };
  const pickBuild = (build: Build) => {
    const { who } = game.current;
    buildsNow.current = { ...buildsNow.current, [who]: build };
    setBuilds(buildsNow.current);
    scene3d.current?.rebuild(who);
    keep(muted);
  };
  const toggleMute = () => {
    setMuted(!muted);
    sound.current?.mute(!muted);
    keep(!muted);
  };
  useEffect(() => { return () => { sound.current?.dispose(); sound.current = null; }; }, []);

  const aim = (to: number) => {
    if (to && game.current.driving !== null) return;
    look.current = { ...look.current, zoom: to, tilt: Boolean(to) === Boolean(look.current.zoom) ? look.current.tilt : to ? 0 : 0.2 };
    setZoom(to);
  };
  useEffect(() => {
    const element = pad.current;
    if (!zoom || !element) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault(); // con la mira puesta la rueda no mueve la página
      aim(clamp(look.current.zoom * (e.deltaY < 0 ? 1.25 : 0.8), 2, 16));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [zoom]);

  useEffect(() => {
    if (paused) return;
    const ACTIONS: Record<string, () => void> = {
      KeyE: () => play((g) => toggleCar(world, g)), KeyF: () => play((g) => toggleCar(world, g)), KeyQ: () => play(switchPerson), KeyC: () => play(toggleCrouch), KeyV: () => aim(look.current.zoom ? 0 : 4), KeyR: () => play((g) => recover(world, g)), KeyX: () => act(skipAct), Escape: () => halt(), KeyP: () => halt(),
    };
    const MOVES = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "ShiftLeft", "ShiftRight"];
    const onKey = (e: KeyboardEvent) => {
      if (e.type === "keydown" && (e.ctrlKey || e.metaKey || e.altKey)) return;
      if (e.type === "keyup" && e.key === "Meta") held.current = new Set(); // con Cmd pulsada, macOS no avisa de las teclas que se sueltan
      if (e.type === "keydown" && e.target instanceof Element && e.target.closest("input, select, textarea")) return;
      const move = MOVES.includes(e.code);
      if (!move && !ACTIONS[e.code]) return;
      e.preventDefault();
      if (move) held.current = new Set(e.type === "keydown" ? [...held.current, e.code] : [...held.current].filter((k) => k !== e.code));
      else if (e.type === "keydown" && !e.repeat) ACTIONS[e.code]();
    };
    const stop = () => halt();
    addEventListener("keydown", onKey);
    addEventListener("keyup", onKey);
    addEventListener("blur", stop);
    return () => {
      removeEventListener("keydown", onKey);
      removeEventListener("keyup", onKey);
      removeEventListener("blur", stop);
    };
  }, [paused, world, halt]); // las acciones usan el mundo de lo que se ve

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let scene: ReturnType<typeof createWorldScene>;
    try {
      scene = createWorldScene(element, base, (id) => buildsNow.current[id]);
      scene3d.current = scene;
    } catch (error) {
      console.error("No se pudo crear el mundo 3D", error);
      queueMicrotask(() => setNoWebgl(true));
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      scene.resize(width, height);
    });
    observer.observe(element);
    let request = 0;
    let before = performance.now();
    let shown = 0;
    let drawn = -IDLE;
    let saved = game.current;
    let last = game.current.me;
    let heard = game.current;
    let padHeld: ReadonlySet<number> = new Set();
    const loop = (now: number) => {
      request = requestAnimationFrame(loop);
      const seconds = Math.min(0.1, (now - before) / 1000);
      before = now;
      const view = look.current;
      const pad = readPad(padHeld, game.current.driving !== null);
      if (pad) {
        if (!live.current && !game.current.ceremony) {
          if (pad.fresh(2)) game.current = toggleCar(worldOf(base, game.current), game.current);
          if (pad.fresh(3)) game.current = recover(worldOf(base, game.current), game.current);
        }
        if (!live.current && pad.fresh(9)) halt();
        padHeld = pad.down;
      }
      if (!live.current) {
        const on = (...codes: string[]) => Number(codes.some((k) => held.current.has(k)));
        const x = clamp(on("KeyD", "ArrowRight") - on("KeyA", "ArrowLeft") + stick.current.x + (pad?.x ?? 0), -1, 1);
        const y = clamp(on("KeyW", "ArrowUp") - on("KeyS", "ArrowDown") + stick.current.y + (pad?.y ?? 0), -1, 1);
        const run = Boolean(on("ShiftLeft", "ShiftRight")) || Math.hypot(stick.current.x, stick.current.y) > 0.9 || Boolean(pad?.run);
        const input = { x, y, run, jump: Boolean(on("Space")) || Boolean(pad?.jump) };
        const steps = Math.ceil(seconds / LONGEST_STEP);
        for (let i = 0; i < steps; i++) {
          const next = keepToBeaches(base, stepGame(worldOf(base, game.current), game.current, { ...input, view: view.yaw }, seconds / steps));
          game.current = stepFriends(base, next, accompanied(next), seconds / steps);
        }
        speech.current = stepSpeech(speech.current, heard, game.current, seconds, vendors);
        heard = game.current;
        sound.current?.update(game.current, y, seconds, speech.current);
        view.still += seconds;
        const { me, driving } = game.current;
        // Al manejar, la cámara vuelve sola detrás del coche.
        if (driving !== null && view.still > 1.2) {
          const behind = me.speed < -1 ? me.heading + Math.PI : me.heading;
          view.yaw = turnTo(view.yaw, behind, Math.min(3, 0.6 + Math.abs(me.speed) * 0.25) * seconds);
        }
      }
      const state = game.current;
      // Al aparecer en otro sitio, la cámara mira hacia donde mira el coche.
      if (Math.hypot(state.me.x - last.x, state.me.y - last.y) > 50) look.current = { yaw: state.me.heading, tilt: 0.2, still: 9, zoom: 0 };
      last = state.me;
      if (state.ceremony > 0) {
        if (view.zoom) aim(0);
        const film = filmed(state);
        if (state.act === "copa") view.yaw = state.me.heading + (film < CONFETTI.behind ? 2.9 : 0.72);
        else view.yaw = state.me.heading + (state.act === "hotel" ? 0.4 : 2.35) + state.ceremony * 0.06; // que nadie tape a la pareja; gira despacio
        view.tilt = state.act === "copa" && film >= CONFETTI.behind ? 0.16 : 0.06;
      }
      if (state.driving !== null && view.zoom) aim(0);
      const { id, at } = speech.current;
      const who = id && speakerOf(LINES[id].who, state);
      if (!live.current || now - drawn > IDLE) { // con el menú encima basta un dibujo por segundo
        drawn = now;
        scene.render(state, view, live.current ? 0 : seconds, who ? { who, open: at < LINES[id].seconds ? syllables(at) : 0 } : null);
      }
      if (now - shown > 100) {
        shown = now;
        setHud(state);
        setLine(id);
        if (radar.current) drawRadar(radar.current, state, view.yaw);
        if (state.money !== saved.money || state.done !== saved.done) { saved = state; keep(sound.current?.muted() ?? false); }
      }
    };
    request = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(request);
      observer.disconnect();
      scene.dispose();
      scene3d.current = null;
    };
  }, [base, drawRadar, halt, vendors, keep]);

  const mission = hud.mission === null ? null : MISSIONS[hud.mission];
  const goal = mission && goalSpot(world, hud);
  const away = goal ? Math.hypot(goal.x - hud.me.x, goal.y - hud.me.y) : null;
  const touring = hud.tour !== null && hud.tour < MISSIONS.length;
  const contest = hud.race ?? hud.pack; // la carrera, o la subida de los doce a Caracas
  const finished = hud.tour === MISSIONS.length;
  const nearCar = hud.driving === null && [...hud.cars.filter((c) => c.kind !== "policia"), ...hud.traffic].some((c) => Math.hypot(c.x - hud.me.x, c.y - hud.me.y) < DOOR);
  const press = (down: boolean) => { held.current = new Set(down ? ["Space"] : []); }; // en pantalla táctil lo demás va por la palanca
  return (
    <div ref={frame} className="relative h-dvh select-none overflow-hidden bg-[#5cc8f5] text-[#3a2a5a]">
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" role="img" aria-label="3D world of La Guaira and Caracas" />
      <div
        ref={pad}
        onContextMenu={(e) => { e.preventDefault(); if (!paused) aim(look.current.zoom ? 0 : 4); }}
        className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing"
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const { yaw, tilt, zoom: power } = look.current;
          const fine = 1 / (power || 1);
          look.current = { yaw: yaw - e.movementX * 0.006 * fine, tilt: clamp(tilt + e.movementY * 0.004 * fine, power ? -1 : -0.15, 1.2), still: 0, zoom: power };
        }}
      />
      {zoom > 0 && <Scope zoom={zoom} />}
      <p aria-hidden={hud.act !== "hotel"} className="pointer-events-none absolute inset-0 grid place-items-center bg-[#05080e] text-4xl font-semibold transition-opacity duration-500" style={{ opacity: hud.act === "hotel" ? clamp((5 - hud.ceremony) / 2, 0, 1) : 0 }}>Good night! Tomorrow, the grand cup</p>
      {noWebgl && (
        <div role="alert" className="absolute inset-0 z-30 grid place-content-center justify-items-center gap-4 bg-[#5cc8f5] p-6 text-center text-xl font-bold">
          <p>The 3D game could not be opened. Reload the page; if it still fails, try another browser.</p>
          <button type="button" className={button} onClick={() => location.reload()}>Reload</button>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          {mission && (
            <div className={`${panel} py-2`}>
              {/* Lo que cambia a cada instante no se traduce; lo demás lleva clave para que el traductor del navegador no lo congele. */}
              {touring && <p key={mission.id} className="text-sm">{hud.express ? `Quick tour, ${EXPRESS.indexOf(hud.tour ?? 0) + 1} of ${EXPRESS.length}` : `Challenge ${(hud.tour ?? 0) + 1} of ${MISSIONS.length}`}: {mission.title}</p>}
              {contest
                ? <p translate="no" className="text-3xl font-black tabular-nums">{ordinal(placeIn(contest))} <span className="text-base font-bold">of {RACERS}, {number(Math.max(0, contest.finish - contest.s))} m to go</span></p>
                : <p key={hud.step} className="max-sm:text-sm">{mission.goals[hud.step].text}{away !== null && <span translate="no" className="tabular-nums">. {number(away)} m away</span>}</p>}
              {hud.left !== null && <p translate="no" className="text-sm tabular-nums">{clock(hud.left)} left</p>}
              <p key={hint(world, hud, away)} className="text-sm font-semibold pointer-coarse:hidden">{hint(world, hud, away)}</p>
            </div>
          )}
        </div>
        <div className="text-right">
          <div className="flex items-start justify-end gap-2 max-sm:w-[9.5rem] max-sm:flex-wrap pointer-coarse:w-[9.5rem] pointer-coarse:flex-wrap">
            {touring && !paused && !hud.ceremony && <button type="button" className={`${button} pointer-events-auto`} onClick={() => act((g) => tourMission(world, g, nextTour(g), g.express))}>Skip challenge</button>}
            {!paused && <button type="button" className={`${button} pointer-events-auto`} aria-label="Pause and menu" onClick={() => halt()}><Pause size={20} aria-hidden /></button>}
            {!paused && <button type="button" className={`${button} pointer-events-auto`} aria-label="Mute" aria-pressed={muted} onClick={toggleMute}>{muted ? <VolumeX size={20} aria-hidden /> : <Volume2 size={20} aria-hidden />}</button>}
            {!paused && <button type="button" className={`${button} pointer-events-auto`} aria-label="Full screen" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else frame.current?.requestFullscreen().catch((error) => console.error("Sin pantalla completa", error)); }}><Expand size={20} aria-hidden /></button>}
          </div>
          {hud.wanted > 0 && (
            <p className="mt-1 flex justify-end gap-1" role="status" aria-label={`The police are after you, level ${hud.wanted} of 3`}>
              {[1, 2, 3].map((n) => <Star key={n} size={24} aria-hidden className={n <= hud.wanted ? "fill-[#ffd23f] text-[#3a2a5a]" : "fill-white/50 text-white"} />)}
            </p>
          )}
        </div>
      </div>
      {hud.race && hud.mission !== null && hud.race.wait > -1 && !paused && <p translate="no" role="status" className="pointer-events-none absolute inset-x-0 top-1/4 text-center text-8xl font-black text-white [paint-order:stroke] [-webkit-text-stroke:14px_#e8323f]">{hud.race.wait > 3 ? "" : hud.race.wait > 0 ? Math.ceil(hud.race.wait) : "Go!"}</p>}
      {hud.noticeFor > 0 && !paused && hud.act !== "copa" && <p key={hud.notice} role="status" className={`${panel} pointer-events-none absolute inset-x-0 top-1/4 mx-auto w-fit max-w-[90%] py-3 text-center text-lg max-sm:pointer-coarse:top-auto max-sm:pointer-coarse:bottom-[21rem] sm:pointer-coarse:top-[45%]`}>{hud.notice}</p>}

      {/* En el teléfono: de pie, entre la misión y el radar; tumbado, entre la palanca y los botones. */}
      {line && !paused && (
        <p key={line} className={`${panel} pointer-events-none absolute inset-x-0 bottom-20 mx-auto w-fit max-w-[60%] py-2 text-center max-sm:bottom-36 sm:text-lg max-sm:pointer-coarse:bottom-64 max-sm:pointer-coarse:max-w-[90%] sm:pointer-coarse:bottom-4 sm:pointer-coarse:left-40 sm:pointer-coarse:right-64 sm:pointer-coarse:max-w-none`}>
          <span className="font-black text-[#c01f35]">{nameOf(LINES[line].who, hud)}: </span>{LINES[line].text}
        </p>
      )}
      <canvas ref={radar} width={360} height={360} aria-hidden style={{ visibility: hud.act === "copa" || songTime(hud) !== null ? "hidden" : undefined }} className="pointer-events-none absolute bottom-4 left-4 size-28 rounded-full border-4 border-white max-sm:pointer-coarse:bottom-[9.5rem] sm:pointer-coarse:bottom-auto sm:pointer-coarse:top-32 pointer-coarse:size-24 xl:size-44" />
      <div className="pointer-events-none absolute bottom-4 right-4 text-right pointer-coarse:bottom-52">
        {hud.driving !== null
          ? <p translate="no" className={`${panel} py-1 text-3xl font-black tabular-nums`}>{number(Math.abs(hud.me.speed) * 3.6)} <span className="text-base font-bold">km/h</span></p>
          : hud.act !== "copa" && <p key={nearCar ? "coche" : hud.who} className={`${panel} py-2`}>{nearCar ? "E: get in the car" : ROSTER[hud.who].name}</p>}
      </div>

      <Joystick onMove={(s) => { stick.current = s; }} />
      <div className="absolute bottom-4 right-4 hidden grid-cols-2 gap-2 pointer-coarse:grid max-sm:w-48 max-sm:*:px-1 max-sm:*:text-sm">
        <button type="button" className={button} onClick={() => play((g) => toggleCar(world, g))}><span key={String(hud.driving)}>{hud.driving === null ? "Get in" : "Get out"}</span></button>
        <button type="button" className={`${button} touch-none`} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); press(true); }} onPointerUp={() => press(false)} onPointerCancel={() => press(false)}><span key={String(hud.driving)}>{hud.driving === null ? "Jump" : "Brake"}</span></button>
        <button type="button" className={button} onClick={() => play((g) => recover(world, g))}>To the track</button>
        {hud.driving === null && <button type="button" className={button} onClick={() => play(switchPerson)}>Switch</button>}
      </div>

      {canSkip(hud) && !paused && <button type="button" className={`${button} absolute inset-x-0 bottom-4 z-10 mx-auto w-fit pointer-coarse:bottom-52`} onClick={() => act(skipAct)}>Skip scene <span className="pointer-coarse:hidden">(X)</span></button>}
      {finished && !paused && (
        <div role="dialog" aria-label="Tour finished" className="absolute inset-0 z-20 grid place-content-center justify-items-center gap-5 bg-gradient-to-b from-[#5cc8f5] to-[#c9f2ff] p-6 text-center">
          <Trophy size={96} aria-hidden className="fill-[#ffd23f]" />
          <h2 className="text-4xl font-black">{hud.done.length === MISSIONS.length ? `All ${MISSIONS.length} challenges complete!` : "Tour finished!"}</h2>
          <p className="text-xl font-bold">{hud.done.length} of {MISSIONS.length} challenges and {number(hud.money)} coins</p>
          <div className="flex flex-wrap justify-center gap-3">
            {hud.done.length < MISSIONS.length && <button type="button" autoFocus className={button} onClick={() => act((g) => tourMission(world, g, tourStart(g)))}>Play the remaining ones</button>}
            <button type="button" className={`${button} bg-white`} onClick={() => { act((g) => ({ ...g, tour: null })); halt(); }}>Back to the menu</button>
          </div>
        </div>
      )}
      {paused && !noWebgl && (
        <Menu
          game={hud} who={hud.who} build={builds[hud.who]} onWho={pickWho} onBuild={pickBuild} onPlay={resume}
          onTour={() => { const on = (g: Game) => g.tour !== null && g.tour < MISSIONS.length; act((g) => tourMission(world, g, on(g) && g.tour !== null ? g.tour : tourStart(g), on(g) && g.express)); resume(); }}
          onExpress={() => { act((g) => tourMission(world, g, EXPRESS[0], true)); resume(); }}
          onMission={(n) => { act((g) => tourMission(world, g, n)); resume(); }}
          onQuit={() => act((g) => (g.grand === null ? { ...giveUp(g), tour: null } : leaveGrand(base, g)))}
        />
      )}
    </div>
  );
}
export function WorldGame() {
  const { data, failed } = useTrack();
  if (data) return <Play data={data} />;
  return (
    <div role="status" className="grid h-dvh place-items-center bg-[#5cc8f5] p-6 text-center text-2xl font-extrabold text-white">
      {failed ? "The map could not be loaded. Reload the page." : "Getting the cars ready…"}
    </div>
  );
}
