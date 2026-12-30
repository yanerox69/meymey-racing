# Público de las carreras con Kokoro-82M (Apache 2.0). Se ejecuta en Kaggle, en CPU.
# Deja un murmullo de gradas en bucle (publico.m4a) y las frases sueltas de LINES.
import json
import subprocess
import sys
from pathlib import Path

RATE = 24000
LOOP = 24  # s que dura el bucle
MARGIN = 0.5  # s repetidos a cada lado: el .m4a añade silencio al principio y el juego lo recorta
OUT = Path("/kaggle/working")
LINES = {"gp-inicio": ("am_michael", "A full race track, floating on the sea. Hold on, Lucy!")}
VOICES = ["af_heart", "af_bella", "af_nicole", "af_aoede", "af_kore", "af_sarah", "af_nova", "af_sky", "af_alloy", "am_fenrir", "am_puck", "am_echo", "am_eric", "am_liam", "am_onyx", "am_adam",
          "bf_emma", "bf_isabella", "bf_alice", "bf_lily", "bm_fable", "bm_lewis", "bm_daniel", "bm_george"]
CHAT = [
    "Did you see how fast he took that corner?", "Here they come! Here they come!", "I have never seen a race on the sea before.", "Can you pass me the water, please?",
    "He is braking too late, look at that!", "My brother is sitting over there, on the other side.", "This is the best seat we have ever had.", "Who is in front now? I can't see.",
    "Go, go, go! Come on!", "They say that car can do four hundred.", "It is so hot today, isn't it?", "I told you we should have come earlier.", "What a start! What a start!",
    "The red one is catching up.", "Take a picture, quick, before they are gone.", "We drove all the way from Caracas this morning.", "After the race we are going to the beach.",
    "Look at the waves under the track!", "He won last time too, you know.", "Listen to that engine!", "Move over a little, please. Thank you.", "No way! Did that just happen?",
]
SHOUTS = ["Go, Yanero, go!", "Come on, Yanero!", "Yes! Yes! Yes!", "Woo! Let's go!", "Faster! Faster!", "Bravo!"]

if sys.version_info >= (3, 13):  # Kokoro 0.9.4 no admite el Python de Kaggle: se repite todo en un entorno 3.12
    env = "/tmp/voces"
    run = lambda *c: subprocess.run(c, check=True)  # noqa: E731
    run(sys.executable, "-m", "pip", "install", "-q", "uv")
    run(sys.executable, "-m", "uv", "venv", "-q", "--python", "3.12", env)
    run(sys.executable, "-m", "uv", "pip", "install", "-q", "--python", f"{env}/bin/python", "--extra-index-url", "https://download.pytorch.org/whl/cpu", "--index-strategy", "unsafe-best-match",
        "kokoro==0.9.4", "soundfile", "torch==2.8.0", "transformers==4.56.2", "pip",
        "en_core_web_sm @ https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl")
    run(f"{env}/bin/python", __file__ if "__file__" in globals() else "/kaggle/src/script.py")
    sys.exit()
import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402
from kokoro import KPipeline  # noqa: E402

pipes = {code: KPipeline(lang_code=code, repo_id="hexgrad/Kokoro-82M") for code in "ab"}
random = np.random.default_rng(12)


def speak(voice, text, speed=1.0):
    text = text.replace("Yanero", "[Yanero](/jɑnˈɛɹO/)").replace("Caracas", "[Caracas](/kəɹˈɑkəs/)")
    audio = np.concatenate([np.asarray(r.audio) for r in pipes[voice[0]](text, voice=voice, speed=speed)])
    loud = np.flatnonzero(np.abs(audio) > 0.01)
    return audio[max(0, loud[0] - 1200):loud[-1] + 3600]


def save(name, audio, loudness, rate="80k"):
    wav = OUT / f"{name}.wav"
    sf.write(wav, audio, RATE)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-af", f"loudnorm=I={loudness}:TP=-1.5", "-ar", "44100", "-c:a", "aac", "-b:a", rate, str(wav.with_suffix(".m4a"))], check=True)
    wav.unlink()


report = {}
for name, (voice, text) in LINES.items():
    audio = speak(voice, text)
    report[name] = round(len(audio) / RATE, 2)
    save(name, audio, -16)

# Cada voz se graba una vez y se coloca varias; lo que pasa del final entra por el principio, así el bucle no tiene costura.
said = [speak(voice, CHAT[(n * 5 + k * 7) % len(CHAT)], random.uniform(0.95, 1.15)) for n, voice in enumerate(VOICES) for k in range(3)]
cried = [speak(voice, SHOUTS[n % len(SHOUTS)], random.uniform(1.0, 1.15)) for n, voice in enumerate(VOICES[::2])]
size = LOOP * RATE
mix = np.zeros((size, 2))


def put(clip, gain, spread):
    pitch = random.uniform(0.9, 1.12)  # la misma voz, algo más grave o aguda, parece otra persona
    clip = np.interp(np.arange(0, len(clip), pitch), np.arange(len(clip)), clip)
    pan, at = random.uniform(-spread, spread), random.integers(size)
    spots = (at + np.arange(len(clip))) % size
    np.add.at(mix[:, 0], spots, clip * gain * np.sqrt((1 - pan) / 2))
    np.add.at(mix[:, 1], spots, clip * gain * np.sqrt((1 + pan) / 2))


for _ in range(5):  # al fondo, muchas voces que no se distinguen
    for clip in said:
        put(clip, random.uniform(0.08, 0.2), 0.8)
for clip in random.permutation(len(said))[:26]:  # cerca, algunas que sí se entienden
    put(said[clip], random.uniform(0.35, 0.6), 1.0)
for clip in cried:
    put(clip, random.uniform(0.3, 0.55), 1.0)
# Rebote corto de las gradas.
for delay, gain in ((0.043, 0.28), (0.091, 0.18), (0.17, 0.1)):
    mix += np.roll(mix, int(delay * RATE), axis=0)[:, ::-1] * gain
mix *= 0.7 / np.abs(mix).max()
edge = int(MARGIN * RATE)
save("publico", np.concatenate([mix[-edge:], mix, mix[:edge]]), -18, "96k")
report["publico"] = {"loop": LOOP, "margin": MARGIN, "voices": len(VOICES)}
(OUT / "informe.json").write_text(json.dumps(report, indent=1), encoding="utf8")
print("LISTO", report)