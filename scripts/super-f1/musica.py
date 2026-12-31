"""El karaoke: «Row, Row, Row Your Boat» (dominio público) cantada por los doce personajes.

Uso: python musica.py <carpeta de la voz Chiaki> <carpeta de trabajo> [personaje]
Con un personaje solo canta su parte; sin él, canta lo que falte, mezcla y escribe
public/sites/super-f1/karaoke.m4a y src/components/sites/super-f1/songVoices.ts.
Voz: Chiaki v1.7 (DiffSinger), se usa sin tocar sus modelos. Crédito obligatorio: «Vocal: Chiaki».
"""
import json, subprocess, sys, time
from pathlib import Path
import numpy as np

RATE, HOP = 44100, 512
BEAT = 0.625  # s: negra con puntillo de 6/8
BEATS = 96
KEY = 62  # re: la nota «do» de la partitura
ROOT = Path(__file__).resolve().parents[2]

# (sílaba, consonantes de entrada, vocal, consonantes de salida, pulsos)
LINES = [
    [("r", "ow", "", 1), ("r", "ow", "", 1), ("r", "ow", "", 2 / 3), ("y", "ao r", "", 1 / 3), ("b", "ow", "t", 1)],
    [("jh", "eh", "n t", 2 / 3), ("l", "iy", "", 1 / 3), ("d", "aw", "n", 2 / 3), ("dh", "ax", "", 1 / 3), ("s t r", "iy", "m", 2)],
    [("m", "eh", "", 1 / 3), ("r", "ax", "", 1 / 3), ("l", "iy", "", 1 / 3)] * 4,
    [("l", "ay", "f", 2 / 3), ("", "ih", "z", 1 / 3), ("b", "ah", "t", 2 / 3), ("", "ax", "", 1 / 3), ("d r", "iy", "m", 2)],
]
# Semitonos sobre «do», una lista por verso.
TUNE = [[0, 0, 0, 2, 4], [4, 2, 4, 5, 7], [12, 12, 12, 7, 7, 7, 4, 4, 4, 0, 0, 0], [7, 5, 4, 2, 0]]
HARMONY = [[4, 4, 4, 5, 7], [7, 5, 7, 9, 12], [7, 7, 7, 4, 4, 4, 7, 7, 7, 4, 4, 4], [4, 2, 0, -1, 4]]
LINE = 4  # pulsos por verso
VERSE = 16

# octava, timbre (-1 grave, 1 agudo), semitonos de tamaño de la garganta, tensión, aire, sitio (-1 izq., 1 der.), retraso en s
CAST = {  # todas infantiles; las ardillitas cantan una octava más arriba
    "meymey": (0, 0.6, 5, 0, 0, -0.12, 0.000), "yanero": (0, -0.5, 1, 0.5, 0, 0.12, 0.012),
    "mimi": (12, 0.6, 9, -0.5, 1, 0.32, 0.018), "toby": (0, -0.7, 2, -0.5, 1, -0.32, 0.026),
    "coco": (12, 0.8, 11, 1, 0, 0.5, -0.010), "nina": (0, 0.9, 6, -1, 1.5, -0.5, 0.020),
    "robi": (0, 0.2, 4, 1, -1, 0.22, 0.000), "honguito": (12, 1.0, 12, -0.5, 0.5, -0.24, 0.026),
    "naranjito": (0, -0.2, 3, 2, 0, 0.42, 0.008), "lucy": (0, 0.3, 3, 0, 0, -0.42, 0.006),
    "akan": (0, 1.0, 8, -0.5, 1, 0.16, 0.022), "puky": (12, 0.7, 10, 0.5, 0, -0.56, 0.010),
}
HIGH = ["lucy", "nina", "naranjito"]  # hacen la segunda voz al final
# Quién canta cada tramo: pulso, versos, grupo, melodía.
ALL = list(CAST)
ROUND = [["meymey", "yanero", "lucy"], ["mimi", "toby", "robi"], ["coco", "naranjito", "akan"], ["nina", "honguito", "puky"]]
JOIN = [2, 5, 8, 12]  # en la segunda vuelta se van sumando, verso a verso
PARTS = (
    [(8, (0, 1, 2, 3), ALL, "main")]
    + [(24 + LINE * n, (n,), ALL[:many], "main") for n, many in enumerate(JOIN)]
    + [(40 + LINE * n, (0, 1, 2, 3), group, "main") for n, group in enumerate(ROUND)]
    + [(68, (0, 1, 2, 3), [i for i in ALL if i not in HIGH], "main"), (68, (0, 1, 2, 3), HIGH, "high")]
)


class Singer:
    def __init__(self, home: Path):
        import onnxruntime as ort
        self.ort, self.home, self.open = ort, home, {}
        self.ids = json.loads((home / "files/phonemes.json").read_text("utf8"))
        self.voice = np.fromfile(home / "embeds/chiaki.emb", dtype="<f4")

    def run(self, name, **feed):
        if name not in self.open:
            options = self.ort.SessionOptions()
            options.intra_op_num_threads = 3  # deja un núcleo libre
            self.open[name] = self.ort.InferenceSession(str(self.home / f"{name}.onnx"), options, providers=["CPUExecutionProvider"])
        return self.open[name].run(None, feed)

    def spk(self, n):
        return np.tile(self.voice, (1, n, 1)).astype(np.float32)

    def sing(self, tune, octave, gender, squeeze, tension, breath, robot):
        """Una vuelta entera, con un pulso de silencio antes y otro después. `squeeze`: se canta más grave y lento y se acelera."""
        ratio = 2 ** (squeeze / 12)
        beat = BEAT * ratio
        words, notes = [[("SP", 0)]], [(None, 1.0)]  # cada palabra empieza en su vocal, que cae justo en la nota
        for line, tones in zip(LINES, tune):
            for k, ((onset, vowel, coda, long), tone) in enumerate(zip(line, tones)):
                tone += KEY + octave - squeeze
                last = k == len(line) - 1
                words[-1] += [(p, tone) for p in onset.split()]
                words.append([(p, tone) for p in (vowel + " " + coda).split()])
                notes.append((tone, long - (0.25 if last else 0)))
                if last:
                    words.append([("SP", 0)])
                    notes.append((None, 0.25))
        notes.append((None, 0.75))
        words.append([("SP", 0)])
        edges = np.round(np.cumsum([0] + [n[1] for n in notes]) * beat * RATE / HOP).astype(int)
        frames = np.diff(edges)
        flat = [p for w in words for p in w]
        tone_of = [t for _, t in flat]
        voiced = [t or next((x for x in tone_of[i:] if x), 0) or next(x for x in reversed(tone_of[:i]) if x) for i, t in enumerate(tone_of)]
        tokens = np.array([[self.ids[p if p == "SP" else f"en/{p}"] for p, _ in flat]], np.int64)
        langs = np.array([[0 if p == "SP" else 3 for p, _ in flat]], np.int64)
        base = dict(tokens=tokens, languages=langs)
        enc, mask = self.run("files/linguistic-dur", **base, word_div=np.array([[len(w) for w in words]], np.int64), word_dur=frames[None].astype(np.int64))
        guess = self.run("files/dur", encoder_out=enc, x_masks=mask, ph_midi=np.round(voiced)[None].astype(np.int64), spk_embed=self.spk(len(flat)))[0][0]
        durs, at = [], 0
        for word, room in zip(words, frames):  # reparte cada nota según lo que pide el modelo
            want = np.maximum(guess[at:at + len(word)], 1)
            cut = np.round(np.cumsum(want) / want.sum() * (room - len(word))).astype(int) + np.arange(1, len(word) + 1)
            durs += list(np.diff(np.concatenate([[0], cut])))
            at += len(word)
        durs = np.array([durs], np.int64)
        total = int(durs.sum())
        spk = self.spk(total)
        tones = [n[0] for n in notes]
        filled = np.array([t if t else next((x for x in tones[i:] if x), None) or next(x for x in reversed(tones[:i]) if x) for i, t in enumerate(tones)], np.float32)
        flatline = np.repeat(filled, frames).astype(np.float32)
        if robot:
            pitch = flatline
        else:
            enc, _ = self.run("files/linguistic-pitch", **base, ph_dur=durs)
            pitch = self.run("files/pitch", encoder_out=enc, ph_dur=durs, note_midi=filled[None], note_dur=frames[None].astype(np.int64), pitch=flatline[None],
                             expr=np.ones((1, total), np.float32), retake=np.ones((1, total), bool), spk_embed=spk, steps=np.array(10, np.int64))[0][0]
            pitch = 0.65 * (pitch + np.median(flatline - pitch)) + 0.35 * flatline  # en un coro hay que afinar
        enc, _ = self.run("files/linguistic-variance", **base, ph_dur=durs)
        zero = np.zeros((1, total), np.float32)
        air, push = self.run("files/variance", encoder_out=enc, ph_dur=durs, pitch=pitch[None].astype(np.float32), breathiness=zero, tension=zero,
                             retake=np.ones((1, total, 2), bool), spk_embed=spk, steps=np.array(20, np.int64))
        f0 = (440 * 2 ** ((pitch - 69) / 12)).astype(np.float32)[None]
        mel = self.run("files/acoustic", **base, durations=durs, f0=f0, tension=(push + tension).astype(np.float32), breathiness=(air + breath).astype(np.float32),
                       gender=np.full((1, total), gender, np.float32), velocity=np.ones((1, total), np.float32), spk_embed=spk,
                       depth=np.array(0.3, np.float32), steps=np.array(12, np.int64))[0]
        wave = self.run("dsvocoder/chiaki_vocoder_2026.11.1", mel=mel, f0=f0)[0].reshape(-1)
        want = int(round((VERSE + 2) * BEAT * RATE))
        return np.interp(np.linspace(0, len(wave) - 1, want), np.arange(len(wave)), wave).astype(np.float32)


def render(home: Path, work: Path, who: str, part: str, singer=None):
    file = work / f"{who}-{part}.npy"
    if file.exists():
        return np.load(file)
    octave, gender, squeeze, tension, breath, _, _ = CAST[who]
    began = time.time()
    wave = (singer or Singer(home)).sing(TUNE if part == "main" else HARMONY, octave, gender, squeeze, tension, breath, who == "robi")
    np.save(file, wave)
    print(f"{who}-{part}: {time.time() - began:.0f} s, pico {np.abs(wave).max():.2f}", flush=True)
    return wave


if __name__ == "__main__":
    home, work = Path(sys.argv[1]), Path(sys.argv[2])
    work.mkdir(parents=True, exist_ok=True)
    if len(sys.argv) > 3:
        render(home, work, *sys.argv[3].split("-"))
    else:
        from mezcla import mix
        singer = Singer(home)
        mix({(who, part): render(home, work, who, part, singer) for _, _, group, part in PARTS for who in group})
