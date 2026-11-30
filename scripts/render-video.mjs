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
        if (val === '4k' || val === '2k' || val === '1080p' || val === '720p') opts.resolution = val;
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
  if (resolution === '2k') return { width: 2560, height: 1440, crf: '15' };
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

  let stderrLog = '';
  child.stderr?.on('data', (chunk) => {
    stderrLog = (stderrLog + chunk.toString()).slice(-2000);
  });

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for Vite preview server. Logs: ${stderrLog}`));
    }, 30000);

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
    child.on('exit', (code) => {
      if (code !== null && code !== 0) {
        clearTimeout(timer);
        reject(new Error(`Vite preview server exited early (code ${code}): ${stderrLog}`));
      }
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

async function launchRenderPage(workerIdx) {
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });
  const page = await browser.newPage();
  page.on('pageerror', (err) => {
    console.error(`[render][worker-${workerIdx}] Page error:`, err.message);
  });
  page.on('crash', () => {
    console.error(`[render][worker-${workerIdx}] Chromium page crashed!`);
  });
  await page.goto('http://127.0.0.1:4173/?renderMode=1', { waitUntil: 'networkidle', timeout: 60000 });
  await page.evaluate(() => window.__MONTAGE_RENDER__.waitForFonts());
  return { browser, page };
}

function formatDurationSeconds(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m}m ${String(r).padStart(2, '0')}s` : `${r}s`;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const { width, height, crf } = getDimensions(opts.resolution);
  const outDir = path.join(ROOT, 'dist-export');
  fs.mkdirSync(outDir, { recursive: true });

  if (!fs.existsSync(SOURCE_MEDIA)) {
    throw new Error(`Source media file not found: ${SOURCE_MEDIA}`);
  }

  const defaultName =
    opts.scope === 'scene'
      ? `scene-${opts.sceneId}-${opts.resolution}-${opts.fps}fps.mp4`
      : `youtube-montage-${opts.resolution}-${opts.fps}fps.mp4`;
  const outputPath = opts.out ? path.resolve(ROOT, opts.out) : path.join(outDir, defaultName);

  if (fs.existsSync(outputPath)) {
    fs.unlinkSync(outputPath);
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'montage-ci-'));
  const trimmedVoicePath = path.join(tmpDir, 'voice.wav');
  const mixedAudioPath = path.join(tmpDir, 'mixed-audio.wav');

  let previewProc = null;
  let bridgeServer = null;
  const browsers = [];
  const ffmpegProcs = [];

  try {
    console.log(`[render] Stage 1/5: Starting Vite preview server...`);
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
          res.end(`Worker ${workerId} FFmpeg stdin is not ready`);
          return;
        }
        let offset = 0;
        for await (const chunk of req) {
          if (offset + chunk.length > state.frameBuf.length) {
            res.writeHead(413);
            res.end(`Frame payload too large (${offset + chunk.length} > ${state.frameBuf.length})`);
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
    bridgeServer.headersTimeout = 0;
    bridgeServer.keepAliveTimeout = 60000;

    await new Promise((resolve) => bridgeServer.listen(0, '127.0.0.1', resolve));
    const bridgePort = bridgeServer.address().port;
    const bridgeBase = `http://127.0.0.1:${bridgePort}`;

    console.log(`[render] Stage 2/5: Launching primary Chromium (${width}x${height} @ ${opts.fps}fps)...`);
    const primary = await launchRenderPage(0);
    browsers.push(primary.browser);

    const { startSec, endSec } = await primary.page.evaluate(
      ({ scope, sceneId }) => window.__MONTAGE_RENDER__.getTimelineRange(scope, sceneId),
      { scope: opts.scope, sceneId: opts.sceneId }
    );
    const duration = Math.max(0.5, endSec - startSec);
    const totalFrames = Math.ceil(duration * opts.fps);
    const cpuCount = Math.max(1, os.cpus().length);
    const totalMemGb = os.totalmem() / (1024 ** 3);
    const perWorkerMemGb =
      opts.resolution === '4k'
        ? 1.5
        : opts.resolution === '2k'
          ? 1.15
          : opts.resolution === '1080p'
            ? 0.85
            : 0.55;
    const maxWorkersByRam = Math.max(1, Math.floor((totalMemGb - 1.5) / perWorkerMemGb));
    const workerCount = totalFrames >= 120 ? Math.min(4, cpuCount, maxWorkersByRam) : 1;

    console.log(
      `[render] Range: ${startSec.toFixed(2)}s -> ${endSec.toFixed(2)}s (${duration.toFixed(2)}s, ${totalFrames} frames) | Workers: ${workerCount} (${cpuCount} CPUs, ${totalMemGb.toFixed(1)} GB RAM)`
    );

    // 1. Extract exact voice WAV slice
    console.log(`[render] Stage 3/5: Extracting voice slice and synthesizing mixed audio WAV...`);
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
    const extraWorkerPromises = [];
    for (let w = 1; w < workerCount; w++) {
      extraWorkerPromises.push(
        launchRenderPage(w).then((inst) => {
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
    console.log(`[render] Stage 4/5: Rendering & encoding ${workerCount} parallel chunk(s) -> ${outputPath}`);
    const batchSize = opts.resolution === '4k' ? 24 : opts.resolution === '2k' ? 30 : 40;
    const ffmpegThreads = String(Math.max(1, Math.ceil(cpuCount / workerCount)));
    let completedFrames = 0;
    let lastLoggedPct = -2;
    let lastLoggedMs = Date.now();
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
            '-x264-params',
            'rc-lookahead=10',
            '-threads',
            ffmpegThreads,
            '-pix_fmt',
            'yuv420p',
            '-colorspace',
            'bt709',
            '-color_primaries',
            'bt709',
            '-color_trc',
            'bt709',
            '-video_track_timescale',
            '90000',
            chunkPath,
          ],
          { stdio: ['pipe', 'ignore', 'pipe'], shell: false }
        );
        ffmpegProcs.push(proc);

        let ffmpegErr = '';
        proc.stderr?.on('data', (d) => {
          ffmpegErr = (ffmpegErr + d.toString()).slice(-2000);
        });

        workerStates.set(String(w), {
          stdin: proc.stdin,
          frameBuf: Buffer.allocUnsafe(frameByteSize),
        });

        const procDone = new Promise((resolve, reject) => {
          proc.on('error', (err) => reject(new Error(`FFmpeg worker ${w} spawn error: ${err.message}`)));
          proc.on('close', (code) => {
            if (code === 0) resolve();
            else reject(new Error(`FFmpeg worker ${w} exited with code ${code}. ${ffmpegErr}`.trim()));
          });
        });

        for (let startFrame = chunkStart; startFrame < chunkEnd; startFrame += batchSize) {
          const endFrame = Math.min(chunkEnd, startFrame + batchSize);
          try {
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
          } catch (err) {
            throw new Error(
              `Render worker ${w} failed at frames ${startFrame}-${endFrame}: ${err instanceof Error ? err.message : String(err)}`
            );
          }

          completedFrames += endFrame - startFrame;
          const now = Date.now();
          const pct = Math.round((completedFrames / totalFrames) * 100);
          if (pct >= lastLoggedPct + 2 || now - lastLoggedMs >= 10000 || completedFrames === totalFrames) {
            lastLoggedPct = pct;
            lastLoggedMs = now;
            const elapsedSec = Math.max(0.1, (now - renderStartMs) / 1000);
            const rate = completedFrames / elapsedSec;
            const remainingFrames = Math.max(0, totalFrames - completedFrames);
            const etaSec = rate > 0 ? remainingFrames / rate : 0;
            const rssMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
            console.log(
              `[render] Progress: ${pct}% (${completedFrames}/${totalFrames} frames | ${rate.toFixed(1)} fps | ETA: ${formatDurationSeconds(etaSec)} | Node RSS: ${rssMb} MB)`
            );
          }
        }

        proc.stdin.end();
        await procDone;
      })
    );

    // 4. Losslessly concatenate chunks and mux mixed-audio.wav into final MP4
    const validChunks = chunkPaths.filter(Boolean);
    console.log(`[render] Stage 5/5: Muxing ${validChunks.length} chunk(s) + 320k AAC audio -> ${outputPath}`);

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

    if (!fs.existsSync(outputPath)) {
      throw new Error(`Expected output file was not created: ${outputPath}`);
    }
    const stat = fs.statSync(outputPath);
    if (stat.size < 64 * 1024) {
      throw new Error(`Output MP4 file is unexpectedly small (${stat.size} bytes): ${outputPath}`);
    }
    const totalElapsed = ((Date.now() - renderStartMs) / 1000).toFixed(1);
    console.log(
      `[render] Completed successfully in ${totalElapsed}s: ${outputPath} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`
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
  console.error('[render] Fatal error:', err instanceof Error ? err.stack ?? err.message : err);
  process.exit(1);
});
