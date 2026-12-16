import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = path.resolve(process.cwd());
const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/shots.json'), 'utf8'));
const { width, height, fps, duration } = config.meta;
const totalFrames = Math.round(duration * fps);

function getArg(name, fallback) {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx !== -1 && process.argv[idx + 1] !== undefined) {
    return Number(process.argv[idx + 1]);
  }
  return fallback;
}

const chunkIndex = getArg('chunk', Number(process.env.CHUNK_INDEX ?? 0));
const totalChunks = getArg('total-chunks', Number(process.env.TOTAL_CHUNKS ?? 1));

if (
  !Number.isInteger(chunkIndex) ||
  !Number.isInteger(totalChunks) ||
  totalChunks < 1 ||
  chunkIndex < 0 ||
  chunkIndex >= totalChunks
) {
  throw new Error(`Invalid chunk parameters: chunk=${chunkIndex}, totalChunks=${totalChunks}`);
}

const framesPerChunk = Math.ceil(totalFrames / totalChunks);
const startFrame = chunkIndex * framesPerChunk;
const endFrame = Math.min(totalFrames, startFrame + framesPerChunk);
const chunkFrameCount = Math.max(0, endFrame - startFrame);

const outDir = path.join(ROOT, 'output');
fs.mkdirSync(outDir, { recursive: true });
const audioPath = path.join(outDir, 'master_audio.wav');
const isChunked = totalChunks > 1;
const videoOut = isChunked
  ? path.join(outDir, `chunk_${chunkIndex}.mp4`)
  : path.join(outDir, 'vapor-cone-9x16.mp4');

// 1. Launch Vite directly in a detached process group so it never blocks Node exit
const viteBin = path.join(
  ROOT,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'vite.cmd' : 'vite'
);
const vite = spawn(viteBin, ['--port', '4173', '--strictPort', '--host', '127.0.0.1'], {
  cwd: ROOT,
  stdio: 'ignore',
  detached: process.platform !== 'win32',
  shell: process.platform === 'win32',
});
vite.unref();

async function waitForServer(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // server not ready yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Vite server did not respond at ${url} within ${timeoutMs}ms`);
}

await waitForServer('http://127.0.0.1:4173/');

console.log(
  `[render] Chunk ${chunkIndex + 1}/${totalChunks}: capturing frames ${startFrame}..${endFrame - 1} ` +
    `(${chunkFrameCount} frames @ ${width}x${height} ${fps}fps) -> ${path.basename(videoOut)}`
);

// 2. Launch headless Chromium with WebGL SwiftShader/ANGLE support
const browser = await chromium.launch({
  headless: true,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--no-sandbox',
    '--disable-dev-shm-usage',
  ],
});

const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
await page.goto('http://127.0.0.1:4173/?render=1', { waitUntil: 'networkidle' });
await page.waitForFunction(() => typeof window.__setRenderTime === 'function');

// 3. Pipe high-quality JPEG frames into FFmpeg
const ffmpegArgs = [
  '-y',
  '-f', 'image2pipe',
  '-vcodec', 'mjpeg',
  '-framerate', String(fps),
  '-i', '-',
];

const includeAudio = !isChunked && fs.existsSync(audioPath);
if (includeAudio) {
  ffmpegArgs.push('-i', audioPath);
}

ffmpegArgs.push(
  '-c:v', 'libx264',
  '-pix_fmt', 'yuv420p',
  '-preset', 'veryfast',
  '-crf', '18',
  '-g', String(fps),
  '-movflags', '+faststart'
);

if (includeAudio) {
  ffmpegArgs.push('-c:a', 'aac', '-b:a', '192k', '-shortest');
}

ffmpegArgs.push(videoOut);

const ffmpeg = spawn('ffmpeg', ffmpegArgs, { stdio: ['pipe', 'inherit', 'inherit'] });

try {
  for (let frame = startFrame; frame < endFrame; frame++) {
    const t = frame / fps;
    await page.evaluate((timeSec) => window.__setRenderTime(timeSec), t);
    const frameBuf = await page.screenshot({ type: 'jpeg', quality: 94 });
    if (!ffmpeg.stdin.write(frameBuf)) {
      await new Promise((res) => ffmpeg.stdin.once('drain', res));
    }
    const done = frame - startFrame + 1;
    if (done % 50 === 0 || done === chunkFrameCount) {
      console.log(
        `[render] Chunk ${chunkIndex}: ${done}/${chunkFrameCount} ` +
          `(${((done / chunkFrameCount) * 100).toFixed(1)}%)`
      );
    }
  }
} finally {
  ffmpeg.stdin.end();
  await new Promise((resolve, reject) => {
    ffmpeg.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`FFmpeg exited ${code}`))
    );
  });
  await browser.close();
  try {
    if (process.platform !== 'win32' && vite.pid) {
      process.kill(-vite.pid, 'SIGTERM');
    } else {
      vite.kill('SIGTERM');
    }
  } catch {
    // already exited
  }
}

console.log(`[render] Chunk ${chunkIndex} complete: ${videoOut}`);
process.exit(0);
