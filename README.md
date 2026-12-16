# Transonic Vapor Cone — 9:16 3D Explainer (Parallel Chunked GitHub Actions)

An original, copyright-safe 66-second vertical (`1080x1920`, 30 fps) Three.js explainer video built for **fast parallel chunk rendering on GitHub Actions**.

## How Parallel Chunk Rendering Works
- **`audio` job**: Synthesizes voiceover (`edge-tts` with automatic `gTTS`/`espeak-ng` fallback) and procedural SFX.
- **`render-chunks` job**: Splits all 1,980 frames across **6 parallel Ubuntu runners** (`chunk 0..5`, 330 frames each) using fast JPEG-to-FFmpeg piping.
- **`merge` job**: Losslessly stitches `chunk_0.mp4` through `chunk_5.mp4` (`-c:v copy`) and muxes `master_audio.wav` into `output/vapor-cone-9x16.mp4`.

## Render on GitHub
1. Replace `scripts/render.mjs` and `.github/workflows/render.yml` in your repo (or push this full folder).
2. Go to the **Actions** tab -> **Render 9x16 Vapor Cone Explainer (Chunked Parallel)** -> **Run workflow**.
3. Wait ~6-12 minutes, then download **`vapor-cone-9x16-video`** from **Artifacts**.

## Local Single-Command or Chunked Render
```bash
npm install
npx playwright install chromium
pip install -r requirements.txt

# Render full video locally
npm run render:full

# Or render a single chunk locally (e.g. chunk 0 of 6)
node scripts/render.mjs --chunk 0 --total-chunks 6
```
