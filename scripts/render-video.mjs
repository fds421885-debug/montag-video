import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = process.cwd();
const SOURCE_MEDIA = path.join(
  ROOT,
  'public/assets/aistudio/km_20261129_360p_12f_20261129_200329_0bcb57f1.mp4'
);

function parseArgs(argv) {
  const opts = {
    resolution: '4k',
    fps: 60,
    scope: 'full',
    sceneId: 1,
    showCaptions: true,
    showChapterTag: true,
    voiceVol: 1.0,
    sfxVol: 0.72,
    out: '',
  };

  for (const arg of argv) {
    if (!arg.startsWith('--')) continue;
    const eqIdx = arg.indexOf('=');
    const key = eqIdx >= 0 ? arg.slice(2, eqIdx) : arg.slice(2);
    const val = eqIdx >= 0 ? arg.slice(eqIdx + 1) : 'true';
    switch (key) {
      case 'resolution':
        if (val === '4k' || val === '1080p' || val === '720p') opts.resolution = val;
        break;
      case 'fps':
        opts.fps = val === '30' ? 30 : 60;
        break;
      case 'scope':
        opts.scope = val === 'scene' ? 'scene' : 'full';
        break;
      case 'sceneId': {
        const n = Number.parseInt(val, 10);
        if (Number.isFinite(n) && n >= 1 && n <= 7) opts.sceneId = n;
        break;
      }
      case 'captions':
        opts.showCaptions = val !== 'false';
        break;
      case 'chapterTag':
        opts.showChapterTag = val !== 'false';
        break;
      case 'voiceVol': {
        const v = Number.parseFloat(val);
        if (Number.isFinite(v)) opts.voiceVol = Math.max(0, Math.min(1.5, v));
        break;
      }
      case 'sfxVol': {
        const v = Number.parseFloat(val);
        if (Number.isFinite(v)) opts.sfxVol = Math.max(0, Math.min(1.2, v));
        break;
      }
      case 'out':
        opts.out = val;
        break;
    }
  }

  return opts;
}

function getDimensions(resolution) {
  if (resolution === '4k') return { width: 3840, height: 2160, crf: '15' };
  if (resolution === '1080p') return { width: 1920, height: 1080, crf: '16' };
  return { width: 1280, height: 720, crf: '17' };
}

function runCommand(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit', shell: false });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} exited with code ${code}`));
    });
  });
}

function startPreviewServer() {
  const viteBin = path.join(ROOT, 'node_modules/vite/bin/vite.js');
  const child = spawn(process.execPath, [viteBin, 'preview', '--port', '4173', '--strictPort', '--host', '127.0.0.1'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
  });

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Timed out waiting for Vite preview server'));
    }, 15000);

    const checkReady = async () => {
      try {
        const res = await fetch('http://127.0.0.1:4173/?renderMode=1');
        if (res.ok) {
          clearTimeout(timer);
          resolve(child);
          return;
        }
      } catch {
        // retry shortly
      }
      setTimeout(checkReady, 250);
    };

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    checkReady();
  });
}

async function writeChunkWithBackpressure(stream, buffer) {
  if (stream.write(buffer)) return;
  await new Promise((resolve, reject) => {
    const onDrain = () => {
      cleanup();
      resolve();
    };
    const onError = (err) => {
      cleanup();
      reject(err);
    };
    const cleanup = () => {
      stream.off('drain', onDrain);
      stream.off('error', onError);
    };
    stream.once('drain', onDrain);
    stream.once('error', onError);
  });
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const { width, height, crf } = getDimensions(opts.resolution);
  const outDir = path.join(ROOT, 'dist-export');
  fs.mkdirSync(outDir, { recursive: true });

  const defaultName =
    opts.scope === 'scene'
      ? `scene-${opts.sceneId}-${opts.resolution}-${opts.fps}fps.mp4`
      : `youtube-montage-${opts.resolution}-${opts.fps}fps.mp4`;
  const outputPath = opts.out ? path.resolve(ROOT, opts.out) : path.join(outDir, defaultName);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'montage-ci-'));
  const trimmedVoicePath = path.join(tmpDir, 'voice.wav');
  const mixedAudioPath = path.join(tmpDir, 'mixed-audio.wav');

  let previewProc = null;
  let browser = null;
  let bridgeServer = null;
  let ffmpegProc = null;

  try {
    console.log(`[render] Starting Vite preview server...`);
    previewProc = await startPreviewServer();

    let activeFfmpegStdin = null;
    bridgeServer = http.createServer(async (req, res) => {
      res.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:4173');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      if (req.method === 'GET' && req.url === '/voice.wav') {
        res.writeHead(200, { 'Content-Type': 'audio/wav' });
        fs.createReadStream(trimmedVoicePath).pipe(res);
        return;
      }

      if (req.method === 'POST' && req.url === '/audio') {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        fs.writeFileSync(mixedAudioPath, Buffer.concat(chunks));
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('ok');
        return;
      }

      if (req.method === 'POST' && req.url === '/frame') {
        if (!activeFfmpegStdin) {
          res.writeHead(500);
          res.end('ffmpeg stdin not ready');
          return;
        }
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const raw = Buffer.concat(chunks);
        await writeChunkWithBackpressure(activeFfmpegStdin, raw);
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('ok');
        return;
      }

      res.writeHead(404);
      res.end('not found');
    });

    await new Promise((resolve) => bridgeServer.listen(0, '127.0.0.1', resolve));
    const bridgePort = bridgeServer.address().port;
    const bridgeBase = `http://127.0.0.1:${bridgePort}`;

    console.log(`[render] Launching headless Chromium (${width}x${height} @ ${opts.fps}fps)...`);
    browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
    });
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:4173/?renderMode=1', { waitUntil: 'networkidle' });
    await page.evaluate(() => window.__MONTAGE_RENDER__.waitForFonts());

    const { startSec, endSec } = await page.evaluate(
      ({ scope, sceneId }) => window.__MONTAGE_RENDER__.getTimelineRange(scope, sceneId),
      { scope: opts.scope, sceneId: opts.sceneId }
    );
    const duration = Math.max(0.5, endSec - startSec);
    const totalFrames = Math.ceil(duration * opts.fps);

    console.log(
      `[render] Range: ${startSec.toFixed(2)}s -> ${endSec.toFixed(2)}s (${duration.toFixed(2)}s, ${totalFrames} frames)`
    );

    // 1. Extract exact voice WAV slice
    await runCommand('ffmpeg', [
      '-y',
      '-ss',
      String(startSec),
      '-t',
      String(duration),
      '-i',
      SOURCE_MEDIA,
      '-vn',
      '-ac',
      '2',
      '-ar',
      '48000',
      '-f',
      'wav',
      trimmedVoicePath,
    ]);

    // 2. Render exact mixed voice + WebAudio SFX stereo 48kHz WAV via OfflineAudioContext
    console.log(`[render] Mixing voice + procedural SFX via OfflineAudioContext...`);
    await page.evaluate(
      async ({ voiceUrl, uploadUrl, startSec: s, endSec: e, voiceVol, sfxVol }) => {
        await window.__MONTAGE_RENDER__.renderAudioToBridge({
          voiceUrl,
          uploadUrl,
          startSec: s,
          endSec: e,
          voiceVol,
          sfxVol,
        });
      },
      {
        voiceUrl: `${bridgeBase}/voice.wav`,
        uploadUrl: `${bridgeBase}/audio`,
        startSec,
        endSec,
        voiceVol: opts.voiceVol,
        sfxVol: opts.sfxVol,
      }
    );

    // 3. Start FFmpeg encoder reading raw RGBA frames + mixed-audio.wav
    console.log(`[render] Encoding MP4 -> ${outputPath}`);
    ffmpegProc = spawn(
      'ffmpeg',
      [
        '-y',
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgba',
        '-s',
        `${width}x${height}`,
        '-r',
        String(opts.fps),
        '-i',
        'pipe:0',
        '-i',
        mixedAudioPath,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-crf',
        crf,
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '320k',
        '-shortest',
        '-movflags',
        '+faststart',
        outputPath,
      ],
      { stdio: ['pipe', 'inherit', 'inherit'], shell: false }
    );
    activeFfmpegStdin = ffmpegProc.stdin;

    const ffmpegDone = new Promise((resolve, reject) => {
      ffmpegProc.on('error', reject);
      ffmpegProc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg exited with code ${code}`));
      });
    });

    const batchSize = opts.resolution === '4k' ? 12 : 24;
    let lastLoggedPct = -5;
    for (let startFrame = 0; startFrame < totalFrames; startFrame += batchSize) {
      const endFrame = Math.min(totalFrames, startFrame + batchSize);
      await page.evaluate(
        async (params) => {
          await window.__MONTAGE_RENDER__.renderFramesToBridge(params);
        },
        {
          uploadUrl: `${bridgeBase}/frame`,
          width,
          height,
          startSec,
          endSec,
          fps: opts.fps,
          startFrame,
          endFrame,
          options: {
            showCaptions: opts.showCaptions,
            showChapterTag: opts.showChapterTag,
          },
        }
      );

      const pct = Math.round((endFrame / totalFrames) * 100);
      if (pct >= lastLoggedPct + 5 || endFrame === totalFrames) {
        lastLoggedPct = pct;
        console.log(`[render] Progress: ${pct}% (${endFrame}/${totalFrames} frames)`);
      }
    }

    activeFfmpegStdin.end();
    await ffmpegDone;

    const stat = fs.statSync(outputPath);
    console.log(`[render] Completed: ${outputPath} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (bridgeServer) bridgeServer.close();
    if (previewProc) previewProc.kill('SIGTERM');
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[render] Fatal error:', err);
  process.exit(1);
});
