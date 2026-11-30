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

async function launchRenderPage() {
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:4173/?renderMode=1', { waitUntil: 'networkidle' });
  await page.evaluate(() => window.__MONTAGE_RENDER__.waitForFonts());
  return { browser, page };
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
  let bridgeServer = null;
  const browsers = [];
  const ffmpegProcs = [];

  try {
    console.log(`[render] Starting Vite preview server...`);
    previewProc = await startPreviewServer();

    const frameByteSize = width * height * 4;
    const workerStates = new Map();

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

      if (req.method === 'POST' && req.url?.startsWith('/frame/')) {
        const workerId = req.url.slice('/frame/'.length);
        const state = workerStates.get(workerId);
        if (!state || !state.stdin) {
          res.writeHead(500);
          res.end('worker ffmpeg stdin not ready');
          return;
        }
        let offset = 0;
        for await (const chunk of req) {
          if (offset + chunk.length > state.frameBuf.length) {
            res.writeHead(413);
            res.end('frame payload too large');
            return;
          }
          chunk.copy(state.frameBuf, offset);
          offset += chunk.length;
        }
        await writeChunkWithBackpressure(state.stdin, state.frameBuf.subarray(0, offset));
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('ok');
        return;
      }

      res.writeHead(404);
      res.end('not found');
    });
    bridgeServer.requestTimeout = 0;

    await new Promise((resolve) => bridgeServer.listen(0, '127.0.0.1', resolve));
    const bridgePort = bridgeServer.address().port;
    const bridgeBase = `http://127.0.0.1:${bridgePort}`;

    console.log(`[render] Launching primary Chromium (${width}x${height} @ ${opts.fps}fps)...`);
    const primary = await launchRenderPage();
    browsers.push(primary.browser);

    const { startSec, endSec } = await primary.page.evaluate(
      ({ scope, sceneId }) => window.__MONTAGE_RENDER__.getTimelineRange(scope, sceneId),
      { scope: opts.scope, sceneId: opts.sceneId }
    );
    const duration = Math.max(0.5, endSec - startSec);
    const totalFrames = Math.ceil(duration * opts.fps);
    const cpuCount = Math.max(1, os.cpus().length);
    const workerCount = totalFrames >= 120 ? Math.min(4, cpuCount) : 1;

    console.log(
      `[render] Range: ${startSec.toFixed(2)}s -> ${endSec.toFixed(2)}s (${duration.toFixed(2)}s, ${totalFrames} frames, ${workerCount} parallel workers on ${cpuCount} CPUs)`
    );

    // 1. Extract exact voice WAV slice
    await runCommand('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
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

    // 2. Render exact mixed voice + WebAudio SFX stereo 48kHz WAV while launching extra workers
    console.log(`[render] Mixing voice + procedural SFX & launching ${workerCount} render workers...`);
    const extraWorkerPromises = [];
    for (let w = 1; w < workerCount; w++) {
      extraWorkerPromises.push(
        launchRenderPage().then((inst) => {
          browsers.push(inst.browser);
          return inst;
        })
      );
    }

    const audioPromise = primary.page.evaluate(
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

    const [extraInstances] = await Promise.all([
      Promise.all(extraWorkerPromises),
      audioPromise,
    ]);
    const workerPages = [primary.page, ...extraInstances.map((x) => x.page)];

    // 3. Render video chunks in parallel across all workers
    console.log(`[render] Rendering & encoding ${workerCount} parallel video chunks -> ${outputPath}`);
    const batchSize = opts.resolution === '4k' ? 24 : 40;
    const ffmpegThreads = String(Math.max(2, Math.ceil(cpuCount / workerCount) + 1));
    let completedFrames = 0;
    let lastLoggedPct = -5;
    const renderStartMs = Date.now();

    const chunkPaths = [];
    const framesPerWorker = Math.ceil(totalFrames / workerCount);

    await Promise.all(
      workerPages.map(async (page, w) => {
        const chunkStart = w * framesPerWorker;
        const chunkEnd = Math.min(totalFrames, chunkStart + framesPerWorker);
        if (chunkStart >= chunkEnd) return;

        const chunkPath = path.join(tmpDir, `chunk-${w}.mp4`);
        chunkPaths[w] = chunkPath;

        const proc = spawn(
          'ffmpeg',
          [
            '-y',
            '-loglevel',
            'error',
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
            '-an',
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            crf,
            '-threads',
            ffmpegThreads,
            '-pix_fmt',
            'yuv420p',
            '-video_track_timescale',
            '90000',
            chunkPath,
          ],
          { stdio: ['pipe', 'inherit', 'inherit'], shell: false }
        );
        ffmpegProcs.push(proc);

        workerStates.set(String(w), {
          stdin: proc.stdin,
          frameBuf: Buffer.allocUnsafe(frameByteSize),
        });

        const procDone = new Promise((resolve, reject) => {
          proc.on('error', reject);
          proc.on('close', (code) => {
            if (code === 0) resolve();
            else reject(new Error(`ffmpeg worker ${w} exited with code ${code}`));
          });
        });

        for (let startFrame = chunkStart; startFrame < chunkEnd; startFrame += batchSize) {
          const endFrame = Math.min(chunkEnd, startFrame + batchSize);
          await page.evaluate(
            async (params) => {
              await window.__MONTAGE_RENDER__.renderFramesToBridge(params);
            },
            {
              uploadUrl: `${bridgeBase}/frame/${w}`,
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

          completedFrames += endFrame - startFrame;
          const pct = Math.round((completedFrames / totalFrames) * 100);
          if (pct >= lastLoggedPct + 5 || completedFrames === totalFrames) {
            lastLoggedPct = pct;
            const elapsedSec = Math.max(0.1, (Date.now() - renderStartMs) / 1000);
            const effectiveFps = (completedFrames / elapsedSec).toFixed(1);
            console.log(
              `[render] Progress: ${pct}% (${completedFrames}/${totalFrames} frames @ ${effectiveFps} fps)`
            );
          }
        }

        proc.stdin.end();
        await procDone;
      })
    );

    // 4. Losslessly concatenate chunks and mux mixed-audio.wav into final MP4
    const validChunks = chunkPaths.filter(Boolean);
    console.log(`[render] Muxing ${validChunks.length} video chunk(s) + 320k AAC audio -> ${outputPath}`);

    if (validChunks.length === 1) {
      await runCommand('ffmpeg', [
        '-y',
        '-loglevel',
        'error',
        '-i',
        validChunks[0],
        '-i',
        mixedAudioPath,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '320k',
        '-shortest',
        '-movflags',
        '+faststart',
        outputPath,
      ]);
    } else {
      const concatListPath = path.join(tmpDir, 'concat.txt');
      const concatContent = validChunks
        .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
        .join('\n');
      fs.writeFileSync(concatListPath, concatContent, 'utf8');

      await runCommand('ffmpeg', [
        '-y',
        '-loglevel',
        'error',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        concatListPath,
        '-i',
        mixedAudioPath,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '320k',
        '-shortest',
        '-movflags',
        '+faststart',
        outputPath,
      ]);
    }

    const stat = fs.statSync(outputPath);
    const totalElapsed = ((Date.now() - renderStartMs) / 1000).toFixed(1);
    console.log(
      `[render] Completed in ${totalElapsed}s: ${outputPath} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`
    );
  } finally {
    for (const proc of ffmpegProcs) {
      if (proc.exitCode === null) proc.kill('SIGTERM');
    }
    await Promise.all(browsers.map((b) => b.close().catch(() => {})));
    if (bridgeServer) bridgeServer.close();
    if (previewProc) previewProc.kill('SIGTERM');
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[render] Fatal error:', err);
  process.exit(1);
});
