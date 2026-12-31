"""Mezcla del karaoke: acompañamiento hecho con números, las doce voces en su sitio y la tabla de bocas."""
import subprocess
import numpy as np
from musica import ALL, BEAT, BEATS, CAST, KEY, LINE, PARTS, RATE, ROOT, VERSE

LONG = int(BEATS * BEAT * RATE)
RATE_MOUTH = 20  # medidas de la boca por segundo
rng = np.random.default_rng(7)
hz = lambda tone: 440 * 2 ** ((tone - 69) / 12)


def put(track, at, sound, pan=0.0, gain=1.0):
    """Suma `sound` en el segundo `at`, con el sitio de cada oído."""
    start = int(round(at * RATE))
    skip = max(0, -start)
    sound = sound[skip:][: max(0, LONG - max(0, start))]
    start = max(0, start)
    turn = (pan + 1) * np.pi / 4
    track[0, start:start + len(sound)] += sound * np.cos(turn) * gain
    track[1, start:start + len(sound)] += sound * np.sin(turn) * gain


def pluck(tone, long=1.2):
    """Cuerda de ukelele (Karplus-Strong)."""
    size = int(RATE / hz(tone))
    ring = rng.uniform(-1, 1, size)
    out = np.empty(int(long * RATE))
    for n in range(0, len(out), size):
        out[n:n + size] = ring[: len(out) - n]
        ring = 0.4975 * (ring + np.roll(ring, 1))
    return out


def tone(note, long, parts, fall):
    t = np.arange(int(long * RATE)) / RATE
    return sum(level * np.sin(2 * np.pi * hz(note) * n * t) * np.exp(-t * fall * n ** 0.5) for n, level in parts) * np.minimum(1, t * 300)


def backing():
    track = np.zeros((2, LONG))
    shaker = np.diff(rng.uniform(-1, 1, int(0.06 * RATE) + 1)) * np.exp(-np.arange(int(0.06 * RATE)) / RATE * 70)
    kick_t = np.arange(int(0.22 * RATE)) / RATE
    kick = np.sin(2 * np.pi * (52 * kick_t + 9 * (1 - np.exp(-kick_t * 30)))) * np.exp(-kick_t * 16)
    clap = np.convolve(rng.normal(0, 1, int(0.12 * RATE)), [1, -0.6], "same") * np.exp(-np.arange(int(0.12 * RATE)) / RATE * 38)
    for beat in range(BEATS - 4):
        at = beat * BEAT
        inner = (beat - 8) % VERSE
        fifth = inner == 13 and 8 <= beat < 40 or beat in (6, 7) or 68 <= beat < 84 and (beat - 68) % VERSE == 13
        chord = [-5, -1, 2, 5] if fifth else [-5, 0, 4, 7]
        for n, note in enumerate(chord):
            put(track, at + n * 0.012, pluck(KEY + note), -0.25, 0.10)
            put(track, at + BEAT * 2 / 3 + (3 - n) * 0.009, pluck(KEY + note, 0.5), 0.25, 0.055)
        put(track, at, tone(KEY - 24 + (7 if fifth or beat % 2 else 0), 0.6, [(1, 1), (2, 0.4), (3, 0.15)], 5), 0, 0.17)
        for third in range(3):
            put(track, at + third * BEAT / 3, shaker, 0.4, 0.035 if third else 0.06)
        if beat >= 4:
            put(track, at, kick, 0, 0.26 if beat % 2 == 0 else 0)
        if beat >= 24 and beat % 2:
            put(track, at, clap, -0.1, 0.035)
    bell = [(1, 1), (2.76, 0.35), (5.4, 0.12)]
    intro = [(0, 0), (1, 0), (2, 0), (2 + 2 / 3, 2), (3, 4), (4, 4), (4 + 2 / 3, 2), (5, 4), (5 + 2 / 3, 5), (6, 7)]
    ending = [(84 + n / 3, note) for n, note in enumerate([12, 12, 12, 7, 7, 7, 4, 4, 4, 0, 0, 0])] + [(88, 7), (88 + 2 / 3, 5), (89, 4), (89 + 2 / 3, 2), (90, 0), (91, 7), (92, 12)]
    for beat, note in intro + ending:
        put(track, beat * BEAT, tone(KEY + 12 + note, 1.4, bell, 4), 0.15, 0.10)
    for n, note in enumerate([-12, 0, 4, 7, 12]):
        put(track, 92 * BEAT + n * 0.03, pluck(KEY + note, 2.4), 0, 0.13)
    return track


def cut(verse, first, lines):
    """Los versos pedidos de una vuelta, con un hilo de margen para no morder las consonantes."""
    lead, tail = 0.14, 0.05
    start = (1 + lines[0] * LINE) * BEAT - lead
    end = (1 + (lines[-1] + 1) * LINE) * BEAT - tail
    piece = verse[int(start * RATE):int(end * RATE)].copy()
    fade = int(0.03 * RATE)
    piece[:fade] *= np.linspace(0, 1, fade)
    piece[-fade:] *= np.linspace(1, 0, fade)
    return first * BEAT - lead, piece


def tidy(verse, who):
    """Todas las voces suenan igual de fuertes; la de Robi, de lata."""
    if who == "robi":
        t = np.arange(len(verse)) / RATE
        late = int(0.009 * RATE)
        verse = verse * (0.72 + 0.28 * np.sin(2 * np.pi * 70 * t))
        verse = verse + 0.55 * np.concatenate([np.zeros(late), verse[:-late]])
    loud = np.abs(verse) > np.abs(verse).max() * 0.08
    return np.tanh(verse / np.sqrt(np.mean(verse[loud] ** 2)) * 0.5) * 0.36


def mix(sung):
    solo = {who: np.zeros((2, LONG)) for who in ALL}
    for first, lines, group, part in PARTS:
        for who in group:
            at, piece = cut(tidy(sung[who, part], who), first, lines)
            put(solo[who], at + CAST[who][6], piece, CAST[who][5], 1 / len(group) ** 0.42 * (0.85 if part == "high" else 1))
    voices = sum(solo.values())
    room = np.zeros_like(voices)
    for late, level in [(0.031, 0.16), (0.047, 0.13), (0.071, 0.1), (0.103, 0.07), (0.149, 0.045)]:
        n = int(late * RATE)
        room[:, n:] += voices[::-1, :-n] * level
    full = voices + room + backing() * 1.25
    full = np.tanh(full / np.abs(full).max() * 1.5)
    full *= 0.89 / np.abs(full).max()
    fade = int(1.2 * RATE)
    full[:, -fade:] *= np.linspace(1, 0, fade)
    out = ROOT / "public/sites/super-f1/karaoke.m4a"
    raw = (full.T * 32767).astype("<i2")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(RATE), "-ac", "2", "-i", "-", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(out)], input=raw.tobytes(), check=True)
    mouths(solo)
    return solo, full


def mouths(solo):
    step = RATE // RATE_MOUTH
    rows = []
    for who in ALL:
        level = np.sqrt((solo[who] ** 2).sum(0)[: LONG // step * step].reshape(-1, step).mean(1))
        # cada tramo canta más o menos fuerte según cuántos sean: la boca se abre igual
        near = np.array([level[max(0, n - 20):n + 21].max() for n in range(len(level))])
        digits = np.where(level > level.max() * 0.03, np.clip(np.round(level / np.maximum(near, 1e-9) * 9), 0, 9), 0).astype(int)
        rows.append(f'  {who}: "{"".join(map(str, digits))}",')
    text = "// Hecho por `scripts/super-f1/musica.py`: volumen de cada voz, de 0 a 9, veinte veces por segundo.\nimport type { CharacterId } from \"./roster\";\n\nexport const VOICES: Record<CharacterId, string> = {\n" + "\n".join(rows) + "\n};\n"
    (ROOT / "src/components/sites/super-f1/songVoices.ts").write_text(text, "utf8")
