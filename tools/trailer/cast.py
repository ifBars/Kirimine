"""Directions and seeds for the original English performances in voices/.

The edit uses the included unprocessed mono takes. Optional recasting is
offline, using a local Qwen3-TTS-12Hz-1.7B-VoiceDesign model. Pass the model
directory and a role. New readings go to .qa for review. No recorded speaker
or reference audio is used. Renders vary across devices and library versions.
"""
from pathlib import Path
import argparse
import os
import random

DRIVER = "How far off was I? ... Where did I lose it? ... Run it again. ... Again."
SPOTTER = "Eight hundredths of a second. ... The last hairpin. ... You just broke the record."
# The language token directs pronunciation. All three scripts are English.
# Seed, runtime, threads, token, script, direction.
TAKES = {
    "driver": (
        550, "cpu", 3, "Japanese", DRIVER,
        "A Japanese man speaking fluent English. Natural conversational speech, recorded close up. "
        "Age thirty-six, slightly low, gravelly male voice. Gentle Japanese accent. A little out of breath "
        "after a race. Thoughtful questions, very quietly delivered in an ordinary voice. Pauses to listen. "
        "Last word is alone, quiet, a tired smile.",
    ),
    "spotter": (
        330, "cuda", 3, "English", SPOTTER,
        "Female Japanese race engineer, 36, bilingual. She speaks fluent English with subtle Japanese "
        "intonation. Natural mid-low register, relaxed, professionally calm and clear. Short answers, "
        "separated by little silences. A tiny smile of disbelief on the last sentence, quietly proud of "
        "him. Dry clean microphone.",
    ),
    "pickup": (
        50, "cpu", 4, "English", DRIVER,
        "Natural, close-miked American English. A man in his late twenties, low-pitched, gravelly, "
        "controlled, still a little out of breath after a race. Quiet intimate conversational delivery "
        "almost under his breath, subtle vocal fry and natural breaths, asking a friend over a headset. "
        "A full silent beat between each of the four lines. The last word is a calm, quiet command.",
    ),
}

def record(model_path, role, device=None):
    seed, original, threads, language, lines, direction = TAKES[role]
    device = device or original
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TOKENIZERS_PARALLELISM"] = "false"
    os.environ["OMP_NUM_THREADS"] = str(threads)
    import torch
    import numpy as np
    import soundfile as sf
    from qwen_tts import Qwen3TTSModel

    directory = Path(__file__).resolve().parents[2]/".qa/trailer/auditions"
    directory.mkdir(parents=True, exist_ok=True)
    torch.set_num_threads(threads)
    torch.set_num_interop_threads(1)
    dtype = torch.bfloat16 if device == "cuda" else torch.float32
    model = Qwen3TTSModel.from_pretrained(str(model_path.resolve()), device_map=device,
        dtype=dtype, attn_implementation="sdpa", local_files_only=True)
    torch.manual_seed(seed)
    random.seed(seed)
    np.random.seed(seed)
    first = role == "pickup"
    with torch.inference_mode():
        waves, rate = model.generate_voice_design(
            text=lines, language=language, instruct=direction, max_new_tokens=195 if first else 203,
            temperature=.82 if first else .79, top_p=.95 if first else .93)
    assert rate == 24000 and waves[0].ndim == 1
    path = directory/(role+".wav")
    sf.write(path, waves[0], rate, subtype="PCM_24")
    print(path, len(waves[0])/rate, "seconds")

if __name__=="__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path)
    parser.add_argument("role", choices=TAKES)
    parser.add_argument("--device", choices=["cpu","cuda"])
    args = parser.parse_args()
    record(args.model, args.role, args.device)
