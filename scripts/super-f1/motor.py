# Saca de una grabación de F1 dos bucles de tono fijo para el motor del juego.
# Uso: python scripts/super-f1/motor.py <grabación en WAV mono de 44100 Hz>  ->  public/sites/super-f1/motor-f1.wav
import sys
import wave

import numpy as np

OUT = "public/sites/super-f1/motor-f1.wav"
FADE = 0.12  # s de fundido que esconde la costura
# Segundo y tono aproximado que se oye en la grabación; dentro de cada tramo se afina solo.
PARTS = [
    [(3.0, 385), (3.5, 368), (4.0, 350), (4.35, 361), (4.6, 377)],
    [(0.12, 640), (0.35, 560), (0.6, 522), (0.85, 488), (1.08, 420)],
]

with wave.open(sys.argv[1]) as f:
    rate = f.getframerate()
    if (rate, f.getnchannels(), f.getsampwidth()) != (44100, 1, 2):
        sys.exit("Hace falta un WAV mono de 44100 Hz y 16 bits")
    sound = np.frombuffer(f.readframes(f.getnframes()), np.int16) / 32768


def pitch(at, guess):
    size = 4096
    start = int(np.clip(at * rate - size / 2, 0, len(sound) - size))
    level = np.abs(np.fft.rfft(sound[start:start + size] * np.hanning(size), size * 4))
    near = np.arange(guess * 0.93, guess * 1.07, 0.5)
    scale = np.fft.rfftfreq(size * 4, 1 / rate)
    return near[np.argmax(sum(np.log(1e-3 + np.interp(near * n, scale, level)) for n in (1, 2, 3)))]


def loop(points):
    times, guesses = np.array(points).T
    marks = np.arange(times[0], times[-1], 0.02)
    track = np.array([pitch(t, np.interp(t, times, guesses)) for t in marks])
    track = np.array([np.median(track[max(0, i - 3):i + 4]) for i in range(len(track))])
    steady = float(np.median(track))
    clock = np.arange(marks[0], marks[-1], 1 / rate)
    turns = np.cumsum(np.interp(clock, marks, track)) / rate
    flat = np.interp(np.arange(turns[0], turns[-1], steady / rate), turns, sound[(clock * rate).astype(int)])
    # Volumen parejo, para que el bucle no lata.
    around = int(rate * 0.06)
    loud = np.sqrt(np.convolve(flat ** 2, np.ones(around) / around, "same")) + 1e-3
    flat = (flat / loud * 0.2)[around:-around]
    fade = int(FADE * rate)
    # El final se corta donde más se parece al principio.
    ends = range(len(flat) - fade - int(rate / steady * 4), len(flat) - fade)
    end = max(ends, key=lambda e: float(flat[e:e + fade] @ flat[:fade]))
    up = np.linspace(0, 1, fade)
    out = flat[:end].copy()
    out[:fade] = flat[:fade] * np.sqrt(up) + flat[end:end + fade] * np.sqrt(1 - up)
    return np.clip(out, -0.95, 0.95), steady


made = [loop(p) for p in PARTS]
with wave.open(OUT, "wb") as f:
    f.setnchannels(1)
    f.setsampwidth(2)
    f.setframerate(rate)
    f.writeframes((np.concatenate([m[0] for m in made]) * 32767).astype(np.int16).tobytes())
at = 0
for samples, hz in made:
    print(f"from: {at / rate:.5f}, to: {(at + len(samples)) / rate:.5f}, hz: {hz:.0f}")
    at += len(samples)
