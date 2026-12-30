// Sonido del mundo abierto: se crea en el navegador, salvo la canción del karaoke, el público y la grabación del motor.
import { F1_TOP } from "./world";
import { createCarSound, createMotor, firing, MOTORS, nextGear, RECORDING } from "./engine";
import { CONFETTI, filmed, NEAR_MISS, rivalsIn, type Game } from "./game";
import { heightAt } from "./landscape";
import { INSIDE, SONG, SONG_SECONDS, songTime } from "./song";
import type { TrackData } from "./track";
import { TRACKS } from "./tracks";
import { justLost, LINES, type Speaker, type Speech } from "./voices";

export type Cue = "choque" | "puerta" | "salto" | "paso" | "agua" | "meta" | "premio" | "fallo" | "alerta" | "karaoke" | "confeti" | "golpe";
const STRIDE = { walk: 0.78, run: 1.35 }; // m entre pisadas
const WET = -0.5;
const PACK = 150; // m a los que se oye a un rival
const [LOUD, UNDER_VOICE] = [0.7, 0.3]; // volumen del juego, y mientras alguien habla
const PITCH: Record<Speaker, number> = { piloto: 1.5, amigo: 1.7, rival: 1.6, locutor: 1.1, locutora: 1.35, policia: 0.9, vecina: 1.4, vendedora: 1.3 }; // más agudo, más de dibujo animado

const singing = (game: Game) => {
  const time = songTime(game);
  return time !== null && time < SONG_SECONDS;
};
/** Aplauso del público al acabar la canción, de 1 a 0: se apaga con el fundido y no deja la sala muda. */
export const applauseAt = (game: Pick<Game, "act" | "ceremony">) => {
  const time = songTime(game);
  return time === null || time < SONG_SECONDS ? 0 : Math.min(1, (INSIDE - time) / 3);
};
/** Sonidos sueltos que tocan entre dos momentos del juego. */
export function cuesBetween(before: Game, after: Game): Cue[] {
  const cues: Cue[] = [];
  if (before.driving !== after.driving) cues.push("puerta");
  else if (after.driving !== null && after.placed === before.placed && Math.abs(before.me.speed) - Math.abs(after.me.speed) > 5) cues.push("choque");
  if (after.driving === null && before.driving === null) {
    if (after.me.vz > 3 && before.me.vz <= 0) cues.push("salto");
    if (after.me.z < WET && before.me.z >= WET) cues.push("agua");
  }
  if (after.fight.swing > before.fight.swing) cues.push("salto"); // el brazo corta el aire
  const pain = (game: Game, id?: number) => { const f = id === undefined ? game.fight : game.walkers.find((w) => w.id === id)?.fight; return f ? f.hurt + f.down : 0; };
  if (pain(after) > pain(before) || after.walkers.some((w) => w.fight && pain(after, w.id) > pain(before, w.id))) cues.push("golpe");
  if (after.act === "copa" && before.act === "copa" && filmed(before) < CONFETTI.pop && filmed(after) >= CONFETTI.pop) cues.push("confeti");
  if (!singing(before) && singing(after)) cues.push("karaoke");
  if (after.wanted > before.wanted) cues.push("alerta");
  if (after.money > before.money) cues.push(after.money - before.money > NEAR_MISS ? "premio" : "meta");
  else if (after.money < before.money || justLost(before, after)) cues.push("fallo");
  else if (after.mission !== null && after.mission === before.mission && after.step > before.step) cues.push("meta");
  return cues;
}

/** Murmullo de las gradas en bucle, con medio segundo repetido a cada lado para recortar sin costura. */
const CROWD = { file: "/sites/super-f1/voces/publico.m4a", from: 0.25, seconds: 24, far: 520 }; // `far`: m a los que deja de oírse
const CLAPS = 28; // palmadas por segundo entre todos
const TUNNEL = 5; // m de cerro encima
const downloads = new Map<string, Promise<ArrayBuffer>>();
function download(file: string) {
  const known = downloads.get(file);
  if (known) return known;
  const bytes = fetch(file).then((answer) => {
    if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
    return answer.arrayBuffer();
  });
  downloads.set(file, bytes);
  bytes.catch(() => downloads.delete(file)); // si falla la red, la próxima partida lo intenta otra vez
  return bytes;
}
export function createSound(data: TrackData) {
  const context = new AudioContext();
  const master = context.createGain();
  const limiter = context.createDynamicsCompressor(); // que un choque no sature el parlante
  master.connect(limiter).connect(context.destination);
  master.gain.value = LOUD;
  let quiet = false;

  const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  // Eco de los túneles: solo para lo que hace ruido en la calle.
  const street = context.createGain();
  const echo = context.createConvolver();
  const echoGain = context.createGain();
  const walls = context.createBuffer(2, Math.round(context.sampleRate * 1.5), context.sampleRate);
  for (const side of [0, 1]) walls.getChannelData(side).forEach((_, i, list) => { list[i] = (Math.random() * 2 - 1) * Math.exp((-4.5 * i) / list.length); });
  echo.buffer = walls;
  echoGain.gain.value = 0;
  street.connect(master);
  street.connect(echoGain).connect(echo).connect(master);

  const level = (to: AudioNode = master) => {
    const gain = context.createGain();
    gain.gain.value = 0;
    gain.connect(to);
    return gain;
  };
  const hiss = (type: BiquadFilterType, frequency: number, q: number, to?: AudioNode) => {
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = level(to);
    source.buffer = noise;
    source.loop = true;
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    source.connect(filter).connect(gain);
    source.start();
    return { gain: gain.gain, frequency: filter.frequency };
  };
  const glide = (param: AudioParam, value: number, time = 0.08) => param.setTargetAtTime(value, context.currentTime, time);

  const traffic = createMotor(context, street, MOTORS.normal);
  /** Los dos rivales más cercanos: cada uno con su motor de F1, a su lado del oído. */
  const pack = [0, 1].map(() => {
    const side = context.createStereoPanner();
    side.connect(street);
    return { motor: createMotor(context, side, MOTORS.f1), pan: side.pan, gear: 0 };
  });
  const tyres = hiss("bandpass", 950, 5, street);
  const road = hiss("lowpass", 170, 0.6, street);
  const wind = hiss("lowpass", 500, 0.3);
  const sea = hiss("lowpass", 420, 0.2);
  const siren = context.createOscillator();
  const sirenGain = level();
  siren.type = "triangle";
  siren.connect(sirenGain);
  siren.start();

  const burst = (type: BiquadFilterType, frequency: number, volume: number, seconds: number, to: AudioNode = master) => {
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    const now = context.currentTime;
    source.buffer = noise;
    filter.type = type;
    filter.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    source.connect(filter).connect(gain).connect(to);
    source.start(now, Math.random());
    source.stop(now + seconds);
  };
  const cars = {
    f1: createCarSound(context, street, "f1", (...sound) => burst(...sound, street)),
    normal: createCarSound(context, street, "normal", (...sound) => burst(...sound, street)),
  };
  const note = (from: number, to: number, volume: number, seconds: number, delay = 0, type: OscillatorType = "triangle") => {
    const voice = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime + delay;
    voice.type = type;
    voice.frequency.setValueAtTime(from, start);
    voice.frequency.exponentialRampToValueAtTime(to, start + seconds);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    voice.connect(gain).connect(master);
    voice.start(start);
    voice.stop(start + seconds);
  };
  let song: AudioBuffer | null = null;
  let player: AudioBufferSourceNode | null = null;
  const load = async (file: string, ready: (buffer: AudioBuffer) => void, without: string) => {
    try {
      ready(await context.decodeAudioData((await download(file)).slice(0))); // decodificar vacía el original
    } catch (error) {
      if (context.state !== "closed") console.warn(without, error);
    }
  };
  void load(SONG.file, (buffer) => { song = buffer; }, "El karaoke irá sin música");
  void load(RECORDING.file, (buffer) => { for (const { record } of [cars.f1, ...pack.map((p) => p.motor)]) record(buffer); }, "El monoplaza sonará sin la grabación");
  const crowd = level();
  void load(CROWD.file, (buffer) => {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    [source.loopStart, source.loopEnd] = [CROWD.from, CROWD.from + CROWD.seconds];
    source.connect(crowd);
    source.start(0, CROWD.from);
  }, "Las gradas irán sin voces");
  const roar = hiss("bandpass", 900, 0.5);
  const fizz = hiss("highpass", 4200, 0.4);
  let turn = 0;
  /** Lee la frase con la voz en español del navegador; sin ella, queda el texto en pantalla. */
  const speak = ({ id, turn: now }: Speech) => {
    if (now === turn) return;
    turn = now;
    if (typeof speechSynthesis === "undefined") return;
    speechSynthesis.cancel();
    if (!id || quiet) return;
    const said = new SpeechSynthesisUtterance(LINES[id].text);
    said.lang = "en-US";
    said.voice = speechSynthesis.getVoices().find((v) => v.lang.startsWith("en") && v.localService) ?? null;
    if (!said.voice) return; // sin voz propia del equipo no se manda el texto a ningún servicio
    said.pitch = PITCH[LINES[id].who];
    speechSynthesis.speak(said);
  };
  const karaoke = () => {
    if (!song) return;
    const source = context.createBufferSource();
    source.buffer = song;
    source.connect(master);
    source.start();
    player = source;
  };
  const play: Record<Cue, () => void> = {
    karaoke,
    choque: () => { burst("lowpass", 900, 0.9, 0.5); burst("highpass", 2600, 0.3, 0.25); note(120, 38, 0.8, 0.3, 0, "sine"); },
    puerta: () => { burst("lowpass", 600, 0.5, 0.1); note(150, 70, 0.4, 0.12, 0, "sine"); },
    salto: () => burst("bandpass", 700, 0.16, 0.12),
    golpe: () => { burst("lowpass", 520, 0.8, 0.12); burst("bandpass", 1500, 0.3, 0.04); note(150, 55, 0.5, 0.12, 0, "sine"); },
    paso: () => burst("bandpass", 420 + Math.random() * 260, 0.22, 0.07),
    agua: () => { burst("lowpass", 1400, 0.6, 0.7); burst("highpass", 3000, 0.15, 0.5); },
    meta: () => [660, 990].forEach((hz, i) => note(hz, hz, 0.2, 0.25, i * 0.11)),
    confeti: () => { burst("bandpass", 1500, 1.6, 0.09); note(520, 90, 0.5, 0.11, 0, "sine"); },
    premio: () => [523, 659, 784, 1047].forEach((hz, i) => note(hz, hz, 0.24, 0.45, i * 0.12)),
    fallo: () => [392, 330, 247].forEach((hz, i) => note(hz, hz * 0.97, 0.22, 0.4, i * 0.17)),
    alerta: () => [880, 700].forEach((hz, i) => note(hz, hz, 0.18, 0.16, i * 0.17, "square")),
  };

  let last: Game | null = null;
  let running: keyof typeof cars | null = null;
  let walked = 0;
  let clock = 0;
  let claps = 0;
  let shore = Infinity;
  let shoreIn = 0;
  return {
    /** `gas`: cuánto pisa el acelerador, de -1 a 1. */
    update(game: Game, gas: number, seconds: number, speech: Speech) {
      speak(speech);
      glide(master.gain, quiet ? 0 : speech.id && speech.at < LINES[speech.id].seconds ? UNDER_VOICE : LOUD);
      if (last) for (const cue of cuesBetween(last, game)) play[cue]();
      if (player && !singing(game)) { player.stop(); player = null; } // acabó o la saltaron
      last = game;
      clock += seconds;
      const { me } = game;
      const mine = game.cars.find((c) => c.id === game.driving);
      if (mine) {
        const kind = mine.kind === "f1" ? "f1" : "normal";
        if (running !== kind) { if (running) cars[running].stop(); running = kind; }
        // En la parrilla, el motor da acelerones mientras espera la salida.
        const grid = game.race !== null && game.race.wait > 0;
        cars[kind].update(mine.speed, grid ? Math.max(gas, 0.35 + 0.65 * Math.abs(Math.sin(clock * 2.6))) : gas, seconds);
        glide(road.gain, Math.min(0.35, (Math.abs(mine.speed) / 60) * 0.35));
        const slip = Math.abs(-mine.vx * Math.sin(mine.heading) + mine.vy * Math.cos(mine.heading));
        glide(tyres.gain, Math.min(0.5, Math.max(0, slip - 2) * 0.07));
        glide(wind.gain, Math.min(0.3, (mine.speed / F1_TOP) ** 2 * 0.5));
      } else {
        if (running) { cars[running].stop(); running = null; }
        for (const { gain } of [tyres, wind, road]) glide(gain, 0);
        walked += me.speed * seconds;
        if (walked > (me.speed > 4 ? STRIDE.run : STRIDE.walk)) {
          walked = 0;
          if (me.z > WET && me.vz === 0) play[game.crouch ? "salto" : "paso"]();
        }
      }

      glide(echoGain.gain, heightAt(data, me.x, me.y) > me.z + TUNNEL ? 0.09 : 0, 0.15);
      const outside = songTime(game) === null ? 1 : 0; // dentro del hotel no se oye la calle
      const away = (o: { x: number; y: number; z: number }) => Math.hypot(o.x - me.x, o.y - me.y, o.z - me.z);
      const rider = game.traffic.reduce<{ d: number; speed: number }>((best, r) => { const d = away(r); return d < best.d ? { d, speed: r.speed } : best; }, { d: 90, speed: 0 });
      traffic.set(30 + rider.speed * 4, 0.25, outside * 0.7 * (1 - rider.d / 90) ** 2, 0.08);
      const rivals = rivalsIn(game).map((r) => ({ r, d: away(r) })).sort((a, b) => a.d - b.d);
      pack.forEach((voice, n) => {
        const near = rivals[n];
        if (!near || near.d > PACK) { voice.motor.set(MOTORS.f1.idle, 0, 0, 0.1); return; }
        const { r, d } = near;
        voice.gear = nextGear(voice.gear, r.speed, MOTORS.f1.gears);
        const [toX, toY] = [(r.x - me.x) / Math.max(1, d), (r.y - me.y) / Math.max(1, d)];
        const parting = (Math.cos(r.heading) * r.speed - Math.cos(me.heading) * me.speed) * toX + (Math.sin(r.heading) * r.speed - Math.sin(me.heading) * me.speed) * toY;
        voice.motor.set(firing(MOTORS.f1, r.speed, voice.gear, 0.8) * (340 / Math.max(200, 340 + parting)), 0.85, outside * 0.75 * (1 - d / PACK) ** 2, 0.05); // al pasar, el tono cae
        glide(voice.pan, Math.max(-0.8, Math.min(0.8, Math.sin(me.heading) * toX - Math.cos(me.heading) * toY)));
      });

      const cop = Math.min(260, ...game.cars.filter((c) => c.kind === "policia").map(away));
      glide(siren.frequency, 780 + 330 * Math.sin(clock * (cop < 50 ? 14 : 3.2)), 0.02); // de cerca cambia a sirena rápida
      glide(sirenGain.gain, game.wanted ? outside * 0.16 * (1 - cop / 260) ** 1.6 : 0);

      const track = game.grand === null ? null : TRACKS[game.grand];
      // Las gradas están en los primeros 220 m de la recta.
      const stands = track ? Math.hypot(track.x + Math.cos(track.heading) * 110 - me.x, track.y + Math.sin(track.heading) * 110 - me.y) : CROWD.far;
      const near = game.act === "copa" ? 1 : Math.max(0, 1 - stands / CROWD.far) ** 2;
      const film = filmed(game);
      glide(fizz.gain, game.act === "copa" && film > CONFETTI.pop && film < CONFETTI.end ? 0.1 * Math.exp((CONFETTI.pop - film) * 0.15) : 0, 0.06);
      const cheering = game.act === "copa" || (game.race !== null && game.race.wait <= 0 && me.speed > 25);
      const applause = applauseAt(game);
      glide(crowd.gain, Math.max(near * (cheering ? 1.5 : 1), applause), 0.2);
      for (claps = applause ? claps + seconds * CLAPS : 0; claps >= 1; claps--) burst("bandpass", 1100 + Math.random() * 1500, 0.5 * applause * (0.4 + Math.random() * 0.6), 0.05);
      glide(roar.gain, near * (cheering ? 0.16 : 0.03), 0.5); // el rugido cuando pasan los coches

      shoreIn -= seconds;
      if (shoreIn <= 0) {
        shoreIn = 0.5;
        shore = Infinity;
        for (let i = 0; i < data.costa.length; i += 2) shore = Math.min(shore, Math.hypot(data.costa[i] - me.x, data.costa[i + 1] - me.y));
      }
      glide(sea.gain, outside * 0.32 * Math.max(0, 1 - shore / 420) ** 1.5 * (0.65 + 0.35 * Math.sin(clock * 0.8)), 0.3); // oleaje
    },
    muted: () => quiet,
    mute(on: boolean) {
      quiet = on;
      glide(master.gain, on ? 0 : LOUD);
      if (on && typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    },
    pause: (on: boolean) => {
      if (on && typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
      void (on ? context.suspend() : context.resume()).catch((error) => console.error("No se pudo cambiar el sonido", error));
    },
    dispose: () => { if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel(); void context.close(); },
  };
}
