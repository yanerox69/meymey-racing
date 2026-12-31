"use client";

import { ChevronLeft, ChevronRight, Flag, Map as MapIcon, Mic, Mountain, Play, RotateCcw, Trophy } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { MISSIONS, type Game } from "./game";
import { createGarage } from "./garageScene";
import { CHARACTERS, PARTS, ROSTER, SLOT_NAMES, SLOTS, type Build, type CharacterId, type Slot } from "./roster";
import { TRACKS } from "./tracks";

export const KEYS_HELP = [
  ["Arrows or W A S D", "Drive or walk"], ["Space", "Brake; on foot, jump"], ["E", "Get in or out of the car"], ["R", "Return to the track"],
  ["Q", "Switch to your friend"], ["Shift", "Run on foot"], ["C", "Crouch"], ["V", "Zoom in"], ["X", "Skip the scene"], ["Esc", "Pause"],
];
const card = "rounded-3xl border-4 border-white bg-white/90 text-[#3a2a5a] shadow-[0_6px_0_rgba(58,42,90,.18)]";
const chunky = "rounded-2xl px-5 font-extrabold min-h-12 transition-transform active:translate-y-1 focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-[#3a2a5a]";

/** Dibujo de la pista vista desde arriba. */
export function Outline({ points, className }: { points: number[]; className: string }) {
  const [xs, ys] = [points.filter((_, i) => i % 2 === 0), points.filter((_, i) => i % 2 === 1).map((y) => -y)];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [wide, tall] = [Math.max(...xs) - left, Math.max(...ys) - top];
  const edge = Math.max(wide, tall) * 0.06;
  return (
    <svg aria-hidden viewBox={`${left - edge} ${top - edge} ${wide + edge * 2} ${tall + edge * 2}`} className={className}>
      <polygon points={xs.map((x, i) => `${x},${ys[i]}`).join(" ")} fill="none" stroke="currentColor" strokeWidth={edge * 0.75} strokeLinejoin="round" />
    </svg>
  );
}

function Garage({ who, build }: { who: CharacterId; build: Build }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const garage = useRef<ReturnType<typeof createGarage> | null>(null);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    try {
      garage.current = createGarage(element);
    } catch (error) {
      console.error("No se pudo abrir el garaje en 3D", error);
      return;
    }
    const observer = new ResizeObserver(([entry]) => garage.current?.resize(entry.contentRect.width, entry.contentRect.height));
    observer.observe(element);
    return () => { observer.disconnect(); garage.current?.dispose(); garage.current = null; };
  }, []);
  useEffect(() => {
    try {
      garage.current?.show(who, build);
    } catch (error) {
      console.error("No se pudo mostrar el coche", error); // sin coche a la vista se puede jugar igual
    }
  }, [who, build]);
  return <canvas ref={canvas} role="img" aria-label="Your car" className="absolute inset-0 size-full" />;
}

function PartRow({ slot, build, onPick }: { slot: Slot; build: Build; onPick: (build: Build) => void }) {
  const names = PARTS[slot] as Record<string, string>;
  const list = Object.keys(names);
  const turn = (step: number) => onPick({ ...build, [slot]: list[(list.indexOf(build[slot]) + step + list.length) % list.length] });
  const arrow = "grid size-12 shrink-0 place-items-center rounded-full bg-[#ffd23f] active:translate-y-0.5 focus-visible:outline-4 focus-visible:outline-[#3a2a5a]";
  return (
    <li className="flex items-center gap-2">
      <button type="button" className={arrow} aria-label={`${SLOT_NAMES[slot]}: previous part`} onClick={() => turn(-1)}><ChevronLeft aria-hidden strokeWidth={3} /></button>
      <p className="min-w-0 flex-1 text-center leading-tight" aria-live="polite"><span className="block text-sm font-semibold text-[#6d5b92]">{SLOT_NAMES[slot]}</span><span key={build[slot]} className="block font-extrabold">{names[build[slot]]}</span></p>
      <button type="button" className={arrow} aria-label={`${SLOT_NAMES[slot]}: next part`} onClick={() => turn(1)}><ChevronRight aria-hidden strokeWidth={3} /></button>
    </li>
  );
}

const TRIPS: Record<string, ReactNode> = { colonia: <Mountain aria-hidden />, hotel: <Mic aria-hidden />, carrera: <Trophy aria-hidden /> };
type Props = {
  game: Game; who: CharacterId; build: Build;
  onWho: (id: CharacterId) => void; onBuild: (build: Build) => void;
  onPlay: () => void; onTour: () => void; onExpress: () => void; onMission: (n: number) => void; onQuit: () => void;
};
export function Menu({ game, who, build, onWho, onBuild, onPlay, onTour, onExpress, onMission, onQuit }: Props) {
  const begun = game.time > 0;
  const racing = game.race !== null && game.mission !== null;
  const { name, about, car, paint } = ROSTER[who];
  const won = (id: string) => game.done.includes(id);
  return (
    <div className="absolute inset-0 z-20 overflow-y-auto bg-gradient-to-b from-[#5cc8f5]/95 to-[#c9f2ff]/95 p-4 pb-10 text-[#3a2a5a] sm:p-8">
      <div className="mx-auto grid max-w-6xl gap-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 key={String(begun)} className="text-4xl font-extrabold text-white [paint-order:stroke] [-webkit-text-stroke:8px_#e8323f] sm:text-6xl">{begun ? "Paused" : "MeyMey Racing"}</h1>
            <p translate="no" className="mt-1 whitespace-nowrap text-xs font-extrabold sm:text-sm">Made with YaneroRockstar · Release 3112261012</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <p key={game.money} className={`${card} px-4 py-1 text-lg font-extrabold tabular-nums`}>{`${Math.round(game.money).toLocaleString("en-US")} coins`}</p>
            {game.mission !== null && <button type="button" className={`${chunky} bg-white`} onClick={onQuit}>Leave the race</button>}
            <button key={`play-${begun}`} type="button" className={`${chunky} flex items-center gap-2 bg-[#3a2a5a] text-lg text-white`} onClick={onPlay}>{begun ? <Play aria-hidden /> : <MapIcon aria-hidden />}{begun ? "Resume" : "Explore the beaches"}</button>
          </div>
        </header>

        <section aria-labelledby="piloto">
          <h2 id="piloto" className="text-2xl font-extrabold">Choose your driver</h2>
          <ul className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6 sm:gap-3 lg:grid-cols-12">
            {CHARACTERS.map((id) => (
              <li key={id}>
                <button type="button" aria-pressed={id === who} disabled={racing} onClick={() => onWho(id)} className={`grid w-full justify-items-center gap-1 rounded-3xl border-4 p-1 font-extrabold transition-transform disabled:opacity-60 max-sm:text-xs focus-visible:outline-4 focus-visible:outline-[#3a2a5a] ${id === who ? "-translate-y-1 border-[#3a2a5a] bg-[#ffd23f]" : "border-white bg-white/80 hover:-translate-y-1"}`}>
                  <span className="grid aspect-square w-full place-items-center overflow-hidden rounded-2xl" style={{ backgroundColor: `color-mix(in srgb, ${ROSTER[id].paint[0]} 35%, white)` }}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- la página se exporta estática */}
                    <img src={`sites/super-f1/retratos/${id}.webp`} alt="" width={320} height={320} className="size-full object-cover" />
                  </span>
                  {ROSTER[id].name}
                </button>
              </li>
            ))}
          </ul>
          {racing && <p className="mt-2 font-semibold">Leave the race first to change driver.</p>}
        </section>

        <section aria-label="Your car" className={`${card} grid gap-4 p-4 lg:grid-cols-[1.5fr_1fr]`}>
          <div className="relative min-h-56 overflow-hidden rounded-2xl sm:min-h-72" style={{ background: `radial-gradient(circle at 50% 60%, color-mix(in srgb, ${paint[0]} 30%, white), #e4f7ff)` }}>
            <Garage who={who} build={build} />
          </div>
          <div>
            {/* La clave rehace el texto al cambiar: el traductor del navegador sustituye los nodos y, sin ella, se queda el anterior. */}
            <h2 key={car} className="text-2xl font-extrabold">{car}</h2>
            <p key={who} className="font-semibold text-[#6d5b92]">{`${name}, number ${ROSTER[who].number}. ${about}.`}</p>
            <ul className="mt-3 grid gap-2">{SLOTS.map((slot) => <PartRow key={slot} slot={slot} build={build} onPick={onBuild} />)}</ul>
            <button type="button" className={`${chunky} mt-3 flex w-full items-center justify-center gap-2 bg-[#e4f7ff]`} onClick={() => onBuild(ROSTER[who].build)}><RotateCcw size={20} aria-hidden />Original parts</button>
          </div>
        </section>

        <section aria-labelledby="pista">
          <h2 id="pista" className="text-2xl font-extrabold">Choose a track</h2>
          <p className="font-semibold">You race the other eleven. Finish in the top three to reach the podium.</p>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {MISSIONS.map((m, n) => {
              const track = m.track === undefined ? null : TRACKS[m.track];
              return (
                <li key={m.id}>
                  <button type="button" onClick={() => onMission(n)} className={`${card} flex h-full w-full flex-col gap-2 p-4 text-left transition-transform hover:-translate-y-1 active:translate-y-0.5 focus-visible:outline-4 focus-visible:outline-[#3a2a5a]`}>
                    <span className="grid h-24 w-full place-items-center rounded-2xl text-white" style={{ backgroundColor: track ? track.colours[0] : "#ff9f1c" }}>
                      {track ? <Outline points={track.points} className="h-20 w-full" /> : <span className="[&>svg]:size-14">{TRIPS[m.id]}</span>}
                    </span>
                    <span className="text-lg font-extrabold leading-tight">{m.title}</span>
                    <span className="text-sm font-medium leading-snug">{m.about}</span>
                    {won(m.id) && <span className="mt-auto flex items-center gap-1 font-extrabold text-[#1c7a3e]"><Trophy size={18} aria-hidden />Won!</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-label="Tours" className="grid gap-3 sm:grid-cols-2">
          <button key={game.done.length} type="button" className={`${chunky} flex items-center gap-3 bg-[#e8323f] py-4 text-left text-xl text-white`} onClick={onTour}><Flag aria-hidden className="shrink-0" />{game.done.length && game.done.length < MISSIONS.length ? `Continue the tour: ${game.done.length} of ${MISSIONS.length}` : `Full tour: all ${MISSIONS.length} challenges`}</button>
          <button type="button" className={`${chunky} flex items-center gap-3 bg-[#ffd23f] py-4 text-left text-xl`} onClick={onExpress}><Trophy aria-hidden className="shrink-0" />Quick tour, about 5 minutes: race, karaoke and cup</button>
        </section>

        <details className={`${card} p-4`}>
          <summary className="cursor-pointer text-lg font-extrabold">How to play</summary>
          <p className="mt-2 font-medium">On a tablet or phone, push the joystick up to go and sideways to steer.</p>
          <dl className="mt-2 grid gap-x-8 sm:grid-cols-2">
            {KEYS_HELP.map(([key, text]) => <div key={key} className="flex justify-between gap-4 border-b-2 border-[#e4f7ff] py-1"><dt className="font-extrabold">{key}</dt><dd className="text-right font-medium">{text}</dd></div>)}
          </dl>
        </details>
      </div>
    </div>
  );
}
