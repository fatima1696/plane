import asyncio
import json
import math
import os
import shutil
import subprocess
import wave
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG_PATH = os.path.join(ROOT, "config", "shots.json")
OUT_DIR = os.path.join(ROOT, "output")
TMP_DIR = os.path.join(OUT_DIR, "audio_tmp")
os.makedirs(TMP_DIR, exist_ok=True)

SAMPLE_RATE = 44100


def fmt_srt_time(seconds: float) -> str:
    ms = int(round((seconds - int(seconds)) * 1000))
    total_s = int(seconds)
    h = total_s // 3600
    m = (total_s % 3600) // 60
    s = total_s % 60
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


async def synth_edge_tts(text: str, voice: str, rate: str, out_mp3: str) -> bool:
    try:
        import edge_tts
        for attempt in range(3):
            try:
                comm = edge_tts.Communicate(text, voice=voice, rate=rate)
                await comm.save(out_mp3)
                if os.path.exists(out_mp3) and os.path.getsize(out_mp3) > 500:
                    return True
            except Exception as exc:
                print(f"[edge-tts] attempt {attempt + 1} failed: {exc}")
                await asyncio.sleep(1.5 * (attempt + 1))
    except ImportError:
        pass
    return False


def synth_fallback_tts(text: str, out_wav: str) -> bool:
    # Fallback 1: gTTS
    try:
        from gtts import gTTS
        mp3_tmp = out_wav + ".mp3"
        gTTS(text=text, lang="en").save(mp3_tmp)
        subprocess.run(
            ["ffmpeg", "-y", "-i", mp3_tmp, "-ar", str(SAMPLE_RATE), "-ac", "1", out_wav],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return True
    except Exception as exc:
        print(f"[gTTS fallback] skipped: {exc}")

    # Fallback 2: espeak-ng (offline, guaranteed on Ubuntu CI)
    if shutil.which("espeak-ng"):
        subprocess.run(["espeak-ng", "-s", "162", "-w", out_wav, text], check=True)
        return True
    return False


def generate_sfx_bed(duration: float, shots: list, out_wav: str):
    n_samples = int(duration * SAMPLE_RATE)
    t = np.linspace(0, duration, n_samples, endpoint=False)
    rng = np.random.default_rng(42)

    # Smooth pink-ish jet airflow rumble bed
    white = rng.normal(0, 1, n_samples)
    kernel = np.ones(45) / 45.0
    rumble = np.convolve(white, kernel, mode="same")
    rumble = rumble / (np.max(np.abs(rumble)) + 1e-6) * 0.14

    # Subtle sub-harmonic turbine hum
    turbine = 0.045 * np.sin(2 * np.pi * 68 * t) + 0.025 * np.sin(2 * np.pi * 136 * t)
    bed = rumble + turbine

    # Add timed SFX accents per shot
    for shot in shots:
        s_idx = int(shot["start"] * SAMPLE_RATE)
        e_idx = min(n_samples, int(shot["end"] * SAMPLE_RATE))
        seg_len = e_idx - s_idx
        if seg_len <= 0:
            continue
        st = np.linspace(0, seg_len / SAMPLE_RATE, seg_len, endpoint=False)

        for cue in shot.get("sfx", []):
            if cue == "pressure_drop_sub":
                freq = np.linspace(120, 42, seg_len)
                env = np.exp(-st * 1.4)
                bed[s_idx:e_idx] += 0.22 * env * np.sin(2 * np.pi * np.cumsum(freq) / SAMPLE_RATE)
            elif cue == "shock_snap":
                snap_len = min(seg_len, int(0.35 * SAMPLE_RATE))
                snap_t = np.linspace(0, 0.35, snap_len)
                snap = rng.normal(0, 1, snap_len) * np.exp(-snap_t * 14.0) * 0.45
                bed[s_idx : s_idx + snap_len] += snap
            elif cue == "vapor_bloom":
                env = np.sin(np.pi * np.clip(st / 2.2, 0, 1))
                hiss = np.convolve(rng.normal(0, 1, seg_len), np.ones(12) / 12.0, mode="same")
                bed[s_idx:e_idx] += 0.14 * env * hiss

    bed = np.clip(bed, -0.95, 0.95)
    pcm = (bed * 32767).astype(np.int16)
    with wave.open(out_wav, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(pcm.tobytes())


async def main():
    with open(CONFIG_PATH, "r", encoding="utf-8") as f:
        cfg = json.load(f)

    meta = cfg["meta"]
    shots = cfg["shots"]
    duration = float(meta["duration"])
    voice = meta.get("voice", "en-US-AndrewNeural")
    rate = meta.get("voiceRate", "+2%")

    # 1. Generate narration per shot & place at exact shot start timestamps
    srt_lines = []
    voice_clips = []

    for idx, shot in enumerate(shots, start=1):
        text = shot["narration"]
        srt_lines.append(
            f"{idx}\n{fmt_srt_time(shot['start'])} --> {fmt_srt_time(shot['end'])}\n{text}\n"
        )
        mp3_path = os.path.join(TMP_DIR, f"{shot['id']}.mp3")
        wav_path = os.path.join(TMP_DIR, f"{shot['id']}.wav")

        ok = await synth_edge_tts(text, voice, rate, mp3_path)
        if ok:
            subprocess.run(
                ["ffmpeg", "-y", "-i", mp3_path, "-ar", str(SAMPLE_RATE), "-ac", "1", wav_path],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        else:
            print(f"[warn] edge-tts unavailable for {shot['id']}, using fallback TTS")
            if not synth_fallback_tts(text, wav_path):
                raise RuntimeError("No TTS engine succeeded (edge-tts, gTTS, espeak-ng).")

        voice_clips.append((shot["start"], wav_path))

    # Write clean optional SRT file
    srt_path = os.path.join(OUT_DIR, "captions.srt")
    with open(srt_path, "w", encoding="utf-8") as f:
        f.write("\n".join(srt_lines))

    # 2. Generate procedural SFX bed
    sfx_wav = os.path.join(TMP_DIR, "sfx_bed.wav")
    generate_sfx_bed(duration, shots, sfx_wav)

    # 3. Mix all timed narration clips + SFX bed with FFmpeg
    inputs = ["-i", sfx_wav]
    filter_parts = ["[0:a]volume=0.85[bed]"]
    mix_labels = ["[bed]"]

    for i, (start_sec, wav_path) in enumerate(voice_clips, start=1):
        inputs.extend(["-i", wav_path])
        delay_ms = int(round(start_sec * 1000))
        lbl = f"[v{i}]"
        filter_parts.append(f"[{i}:a]adelay={delay_ms}|{delay_ms},volume=1.35{lbl}")
        mix_labels.append(lbl)

    mix_cmd = (
        ";".join(filter_parts)
        + f";{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:normalize=0,"
        + f"atrim=0:{duration},loudnorm=I=-14:TP=-1.5:LRA=11[outa]"
    )

    final_audio = os.path.join(OUT_DIR, "master_audio.wav")
    cmd = ["ffmpeg", "-y", *inputs, "-filter_complex", mix_cmd, "-map", "[outa]", final_audio]
    subprocess.run(cmd, check=True)
    print(f"[audio] Generated {final_audio} and {srt_path}")


if __name__ == "__main__":
    asyncio.run(main())
