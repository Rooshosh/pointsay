"""Makes the quality set: speech with known word times, and pointer movements to go with it.

    python -m venv venv && venv/bin/pip install piper-tts
    venv/bin/python test/quality/make.py VOICES OUT [PART]

VOICES holds the Piper voices named below; one that is missing is fetched, and deleted again after use. OUT gets one sound file per review and reviews.json with the answers.
Every piece of a sentence is spoken by itself, so the moment at which its first word begins is known exactly.
"""
import json
import os
import random
import sys
import wave
from pathlib import Path

import numpy as np
from piper_tts.download_voices import download_voice
from piper_tts import PiperVoice, SynthesisConfig

VOICES = {
    "libritts": "en_US-libritts_r-medium",
    "l2arctic": "en_US-l2arctic-medium",  # people whose first language is not English
    "alan": "en_GB-alan-medium",
    "jenny": "en_GB-jenny_dioco-medium",
    "norwegian": "no_NO-talesyntese-medium",
    "german": "de_DE-thorsten-medium",
    "vctk": "en_GB-vctk-medium",  # accents of the British Isles, North America, India, South Africa
    "arctic": "en_US-arctic-medium",
    "aru": "en_GB-aru-medium",
    "amy": "en_US-amy-medium",
    "joe": "en_US-joe-medium",
    "norman": "en_US-norman-medium",
    "nvcc": "no_NO-nvcc-medium",
    "mls-de": "de_DE-mls-medium",
    "mls-fr": "fr_FR-mls-medium",
    "sv": "sv_SE-lisa-medium",
    "es": "es_ES-davefx-medium",
}
RATE = 16_000


def resample(sound, rate):
    count = int(len(sound) * RATE / rate)
    spectrum = np.fft.rfft(sound)[: count // 2 + 1]
    return np.fft.irfft(spectrum, count) * count / len(sound)


def speak(voice, speaker, speed, text):
    config = SynthesisConfig(speaker_id=speaker, length_scale=1 / speed)
    sound = np.concatenate([chunk.audio_float_array for chunk in voice.synthesize(text, config)])
    loud = np.flatnonzero(np.abs(sound) > 0.02 * np.abs(sound).max())
    return resample(sound[loud[0] : loud[-1]], voice.config.sample_rate)


def pink_noise(random_numbers, count):
    spectrum = np.fft.rfft(random_numbers.standard_normal(count))
    noise = np.fft.irfft(spectrum / np.sqrt(np.arange(len(spectrum)) + 1), count)
    return noise / np.sqrt(np.mean(noise**2))


def pointing(dice, word_begins):
    """When the pointer settles, and how it behaves then. An assumption, since nobody has measured this for talk about
    web pages: most people arrive a little before the word, some with it, a few after it."""
    kind = dice.random()
    if kind < 0.6:
        settles = word_begins - dice.uniform(0.05, 0.5)
    elif kind < 0.9:
        settles = word_begins + dice.uniform(-0.05, 0.25)
    else:
        settles = word_begins + dice.uniform(0.25, 0.5)
    how = dice.choices(["still", "wiggle", "underline"], [0.7, 0.15, 0.15])[0]
    return settles, how


def manner(review):
    """Some click whatever they mean, some never do, some do both."""
    dice = random.Random(f"{review['id']} manner")
    if review.get("clicks") == "always":
        return lambda how: "click"
    clicks = dice.choices([1, 0.5, 0], [0.4, 0.4, 0.2])[0]
    return lambda how: "click" if dice.random() < clicks else how


def make(review, name, voice, out):
    dice = random.Random(review["id"])
    clicks_or = manner(review)
    numbers = np.random.default_rng(dice.randrange(2**32))
    speaker = review["voice"].partition(":")[2]
    pieces = [np.zeros(int(RATE * 0.9))]
    begins = 0.9
    words, points = [], []
    for part in review["say"].split(" // "):
        selector = None
        if part.startswith("{"):
            selector, part = part[1:].split("} ", 1)
        if selector:
            selector, _, place = selector.partition("@")
            x, y = map(float, place.split(",")) if place else (dice.uniform(0.2, 0.8), dice.uniform(0.3, 0.7))
            settles, how = pointing(dice, begins)
            points.append({"word": len(words), "begins": round(begins, 3), "selector": selector, "x": round(x, 3), "y": round(y, 3), "settles": round(settles, 3), "how": clicks_or(how)})
        words += part.split()
        sound = speak(voice, int(speaker) if speaker else None, review["speed"], part)
        pause = dice.uniform(0.5, 1.1) if part[-1] in ".?" else dice.uniform(0.04, 0.22)
        silence = np.zeros(int(RATE * pause))
        pieces += [sound * 0.25 / max(0.05, np.abs(sound).max()), silence]
        begins += (len(sound) + len(silence)) / RATE
    sound = np.concatenate([*pieces, np.zeros(int(RATE * 0.4))])
    level = np.sqrt(np.mean(sound[np.abs(sound) > 0.01] ** 2))
    sound += pink_noise(numbers, len(sound)) * level * 10 ** (-review.get("noise", 40) / 20)
    with wave.open(str(out / f"{review['id']}.wav"), "wb") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(RATE)
        file.writeframes((np.clip(sound, -1, 1) * 32767).astype("<i2").tobytes())
    return {**{key: review[key] for key in ("id", "voice", "page", "scroll", "at") if key in review}, "language": review.get("language", "en"), "seconds": round(len(sound) / RATE, 2), "words": words, "points": points}


def main():
    folder, out = Path(sys.argv[1]), Path(sys.argv[2])
    here = Path(__file__).parent
    out.mkdir(parents=True, exist_ok=True)
    folder.mkdir(parents=True, exist_ok=True)
    # SCRIPTS=file reads another set, such as test/agent/spoken.json, and writes its answers to OUT.
    other = os.environ.get("SCRIPTS")
    answers = out / "reviews.json" if other else here / "reviews.json"
    scripts = json.loads(Path(other or here / "scripts.json").read_text())
    made = {} if other else json.loads(answers.read_text())
    for part in sys.argv[3:] or [name for name in scripts if name != "about"]:
        reviews = {}
        # One voice at a time: they are large.
        for review in sorted(scripts[part]["reviews"], key=lambda review: review["voice"]):
            name = review["voice"].partition(":")[0]
            reviews[review["id"]] = make(review, name, load(folder, name), out)
        made[part] = {**scripts[part], "reviews": [reviews[review["id"]] for review in scripts[part]["reviews"]]}
    answers.write_text(json.dumps(made, ensure_ascii=False, indent=1) + "\n")


loaded = {}


def load(folder, name):
    if name not in loaded:
        loaded.clear()
        file = folder / f"{VOICES[name]}.onnx"
        fetched = not file.exists()
        if fetched:
            download_voice(VOICES[name], folder)
        loaded[name] = PiperVoice.load(file)
        if fetched:
            file.unlink()
    return loaded[name]


main()
