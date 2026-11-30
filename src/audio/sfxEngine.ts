import { SFX_CUES, SfxKind } from '../data/timeline';

export class SfxAudioEngine {
  private ctx: AudioContext | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private voiceGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;

  private lastCheckedTime = -1;
  private triggeredCueIds = new Set<string>();
  private sfxVolume = 0.72;
  private voiceVolume = 1.0;

  public initWithVideo(videoEl: HTMLVideoElement): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioCtx();

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -12;
    this.compressor.knee.value = 16;
    this.compressor.ratio.value = 4;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.14;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 1.0;

    this.voiceGain = this.ctx.createGain();
    this.voiceGain.gain.value = this.voiceVolume;

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.sfxVolume;

    this.mediaSource = this.ctx.createMediaElementSource(videoEl);
    this.mediaSource.connect(this.voiceGain);
    this.voiceGain.connect(this.compressor);

    this.sfxGain.connect(this.compressor);
    this.compressor.connect(this.masterGain);

    this.masterGain.connect(this.ctx.destination);

    this.streamDest = this.ctx.createMediaStreamDestination();
    this.masterGain.connect(this.streamDest);
  }

  public async resume(): Promise<void> {
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  public getExportAudioStream(): MediaStream | null {
    return this.streamDest ? this.streamDest.stream : null;
  }

  public setVoiceVolume(val: number): void {
    this.voiceVolume = Math.max(0, Math.min(1.5, val));
    if (this.voiceGain && this.ctx) {
      this.voiceGain.gain.setTargetAtTime(this.voiceVolume, this.ctx.currentTime, 0.02);
    }
  }

  public setSfxVolume(val: number): void {
    this.sfxVolume = Math.max(0, Math.min(1.2, val));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.02);
    }
  }

  public resetTracking(currentTime: number): void {
    this.lastCheckedTime = currentTime;
    this.triggeredCueIds.clear();
  }

  public update(currentTime: number, isPlaying: boolean): string | null {
    if (!isPlaying || !this.ctx || this.ctx.state !== 'running') {
      this.lastCheckedTime = currentTime;
      return null;
    }

    if (this.lastCheckedTime < 0 || Math.abs(currentTime - this.lastCheckedTime) > 1.2) {
      this.lastCheckedTime = currentTime;
      this.triggeredCueIds.clear();
      return null;
    }

    let firedLabel: string | null = null;
    for (const cue of SFX_CUES) {
      if (
        !this.triggeredCueIds.has(cue.id) &&
        cue.time >= this.lastCheckedTime - 0.05 &&
        cue.time <= currentTime + 0.05
      ) {
        this.triggeredCueIds.add(cue.id);
        this.playSfx(cue.kind, cue.volume ?? 0.6);
        firedLabel = cue.label;
      }
    }

    this.lastCheckedTime = currentTime;
    return firedLabel;
  }

  public previewSfx(kind: SfxKind): void {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.playSfx(kind, 0.65);
  }

  private playSfx(kind: SfxKind, volume: number): void {
    if (!this.ctx || !this.sfxGain || this.sfxVolume <= 0.005) return;
    scheduleSfxOnContext(this.ctx, this.sfxGain, this.ctx.currentTime, kind, volume);
  }
}

export function scheduleSfxOnContext(
  ctx: BaseAudioContext,
  targetGain: GainNode,
  startTime: number,
  kind: SfxKind,
  volume: number
): void {
  const now = Math.max(0, startTime);
  const v = volume;

  switch (kind) {
    case 'whoosh':
      synthNoiseSweep(ctx, targetGain, now, 0.32, 180, 2600, v * 0.55);
      synthTone(ctx, targetGain, now, 'sine', 190, 90, 0.28, v * 0.25);
      break;
    case 'exit-whoosh':
      synthNoiseSweep(ctx, targetGain, now, 0.26, 2200, 180, v * 0.48);
      synthTone(ctx, targetGain, now, 'sine', 240, 85, 0.22, v * 0.22);
      break;
    case 'collapse':
      synthTone(ctx, targetGain, now, 'triangle', 520, 140, 0.14, v * 0.42);
      synthNoiseSweep(ctx, targetGain, now, 0.14, 1800, 320, v * 0.36);
      break;
    case 'spark':
      synthTone(ctx, targetGain, now, 'sine', 1046.5, 1567.98, 0.14, v * 0.34);
      synthTone(ctx, targetGain, now + 0.035, 'triangle', 1567.98, 2093, 0.12, v * 0.2);
      break;
    case 'slide':
      synthNoiseSweep(ctx, targetGain, now, 0.18, 450, 3200, v * 0.45);
      synthTone(ctx, targetGain, now, 'triangle', 320, 640, 0.14, v * 0.22);
      break;
    case 'swell':
      synthTone(ctx, targetGain, now, 'sine', 110, 220, 0.72, v * 0.42);
      synthTone(ctx, targetGain, now + 0.05, 'triangle', 220, 330, 0.65, v * 0.22);
      synthNoiseSweep(ctx, targetGain, now, 0.6, 150, 1100, v * 0.3);
      break;
    case 'riser':
      synthTone(ctx, targetGain, now, 'sawtooth', 120, 580, 0.52, v * 0.26);
      synthNoiseSweep(ctx, targetGain, now, 0.52, 260, 3400, v * 0.42);
      synthTone(ctx, targetGain, now + 0.5, 'sine', 140, 42, 0.3, v * 0.65);
      break;
    case 'impact':
      synthTone(ctx, targetGain, now, 'sine', 160, 36, 0.42, v * 0.85);
      synthTone(ctx, targetGain, now, 'triangle', 240, 55, 0.18, v * 0.45);
      synthNoiseSweep(ctx, targetGain, now, 0.12, 1200, 180, v * 0.42);
      break;
    case 'stamp':
      synthTone(ctx, targetGain, now, 'triangle', 210, 44, 0.26, v * 0.85);
      synthTone(ctx, targetGain, now, 'square', 110, 40, 0.12, v * 0.32);
      synthNoiseSweep(ctx, targetGain, now, 0.09, 2200, 220, v * 0.55);
      break;
    case 'glitch':
      synthGlitch(ctx, targetGain, now, v * 0.62);
      break;
    case 'pop':
      synthTone(ctx, targetGain, now, 'sine', 380, 980, 0.085, v * 0.52);
      synthTone(ctx, targetGain, now + 0.015, 'triangle', 760, 1320, 0.055, v * 0.24);
      break;
    case 'clack':
      synthTone(ctx, targetGain, now, 'square', 820, 220, 0.045, v * 0.3);
      synthNoiseSweep(ctx, targetGain, now, 0.035, 3000, 800, v * 0.34);
      break;
    case 'tick':
      synthTone(ctx, targetGain, now, 'triangle', 1450, 720, 0.038, v * 0.36);
      synthNoiseSweep(ctx, targetGain, now, 0.02, 3200, 1200, v * 0.22);
      break;
    case 'ping':
      synthTone(ctx, targetGain, now, 'sine', 880, 880, 0.22, v * 0.38);
      synthTone(ctx, targetGain, now + 0.045, 'sine', 1318.5, 1318.5, 0.28, v * 0.3);
      break;
    case 'chime':
      synthTone(ctx, targetGain, now, 'sine', 659.25, 659.25, 0.34, v * 0.32);
      synthTone(ctx, targetGain, now + 0.06, 'sine', 987.77, 987.77, 0.42, v * 0.28);
      synthTone(ctx, targetGain, now + 0.12, 'triangle', 1318.5, 1318.5, 0.4, v * 0.16);
      break;
    case 'coin':
      synthTone(ctx, targetGain, now, 'square', 987.77, 987.77, 0.07, v * 0.25);
      synthTone(ctx, targetGain, now + 0.065, 'square', 1318.51, 1318.51, 0.22, v * 0.28);
      break;
    case 'zap':
      synthTone(ctx, targetGain, now, 'sawtooth', 1400, 320, 0.13, v * 0.32);
      synthTone(ctx, targetGain, now + 0.06, 'sine', 1046.5, 1567.98, 0.16, v * 0.35);
      break;
    case 'buzz':
      synthTone(ctx, targetGain, now, 'sawtooth', 180, 140, 0.14, v * 0.26);
      synthTone(ctx, targetGain, now + 0.09, 'sawtooth', 150, 115, 0.18, v * 0.24);
      break;
  }
}

function synthTone(
  ctx: BaseAudioContext,
  targetGain: GainNode,
  startTime: number,
  type: OscillatorType,
  freqStart: number,
  freqEnd: number,
  duration: number,
  peakGain: number
): void {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, startTime);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);
  }
  g.gain.setValueAtTime(0.0001, startTime);
  g.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.015, duration * 0.2));
  g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(g);
  g.connect(targetGain);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.02);
}

function synthNoiseSweep(
  ctx: BaseAudioContext,
  targetGain: GainNode,
  startTime: number,
  duration: number,
  freqStart: number,
  freqEnd: number,
  peakGain: number
): void {
  const bufferSize = Math.max(256, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = Math.random() * 2 - 1;
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.4;
  filter.frequency.setValueAtTime(freqStart, startTime);
  filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + duration);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, startTime);
  g.gain.linearRampToValueAtTime(peakGain, startTime + duration * 0.2);
  g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  noise.connect(filter);
  filter.connect(g);
  g.connect(targetGain);
  noise.start(startTime);
  noise.stop(startTime + duration + 0.02);
}

function synthGlitch(
  ctx: BaseAudioContext,
  targetGain: GainNode,
  startTime: number,
  peakGain: number
): void {
  const steps = 5;
  for (let i = 0; i < steps; i++) {
    const t = startTime + i * 0.04;
    const f = 220 + ((i * 373) % 1300);
    synthTone(ctx, targetGain, t, 'sawtooth', f, f * 0.55, 0.038, peakGain * 0.48);
  }
  synthNoiseSweep(ctx, targetGain, startTime, 0.18, 3200, 420, peakGain * 0.72);
}

export async function renderOfflineMixWav(
  startSec: number,
  endSec: number,
  voiceWavBytes: ArrayBuffer,
  voiceVol: number,
  sfxVol: number
): Promise<Uint8Array> {
  const sampleRate = 48000;
  const duration = Math.max(0.5, endSec - startSec);
  const frameCount = Math.ceil(duration * sampleRate);
  const offlineCtx = new OfflineAudioContext(2, frameCount, sampleRate);

  const compressor = offlineCtx.createDynamicsCompressor();
  compressor.threshold.value = -12;
  compressor.knee.value = 16;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.14;

  const masterGain = offlineCtx.createGain();
  masterGain.gain.value = 1.0;

  const voiceGain = offlineCtx.createGain();
  voiceGain.gain.value = Math.max(0, Math.min(1.5, voiceVol));

  const sfxGain = offlineCtx.createGain();
  sfxGain.gain.value = Math.max(0, Math.min(1.2, sfxVol));

  const decodedVoice = await offlineCtx.decodeAudioData(voiceWavBytes.slice(0));
  const voiceSource = offlineCtx.createBufferSource();
  voiceSource.buffer = decodedVoice;
  voiceSource.connect(voiceGain);
  voiceGain.connect(compressor);

  sfxGain.connect(compressor);
  compressor.connect(masterGain);
  masterGain.connect(offlineCtx.destination);

  voiceSource.start(0);

  if (sfxVol > 0.005) {
    for (const cue of SFX_CUES) {
      if (cue.time >= startSec - 0.05 && cue.time <= endSec + 0.05) {
        const offset = Math.max(0, cue.time - startSec);
        scheduleSfxOnContext(offlineCtx, sfxGain, offset, cue.kind, cue.volume ?? 0.6);
      }
    }
  }

  const rendered = await offlineCtx.startRendering();
  return encodeAudioBufferToWav(rendered);
}

function encodeAudioBufferToWav(buffer: AudioBuffer): Uint8Array {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataByteSize = length * blockAlign;
  const wavBuffer = new ArrayBuffer(44 + dataByteSize);
  const view = new DataView(wavBuffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataByteSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataByteSize, true);

  const channels = Array.from({ length: numChannels }, (_, idx) => buffer.getChannelData(idx));
  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i] ?? 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Uint8Array(wavBuffer);
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}
