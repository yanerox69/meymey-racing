// Motor de los coches: cada explosión de cada cilindro se escribe en un bucle, y según las vueltas se mezclan varios bucles.
type Body = [hz: number, q: number, db: number];
type Spec = {
  /** m/s a los que cada marcha llega al corte. */ gears: number[];
  /** Explosiones por segundo al ralentí y al corte. */ idle: number; limit: number;
  /** Explosiones por segundo con las que se graba cada bucle. */ refs: number[];
  /** Fuerza de cada cilindro, en orden de encendido: que no sean iguales es lo que da el timbre. */ cylinders: number[];
  /** Cuánto se adelanta una explosión sí y otra no (motor en V). */ uneven: number;
  breath: number; body: Body[]; bright: [closed: number, open: number]; drive: [number, number]; volume: number; whistle: number; crackle: number;
};
export const MOTORS: Record<"f1" | "normal", Spec> = {
  // V6 turbo: 3 explosiones por vuelta, de 4.000 a 14.000 vueltas por minuto.
  f1: {
    gears: [26, 38, 51, 64, 77, 90, 103, 116], idle: 200, limit: 700, refs: [210, 330, 480, 680], cylinders: [1, 0.72, 0.92, 0.8, 1.06, 0.68], uneven: 0.09,
    breath: 0.5, body: [[260, 1.2, 2.5], [900, 1.6, 5], [2400, 1.8, 4]], bright: [2200, 11_500], drive: [1, 3.1], volume: 0.19, whistle: 0.022, crackle: 0.45,
  },
  // Cuatro cilindros de calle: 2 explosiones por vuelta, de 850 a 6.000.
  normal: {
    gears: [12, 20, 29, 39, 52], idle: 28, limit: 200, refs: [30, 60, 110, 190], cylinders: [1, 0.86, 0.95, 0.82], uneven: 0.02,
    breath: 0.3, body: [[95, 1.1, 7], [320, 1.4, 4], [1300, 1.2, 2]], bright: [420, 2400], drive: [0.7, 1.7], volume: 0.14, whistle: 0, crackle: 0,
  },
};

/** Sube al llegar al corte y baja con margen, para que no dude entre dos marchas. */
export function nextGear(gear: number, speed: number, gears: number[]) {
  const v = Math.abs(speed);
  let next = Math.min(gear, gears.length - 1);
  while (next < gears.length - 1 && v > gears[next] * 0.97) next++;
  while (next > 0 && v < gears[next - 1] * 0.74) next--;
  return next;
}
/** Explosiones por segundo. En primera, el embrague patina al arrancar. */
export function firing({ idle, limit, gears }: Spec, speed: number, gear: number, gas: number) {
  const clutch = gear === 0 ? limit * 0.45 * Math.max(0, gas) : 0;
  return Math.min(limit, Math.max(idle, clutch, (limit * Math.abs(speed)) / gears[gear]));
}

/** Un bucle sin costura de algo más de un segundo, a `hz` explosiones por segundo. */
export function engineLoop(rate: number, hz: number, { cylinders, uneven, breath }: Spec, random: () => number = Math.random): Float32Array<ArrayBuffer> {
  const count = cylinders.length * Math.max(2, Math.round((1.2 * hz) / cylinders.length));
  const period = rate / hz;
  const length = Math.round(count * period);
  const out = new Float32Array(length);
  const tail = Math.ceil(period * 3);
  for (let n = 0; n < count; n++) {
    const start = (n + (n % 2 ? uneven : 0) + (random() - 0.5) * 0.025) * period;
    const force = cylinders[n % cylinders.length] * (0.94 + random() * 0.12);
    const first = Math.ceil(start);
    for (let k = 0; k < tail; k++) {
      const t = (first + k - start) / period; // en explosiones, para que el timbre siga al motor
      const push = Math.exp(-t * 3.2) - Math.exp(-t * 26);
      const air = (random() * 2 - 1) * breath * Math.exp(-t * 5);
      out[(((first + k) % length) + length) % length] += force * (push + air * push);
    }
  }
  const mean = out.reduce((a, b) => a + b, 0) / length;
  const loud = Math.sqrt(out.reduce((a, b) => a + (b - mean) ** 2, 0) / length) || 1;
  return out.map((v) => ((v - mean) / loud) * 0.25);
}

/** Grabación de un F1 de verdad, ya en bucles de tono fijo. Los números los da scripts/super-f1/motor.py. */
export const RECORDING = { file: "/sites/super-f1/motor-f1.wav", loops: [{ from: 0, to: 1.32379, hz: 365 }, { from: 1.32379, to: 2.01304, hz: 522 }] };
const [REAL, UNDER] = [2.6, 0.4]; // volumen de la grabación y del motor calculado que queda debajo

type Layer = { hz: number; rate: AudioParam; gain: AudioParam };
/** Cuánto suena cada bucle: se cruzan los dos más cercanos a `hz`. */
export function blend(refs: number[], hz: number) {
  const above = refs.findIndex((r) => r > hz);
  const i = above < 0 ? refs.length - 1 : Math.max(0, above - 1);
  const place = above <= 0 ? i : i + Math.log(hz / refs[i]) / Math.log(refs[above] / refs[i]);
  return refs.map((_, n) => Math.cos((Math.PI / 2) * Math.min(1, Math.abs(place - n))));
}

export function createMotor(context: BaseAudioContext, out: AudioNode, spec: Spec) {
  const glide = (param: AudioParam, value: number, time: number) => param.setTargetAtTime(value, context.currentTime, time);
  const drive = context.createGain();
  const shaper = context.createWaveShaper();
  const tone = context.createBiquadFilter();
  const gain = context.createGain();
  const clutch = context.createGain();
  shaper.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 2.2));
  shaper.oversample = "2x"; // sin esto, los agudos del F1 chirrían
  tone.type = "lowpass";
  tone.Q.value = 0.4;
  gain.gain.value = 0;
  const body = spec.body.map(([hz, q, db]) => {
    const peak = context.createBiquadFilter();
    peak.type = "peaking";
    [peak.frequency.value, peak.Q.value, peak.gain.value] = [hz, q, db];
    return peak;
  });
  const own = context.createGain();
  [drive, shaper, ...body, own, tone, gain, clutch, out].reduce((from: AudioNode, to) => from.connect(to));
  const layer = (buffer: AudioBuffer, hz: number, to: AudioNode, from = 0, end = buffer.duration): Layer => {
    const source = context.createBufferSource();
    const part = context.createGain();
    [source.buffer, source.loop, source.loopStart, source.loopEnd, part.gain.value] = [buffer, true, from, end, 0];
    source.connect(part).connect(to);
    source.start(0, from);
    return { hz, rate: source.playbackRate, gain: part.gain };
  };
  const layers = spec.refs.map((hz) => {
    const samples = engineLoop(context.sampleRate, hz, spec);
    const buffer = context.createBuffer(1, samples.length, context.sampleRate);
    buffer.copyToChannel(samples, 0);
    return layer(buffer, hz, drive);
  });
  let real: Layer[] = [];
  return {
    /** Pone la grabación delante y deja el motor calculado debajo. */
    record(buffer: AudioBuffer) {
      const front = context.createGain();
      front.gain.value = REAL;
      front.connect(tone);
      own.gain.value = UNDER;
      real = RECORDING.loops.map(({ from, to, hz }) => layer(buffer, hz, front, from, to));
    },
    /** `load`: de 0, sin gas, a 1, a fondo. */
    set(hz: number, load: number, level: number, time = 0.035) {
      for (const group of [layers, real]) {
        const parts = blend(group.map((l) => l.hz), hz);
        group.forEach((l, n) => { glide(l.rate, hz / l.hz, time); glide(l.gain, parts[n], time); });
      }
      const turn = hz / spec.limit;
      glide(drive.gain, spec.drive[0] + (spec.drive[1] - spec.drive[0]) * load, 0.05);
      glide(tone.frequency, spec.bright[0] + (spec.bright[1] - spec.bright[0]) * load * (0.35 + 0.65 * turn), 0.05);
      glide(gain.gain, level * spec.volume * (0.5 + 0.35 * load + 0.15 * turn), 0.05);
    },
    /** Al cambiar, el motor se queda un instante sin fuerza. */
    cut(seconds: number) {
      const now = context.currentTime;
      clutch.gain.setTargetAtTime(0.2, now, 0.006);
      clutch.gain.setTargetAtTime(1, now + seconds, 0.012);
    },
  };
}

type Burst = (type: BiquadFilterType, frequency: number, volume: number, seconds: number) => void;
/** El coche propio: motor, cambio, turbo y petardeo al soltar el gas. */
export function createCarSound(context: BaseAudioContext, out: AudioNode, kind: "f1" | "normal", burst: Burst) {
  const spec = MOTORS[kind];
  const motor = createMotor(context, out, spec);
  const turbo = context.createOscillator();
  const turboGain = context.createGain();
  turboGain.gain.value = 0;
  turbo.connect(turboGain).connect(out);
  turbo.start();
  let [gear, spool, lifted, held, clock] = [0, 0, 9, false, 0];
  return {
    record: motor.record,
    stop() {
      motor.set(spec.idle, 0, 0, 0.1);
      turboGain.gain.setTargetAtTime(0, context.currentTime, 0.1);
      [gear, spool, lifted, held] = [0, 0, 9, false];
    },
    update(speed: number, gas: number, seconds: number) {
      const load = Math.max(0, gas);
      clock += seconds;
      const next = nextGear(gear, speed, spec.gears);
      const hz = firing(spec, speed, next, gas);
      motor.set(hz * (1 + 0.006 * Math.sin(clock * 19) * (1 - hz / spec.limit)), load, 1);
      if (next !== gear) {
        motor.cut(next > gear ? 0.045 : 0.025);
        if (spec.crackle) burst("bandpass", next > gear ? 210 : 330, next > gear ? 0.5 : 0.25, 0.07);
      }
      gear = next;
      lifted = load > 0.1 ? 0 : lifted + seconds;
      if (held && load <= 0.1 && spec.crackle) burst("highpass", 2600, 0.1, 0.22); // el turbo suelta el aire
      held = load > 0.1;
      const hot = lifted > 0 && lifted < 1.3 && hz > spec.limit * 0.5;
      if (hot && Math.random() < seconds * 16) burst("bandpass", 170 + Math.random() * 420, spec.crackle * (0.4 + Math.random() * 0.6), 0.05);
      spool += (load * (hz / spec.limit) - spool) * Math.min(1, seconds * (load ? 2.2 : 3.5));
      turbo.frequency.setTargetAtTime(1500 + spool * 4200, context.currentTime, 0.05);
      turboGain.gain.setTargetAtTime(spec.whistle * spool, context.currentTime, 0.05);
    },
  };
}
