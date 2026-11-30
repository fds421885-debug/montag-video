import {
  BackgroundThemeId,
  MontageSegment,
  SCENES,
  SEGMENTS,
  START_OFFSET,
  TIMED_CAPTION_PHRASES,
  formatTimecode,
} from '../data/timeline';

export interface RenderOptions {
  showCaptions: boolean;
  showChapterTag: boolean;
}

function clamp(v: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(x: number): number {
  const t = clamp(x);
  return 1 - Math.pow(1 - t, 3);
}

function easeOutBack(x: number): number {
  const t = clamp(x);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function easeInOutCubic(x: number): number {
  const t = clamp(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

interface AnimWindowState {
  visible: boolean;
  alpha: number;
  scale: number;
  slideY: number;
  inP: number;
  outP: number;
}

// Smooth entrance + exit envelope for every sub-shot, card, text, and shape
function animWindow(
  t: number,
  start: number,
  end: number,
  enterDur = 0.4,
  exitDur = 0.3
): AnimWindowState {
  if (t < start || t > end) {
    return { visible: false, alpha: 0, scale: 0.9, slideY: 16, inP: 0, outP: 1 };
  }
  const inRaw = clamp((t - start) / Math.max(0.05, enterDur));
  const outRaw = clamp((t - (end - exitDur)) / Math.max(0.05, exitDur));
  const inScale = easeOutBack(inRaw);
  const inAlpha = easeOutCubic(inRaw);
  const outEase = t >= end - exitDur ? easeInOutCubic(outRaw) : 0;

  return {
    visible: true,
    alpha: clamp(inAlpha * (1 - outEase)),
    scale: inScale * (1 - outEase * 0.12),
    slideY: (1 - easeOutCubic(inRaw)) * 18 - outEase * 24,
    inP: inScale,
    outP: outEase,
  };
}

function staggerIn(t: number, at: number, dur = 0.36): {
  active: boolean;
  alpha: number;
  scale: number;
  slideY: number;
} {
  if (t < at) return { active: false, alpha: 0, scale: 0.85, slideY: 14 };
  const raw = clamp((t - at) / Math.max(0.05, dur));
  return {
    active: true,
    alpha: easeOutCubic(raw),
    scale: easeOutBack(raw),
    slideY: (1 - easeOutCubic(raw)) * 14,
  };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

const WRAP_CACHE = new Map<string, string[]>();
const FIT_CACHE = new Map<string, number>();
const MAX_TEXT_CACHE = 4000;

function areFontsReady(): boolean {
  return typeof document === 'undefined' || !document.fonts || document.fonts.status === 'loaded';
}

function splitRevealTokens(text: string): string[] {
  const raw = text.split(' ').filter(Boolean);
  const tokens: string[] = [];
  const isLatinWord = (w: string) => /^[A-Za-z0-9._+-]+[,.:;!?،؟]*$/.test(w) && /[A-Za-z]/.test(w);
  for (let i = 0; i < raw.length; i++) {
    if (isLatinWord(raw[i])) {
      let combined = raw[i];
      while (i + 1 < raw.length && isLatinWord(raw[i + 1])) {
        i++;
        combined += ' ' + raw[i];
      }
      tokens.push(combined);
    } else {
      tokens.push(raw[i]);
    }
  }
  return tokens;
}

function wrapArabicText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const canCache = areFontsReady();
  const key = canCache ? `${ctx.font}|${maxWidth}|${text}` : '';
  if (canCache) {
    const cached = WRAP_CACHE.get(key);
    if (cached) return cached;
  }

  const words = splitRevealTokens(text);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);

  if (canCache) {
    if (WRAP_CACHE.size >= MAX_TEXT_CACHE) WRAP_CACHE.clear();
    WRAP_CACHE.set(key, lines);
  }
  return lines;
}

function easeInCubic(x: number): number {
  const t = clamp(x);
  return t * t * t;
}

function easeInOutSine(x: number): number {
  const t = clamp(x);
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  weight: string | number,
  maxPx: number,
  minPx = 12,
  family = '"Cairo", sans-serif'
): number {
  const canCache = areFontsReady();
  const key = canCache ? `${weight}|${maxPx}|${minPx}|${maxWidth}|${family}|${text}` : '';
  if (canCache) {
    const cached = FIT_CACHE.get(key);
    if (cached !== undefined) return cached;
  }

  let size = maxPx;
  while (size > minPx) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 1;
  }
  const result = Math.max(minPx, size);
  if (canCache) {
    if (FIT_CACHE.size >= MAX_TEXT_CACHE) FIT_CACHE.clear();
    FIT_CACHE.set(key, result);
  }
  return result;
}

function drawFittedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  weight: string | number,
  maxPx: number,
  minPx = 12,
  family = '"Cairo", sans-serif'
): number {
  const size = fitFontSize(ctx, text, maxWidth, weight, maxPx, minPx, family);
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.fillText(text, x, y);
  return size;
}

// Smooth orb/packet along a line: emerges smoothly from source edge, enters smoothly into target edge and vanishes, then repeats!
function drawSmoothPathOrb(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rawPhase: number,
  radius: number,
  color: string,
  baseAlpha = 1
): void {
  const p = ((rawPhase % 1) + 1) % 1;
  const posP = easeInOutSine(p);
  const x = x1 + (x2 - x1) * posP;
  const y = y1 + (y2 - y1) * posP;

  // Smooth emerge out of source card edge (0 -> 0.18) and smooth enter/vanish into target card edge (0.82 -> 1.0)
  const enterAlpha = p < 0.18 ? easeOutCubic(p / 0.18) : 1;
  const exitAlpha = p > 0.82 ? 1 - easeInCubic((p - 0.82) / 0.18) : 1;
  const orbAlpha = clamp(enterAlpha * exitAlpha) * baseAlpha;
  const orbScale = 0.25 + 0.75 * clamp(enterAlpha * exitAlpha);

  if (orbAlpha <= 0.01) return;

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const tailLen = Math.min(34, len * 0.16) * clamp(enterAlpha * exitAlpha);
  const tx = x - (dx / len) * tailLen;
  const ty = y - (dy / len) * tailLen;

  ctx.save();
  ctx.globalAlpha = orbAlpha;

  // Soft glowing tail
  const grad = ctx.createLinearGradient(tx, ty, x, y);
  grad.addColorStop(0, `${color}00`);
  grad.addColorStop(1, `${color}AA`);
  ctx.strokeStyle = grad;
  ctx.lineWidth = radius * 1.15 * orbScale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(x, y);
  ctx.stroke();

  // Outer halo
  ctx.beginPath();
  ctx.arc(x, y, radius * 1.9 * orbScale, 0, Math.PI * 2);
  ctx.fillStyle = `${color}2E`;
  ctx.fill();

  // Crisp orb core
  ctx.beginPath();
  ctx.arc(x, y, radius * orbScale, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

// Clean monochrome vector icons (ZERO emoji stickers!)
function drawVectorCheck(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, col: string): void {
  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - r * 0.42, y + r * 0.04);
  ctx.lineTo(x - r * 0.1, y + r * 0.36);
  ctx.lineTo(x + r * 0.46, y - r * 0.34);
  ctx.stroke();
  ctx.restore();
}

function drawVectorLock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  col: string,
  unlocked = false
): void {
  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const bodyW = size;
  const bodyH = size * 0.72;
  roundRect(ctx, x - bodyW / 2, y - bodyH * 0.2, bodyW, bodyH, 3);
  ctx.stroke();
  ctx.beginPath();
  if (unlocked) {
    ctx.arc(x + bodyW * 0.18, y - bodyH * 0.25, bodyW * 0.28, Math.PI, 0);
  } else {
    ctx.arc(x, y - bodyH * 0.2, bodyW * 0.28, Math.PI, 0);
  }
  ctx.stroke();
  ctx.restore();
}

function drawVectorShield(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, col: string): void {
  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = 2.4;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y - size * 0.55);
  ctx.lineTo(x + size * 0.46, y - size * 0.35);
  ctx.lineTo(x + size * 0.42, y + size * 0.12);
  ctx.quadraticCurveTo(x, y + size * 0.58, x, y + size * 0.58);
  ctx.quadraticCurveTo(x, y + size * 0.58, x - size * 0.42, y + size * 0.12);
  ctx.lineTo(x - size * 0.46, y - size * 0.35);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function drawVectorPause(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, col: string): void {
  ctx.save();
  ctx.fillStyle = col;
  const barW = Math.max(3, size * 0.24);
  const gap = size * 0.22;
  roundRect(ctx, x - gap - barW / 2, y - size * 0.42, barW, size * 0.84, 2);
  ctx.fill();
  roundRect(ctx, x + gap - barW / 2, y - size * 0.42, barW, size * 0.84, 2);
  ctx.fill();
  ctx.restore();
}

export function getSegmentAtTime(t: number): MontageSegment {
  for (let i = SEGMENTS.length - 1; i >= 0; i--) {
    if (t >= SEGMENTS[i].start) return SEGMENTS[i];
  }
  return SEGMENTS[0];
}

let cachedVignetteCanvas: HTMLCanvasElement | null = null;
let cachedBgCanvas: HTMLCanvasElement | null = null;
let cachedBgKey = '';
let cachedGlowCanvas: HTMLCanvasElement | null = null;
let cachedGlowColor = '';

function getVignetteCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!cachedVignetteCanvas) {
    cachedVignetteCanvas = document.createElement('canvas');
    cachedVignetteCanvas.width = w;
    cachedVignetteCanvas.height = h;
    const vctx = cachedVignetteCanvas.getContext('2d');
    if (vctx) {
      const vig = vctx.createRadialGradient(w / 2, h / 2, w * 0.32, w / 2, h / 2, w * 0.74);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.42)');
      vctx.fillStyle = vig;
      vctx.fillRect(0, 0, w, h);
    }
  }
  return cachedVignetteCanvas;
}

function getBgBaseCanvas(w: number, h: number, bgPrimary: string, bgSecondary: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const key = `${bgPrimary}|${bgSecondary}`;
  if (!cachedBgCanvas) {
    cachedBgCanvas = document.createElement('canvas');
    cachedBgCanvas.width = w;
    cachedBgCanvas.height = h;
  }
  if (cachedBgKey !== key) {
    cachedBgKey = key;
    const bctx = cachedBgCanvas.getContext('2d');
    if (bctx) {
      const grad = bctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, bgPrimary);
      grad.addColorStop(1, bgSecondary);
      bctx.fillStyle = grad;
      bctx.fillRect(0, 0, w, h);
    }
  }
  return cachedBgCanvas;
}

function getGlowSpriteCanvas(accentColor: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const size = 640;
  const half = size / 2;
  if (!cachedGlowCanvas) {
    cachedGlowCanvas = document.createElement('canvas');
    cachedGlowCanvas.width = size;
    cachedGlowCanvas.height = size;
  }
  if (cachedGlowColor !== accentColor) {
    cachedGlowColor = accentColor;
    const gctx = cachedGlowCanvas.getContext('2d');
    if (gctx) {
      gctx.clearRect(0, 0, size, size);
      const rad = gctx.createRadialGradient(half, half, 9, half, half, half);
      rad.addColorStop(0, `${accentColor}22`);
      rad.addColorStop(1, 'rgba(0,0,0,0)');
      gctx.fillStyle = rad;
      gctx.fillRect(0, 0, size, size);
    }
  }
  return cachedGlowCanvas;
}

export function renderMontageFrame(
  ctx: CanvasRenderingContext2D,
  targetW: number,
  targetH: number,
  t: number,
  options: RenderOptions
): void {
  const w = 1280;
  const h = 720;
  const safeT = Math.max(START_OFFSET, t);
  const seg = getSegmentAtTime(safeT);
  const localT = Math.max(0, safeT - seg.start);

  ctx.save();
  if (targetW !== w || targetH !== h) {
    ctx.scale(targetW / w, targetH / h);
  }
  ctx.direction = 'rtl';

  // 1. Dynamic Per-Topic Background
  drawBackground(ctx, w, h, safeT, seg.bgTheme, seg);

  // 2. Scene & Segment Motion Graphics Content
  drawSegmentVisuals(ctx, w, h, safeT, localT, seg);

  // 3. Smooth Entry Transition between segments (first 0.48s)
  if (localT < 0.48 && seg.id !== 'seg-01') {
    drawEntryTransition(ctx, w, h, localT / 0.48, seg);
  } else if (seg.id === 'seg-01' && localT < 0.4) {
    const alpha = 1 - easeOutCubic(localT / 0.4);
    ctx.fillStyle = `rgba(5, 7, 12, ${alpha})`;
    ctx.fillRect(0, 0, w, h);
  }

  // 4. Subtle Cinematic Vignette (cached offscreen)
  const vigCanvas = getVignetteCanvas(w, h);
  if (vigCanvas) {
    ctx.drawImage(vigCanvas, 0, 0, w, h);
  } else {
    const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.32, w / 2, h / 2, w * 0.74);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }

  // 5. Minimal Editorial Chapter Tag & Display Timecode (with smooth entrance)
  if (options.showChapterTag) {
    drawChapterTag(ctx, w, seg, safeT);
  }

  // 6. Synced Kinetic Arabic Subtitles (with smooth entrance & exit!)
  if (options.showCaptions) {
    drawCaptions(ctx, w, h, safeT, seg.accentColor);
  }

  // 7. Gradual Cinematic Fade-to-Black at the very end (391.85s -> 394.18s)
  if (safeT >= 391.85) {
    const fadeP = easeInOutCubic(clamp((safeT - 391.85) / 2.25));
    ctx.fillStyle = `rgba(0, 0, 0, ${fadeP})`;
    ctx.fillRect(0, 0, w, h);
  }

  ctx.restore();
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  theme: BackgroundThemeId,
  seg: MontageSegment
): void {
  const bgCanvas = getBgBaseCanvas(w, h, seg.bgPrimary, seg.bgSecondary);
  if (bgCanvas) {
    ctx.drawImage(bgCanvas, 0, 0, w, h);
  } else {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, seg.bgPrimary);
    grad.addColorStop(1, seg.bgSecondary);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  const glowX = w * (0.5 + 0.16 * Math.sin(t * 0.35));
  const glowY = h * (0.44 + 0.12 * Math.cos(t * 0.27));
  const glowR = w * 0.54;
  const glowSprite = getGlowSpriteCanvas(seg.accentColor);
  if (glowSprite) {
    ctx.drawImage(glowSprite, glowX - glowR, glowY - glowR, glowR * 2, glowR * 2);
  } else {
    const rad = ctx.createRadialGradient(glowX, glowY, 20, glowX, glowY, glowR);
    rad.addColorStop(0, `${seg.accentColor}22`);
    rad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
  }

  ctx.save();
  switch (theme) {
    case 'obsidian-grid':
    case 'dev-midnight':
    case 'tech-slate': {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
      ctx.lineWidth = 1;
      const step = 48;
      const offset = (t * 16) % step;
      ctx.beginPath();
      for (let x = -step; x < w + step; x += step) {
        ctx.moveTo(x + offset, 0);
        ctx.lineTo(x + offset, h);
      }
      for (let y = -step; y < h + step; y += step) {
        ctx.moveTo(0, y + offset * 0.5);
        ctx.lineTo(w, y + offset * 0.5);
      }
      ctx.stroke();
      break;
    }
    case 'crimson-alert':
    case 'newsroom-crimson': {
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.08)';
      ctx.lineWidth = 1.5;
      const gap = 36;
      const shift = (t * 32) % gap;
      ctx.beginPath();
      for (let x = -h; x < w + h; x += gap) {
        ctx.moveTo(x + shift, 0);
        ctx.lineTo(x + shift - h * 0.5, h);
      }
      ctx.stroke();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.03)';
      ctx.beginPath();
      for (let y = 0; y < h; y += 6) {
        ctx.rect(0, y, w, 2);
      }
      ctx.fill();
      break;
    }
    case 'cyber-blueprint':
    case 'diagnostic-emerald': {
      ctx.strokeStyle = `${seg.accentColor}1A`;
      ctx.lineWidth = 1;
      const spacing = 64;
      ctx.beginPath();
      for (let x = spacing; x < w; x += spacing) {
        for (let y = spacing; y < h; y += spacing) {
          ctx.moveTo(x - 5, y);
          ctx.lineTo(x + 5, y);
          ctx.moveTo(x, y - 5);
          ctx.lineTo(x, y + 5);
        }
      }
      ctx.stroke();
      const pulseR = ((t * 90) % (w * 0.7)) + 40;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, pulseR, 0, Math.PI * 2);
      ctx.strokeStyle = `${seg.accentColor}26`;
      ctx.stroke();
      break;
    }
    case 'arcade-teal': {
      ctx.strokeStyle = 'rgba(20, 184, 166, 0.14)';
      ctx.lineWidth = 1.2;
      const horizonY = h * 0.55;
      const centerX = w / 2;
      ctx.beginPath();
      for (let i = -10; i <= 10; i++) {
        ctx.moveTo(centerX + i * 28, horizonY);
        ctx.lineTo(centerX + i * 190, h);
      }
      for (let j = 0; j < 8; j++) {
        const p = (j / 8 + t * 0.25) % 1;
        const yy = horizonY + Math.pow(p, 2) * (h - horizonY);
        ctx.moveTo(0, yy);
        ctx.lineTo(w, yy);
      }
      ctx.stroke();
      break;
    }
    case 'viral-indigo':
    case 'discord-blurple':
    case 'neural-violet': {
      const nodes: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < 16; i++) {
        const nx = ((Math.sin(i * 1.9 + t * 0.18) * 0.5 + 0.5) * 0.9 + 0.05) * w;
        const ny = ((Math.cos(i * 2.7 + t * 0.15) * 0.5 + 0.5) * 0.85 + 0.08) * h;
        nodes.push({ x: nx, y: ny });
      }
      ctx.strokeStyle = `${seg.accentColor}1F`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          if (dx * dx + dy * dy < 240 * 240) {
            ctx.moveTo(nodes[i].x, nodes[i].y);
            ctx.lineTo(nodes[j].x, nodes[j].y);
          }
        }
      }
      ctx.stroke();
      ctx.fillStyle = `${seg.accentColor}55`;
      ctx.beginPath();
      for (const n of nodes) {
        ctx.moveTo(n.x + 3, n.y);
        ctx.arc(n.x, n.y, 3, 0, Math.PI * 2);
      }
      ctx.fill();
      break;
    }
    case 'reverse-amber':
    case 'caution-graphite': {
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
      ctx.textAlign = 'left';
      ctx.direction = 'ltr';
      const cols = 8;
      for (let c = 0; c < cols; c++) {
        const x = (c + 0.4) * (w / cols);
        for (let r = 0; r < 14; r++) {
          const y = ((r * 58 - t * 24 + c * 31) % (h + 60)) - 20;
          const hex = ((c * 17 + r * 31 + Math.floor(t * 2)) % 256)
            .toString(16)
            .toUpperCase()
            .padStart(2, '0');
          ctx.fillText(`0x${hex}A4`, x, y);
        }
      }
      ctx.direction = 'rtl';
      break;
    }
    case 'pipeline-indigo':
    case 'scale-midnight': {
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.08)';
      ctx.lineWidth = 2;
      const offset = (t * 45) % 90;
      ctx.beginPath();
      for (let x = -90; x < w + 90; x += 90) {
        ctx.moveTo(x + offset, 0);
        ctx.lineTo(x + offset - 45, h / 2);
        ctx.lineTo(x + offset, h);
      }
      ctx.stroke();
      break;
    }
    case 'policy-split': {
      ctx.fillStyle = 'rgba(16, 185, 129, 0.06)';
      ctx.fillRect(w / 2, 0, w / 2, h);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.06)';
      ctx.fillRect(0, 0, w / 2, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, h);
      ctx.stroke();
      break;
    }
    case 'golden-finale': {
      for (let i = 0; i < 24; i++) {
        const px = ((i * 137.5 + t * (12 + (i % 5) * 4)) % (w + 80)) - 40;
        const py = h - ((i * 73 + t * (22 + (i % 4) * 8)) % (h + 60));
        const r = 2 + (i % 4) * 1.5;
        ctx.fillStyle = `rgba(251, 191, 36, ${0.12 + (i % 3) * 0.08})`;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'binary-scan': {
      const scanY = ((t * 110) % (h + 80)) - 40;
      const scanGrad = ctx.createLinearGradient(0, scanY - 40, 0, scanY + 40);
      scanGrad.addColorStop(0, 'rgba(34, 211, 238, 0)');
      scanGrad.addColorStop(0.5, 'rgba(34, 211, 238, 0.14)');
      scanGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = scanGrad;
      ctx.fillRect(0, scanY - 40, w, 80);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 60; x < w; x += 120) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      ctx.stroke();
      break;
    }
    case 'shield-emerald': {
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.09)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const rr = ((t * 35 + i * 85) % 480) + 40;
        ctx.moveTo(w / 2 + rr, h / 2);
        ctx.arc(w / 2, h / 2, rr, 0, Math.PI * 2);
      }
      ctx.stroke();
      break;
    }
    case 'workbench-slate': {
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.07)';
      ctx.lineWidth = 1;
      const step = 44;
      ctx.beginPath();
      for (let x = 0; x < w; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = 0; y < h; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();
      break;
    }
    case 'claude-warm': {
      for (let i = 0; i < 12; i++) {
        const ang = t * 0.15 + (i * Math.PI) / 6;
        const rx = w / 2 + Math.cos(ang) * 340;
        const ry = h / 2 + Math.sin(ang) * 200;
        ctx.fillStyle = 'rgba(245, 158, 11, 0.07)';
        ctx.beginPath();
        ctx.arc(rx, ry, 55, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'poll-indigo': {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.09)';
      ctx.lineWidth = 1.5;
      const shift = (t * 28) % 80;
      ctx.beginPath();
      for (let x = -80; x < w + 80; x += 80) {
        ctx.moveTo(x + shift, 0);
        ctx.lineTo(x + shift + 120, h);
      }
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

function drawEntryTransition(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  p: number,
  seg: MontageSegment
): void {
  const t = easeInOutCubic(p);
  ctx.save();
  switch (seg.transition) {
    case 'shutter': {
      const barH = (h / 2) * (1 - t);
      ctx.fillStyle = '#05070B';
      ctx.fillRect(0, 0, w, barH);
      ctx.fillRect(0, h - barH, w, barH);
      break;
    }
    case 'slide-left': {
      const coverW = w * (1 - t);
      ctx.fillStyle = seg.bgPrimary;
      ctx.fillRect(0, 0, coverW, h);
      ctx.fillStyle = seg.accentColor;
      ctx.fillRect(coverW - 4, 0, 4, h);
      break;
    }
    case 'glitch': {
      const intensity = 1 - t;
      for (let i = 0; i < 7; i++) {
        const sy = (i * 107 + Math.floor(p * 30) * 43) % h;
        const sh = 14 + (i % 3) * 16;
        ctx.fillStyle =
          i % 2 === 0
            ? `rgba(239, 68, 68, ${0.35 * intensity})`
            : `rgba(56, 189, 248, ${0.35 * intensity})`;
        ctx.fillRect(0, sy, w, sh);
      }
      break;
    }
    case 'iris': {
      const maxR = Math.hypot(w / 2, h / 2);
      const r = maxR * t;
      ctx.fillStyle = '#05070B';
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2, true);
      ctx.fill();
      break;
    }
    case 'flip-3d':
    case 'split-h':
    case 'curtain': {
      const halfW = (w / 2) * (1 - t);
      ctx.fillStyle = '#060910';
      ctx.fillRect(0, 0, halfW, h);
      ctx.fillRect(w - halfW, 0, halfW, h);
      ctx.fillStyle = seg.accentColor;
      ctx.fillRect(halfW - 2, 0, 2, h);
      ctx.fillRect(w - halfW, 0, 2, h);
      break;
    }
    case 'zoom-blur':
    case 'radial':
    case 'news-wipe':
    case 'gold-sweep': {
      const flashAlpha = (1 - t) * 0.42;
      ctx.fillStyle = seg.accentColor;
      ctx.globalAlpha = flashAlpha;
      ctx.fillRect(0, 0, w, h);
      break;
    }
  }
  ctx.restore();
}

function drawCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string,
  lineWidth = 1.5
): void {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function drawChapterTag(
  ctx: CanvasRenderingContext2D,
  w: number,
  seg: MontageSegment,
  t: number
): void {
  const scene = SCENES.find((s) => s.id === seg.sceneId) ?? SCENES[0];
  const aw = animWindow(t, scene.start, scene.end, 0.36, 0.24);
  ctx.save();
  ctx.direction = 'rtl';
  ctx.globalAlpha = aw.alpha;
  const padX = 28;
  const topY = 24 - (1 - aw.inP) * 8;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  roundRect(ctx, w - 360 - padX, topY, 360, 38, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = seg.accentColor;
  ctx.fillRect(w - padX - 4, topY + 7, 4, 24);

  ctx.font = '700 14px "Cairo", sans-serif';
  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(scene.title, w - padX - 16, topY + 19);

  ctx.direction = 'ltr';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(203, 213, 225, 0.78)';
  ctx.textAlign = 'left';
  ctx.fillText(formatTimecode(Math.max(0, t - START_OFFSET)), padX, 24 + 19);
  ctx.restore();
}

function drawWordByWordRTL(
  ctx: CanvasRenderingContext2D,
  text: string,
  anchorX: number,
  y: number,
  maxWidth: number,
  weight: string | number,
  maxPx: number,
  minPx: number,
  t: number,
  startTime: number,
  endTime: number,
  align: 'center' | 'right' = 'center',
  baseColor = '#F8FAFC',
  activeColor = '#FBBF24',
  family = '"Cairo", sans-serif'
): void {
  const words = splitRevealTokens(text);
  if (words.length === 0 || t < startTime) return;

  const size = fitFontSize(ctx, text, maxWidth, weight, maxPx, minPx, family);
  ctx.save();
  ctx.direction = 'rtl';
  ctx.font = `${weight} ${size}px ${family}`;

  const dur = Math.max(0.15, endTime - startTime);
  const progress = clamp((t - startTime) / dur) * words.length;
  const fullCount = Math.min(words.length, Math.floor(progress));
  const frac = progress - fullCount;

  const fullWidth = ctx.measureText(text).width;
  const lineRightX = align === 'center' ? anchorX + fullWidth / 2 : anchorX;

  ctx.textAlign = 'right';

  if (fullCount > 0) {
    const settledStr = words.slice(0, fullCount).join(' ');
    ctx.fillStyle = baseColor;
    ctx.fillText(settledStr, lineRightX, y);
  }

  if (fullCount < words.length) {
    const prefixWithSpace = fullCount > 0 ? words.slice(0, fullCount).join(' ') + ' ' : '';
    const prefixW = prefixWithSpace ? ctx.measureText(prefixWithSpace).width : 0;
    const wordAlpha = easeOutCubic(clamp(0.2 + frac / 0.48));
    const popY = (1 - wordAlpha) * 5;
    ctx.save();
    ctx.globalAlpha *= wordAlpha;
    ctx.fillStyle = activeColor;
    ctx.fillText(words[fullCount], lineRightX - prefixW, y + popY);
    ctx.restore();
  }

  ctx.restore();
}

function drawCaptions(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  accent: string
): void {
  const phrase =
    TIMED_CAPTION_PHRASES.find((p) => t >= p.start && t < p.end) ??
    (t >= 394.18 ? TIMED_CAPTION_PHRASES[TIMED_CAPTION_PHRASES.length - 1] : null);
  if (!phrase) return;

  const isOutro = phrase.end >= 392.0;
  const fadeOut = isOutro
    ? clamp(1 - (t - 391.7) / 0.7)
    : clamp(1 - (t - (phrase.end - 0.1)) / 0.1);
  const fadeIn = easeOutCubic(clamp((t - phrase.start) / 0.12));
  const alpha = isOutro
    ? fadeIn * fadeOut
    : fadeIn * (t >= phrase.end - 0.1 ? fadeOut : 1);
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.direction = 'rtl';
  ctx.font = '800 23px "Cairo", sans-serif';
  const maxTextW = w * 0.78;
  const lines = wrapArabicText(ctx, phrase.text, maxTextW);
  const lineH = 34;
  const boxH = lines.length * lineH + 20;
  const longest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const boxW = Math.min(w * 0.86, longest + 54);
  const boxX = (w - boxW) / 2;
  const boxY = h - boxH - 20;

  drawCard(ctx, boxX, boxY, boxW, boxH, 10, 'rgba(6, 9, 15, 0.88)', `${accent}66`, 1.3);

  const allWords = splitRevealTokens(phrase.text);
  const totalWords = Math.max(1, allWords.length);
  const revealEnd = isOutro ? 391.7 : Math.max(phrase.start + 0.18, phrase.end - 0.12);
  const dur = Math.max(0.18, revealEnd - phrase.start);
  const progress = clamp((t - phrase.start) / dur) * totalWords;
  const fullGlobal = Math.min(totalWords, Math.floor(progress));
  const frac = progress - fullGlobal;

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';

  let gOffset = 0;
  lines.forEach((line, idx) => {
    const lineWords = splitRevealTokens(line);
    const lineY = boxY + 10 + lineH * (idx + 0.5);
    const fullLineW = ctx.measureText(line).width;
    const lineRightX = w / 2 + fullLineW / 2;

    if (gOffset + lineWords.length <= fullGlobal) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(line, lineRightX, lineY);
    } else if (gOffset <= fullGlobal) {
      const localFull = fullGlobal - gOffset;
      if (localFull > 0) {
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(lineWords.slice(0, localFull).join(' '), lineRightX, lineY);
      }
      if (localFull < lineWords.length) {
        const prefixWithSpace = localFull > 0 ? lineWords.slice(0, localFull).join(' ') + ' ' : '';
        const prefixW = prefixWithSpace ? ctx.measureText(prefixWithSpace).width : 0;
        const wordAlpha = easeOutCubic(clamp(0.22 + frac / 0.45));
        const popY = (1 - wordAlpha) * 4.5;
        ctx.save();
        ctx.globalAlpha = alpha * wordAlpha;
        ctx.fillStyle = accent;
        ctx.fillText(lineWords[localFull], lineRightX - prefixW, lineY + popY);
        ctx.restore();
      }
    }
    gOffset += lineWords.length;
  });

  ctx.restore();
}

function drawSegmentVisuals(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  localT: number,
  seg: MontageSegment
): void {
  const cx = w / 2;
  const cy = h / 2 - 26;

  switch (seg.id) {
    case 'seg-01': {
      // 5.5 - 10.0: "تخيل معي..." (5.5 - 7.3) -> 365-Day Ring (7.3 - 10.0)
      const s1 = animWindow(t, 5.5, 7.35, 0.45, 0.28);
      if (s1.visible) {
        ctx.save();
        ctx.globalAlpha = s1.alpha;
        ctx.translate(cx, cy + s1.slideY);
        ctx.scale(s1.scale, s1.scale);
        ctx.textAlign = 'center';
        ctx.font = '900 58px "Cairo", sans-serif';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText('تخيل معي...', 0, -6);

        const lineP = easeOutCubic(clamp((localT - 0.32) / 0.65));
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(-140 * lineP, 44, 280 * lineP, 5);
        ctx.restore();
      }

      const s2 = animWindow(t, 7.35, 10.0, 0.42, 0.28);
      if (s2.visible) {
        const countP = easeOutCubic(clamp((t - 7.4) / 2.0));
        const days = Math.max(1, Math.round(365 * countP));
        const labelSt = staggerIn(t, 7.8, 0.45);

        const ringCenterY = cy - 28;
        const ringR = 112;

        ctx.save();
        ctx.globalAlpha = s2.alpha;
        ctx.translate(cx, ringCenterY + s2.slideY);
        ctx.scale(s2.scale, s2.scale);

        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.lineWidth = 12;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, 0, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * countP);
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 12;
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'ltr';
        ctx.font = '800 58px "JetBrains Mono", monospace';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(`${days}`, 0, -14);

        ctx.direction = 'rtl';
        ctx.font = '800 26px "Cairo", sans-serif';
        ctx.fillStyle = '#FBBF24';
        ctx.fillText('يوم', 0, 34);
        ctx.restore();

        if (labelSt.active) {
          ctx.save();
          ctx.globalAlpha = s2.alpha * labelSt.alpha;
          ctx.textAlign = 'center';
          ctx.font = '800 30px "Cairo", sans-serif';
          ctx.fillStyle = '#F1F5F9';
          ctx.fillText(
            'سنة كاملة من حياتك في تطوير لعبة',
            cx,
            ringCenterY + ringR + 48 + labelSt.slideY + s2.slideY
          );
          ctx.restore();
        }
      }
      break;
    }

    case 'seg-02': {
      // 10.0 - 22.2: Live 2D Platformer Game Engine (10.0 - 18.9) -> Publish Build (18.95 - 22.2)
      const eng = animWindow(t, 10.0, 18.9, 0.45, 0.3);
      if (eng.visible) {
        const edW = 840;
        const edH = 385;
        const edX = cx - edW / 2;
        const edY = cy - edH / 2 + 6;

        ctx.save();
        ctx.globalAlpha = eng.alpha;
        ctx.translate(cx, cy + 6 + eng.slideY);
        ctx.scale(eng.scale, eng.scale);
        ctx.translate(-cx, -(cy + 6));

        drawCard(ctx, edX, edY, edW, edH, 14, 'rgba(11, 18, 32, 0.96)', '#38BDF8', 2);

        // Top Window Bar
        ctx.fillStyle = '#142033';
        roundRect(ctx, edX, edY, edW, 42, 14);
        ctx.fill();
        ctx.fillRect(edX, edY + 22, edW, 20);
        ctx.textAlign = 'right';
        ctx.font = '700 15px "Cairo", sans-serif';
        ctx.fillStyle = '#7DD3FC';
        ctx.fillText('محرك تطوير الألعاب · مشروع لعبتك الأولى', edX + edW - 20, edY + 26);

        // Right Pane: Code & Debug Panel
        const codeX = edX + edW - 315;
        const codeY = edY + 56;
        const codeW = 295;
        const codeH = 260;
        drawCard(ctx, codeX, codeY, codeW, codeH, 10, '#070C16', '#1E293B', 1.2);

        const isBugActive = t >= 14.45 && t < 15.2;
        const isFixed = t >= 15.2;

        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.font = '600 14px "JetBrains Mono", monospace';
        const codeLines = [
          { text: 'func _physics(delta):', at: 11.1, col: '#7DD3FC' },
          { text: '  player.velocity.y += 9.8', at: 11.5, col: '#CBD5E1' },
          { text: '  if input.jump():', at: 11.9, col: '#FBBF24' },
          { text: '    player.jump(420)', at: 12.3, col: '#A78BFA' },
          { text: isFixed ? '  collider.sync_bounds()' : '  collider.check_box()', at: 13.5, col: isBugActive ? '#F87171' : '#34D399' },
        ];
        codeLines.forEach((ln, idx) => {
          const st = staggerIn(t, ln.at, 0.28);
          if (!st.active) return;
          const lineY = codeY + 34 + idx * 32 + st.slideY * 0.45;
          ctx.save();
          ctx.globalAlpha = eng.alpha * st.alpha;
          if (idx === 4 && isBugActive) {
            ctx.fillStyle = 'rgba(239, 68, 68, 0.2)';
            roundRect(ctx, codeX + 8, lineY - 17, codeW - 16, 24, 5);
            ctx.fill();
          } else if (idx === 4 && isFixed && t < 16.2) {
            ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
            roundRect(ctx, codeX + 8, lineY - 17, codeW - 16, 24, 5);
            ctx.fill();
          }
          ctx.fillStyle = ln.col;
          drawFittedText(
            ctx,
            ln.text,
            codeX + 14,
            lineY,
            codeW - 28,
            600,
            14,
            11,
            '"JetBrains Mono", monospace'
          );
          ctx.restore();
        });

        // Bug fix status line (14.45 -> 15.2 fix)
        const bugSt = staggerIn(t, 14.45, 0.28);
        if (bugSt.active) {
          const by = codeY + 202 + bugSt.slideY * 0.4;
          ctx.save();
          ctx.globalAlpha = eng.alpha * bugSt.alpha;
          drawCard(
            ctx,
            codeX + 12,
            by,
            codeW - 24,
            42,
            8,
            isFixed ? 'rgba(16, 185, 129, 0.18)' : 'rgba(239, 68, 68, 0.22)',
            isFixed ? '#10B981' : '#EF4444',
            1.5
          );
          ctx.beginPath();
          ctx.arc(codeX + codeW - 28, by + 21, 5, 0, Math.PI * 2);
          ctx.fillStyle = isFixed ? '#34D399' : '#F87171';
          ctx.fill();

          ctx.direction = 'rtl';
          ctx.textAlign = 'center';
          ctx.fillStyle = isFixed ? '#6EE7B7' : '#FCA5A5';
          drawFittedText(
            ctx,
            isFixed ? 'تم إصلاح التصادم بنجاح ✓' : 'خطأ في صندوق التصادم!',
            codeX + codeW / 2 - 6,
            by + 26,
            codeW - 64,
            700,
            14,
            11
          );
          ctx.restore();
        }

        // Left Pane: Live 2D Platformer Viewport
        const gameX = edX + 20;
        const gameY = edY + 56;
        const gameW = 485;
        const gameH = 260;
        const bugShakeX = isBugActive ? Math.sin(t * 58) * 2.5 : 0;
        const bugShakeY = isBugActive ? Math.cos(t * 46) * 1.5 : 0;

        ctx.save();
        ctx.translate(bugShakeX, bugShakeY);
        drawCard(ctx, gameX, gameY, gameW, gameH, 10, '#091426', isBugActive ? '#EF4444' : '#1E3A5F', 1.5);

        ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
        for (let s = 0; s < 12; s++) {
          ctx.fillRect(gameX + 24 + s * 39, gameY + 20 + ((s * 29) % 70), 2, 2);
        }

        // Platforms enter at 11.9s ("تصمم")
        const lvlSt = staggerIn(t, 11.9, 0.4);
        const groundY = gameY + gameH - 36; // gameY + 224
        const p1Cx = gameX + 190;
        const p1Cy = gameY + 150; // top = gameY + 140
        const p2Cx = gameX + 365;
        const p2Cy = gameY + 115; // top = gameY + 105

        if (lvlSt.active) {
          drawCard(ctx, gameX + 12, groundY, (gameW - 24) * clamp(lvlSt.scale), 24, 6, '#14B8A6');

          const p1 = staggerIn(t, 12.15, 0.35);
          if (p1.active) {
            ctx.save();
            ctx.translate(p1Cx, p1Cy);
            ctx.scale(p1.scale, p1.scale);
            drawCard(ctx, -65, -10, 130, 20, 6, '#38BDF8', '#7DD3FC', 1);
            ctx.restore();
          }
          const p2 = staggerIn(t, 12.4, 0.35);
          if (p2.active) {
            ctx.save();
            ctx.translate(p2Cx, p2Cy);
            ctx.scale(p2.scale, p2.scale);
            drawCard(ctx, -65, -10, 130, 20, 6, '#818CF8', '#C7D2FE', 1);
            ctx.restore();
          }

          // Gold Coin centered cleanly above Platform 1
          if (t < 14.1) {
            const coinScaleX = Math.cos(t * 6);
            ctx.save();
            ctx.translate(p1Cx, gameY + 114);
            ctx.scale(Math.max(0.25, Math.abs(coinScaleX)) * clamp(lvlSt.scale), clamp(lvlSt.scale));
            ctx.beginPath();
            ctx.arc(0, 0, 12, 0, Math.PI * 2);
            ctx.fillStyle = '#FBBF24';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#FEF3C7';
            ctx.stroke();
            ctx.restore();
          } else if (t < 15.0) {
            const burstP = (t - 14.1) / 0.9;
            ctx.save();
            ctx.globalAlpha = eng.alpha * (1 - burstP);
            ctx.textAlign = 'center';
            ctx.font = '800 18px "JetBrains Mono", monospace';
            ctx.fillStyle = '#FBBF24';
            ctx.fillText('+100', p1Cx, gameY + 102 - burstP * 26);
            ctx.restore();
          }

          // Goal Flag seated cleanly on Platform 2 top (gameY + 105)
          const wave = Math.sin(t * 7) * 2.5;
          ctx.fillStyle = '#E2E8F0';
          ctx.fillRect(gameX + 398, gameY + 61, 3, 44);
          ctx.fillStyle = '#F43F5E';
          ctx.beginPath();
          ctx.moveTo(gameX + 401, gameY + 61);
          ctx.lineTo(gameX + 425, gameY + 71 + wave);
          ctx.lineTo(gameX + 401, gameY + 81);
          ctx.closePath();
          ctx.fill();
        }

        // Misaligned Collider Bug Overlay around Platform 2 (14.45 -> 15.2) then Snapping Green Fix (15.2 -> 16.05)
        if (t >= 14.45 && t < 16.05) {
          const snapP = t >= 15.2 ? easeOutCubic(clamp((t - 15.2) / 0.35)) : 0;
          const colX = (gameX + 278) + snapP * 22;
          const colY = (gameY + 58) + snapP * 47;
          const colW = 158 - snapP * 28;
          const colH = 68 - snapP * 48;
          const colColor = t >= 15.2 ? '#34D399' : '#EF4444';
          const boxAlpha = t >= 15.65 ? clamp(1 - (t - 15.65) / 0.4) : 1;

          ctx.save();
          ctx.globalAlpha = eng.alpha * boxAlpha;
          ctx.fillStyle = t >= 15.2 ? 'rgba(52, 211, 153, 0.14)' : 'rgba(239, 68, 68, 0.16)';
          ctx.fillRect(colX, colY, colW, colH);
          ctx.strokeStyle = colColor;
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.strokeRect(colX, colY, colW, colH);
          ctx.setLineDash([]);

          // Corner handles
          const corners = [
            [colX, colY],
            [colX + colW, colY],
            [colX, colY + colH],
            [colX + colW, colY + colH],
          ];
          ctx.fillStyle = colColor;
          corners.forEach(([cxp, cyp]) => {
            ctx.fillRect(cxp - 3, cyp - 3, 6, 6);
          });

          // Diagnostic badge on collider
          ctx.direction = 'ltr';
          ctx.textAlign = 'center';
          ctx.font = '800 11px "JetBrains Mono", monospace';
          const tagText = t >= 15.2 ? 'COLLIDER OK ✓' : 'ERR_COLLIDER_BOUNDS';
          drawCard(ctx, colX + colW / 2 - 76, colY - 24, 152, 20, 5, t >= 15.2 ? '#064E3B' : '#450A0A', colColor, 1.2);
          ctx.fillStyle = t >= 15.2 ? '#6EE7B7' : '#FCA5A5';
          ctx.fillText(tagText, colX + colW / 2, colY - 10);
          ctx.restore();
        }

        // Playable Hero ("تجرب" at 12.9s) — flush on every platform surface (never dips below!)
        const heroSt = staggerIn(t, 12.6, 0.35);
        if (heroSt.active) {
          const groundHy = groundY - 15; // gameY + 209
          const p1Hy = p1Cy - 10 - 15;   // gameY + 125
          const p2Hy = p2Cy - 10 - 15;   // gameY + 90

          let hx = gameX + 52;
          let hy = groundHy;
          let sx = 1;
          let sy = 1;

          if (t >= 12.9 && t < 14.1) {
            // Jump 1: clean parabolic arc from Ground (gameX+52, gameY+209) -> Platform 1 (gameX+190, gameY+125)
            const jp = (t - 12.9) / 1.2;
            hx = gameX + 52 + jp * 138;
            const baseHy = groundHy + jp * (p1Hy - groundHy);
            hy = baseHy - Math.sin(jp * Math.PI) * 74;
            if (jp < 0.14) {
              sx = 0.88;
              sy = 1.14;
            } else if (jp > 0.88) {
              sx = 1.14;
              sy = 0.88;
            }
          } else if (t >= 14.1 && t < 14.32) {
            // Brief landing settle on Platform 1 + coin grab
            hx = p1Cx;
            hy = p1Hy;
            const settle = (t - 14.1) / 0.22;
            const squish = Math.sin(settle * Math.PI) * 0.12;
            sx = 1 + squish;
            sy = 1 - squish;
          } else if (t >= 14.32 && t < 14.55) {
            // Jump 2 starts toward Platform 2, hits misaligned collider wall at x = gameX + 263
            const pHit = (t - 14.32) / 0.23;
            hx = p1Cx + easeOutCubic(pHit) * 73; // stops at gameX + 263 (left of colX 278)
            hy = p1Hy - Math.sin(pHit * Math.PI * 0.5) * 42; // rises cleanly to gameY + 83
          } else if (t >= 14.55 && t < 15.2) {
            // Blocked & bouncing lightly against the bugged collider wall (stays well above platforms)
            const bounce = Math.abs(Math.sin((t - 14.55) * 14)) * 7;
            hx = gameX + 263 - bounce;
            hy = gameY + 86 + Math.sin((t - 14.55) * 10) * 4;
            sx = 0.92;
            sy = 1.08;
          } else if (t >= 15.2 && t < 15.72) {
            // Fix applied! Hero smoothly arcs onto Platform 2 right beside the flag
            const jp2 = easeOutCubic((t - 15.2) / 0.52);
            hx = (gameX + 263) + jp2 * 92; // lands at gameX + 355
            const baseHy2 = (gameY + 86) + jp2 * (p2Hy - (gameY + 86));
            hy = baseHy2 - Math.sin(jp2 * Math.PI) * 32;
            if (jp2 > 0.86) {
              sx = 1.12;
              sy = 0.88;
            }
          } else if (t >= 15.72) {
            // Victory idle on Platform 2
            hx = gameX + 355;
            hy = p2Hy - Math.abs(Math.sin((t - 15.72) * 3.8)) * 4;
          }

          ctx.save();
          ctx.translate(hx, hy);
          ctx.scale(heroSt.scale * sx, heroSt.scale * sy);
          drawCard(ctx, -15, -15, 30, 30, 8, '#F59E0B', isBugActive ? '#FCA5A5' : '#FEF3C7', 2);
          drawCard(ctx, -4, -8, 15, 9, 4, '#0F172A');
          ctx.fillStyle = isBugActive ? '#EF4444' : '#38BDF8';
          ctx.fillRect(1, -6, 8, 5);
          ctx.restore();

          if (isBugActive) {
            // Collision impact sparks at contact boundary
            for (let sp = 0; sp < 4; sp++) {
              const ang = (sp / 4) * Math.PI * 1.4 - Math.PI * 0.7;
              const dist = 12 + ((t * 45 + sp * 7) % 16);
              ctx.fillStyle = sp % 2 === 0 ? '#EF4444' : '#FBBF24';
              ctx.fillRect(hx + 14 + Math.cos(ang) * dist * 0.6, hy + Math.sin(ang) * dist, 4, 4);
            }
            ctx.save();
            ctx.direction = 'ltr';
            drawCard(ctx, hx - 32, hy - 44, 64, 21, 5, '#7F1D1D', '#EF4444', 1.4);
            ctx.fillStyle = '#FECACA';
            ctx.font = '800 12px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillText('BUG!', hx, hy - 30);
            ctx.restore();
          } else if (t >= 15.2 && t < 16.05) {
            const beamAlpha = clamp(1 - (t - 15.65) / 0.4);
            ctx.save();
            ctx.globalAlpha = eng.alpha * beamAlpha;
            ctx.strokeStyle = '#34D399';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(gameX + gameW - 14, gameY + 26);
            ctx.lineTo(p2Cx, p2Cy - 10);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(p2Cx, p2Cy - 10, 6, 0, Math.PI * 2);
            ctx.fillStyle = '#34D399';
            ctx.fill();
            ctx.restore();
          }
        }
        ctx.restore(); // end bugShake translate

        // Bottom Late-Night Sacrifice Bar ("ضحيت بوقتك وراحتك" at 16.0s)
        const barSt = staggerIn(t, 16.0, 0.4);
        if (barSt.active) {
          ctx.save();
          ctx.globalAlpha = eng.alpha * barSt.alpha;
          ctx.direction = 'rtl';
          ctx.textAlign = 'center';
          ctx.font = '700 18px "Cairo", sans-serif';
          ctx.fillStyle = '#FBBF24';
          ctx.fillText('تضحية بالوقت والراحة · 03:15 AM · تطوير مستمر', cx, edY + edH - 22 + barSt.slideY * 0.4);
          ctx.restore();
        }
        ctx.restore();
      }

      // 18.95 - 22.2: "قررت أخيرًا تعرض لعبتك للعالم"
      const pub = animWindow(t, 18.95, 22.2, 0.42, 0.3);
      if (pub.visible) {
        ctx.save();
        ctx.globalAlpha = pub.alpha;
        ctx.translate(cx, cy + pub.slideY);
        ctx.scale(pub.scale, pub.scale);
        drawCard(ctx, -260, -90, 520, 180, 16, '#0F172AF5', '#38BDF8', 2.2);
        ctx.textAlign = 'center';
        ctx.font = '800 34px "Cairo", sans-serif';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText('عرض لعبتك للعالم', 0, -22);
        drawCard(ctx, -135, 16, 270, 48, 10, '#0284C7');
        ctx.font = '700 18px "JetBrains Mono", monospace';
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText('PUBLISH BUILD 1.0', 0, 46);
        ctx.restore();
      }
      break;
    }

    case 'seg-03': {
      // 22.2 - 37.5: Racing 04:39 Clock + AI Rival Game Spawn (22.2 - 30.45) -> Word-Synced Year vs Hours Showdown (30.55 - 37.5)
      const alarm = animWindow(t, 22.2, 30.45, 0.4, 0.3);
      if (alarm.visible) {
        const snapImpact = t >= 24.3 && t < 24.75 ? Math.sin(t * 58) * 5 : 0;
        const splitOut = easeInOutCubic(clamp((t - 25.65) / 0.55));
        const clockShiftX = splitOut * 195;

        // Racing stopwatch from 00:00:00 -> 04:39:00 cleanly locked at 24.3s!
        const raceP = easeOutCubic(clamp((t - 22.25) / 2.05));
        const totalSec = Math.round(raceP * (4 * 3600 + 39 * 60));
        const hh = String(Math.floor(totalSec / 3600)).padStart(2, '0');
        const mm = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
        const ss = String(totalSec % 60).padStart(2, '0');
        const clockStr = t >= 24.3 ? '04:39:00' : `${hh}:${mm}:${ss}`;

        ctx.save();
        ctx.globalAlpha = alarm.alpha;
        ctx.translate(cx + snapImpact, cy + alarm.slideY);
        ctx.scale(alarm.scale, alarm.scale);

        // Top Word-Synced Narrative Banner
        drawCard(ctx, -370, -182, 740, 56, 12, 'rgba(30, 10, 16, 0.94)', '#EF4444', 1.6);
        if (t < 25.75) {
          drawWordByWordRTL(ctx, 'لكن بعد 4 ساعات و39 دقيقة بس...', 0, -146, 700, 800, 24, 16, t, 22.25, 25.45, 'center', '#FCA5A5', '#FFFFFF');
        } else {
          drawWordByWordRTL(ctx, 'شخص آخر ينشر لعبة تشبه فكرتك!', 0, -146, 700, 800, 24, 16, t, 25.75, 28.6, 'center', '#F8FAFC', '#EF4444');
        }

        // Right/Center Stopwatch Card
        ctx.save();
        ctx.translate(clockShiftX, 8);
        drawCard(ctx, -200 - (1 - splitOut) * 60, -108, 400 + (1 - splitOut) * 120, 228, 16, 'rgba(30, 10, 16, 0.95)', '#EF4444', 2.4);

        // Animated radial ring around stopwatch icon
        const ringR = 26;
        ctx.beginPath();
        ctx.arc(0, -68, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.25)';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -68, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * raceP);
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.stroke();

        // Stopwatch needle
        const needleA = -Math.PI / 2 + raceP * Math.PI * 6;
        ctx.strokeStyle = '#FCA5A5';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(0, -68);
        ctx.lineTo(Math.cos(needleA) * 16, -68 + Math.sin(needleA) * 16);
        ctx.stroke();

        ctx.direction = 'ltr';
        ctx.textAlign = 'center';
        ctx.font = `900 ${Math.round(64 - splitOut * 14)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = t >= 24.3 ? '#EF4444' : '#FCA5A5';
        ctx.fillText(clockStr, 0, 12);

        const shockSt = staggerIn(t, 24.3, 0.3);
        if (shockSt.active) {
          ctx.save();
          ctx.globalAlpha = alarm.alpha * shockSt.alpha;
          ctx.translate(0, 69 + shockSt.slideY * 0.35);
          ctx.scale(shockSt.scale, shockSt.scale);
          drawCard(ctx, -140, -21, 280, 42, 8, 'rgba(239, 68, 68, 0.16)', '#EF444488', 1.2);
          drawWordByWordRTL(ctx, 'وقت قياسي صادم!', 0, 6, 250, 700, 18, 13, t, 24.3, 25.65, 'center', '#FECACA', '#FFFFFF');
          ctx.restore();
        }
        ctx.restore();

        // Left Rival AI Clone Card (enters cleanly at 25.8s!)
        const aiSt = staggerIn(t, 25.8, 0.38);
        if (aiSt.active) {
          // Animated glowing laser beam from Stopwatch -> Rival Game
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([6, 5]);
          ctx.beginPath();
          ctx.moveTo(-4, 8);
          ctx.lineTo(-44, 8);
          ctx.stroke();
          ctx.setLineDash([]);
          drawSmoothPathOrb(ctx, -4, 8, -44, 8, (t - 25.8) * 1.5, 4.5, '#EF4444', alarm.alpha);

          ctx.save();
          ctx.globalAlpha = alarm.alpha * aiSt.alpha;
          ctx.translate(-225, 8 + aiSt.slideY * 0.45);
          ctx.scale(aiSt.scale, aiSt.scale);
          drawCard(ctx, -180, -108, 360, 228, 16, 'rgba(18, 12, 32, 0.96)', '#A78BFA', 2.2);

          // Mini cloned 2D platformer preview mirroring seg-02!
          drawCard(ctx, -156, -88, 312, 112, 10, '#090F1E', '#334155', 1.2);
          ctx.fillStyle = '#475569';
          drawCard(ctx, -142, 4, 284, 12, 4, '#6366F1');
          drawCard(ctx, -60, -34, 86, 12, 4, '#A78BFA');
          // Cloned hero hopping automatically
          const cloneHop = Math.abs(Math.sin((t - 25.8) * 4.5)) * 22;
          drawCard(ctx, -30, -56 - cloneHop, 22, 22, 5, '#EF4444', '#FCA5A5', 1.5);
          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          ctx.font = '700 11px "JetBrains Mono", monospace';
          ctx.fillStyle = '#A78BFA';
          ctx.fillText('CLONE_v1.0.exe', -144, -66);

          drawWordByWordRTL(ctx, 'نسخة تشبه لعبتك تمامًا', 0, 56, 320, 800, 19, 14, t, 25.85, 28.05, 'center', '#F8FAFC', '#A78BFA');
          const aiBadgeSt = staggerIn(t, 28.1, 0.3);
          if (aiBadgeSt.active) {
            ctx.save();
            ctx.globalAlpha = alarm.alpha * aiSt.alpha * aiBadgeSt.alpha;
            ctx.translate(0, 91 + aiBadgeSt.slideY * 0.3);
            ctx.scale(aiBadgeSt.scale, aiBadgeSt.scale);
            drawCard(ctx, -150, -17, 300, 34, 8, 'rgba(167, 139, 250, 0.16)', '#A78BFA', 1.2);
            drawWordByWordRTL(ctx, 'صُنع بالذكاء الاصطناعي!', 0, 5, 280, 700, 15, 12, t, 28.15, 30.15, 'center', '#DDD6FE', '#FFFFFF');
            ctx.restore();
          }
          ctx.restore();
        }
        ctx.restore();
      }

      // 30.55 - 37.5: "يا إخوان 4 ساعات و39 دقيقة! أنت قضيت سنة... وشخص ثاني طلع بنسخة مشابهة خلال ساعات!"
      const split = animWindow(t, 30.55, 37.5, 0.4, 0.32);
      if (split.visible) {
        const boxW = 356;
        const boxH = 248;

        ctx.save();
        ctx.globalAlpha = split.alpha;
        ctx.translate(0, split.slideY);

        const dockBanner = easeInOutCubic(clamp((t - 31.7) / 0.35));
        const bannerY = cy - 42 - dockBanner * 118;

        // Top Exclamation Strip (centered until Right Card enters at 31.8s!)
        drawCard(ctx, cx - 320, bannerY - 26, 640, 52, 12, 'rgba(38, 11, 18, 0.96)', '#EF4444', 1.8);
        drawWordByWordRTL(ctx, 'يا إخوان 4 ساعات و39 دقيقة!', cx, bannerY + 8, 600, 900, 26, 17, t, 30.55, 32.15, 'center', '#FFFFFF', '#FBBF24');

        // Right Card: You as Developer (1 Full Year — enters cleanly at 31.8s with its spoken text!)
        const rightSt = staggerIn(t, 31.8, 0.36);
        if (rightSt.active) {
          const rightBar = easeOutCubic(clamp((t - 31.85) / 1.7));
          const monthsDone = Math.max(1, Math.min(12, Math.round(rightBar * 12)));
          ctx.save();
          ctx.globalAlpha = split.alpha * rightSt.alpha;
          ctx.translate(cx + 210, cy + 20 + rightSt.slideY * 0.45);
          ctx.scale(rightSt.scale * (1 - split.outP * 0.12), rightSt.scale * (1 - split.outP * 0.12));
          drawCard(ctx, -boxW / 2, -boxH / 2, boxW, boxH, 16, 'rgba(12, 22, 38, 0.95)', '#38BDF8', 2);
          drawWordByWordRTL(ctx, 'أنت قضيت في تطوير لعبتك', 0, -76, boxW - 40, 700, 19, 14, t, 31.85, 33.4, 'center', '#7DD3FC', '#FFFFFF');
          drawWordByWordRTL(ctx, 'سنة كاملة!', 0, -18, boxW - 40, 900, 44, 28, t, 32.2, 33.55, 'center', '#F8FAFC', '#38BDF8');

          // 12-Month Effort Grid Blocks
          for (let m = 0; m < 12; m++) {
            const bx = boxW / 2 - 34 - m * 25.5;
            const active = m < monthsDone;
            drawCard(ctx, bx - 18, 30, 18, 22, 4, active ? '#38BDF8' : 'rgba(56, 189, 248, 0.16)');
          }

          ctx.direction = 'ltr';
          ctx.textAlign = 'center';
          ctx.font = '700 15px "JetBrains Mono", monospace';
          ctx.fillStyle = '#94A3B8';
          ctx.fillText(`MONTH ${monthsDone}/12 · 365 DAYS`, 0, 86);
          ctx.restore();
        }

        // Left Card: Rival AI Clone (Few Hours!)
        const leftSt = staggerIn(t, 33.8, 0.38);
        if (leftSt.active) {
          const leftBar = easeOutCubic(clamp((t - 34.0) / 0.85));
          const leftShake = t < 34.35 ? Math.sin(t * 52) * 5 : 0;

          // Center Time-Ratio Badge
          drawCard(ctx, cx - 34, cy - 8, 68, 56, 12, '#0F172A', '#FBBF24', 1.8);
          ctx.direction = 'ltr';
          ctx.textAlign = 'center';
          ctx.font = '900 15px "JetBrains Mono", monospace';
          ctx.fillStyle = '#FBBF24';
          ctx.fillText('VS', cx, cy + 16);
          ctx.font = '700 11px "JetBrains Mono", monospace';
          ctx.fillStyle = '#FCA5A5';
          ctx.fillText('1850x', cx, cy + 36);

          ctx.save();
          ctx.globalAlpha = split.alpha * leftSt.alpha;
          ctx.translate(cx - 210 + leftShake, cy + 20 + leftSt.slideY * 0.45);
          ctx.scale(leftSt.scale * (1 - split.outP * 0.12), leftSt.scale * (1 - split.outP * 0.12));
          drawCard(ctx, -boxW / 2, -boxH / 2, boxW, boxH, 16, 'rgba(38, 11, 18, 0.96)', '#EF4444', 2.2);
          drawWordByWordRTL(ctx, 'وشخص ثاني طلع بنسخة مشابهة', 0, -76, boxW - 36, 700, 18, 13, t, 33.85, 35.65, 'center', '#FCA5A5', '#FFFFFF');
          drawWordByWordRTL(ctx, 'خلال ساعات!', 0, -18, boxW - 36, 900, 42, 26, t, 35.65, 37.05, 'center', '#EF4444', '#FBBF24');

          drawCard(ctx, -boxW / 2 + 28, 30, boxW - 56, 22, 6, 'rgba(239, 68, 68, 0.2)');
          drawCard(ctx, boxW / 2 - 28 - 44 * leftBar, 30, Math.max(8, 44 * leftBar), 22, 5, '#EF4444');

          ctx.direction = 'ltr';
          ctx.textAlign = 'center';
          ctx.font = '700 15px "JetBrains Mono", monospace';
          ctx.fillStyle = '#FCA5A5';
          ctx.fillText('04H 39M · INSTANT CLONE', 0, 86);
          ctx.restore();
        }
        ctx.restore();
      }
      break;
    }

    case 'seg-04': {
      // 37.5 - 51.0: Dramatic Caution Stop (37.5 - 39.85) -> Interactive Reverse-Engineering Dissection & Studio Fear (39.95 - 51.0)
      const stopW = animWindow(t, 37.5, 39.85, 0.34, 0.25);
      if (stopW.visible) {
        const stripeShift = (t * 95) % 40;
        ctx.save();
        ctx.globalAlpha = stopW.alpha;
        ctx.translate(cx, cy + stopW.slideY);
        ctx.scale(stopW.scale, stopW.scale);

        drawCard(ctx, -340, -118, 680, 236, 18, 'rgba(8, 20, 30, 0.97)', '#06B6D4', 2.4);

        // Animated caution tape strips inside top & bottom of stop card
        ctx.save();
        roundRect(ctx, -338, -116, 676, 24, 16);
        ctx.clip();
        ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
        for (let sx = -380; sx < 380; sx += 40) {
          ctx.fillRect(sx + stripeShift, -116, 20, 24);
        }
        ctx.restore();

        drawVectorPause(ctx, 270, -28, 34, '#22D3EE');
        drawWordByWordRTL(ctx, 'لكن وقف...', 0, -26, 480, 900, 44, 28, t, 37.5, 38.35, 'center', '#22D3EE', '#FFFFFF');

        // Sub-line: "الموضوع مو بس تقليد أفكار"
        const subSt = staggerIn(t, 38.4, 0.28);
        if (subSt.active) {
          ctx.save();
          ctx.globalAlpha = stopW.alpha * subSt.alpha;
          drawCard(ctx, -260, 26, 520, 56, 10, 'rgba(239, 68, 68, 0.16)', '#F87171', 1.4);
          drawWordByWordRTL(ctx, 'الموضوع مو بس تقليد أفكار!', 0, 62, 480, 800, 24, 16, t, 38.4, 39.65, 'center', '#F8FAFC', '#FBBF24');
          ctx.restore();
        }
        ctx.restore();
      }

      const revW = animWindow(t, 39.95, 51.0, 0.4, 0.3);
      if (revW.visible) {
        const dockUp = easeInOutCubic(clamp((t - 44.65) / 0.45));
        const mainY = -12 - dockUp * 56;
        const scanSweep = (Math.sin((t - 39.95) * 3.4) + 1) / 2;

        ctx.save();
        ctx.globalAlpha = revW.alpha;
        ctx.translate(cx, cy + revW.slideY);
        ctx.scale(revW.scale, revW.scale);

        // Main Reverse-Engineering Dissection Card
        drawCard(ctx, -395, mainY - 122, 790, 224, 16, 'rgba(10, 24, 38, 0.96)', '#06B6D4', 2);

        // Left: Rotating Game Build Cube + X-Ray Laser Dissection
        drawCard(ctx, -370, mainY - 98, 220, 176, 12, '#050C16', '#164E63', 1.4);
        ctx.save();
        ctx.translate(-260, mainY - 12);
        const cubeRot = (t - 39.95) * 0.85;
        ctx.rotate(cubeRot);
        ctx.strokeStyle = '#22D3EE';
        ctx.lineWidth = 2.2;
        ctx.strokeRect(-32, -32, 64, 64);
        ctx.rotate(Math.PI / 4);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
        ctx.strokeRect(-22, -22, 44, 44);
        ctx.restore();
        // Sweeping cyan scanner bar
        const laserY = mainY - 84 + scanSweep * 144;
        ctx.fillStyle = 'rgba(34, 211, 238, 0.82)';
        ctx.fillRect(-362, laserY, 204, 2.5);
        ctx.direction = 'ltr';
        ctx.textAlign = 'center';
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.fillStyle = '#67E8F9';
        ctx.fillText('SCANNING BUILD.EXE', -260, mainY + 66);

        // Right: Word-Synced Title + Studio Alert Pulse
        drawWordByWordRTL(ctx, 'تقنية اسمها: الهندسة العكسية', 110, mainY - 52, 460, 900, 32, 20, t, 40.0, 42.3, 'center', '#F8FAFC', '#22D3EE');
        ctx.direction = 'ltr';
        ctx.textAlign = 'center';
        ctx.font = '700 17px "JetBrains Mono", monospace';
        ctx.fillStyle = '#22D3EE';
        ctx.fillText('REVERSE ENGINEERING', 110, mainY - 10);

        // Studio Concern Strip (appears at 42.5s "بدأت تثير قلق الاستوديوهات")
        const alertSt = staggerIn(t, 42.5, 0.36);
        if (alertSt.active) {
          const pulse = 0.5 + 0.5 * Math.sin((t - 42.5) * 8);
          ctx.save();
          ctx.globalAlpha = revW.alpha * alertSt.alpha;
          drawCard(ctx, -120, mainY + 18, 470, 56, 10, 'rgba(239, 68, 68, 0.14)', `rgba(248, 113, 113, ${0.55 + pulse * 0.4})`, 1.6);
          // Pulsing radar dot
          ctx.beginPath();
          ctx.arc(322, mainY + 46, 6 + pulse * 3, 0, Math.PI * 2);
          ctx.fillStyle = '#EF4444';
          ctx.fill();
          drawWordByWordRTL(ctx, 'بدأت تثير قلق الاستوديوهات!', 102, mainY + 52, 400, 800, 20, 14, t, 42.55, 44.55, 'center', '#FCA5A5', '#FFFFFF');
          ctx.restore();
        }

        // Bottom 3 Connected Cards (44.8 - 51.0): How it works -> Why fear -> Hiding Games!
        const badges = [
          { lbl: 'كيف تعمل التقنية؟', sub: 'HOW IT WORKS', at: 44.8, end: 46.4, col: '#38BDF8', x: 268 },
          { lbl: 'تهديد للاستوديوهات', sub: 'STUDIO RISK', at: 46.5, end: 48.1, col: '#FBBF24', x: 0 },
          { lbl: 'خوف العرض للجمهور!', sub: 'HIDDEN DEMOS', at: 48.25, end: 50.65, col: '#EF4444', x: -268 },
        ];
        badges.forEach((b, idx) => {
          const bst = staggerIn(t, b.at, 0.36);
          if (!bst.active) return;
          const by = 114 + bst.slideY * 0.4;

          if (idx > 0) {
            const prevX = badges[idx - 1].x;
            ctx.strokeStyle = `${b.col}55`;
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 4]);
            ctx.beginPath();
            ctx.moveTo(prevX - 118, by);
            ctx.lineTo(b.x + 118, by);
            ctx.stroke();
            ctx.setLineDash([]);
            drawSmoothPathOrb(ctx, prevX - 118, by, b.x + 118, by, (t - b.at) * 1.4, 4, b.col, revW.alpha);
          }

          ctx.save();
          ctx.globalAlpha = revW.alpha * bst.alpha;
          ctx.translate(b.x, by);
          ctx.scale(bst.scale, bst.scale);
          drawCard(ctx, -118, -44, 236, 88, 12, 'rgba(12, 26, 42, 0.96)', b.col, 1.8);

          if (idx === 2) {
            // Animated Lock snapping shut at 49.2s ("يخافون حتى من عرض ألعابهم")
            const locked = t >= 49.15;
            drawVectorLock(ctx, 84, -14, 18, locked ? '#EF4444' : '#94A3B8', !locked);
          } else if (idx === 1) {
            drawVectorShield(ctx, 84, -14, 22, '#FBBF24');
          } else {
            drawVectorCheck(ctx, 84, -14, 10, '#38BDF8');
          }

          drawWordByWordRTL(ctx, b.lbl, -12, -8, 178, 800, 17, 12, t, b.at, b.end, 'center', '#F8FAFC', b.col);
          ctx.direction = 'ltr';
          ctx.textAlign = 'center';
          ctx.font = '700 11px "JetBrains Mono", monospace';
          ctx.fillStyle = b.col;
          ctx.fillText(b.sub, 0, 26);
          ctx.restore();
        });

        ctx.restore();
      }
      break;
    }

    case 'seg-05': {
      // 51.0 - 76.5:
      // (1) Freya Holmér Spotlight + Clip Upload UI (51.0 - 59.35)
      // (2) Fast Tetris 90° Simulation finishing before 71.0 (59.4 - 70.95)
      // (3) Viral Views & Fan Demand Comments (71.0 - 76.45)

      // (1) Freya Holmér Appearance & Clip Upload Card (51.0 - 59.35)
      const intro = animWindow(t, 51.0, 59.35, 0.42, 0.28);
      if (intro.visible) {
        ctx.save();
        ctx.globalAlpha = intro.alpha;
        ctx.translate(cx, cy + intro.slideY);
        ctx.scale(intro.scale, intro.scale);

        // Top Header Card expands cleanly from compact 1-line to 2-line when Freya's name arrives at 53.35s, then docks up at 54.6s
        const dockUp = easeInOutCubic(clamp((t - 54.6) / 0.4));
        const nameReveal = easeInOutCubic(clamp((t - 53.35) / 0.35));
        const headerY = -50 - dockUp * 120;
        const headerH = 68 + nameReveal * 28;
        drawCard(ctx, -350, headerY - headerH / 2, 700, headerH, 16, 'rgba(9, 27, 30, 0.96)', '#14B8A6', 2);

        // Rotating Shader-Node Ring + FH Creator Avatar on Right
        ctx.save();
        ctx.translate(296, headerY);
        ctx.rotate((t - 51.0) * 0.7);
        ctx.strokeStyle = 'rgba(45, 212, 191, 0.45)';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, 26 + nameReveal * 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        ctx.beginPath();
        ctx.arc(296, headerY, 20 + nameReveal * 2, 0, Math.PI * 2);
        ctx.fillStyle = '#0D9488';
        ctx.fill();
        ctx.direction = 'ltr';
        ctx.textAlign = 'center';
        ctx.font = '900 15px "JetBrains Mono", monospace';
        ctx.fillStyle = '#F0FDFA';
        ctx.fillText('FH', 296, headerY + 5);

        const dSt = staggerIn(t, 52.55, 0.32);
        if (dSt.active) {
          ctx.save();
          ctx.globalAlpha = intro.alpha * dSt.alpha;
          drawCard(ctx, -330, headerY - 18, 138, 36, 8, 'rgba(20, 184, 166, 0.18)', '#2DD4BF', 1.3);
          ctx.direction = 'ltr';
          ctx.textAlign = 'center';
          ctx.font = '800 15px "JetBrains Mono", monospace';
          ctx.fillStyle = '#5EEAD4';
          ctx.fillText('MARCH 2026', -261, headerY + 5);
          ctx.restore();
        }

        drawWordByWordRTL(ctx, 'القصة الأولى · مطورة الألعاب', 256, headerY + 4 - nameReveal * 16, 410, 700, 18, 12, t, 51.05, 53.3, 'right', '#99F6E4', '#FFFFFF');
        if (t >= 53.35) {
          drawWordByWordRTL(ctx, 'فريا هولمير · Freya Holmér', 256, headerY + 22, 410, 900, 27, 17, t, 53.35, 55.6, 'right', '#F8FAFC', '#2DD4BF');
        }

        // Animated Clip Uploader Card (54.8 -> 59.35)
        const upSt = staggerIn(t, 54.8, 0.38);
        if (upSt.active) {
          const upProg = easeOutCubic(clamp((t - 54.8) / 3.0)); // reaches 100% cleanly at 57.8s!
          const upPct = Math.round(upProg * 100);
          const isPublished = t >= 57.8;

          ctx.save();
          ctx.globalAlpha = intro.alpha * upSt.alpha;
          ctx.translate(0, 46 + upSt.slideY * 0.5);
          ctx.scale(upSt.scale, upSt.scale);

          drawCard(ctx, -350, -112, 700, 240, 16, 'rgba(8, 22, 28, 0.96)', isPublished ? '#34D399' : '#2DD4BF', 2);

          // Author row
          ctx.beginPath();
          ctx.arc(308, -74, 18, 0, Math.PI * 2);
          ctx.fillStyle = '#0D9488';
          ctx.fill();
          ctx.textAlign = 'center';
          ctx.direction = 'ltr';
          ctx.font = '800 14px "JetBrains Mono", monospace';
          ctx.fillStyle = '#F0FDFA';
          ctx.fillText('FH', 308, -69);

          drawWordByWordRTL(ctx, 'تجربة جديدة أشتغل عليها — دوران 90°!', 278, -75, 410, 700, 17, 13, t, 55.2, 58.4, 'right', '#F8FAFC', '#5EEAD4');
          ctx.direction = 'ltr';
          ctx.font = '600 12px "JetBrains Mono", monospace';
          ctx.fillStyle = '#5EEAD4';
          ctx.textAlign = 'right';
          ctx.fillText('@FreyaHolmer · tetris_rot90_clip.mp4', 278, -54);

          // Mini 16:9 clip preview window on left side of post
          const pvX = -326;
          const pvY = -36;
          const pvW = 240;
          const pvH = 135;
          drawCard(ctx, pvX, pvY, pvW, pvH, 10, '#041014', '#14B8A688', 1.4);

          // Tiny animated Tetris preview inside uploaded clip
          ctx.save();
          ctx.translate(pvX + pvW / 2, pvY + pvH / 2 - 4);
          ctx.rotate(((t - 54.8) * 0.55) % (Math.PI * 2));
          ctx.strokeStyle = 'rgba(45, 212, 191, 0.35)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(-34, -34, 68, 68);
          ctx.fillStyle = '#F43F5E';
          ctx.fillRect(-16, -12, 32, 10);
          ctx.fillRect(-5, -22, 10, 10);
          ctx.fillStyle = '#38BDF8';
          ctx.fillRect(-26, 12, 26, 12);
          ctx.fillStyle = '#FBBF24';
          ctx.fillRect(6, 12, 20, 12);
          ctx.restore();

          // Duration chip inside mini video
          drawCard(ctx, pvX + 8, pvY + pvH - 26, 52, 18, 4, 'rgba(0,0,0,0.72)');
          ctx.direction = 'ltr';
          ctx.textAlign = 'center';
          ctx.font = '700 11px "JetBrains Mono", monospace';
          ctx.fillStyle = '#F8FAFC';
          ctx.fillText('00:18', pvX + 34, pvY + pvH - 13);

          // Right side: Upload telemetry + progress bar
          const barX = -62;
          const barY = -12;
          const barW = 386;

          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.fillStyle = isPublished ? '#6EE7B7' : '#E2E8F0';
          drawFittedText(
            ctx,
            isPublished ? 'تم رفع ونشر المقطع القصير بنجاح ✓' : 'جاري رفع المقطع القصير...',
            barX + barW,
            barY - 12,
            barW,
            800,
            19,
            14
          );

          // Progress track
          drawCard(ctx, barX, barY + 6, barW, 24, 8, '#0F172A', '#1E293B', 1);
          const fillW = Math.max(12, (barW - 6) * upProg);
          drawCard(ctx, barX + 3, barY + 9, fillW, 18, 6, isPublished ? '#10B981' : '#14B8A6');

          // Percentage + Published status badge
          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          ctx.font = '800 16px "JetBrains Mono", monospace';
          ctx.fillStyle = isPublished ? '#34D399' : '#5EEAD4';
          ctx.fillText(`${upPct}%`, barX, barY + 54);

          drawCard(
            ctx,
            barX + 146,
            barY + 38,
            240,
            34,
            8,
            isPublished ? 'rgba(16, 185, 129, 0.2)' : 'rgba(45, 212, 191, 0.14)',
            isPublished ? '#34D399' : '#2DD4BF',
            1.3
          );
          ctx.direction = 'rtl';
          ctx.textAlign = 'center';
          ctx.fillStyle = isPublished ? '#6EE7B7' : '#99F6E4';
          drawFittedText(
            ctx,
            isPublished ? 'منشور للجمهور · LIVE' : 'رفع تجربة اللعب · 60fps',
            barX + 266,
            barY + 60,
            220,
            700,
            14,
            11
          );

          ctx.restore();
        }
        ctx.restore();
      }

      // (2) Fast & Snappy Tetris 90° Simulation (59.4 - 70.95 -> finishes cleanly BEFORE 71.0 "إي نعم يا إخوان"!)
      const tet = animWindow(t, 59.4, 70.95, 0.38, 0.3);
      if (tet.visible) {
        let angle = 0;
        let statusText = 'فكرة مستوحاة من تتريس...';
        let statusColor = '#5EEAD4';
        let freezeBadge = false;

        if (t >= 64.9 && t < 65.7) {
          freezeBadge = true;
          statusColor = '#FBBF24';
          statusText = 'تستقر القطعة في مكانها!';
        } else if (t >= 65.7 && t < 68.4) {
          const rotP = easeInOutCubic((t - 65.7) / 2.7);
          angle = (Math.PI / 2) * rotP;
          statusColor = '#FBBF24';
          statusText = 'لوحة اللعب كلها تدور 90°!';
        } else if (t >= 68.4) {
          angle = Math.PI / 2;
          statusColor = '#34D399';
          statusText = 'دارت اللوحة 90° · فكرة جبارة صح؟';
        }

        ctx.save();
        ctx.globalAlpha = tet.alpha;
        ctx.textAlign = 'center';
        ctx.font = '800 24px "Cairo", sans-serif';
        const statusW = ctx.measureText(statusText).width;
        ctx.fillStyle = statusColor;
        if (freezeBadge) {
          drawVectorPause(ctx, cx + statusW / 2 + 22, cy - 178 + tet.slideY, 15, '#FBBF24');
        }
        ctx.fillText(statusText, cx, cy - 172 + tet.slideY);

        ctx.save();
        ctx.translate(cx, cy + 12 + tet.slideY);
        ctx.scale(tet.scale, tet.scale);
        ctx.rotate(angle);

        const boardSize = 256;
        drawCard(
          ctx,
          -boardSize / 2,
          -boardSize / 2,
          boardSize,
          boardSize,
          12,
          '#061216',
          t >= 68.4 ? '#34D399' : freezeBadge || t >= 65.7 ? '#FBBF24' : '#14B8A6',
          3
        );

        const cell = boardSize / 8;
        ctx.strokeStyle = 'rgba(94, 234, 212, 0.16)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 1; i < 8; i++) {
          ctx.moveTo(-boardSize / 2 + i * cell, -boardSize / 2);
          ctx.lineTo(-boardSize / 2 + i * cell, boardSize / 2);
          ctx.moveTo(-boardSize / 2, -boardSize / 2 + i * cell);
          ctx.lineTo(boardSize / 2, -boardSize / 2 + i * cell);
        }
        ctx.stroke();

        // Ghost guide column while piece drops
        if (t < 64.9) {
          ctx.fillStyle = 'rgba(244, 63, 94, 0.08)';
          ctx.fillRect(-boardSize / 2 + 3 * cell, -boardSize / 2, cell * 3, boardSize);
        }

        const blocks: Array<[number, number, string]> = [
          [0, 7, '#0D9488'], [1, 7, '#0D9488'], [2, 7, '#0D9488'], [2, 6, '#0D9488'],
          [5, 7, '#F59E0B'], [6, 7, '#F59E0B'], [7, 7, '#F59E0B'], [6, 6, '#F59E0B'],
          [0, 6, '#38BDF8'], [1, 6, '#38BDF8'], [1, 5, '#38BDF8'],
        ];
        // Snappy drop from top to row 5 between 61.5 and 64.85 (locks cleanly at 64.9)
        const dropP = easeOutCubic(clamp((t - 61.5) / 3.3));
        const dropY = t < 64.9 ? 1 + 4 * dropP : 5;
        blocks.push([3, dropY, '#F43F5E'], [4, dropY, '#F43F5E'], [5, dropY, '#F43F5E'], [4, dropY - 1, '#F43F5E']);

        blocks.forEach(([bx, by, col]) => {
          const px = -boardSize / 2 + bx * cell + 2;
          const py = -boardSize / 2 + by * cell + 2;
          drawCard(ctx, px, py, cell - 4, cell - 4, 4, col, 'rgba(255,255,255,0.32)', 1);
        });

        // Lock flash ring at 64.9 - 65.7
        if (t >= 64.9 && t < 65.7) {
          const flashA = 1 - (t - 64.9) / 0.8;
          ctx.strokeStyle = `rgba(251, 191, 36, ${flashA})`;
          ctx.lineWidth = 3;
          ctx.strokeRect(-boardSize / 2 + 3 * cell, -boardSize / 2 + 4 * cell, cell * 3, cell * 2);
        }
        ctx.restore();

        // 90° Rotation Sweep Arc Indicator (65.7 -> 70.95)
        const arcSt = staggerIn(t, 65.7, 0.3);
        if (arcSt.active) {
          ctx.save();
          ctx.globalAlpha = tet.alpha * arcSt.alpha;
          ctx.beginPath();
          ctx.arc(cx, cy + 12 + tet.slideY, 165, -Math.PI / 4, Math.PI / 4);
          ctx.strokeStyle = t >= 68.4 ? '#34D399' : '#FBBF24';
          ctx.lineWidth = 3.5;
          ctx.setLineDash([8, 6]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.direction = 'ltr';
          ctx.textAlign = 'center';
          ctx.font = '800 30px "JetBrains Mono", monospace';
          ctx.fillStyle = t >= 68.4 ? '#34D399' : '#FBBF24';
          ctx.fillText('90°', cx + 225, cy + 18 + tet.slideY);
          ctx.restore();
        }
        ctx.restore();
      }

      // (3) Viral Explosion, Views & Audience Demand (71.0 - 76.45 -> synced with "إي نعم يا إخوان، الفكرة انتشرت...")
      const viral = animWindow(t, 71.0, 76.45, 0.36, 0.28);
      if (viral.visible) {
        const virP = easeOutCubic(clamp((t - 71.05) / 2.8));
        const viewsK = Math.round(45 + 1435 * virP);
        const viewsLabel = viewsK >= 1000 ? `${(viewsK / 1000).toFixed(2)}M` : `${viewsK}K`;
        const likesK = Math.round(4 + 92 * virP);
        const sharesK = Math.round(1 + 19 * virP);

        ctx.save();
        ctx.globalAlpha = viral.alpha;
        ctx.translate(cx, cy + viral.slideY);
        ctx.scale(viral.scale, viral.scale);

        // Top Viral Analytics Card
        drawCard(ctx, -370, -172, 740, 146, 16, 'rgba(8, 25, 32, 0.96)', '#14B8A6', 2);

        // Animated rising sparkline chart on left side
        const chartX = -344;
        const chartY = -56;
        ctx.strokeStyle = 'rgba(45, 212, 191, 0.2)';
        ctx.lineWidth = 1;
        ctx.strokeRect(chartX, -146, 210, 96);
        ctx.beginPath();
        ctx.moveTo(chartX + 8, chartY - 8);
        const pts = 18;
        for (let i = 1; i <= pts; i++) {
          const frac = i / pts;
          if (frac > virP) break;
          const px = chartX + 8 + frac * 194;
          const py = chartY - 8 - Math.pow(frac, 1.75) * 76 - Math.sin(frac * 9) * 3;
          ctx.lineTo(px, py);
        }
        ctx.strokeStyle = '#2DD4BF';
        ctx.lineWidth = 3;
        ctx.stroke();

        // Viral metrics on right side
        drawWordByWordRTL(ctx, 'انتشار كاسح للفكرة على المنصات!', 342, -134, 430, 800, 22, 15, t, 71.05, 73.1, 'right', '#5EEAD4', '#FFFFFF');

        ctx.direction = 'ltr';
        ctx.textAlign = 'right';
        ctx.font = '900 44px "JetBrains Mono", monospace';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(`${viewsLabel} VIEWS`, 342, -82);

        ctx.direction = 'rtl';
        ctx.font = '700 15px "Cairo", sans-serif';
        ctx.fillStyle = '#99F6E4';
        ctx.fillText(`إعجاب: ${likesK}K   ·   مشاركة: ${sharesK}K   ·   تفاعل مستمر`, 342, -46);

        // Staggered Fan Comment Bubbles ("والناس أعجبت فيها وبدأوا يطالبون بنسخة قابلة للعب")
        const fanComments = [
          { user: '@dev_fan', text: 'فكرة عبقرية وممتعة بشكل مو طبيعي!', at: 72.0, x: 185, y: 42, col: '#2DD4BF' },
          { user: '@gamer_99', text: 'نبي نسخة قابلة للعب فورًا!', at: 73.1, x: -185, y: 42, col: '#FBBF24' },
          { user: '@indie_hub', text: 'متى رابط التحميل يا فريا؟', at: 74.2, x: 0, y: 126, col: '#38BDF8' },
        ];
        fanComments.forEach((fc) => {
          const cst = staggerIn(t, fc.at, 0.34);
          if (!cst.active) return;
          ctx.save();
          ctx.globalAlpha = viral.alpha * cst.alpha;
          ctx.translate(fc.x, fc.y + cst.slideY * 0.45);
          ctx.scale(cst.scale, cst.scale);
          drawCard(ctx, -172, -32, 344, 64, 12, 'rgba(13, 30, 42, 0.96)', fc.col, 1.6);
          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          ctx.font = '700 12px "JetBrains Mono", monospace';
          ctx.fillStyle = fc.col;
          ctx.fillText(fc.user, -154, -8);
          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.fillStyle = '#F8FAFC';
          drawFittedText(ctx, fc.text, 154, 16, 308, 700, 16, 12);
          ctx.restore();
        });

        ctx.restore();
      }
      break;
    }

    case 'seg-06': {
      // 76.5 - 105.0:
      // (1) Rich 3-Stage AI Clone Montage ("شاهد المقطع واستخدم أدوات AI وظهر بنسخته بعد 4:39") (76.5 - 86.75)
      // (2) Freya Reaction Quote (86.85 - 94.35)
      // (3) No Original Files Needed vs Visual Demo (94.45 - 105.0)
      const cloneMontage = animWindow(t, 76.5, 86.75, 0.4, 0.3);
      if (cloneMontage.visible) {
        const stageShake = t >= 83.2 && t < 83.85 ? Math.sin(t * 52) * 5 : 0;
        ctx.save();
        ctx.globalAlpha = cloneMontage.alpha;
        ctx.translate(cx + stageShake, cy + cloneMontage.slideY);
        ctx.scale(cloneMontage.scale, cloneMontage.scale);

        // Top Stage Header (word-by-word synced per stage)
        if (t < 79.8) {
          drawWordByWordRTL(ctx, 'شخص شاهد المقطع وبدأ بتحليل الفكرة...', 0, -172, 780, 800, 24, 16, t, 76.55, 79.5, 'center', '#A5B4FC', '#FFFFFF');
        } else if (t < 83.2) {
          drawWordByWordRTL(ctx, 'استخدم أدوات الذكاء الاصطناعي لإعادة البناء!', 0, -172, 780, 800, 24, 16, t, 79.8, 82.9, 'center', '#38BDF8', '#FFFFFF');
        } else {
          drawWordByWordRTL(ctx, 'المفاجأة: نشر نسخته بعد 4 ساعات و39 دقيقة!', 0, -172, 780, 800, 24, 16, t, 83.2, 86.2, 'center', '#FCA5A5', '#FFFFFF');
        }

        // Left Card (1): Scanned Clip Source (always visible, laser scanning 76.5 -> 79.8)
        drawCard(ctx, -400, -128, 236, 236, 14, 'rgba(15, 23, 42, 0.95)', '#818CF8', 1.8);
        ctx.direction = 'ltr';
        ctx.textAlign = 'center';
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.fillStyle = '#A5B4FC';
        ctx.fillText('CLIP MONITOR · 90°', -282, -100);

        // Mini rotating game inside monitor
        drawCard(ctx, -376, -84, 188, 118, 8, '#070B16', '#334155', 1);
        ctx.save();
        ctx.translate(-282, -25);
        ctx.rotate(Math.sin(t * 1.4) * 0.65);
        ctx.strokeStyle = '#14B8A6';
        ctx.lineWidth = 2;
        ctx.strokeRect(-26, -26, 52, 52);
        ctx.fillStyle = '#F43F5E';
        ctx.fillRect(-14, -8, 28, 8);
        ctx.fillRect(-4, -16, 8, 8);
        ctx.restore();

        // Laser scanner beam sweeping monitor
        const scanY = -80 + ((Math.sin(t * 3.8) + 1) / 2) * 108;
        ctx.fillStyle = 'rgba(56, 189, 248, 0.78)';
        ctx.fillRect(-372, scanY, 180, 2.5);

        ctx.direction = 'rtl';
        ctx.fillStyle = '#CBD5E1';
        drawFittedText(ctx, 'مشاهدة ومسح آلية اللعب', -282, 66, 206, 700, 15, 12);
        drawFittedText(ctx, 'بدون أي كود أصلي', -282, 90, 206, 600, 13, 11);

        // Center Card (2): AI Code Engine (enters cleanly at 79.8s)
        const aiSt = staggerIn(t, 79.8, 0.36);
        if (aiSt.active) {
          // Animated data orbs streaming from Clip Monitor -> AI Engine
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 5]);
          ctx.beginPath();
          ctx.moveTo(-162, -10);
          ctx.lineTo(-124, -10);
          ctx.stroke();
          ctx.setLineDash([]);
          drawSmoothPathOrb(ctx, -162, -10, -124, -10, (t - 79.8) * 1.4, 4.5, '#38BDF8', cloneMontage.alpha);

          ctx.save();
          ctx.globalAlpha = cloneMontage.alpha * aiSt.alpha;
          ctx.translate(0, aiSt.slideY * 0.45);
          ctx.scale(aiSt.scale, aiSt.scale);
          drawCard(ctx, -122, -128, 244, 236, 14, 'rgba(10, 22, 42, 0.96)', '#38BDF8', 2);

          ctx.direction = 'ltr';
          ctx.textAlign = 'center';
          ctx.font = '800 13px "JetBrains Mono", monospace';
          ctx.fillStyle = '#38BDF8';
          ctx.fillText('AI CODE ENGINE', 0, -100);

          // Live generated code snippet box
          drawCard(ctx, -104, -84, 208, 108, 8, '#050A14', '#1E3A5F', 1);
          const codeGenLines = ['board.rotate(90)', 'tetromino.spawn()', 'grid.gravity(9.8)', 'export_clone()'];
          ctx.textAlign = 'left';
          ctx.font = '600 11px "JetBrains Mono", monospace';
          codeGenLines.forEach((ln, idx) => {
            const lineP = clamp((t - (79.95 + idx * 0.5)) / 0.4);
            if (lineP <= 0) return;
            ctx.fillStyle = idx === 3 ? '#34D399' : '#7DD3FC';
            ctx.fillText(ln, -92, -62 + idx * 22);
          });

          // Fast AI build progress bar
          const genP = easeOutCubic(clamp((t - 79.85) / 3.1));
          drawCard(ctx, -104, 42, 208, 16, 6, '#0F172A', '#334155', 1);
          drawCard(ctx, -101, 45, Math.max(8, 202 * genP), 10, 4, genP >= 0.98 ? '#34D399' : '#38BDF8');

          ctx.direction = 'rtl';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#E2E8F0';
          drawFittedText(ctx, 'أدوات الذكاء الاصطناعي', 0, 86, 214, 700, 15, 12);
          ctx.restore();
        }

        // Right Card (3): Rival Clone Published 04:39:00 (slams in at 83.2s)
        const clSt = staggerIn(t, 83.2, 0.36);
        if (clSt.active) {
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 5]);
          ctx.beginPath();
          ctx.moveTo(124, -10);
          ctx.lineTo(162, -10);
          ctx.stroke();
          ctx.setLineDash([]);
          drawSmoothPathOrb(ctx, 124, -10, 162, -10, (t - 83.2) * 1.6, 4.5, '#EF4444', cloneMontage.alpha);

          ctx.save();
          ctx.globalAlpha = cloneMontage.alpha * clSt.alpha;
          ctx.translate(282, clSt.slideY * 0.45);
          ctx.scale(clSt.scale, clSt.scale);
          drawCard(ctx, -118, -128, 236, 236, 14, 'rgba(42, 11, 20, 0.96)', '#EF4444', 2.4);

          ctx.direction = 'rtl';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#FCA5A5';
          drawFittedText(ctx, 'ظهرت نسخة مقلدة!', 0, -90, 210, 800, 20, 14);

          // Dramatic 04:39:00 Stopwatch Badge
          drawCard(ctx, -98, -48, 196, 76, 10, 'rgba(127, 29, 29, 0.65)', '#F87171', 1.6);
          ctx.direction = 'ltr';
          ctx.font = '900 34px "JetBrains Mono", monospace';
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText('04:39:00', 0, -2);

          drawCard(ctx, -96, 46, 192, 40, 8, '#EF4444');
          ctx.font = '800 13px "JetBrains Mono", monospace';
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText('CLONE PUBLISHED', 0, 71);
          ctx.restore();
        }

        // Bottom Timeline Bar connecting all 3 steps
        const overallP = easeOutCubic(clamp((t - 76.5) / 9.8));
        drawCard(ctx, -380, 134, 760, 14, 7, 'rgba(15, 23, 42, 0.9)', '#334155', 1);
        drawCard(ctx, -377, 137, Math.max(12, 754 * overallP), 8, 4, t >= 83.2 ? '#EF4444' : '#38BDF8');

        ctx.restore();
      }

      const quote = animWindow(t, 86.85, 94.35, 0.4, 0.3);
      if (quote.visible) {
        const expandP = easeInOutCubic(clamp((t - 88.8) / 0.38));
        const toggleOff = easeInOutCubic(clamp((t - 89.2) / 0.45));
        const desirePct = Math.round(88 - 72 * easeOutCubic(clamp((t - 89.2) / 4.2)));
        const cardH = 92 + expandP * 184;
        const cardTop = -46 - expandP * 96;

        ctx.save();
        ctx.globalAlpha = quote.alpha;
        ctx.translate(cx, cy + quote.slideY);
        ctx.scale(quote.scale, quote.scale);
        drawCard(ctx, -375, cardTop, 750, cardH, 18, 'rgba(15, 23, 42, 0.96)', toggleOff > 0.5 ? '#F43F5E' : '#6366F1', 2);

        // Top Creator Header (centered while compact, anchors to top of card as quote expands at 88.8s!)
        const hdrY = cardTop + 42;
        ctx.beginPath();
        ctx.arc(330, hdrY, 20, 0, Math.PI * 2);
        ctx.fillStyle = '#4F46E5';
        ctx.fill();
        ctx.direction = 'ltr';
        ctx.textAlign = 'center';
        ctx.font = '800 14px "JetBrains Mono", monospace';
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText('FH', 330, hdrY + 5);

        drawWordByWordRTL(ctx, 'وفريا عبّرت عن استيائها', 298, hdrY + 4, 430, 800, 22, 15, t, 86.9, 88.75, 'right', '#A5B4FC', '#FFFFFF');

        // Compact mood badge on left during 86.85-88.85 so there is zero empty space
        if (expandP < 0.95) {
          ctx.save();
          ctx.globalAlpha = quote.alpha * (1 - expandP);
          drawCard(ctx, -346, hdrY - 16, 156, 32, 8, 'rgba(244, 63, 94, 0.16)', '#F43F5E88', 1.2);
          ctx.direction = 'ltr';
          ctx.textAlign = 'center';
          ctx.font = '700 12px "JetBrains Mono", monospace';
          ctx.fillStyle = '#FDA4AF';
          ctx.fillText('DEV RESPONSE', -268, hdrY + 4);
          ctx.restore();
        }

        // Expanded Quote Body & Reaction Bar (enters cleanly at 88.85s with quote words!)
        const qBodySt = staggerIn(t, 88.85, 0.34);
        if (qBodySt.active) {
          ctx.save();
          ctx.globalAlpha = quote.alpha * qBodySt.alpha;

          // Decorative giant quote mark
          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          ctx.font = '900 54px "Cairo", sans-serif';
          ctx.fillStyle = 'rgba(129, 140, 248, 0.25)';
          ctx.fillText('“', -346, -74);

          // Word-by-word synced speech quote!
          drawWordByWordRTL(ctx, 'مثل هذه التصرفات تقلل رغبتي في', 0, -28, 660, 800, 30, 19, t, 88.9, 91.5, 'center', '#F8FAFC', '#A5B4FC');
          drawWordByWordRTL(ctx, 'مشاركة تقدم مشاريعي مع الجمهور', 0, 18, 660, 800, 30, 19, t, 91.5, 94.0, 'center', '#F8FAFC', '#F43F5E');

          // Bottom Reaction Bar: Dropping Share Desire + Locking Toggle Switch
          drawCard(ctx, -340, 62, 680, 48, 10, 'rgba(9, 13, 24, 0.92)', '#334155', 1.2);
          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.fillStyle = '#CBD5E1';
          drawFittedText(ctx, 'الحماس لمشاركة التقدم مع الجمهور:', 318, 91, 250, 700, 14, 11);

          drawCard(ctx, -125, 76, 175, 20, 6, '#1E293B');
          drawCard(ctx, -122, 79, Math.max(8, 169 * (desirePct / 100)), 14, 4, desirePct < 45 ? '#EF4444' : '#14B8A6');

          // Toggle switch on left flipping from SHARE ON -> LOCKED OFF at 89.2s
          const swCol = toggleOff > 0.5 ? '#EF4444' : '#14B8A6';
          drawCard(ctx, -322, 72, 168, 28, 8, `${swCol}22`, swCol, 1.3);
          drawVectorLock(ctx, -304, 86, 13, swCol, toggleOff < 0.5);
          ctx.direction = 'rtl';
          ctx.textAlign = 'center';
          ctx.fillStyle = swCol;
          drawFittedText(ctx, toggleOff > 0.5 ? 'مشاركة مغلقة' : 'مشاركة متاحة', -226, 91, 120, 700, 13, 10);
          ctx.restore();
        }
        ctx.restore();
      }

      const comp = animWindow(t, 94.45, 105.0, 0.44, 0.32);
      if (comp.visible) {
        ctx.save();
        ctx.globalAlpha = comp.alpha;
        ctx.translate(cx + 195, cy + comp.slideY);
        ctx.scale(comp.scale, comp.scale);
        drawCard(ctx, -172, -105, 344, 210, 14, 'rgba(15, 23, 42, 0.92)', '#475569', 1.8);
        drawWordByWordRTL(ctx, 'ملفات اللعبة الأصلية', 0, -34, 300, 800, 26, 17, t, 94.5, 97.4, 'center', '#94A3B8', '#F8FAFC');
        const noNeedSt = staggerIn(t, 95.8, 0.3);
        if (noNeedSt.active) {
          ctx.save();
          ctx.globalAlpha = comp.alpha * noNeedSt.alpha;
          ctx.translate(0, 35 + noNeedSt.slideY * 0.3);
          ctx.scale(noNeedSt.scale, noNeedSt.scale);
          drawCard(ctx, -108, -23, 216, 46, 10, 'rgba(239, 68, 68, 0.16)', '#EF4444', 1.5);
          drawWordByWordRTL(ctx, 'لم يحتج إليها', 0, 6, 188, 700, 20, 14, t, 95.8, 98.8, 'center', '#FCA5A5', '#FFFFFF');
          ctx.restore();
        }
        ctx.restore();

        const leftSt = staggerIn(t, 99.8, 0.42);
        if (leftSt.active) {
          ctx.save();
          ctx.globalAlpha = comp.alpha * leftSt.alpha;
          ctx.translate(cx - 195, cy + comp.slideY + leftSt.slideY * 0.5);
          ctx.scale(leftSt.scale * (1 - comp.outP * 0.12), leftSt.scale * (1 - comp.outP * 0.12));
          drawCard(ctx, -172, -105, 344, 210, 14, 'rgba(30, 27, 75, 0.94)', '#818CF8', 2);
          drawWordByWordRTL(ctx, 'عرض مرئي فقط', 0, -34, 300, 800, 26, 17, t, 99.85, 101.8, 'center', '#F8FAFC', '#818CF8');
          const enoughSt = staggerIn(t, 101.4, 0.3);
          if (enoughSt.active) {
            ctx.save();
            ctx.globalAlpha = comp.alpha * leftSt.alpha * enoughSt.alpha;
            ctx.translate(0, 35 + enoughSt.slideY * 0.3);
            ctx.scale(enoughSt.scale, enoughSt.scale);
            drawCard(ctx, -124, -23, 248, 46, 10, 'rgba(16, 185, 129, 0.16)', '#34D399', 1.5);
            drawWordByWordRTL(ctx, 'يكفي لاستنساخ الفكرة', 0, 6, 224, 700, 20, 14, t, 101.4, 104.2, 'center', '#6EE7B7', '#FFFFFF');
            ctx.restore();
          }
          ctx.restore();
        }
      }
      break;
    }

    case 'seg-07': {
      // 105.0 - 115.5: Question (105.0 - 108.45) -> Godot/Unity File Tree (108.5 - 115.5)
      const q = animWindow(t, 105.0, 108.45, 0.4, 0.28);
      if (q.visible) {
        ctx.save();
        ctx.globalAlpha = q.alpha;
        ctx.translate(cx, cy + q.slideY);
        ctx.scale(q.scale, q.scale);
        ctx.textAlign = 'center';
        ctx.font = '800 34px "Cairo", sans-serif';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText('كيف تصل اللعبة إلى جهاز اللاعب؟', 0, -36);
        ctx.font = '700 22px "Cairo", sans-serif';
        ctx.fillStyle = '#7DD3FC';
        ctx.fillText('البداية من بيئة التطوير داخل المحرك', 0, 20);
        ctx.restore();
      }

      const tree = animWindow(t, 108.5, 115.5, 0.42, 0.3);
      if (tree.visible) {
        ctx.save();
        ctx.globalAlpha = tree.alpha;
        ctx.translate(cx, cy + 4 + tree.slideY);
        ctx.scale(tree.scale, tree.scale);
        drawCard(ctx, -390, -148, 780, 296, 16, 'rgba(10, 22, 34, 0.96)', '#38BDF8', 2);

        drawCard(ctx, 145, -118, 215, 50, 10, 'rgba(56, 189, 248, 0.14)', '#38BDF8', 1.4);
        ctx.direction = 'ltr';
        ctx.textAlign = 'center';
        ctx.font = '800 20px "JetBrains Mono", monospace';
        ctx.fillStyle = '#7DD3FC';
        ctx.fillText('GODOT / UNITY', 252, -87);

        ctx.direction = 'rtl';
        ctx.font = '700 18px "Cairo", sans-serif';
        ctx.fillStyle = '#CBD5E1';
        ctx.fillText('مشروع المطور الكامل', 252, -32);

        drawCard(ctx, -365, -124, 480, 248, 12, '#070E17', '#1E3A5F', 1.5);
        const rows = [
          { path: '├── scripts/player.gd', badge: 'منطق الحركة', col: '#38BDF8', at: 110.2 },
          { path: '├── systems/combat.cs', badge: 'كود القتال', col: '#A78BFA', at: 111.5 },
          { path: '├── scenes/world.tscn', badge: 'المراحل', col: '#34D399', at: 112.8 },
          { path: '└── assets/textures_sfx/', badge: 'الموارد', col: '#FBBF24', at: 114.0 },
        ];
        rows.forEach((r, idx) => {
          const st = staggerIn(t, r.at, 0.3);
          if (!st.active) return;
          const ry = -84 + idx * 54 + st.slideY * 0.35;
          ctx.save();
          ctx.globalAlpha = tree.alpha * st.alpha;
          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          ctx.fillStyle = '#E2E8F0';
          drawFittedText(ctx, r.path, -345, ry + 8, 315, 600, 16, 12, '"JetBrains Mono", monospace');

          drawCard(ctx, -10, ry - 12, 108, 28, 6, `${r.col}22`, r.col, 1.2);
          ctx.direction = 'rtl';
          ctx.textAlign = 'center';
          ctx.fillStyle = r.col;
          drawFittedText(ctx, r.badge, 44, ry + 6, 94, 700, 13, 10);
          ctx.restore();
        });
        ctx.restore();
      }
      break;
    }

    case 'seg-08': {
      // 115.5 - 126.8: Lock + Build (115.5 - 120.55) -> Packet Fly (120.6 - 123.65) -> Player 60FPS (123.7 - 126.8)
      const s1 = animWindow(t, 115.5, 120.55, 0.4, 0.28);
      if (s1.visible) {
        ctx.save();
        ctx.globalAlpha = s1.alpha;
        ctx.translate(cx, cy + s1.slideY);
        ctx.scale(s1.scale, s1.scale);

        drawCard(ctx, 40, -105, 310, 210, 14, 'rgba(15, 23, 42, 0.94)', '#475569', 2);
        ctx.textAlign = 'center';
        ctx.font = '800 23px "Cairo", sans-serif';
        ctx.fillStyle = '#94A3B8';
        ctx.fillText('المشروع الأصلي', 195, -52);
        drawVectorLock(ctx, 195, 2, 22, '#F87171', false);
        ctx.font = '700 18px "Cairo", sans-serif';
        ctx.fillStyle = '#F87171';
        ctx.fillText('يبقى عند المطور', 195, 52);

        const buildSt = staggerIn(t, 117.4, 0.38);
        if (buildSt.active) {
          ctx.save();
          ctx.globalAlpha = s1.alpha * buildSt.alpha;
          ctx.translate(-195, buildSt.slideY * 0.4);
          ctx.scale(buildSt.scale, buildSt.scale);
          drawCard(ctx, -155, -105, 310, 210, 14, 'rgba(8, 30, 42, 0.95)', '#06B6D4', 2.2);
          ctx.font = '800 22px "Cairo", sans-serif';
          ctx.fillStyle = '#22D3EE';
          ctx.fillText('حزمة التصدير', 0, -45);
          ctx.direction = 'ltr';
          ctx.font = '700 20px "JetBrains Mono", monospace';
          ctx.fillStyle = '#F8FAFC';
          ctx.fillText('Game_Build.exe', 0, 16);
          ctx.restore();
        }
        ctx.restore();
      }

      const s2 = animWindow(t, 120.6, 123.65, 0.36, 0.26);
      if (s2.visible) {
        const flyP = clamp((t - 120.7) / 2.2);
        const enterEdge = flyP < 0.16 ? easeOutCubic(flyP / 0.16) : 1;
        const exitEdge = flyP > 0.84 ? 1 - easeInCubic((flyP - 0.84) / 0.16) : 1;
        const pkgFade = clamp(enterEdge * exitEdge);

        ctx.save();
        ctx.globalAlpha = s2.alpha;
        ctx.translate(0, s2.slideY);
        ctx.textAlign = 'center';
        ctx.font = '800 26px "Cairo", sans-serif';
        ctx.fillStyle = '#7DD3FC';
        ctx.fillText('إرسال النسخة القابلة للتشغيل فقط', cx, cy - 135);

        ctx.strokeStyle = 'rgba(6, 182, 212, 0.35)';
        ctx.setLineDash([10, 8]);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx + 260, cy + 10);
        ctx.lineTo(cx - 260, cy + 10);
        ctx.stroke();
        ctx.setLineDash([]);

        drawSmoothPathOrb(ctx, cx + 260, cy + 10, cx - 260, cy + 10, (t - 120.6) * 0.72, 6, '#22D3EE', s2.alpha);

        const pkgX = cx + 230 - easeInOutCubic(flyP) * 460;
        ctx.save();
        ctx.globalAlpha = s2.alpha * pkgFade;
        ctx.translate(pkgX, cy + 10);
        ctx.scale(0.8 + 0.2 * pkgFade, 0.8 + 0.2 * pkgFade);
        drawCard(ctx, -75, -42, 150, 84, 12, '#0E2436', '#22D3EE', 2.2);
        ctx.direction = 'ltr';
        ctx.font = '700 16px "JetBrains Mono", monospace';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText('BUILD.EXE', 0, 5);
        ctx.restore();
        ctx.restore();
      }

      const s3 = animWindow(t, 123.7, 126.8, 0.36, 0.28);
      if (s3.visible) {
        ctx.save();
        ctx.globalAlpha = s3.alpha;
        ctx.translate(cx, cy + s3.slideY);
        ctx.scale(s3.scale, s3.scale);
        drawCard(ctx, -290, -125, 580, 245, 16, 'rgba(8, 20, 30, 0.96)', '#06B6D4', 2.2);
        ctx.textAlign = 'center';
        ctx.font = '800 26px "Cairo", sans-serif';
        ctx.fillStyle = '#22D3EE';
        ctx.fillText('على جهاز اللاعب: تشغيل فقط', 0, -72);

        const bounce = Math.abs(Math.sin(t * 5)) * 18;
        drawCard(ctx, -210, -28, 420, 86, 10, '#07101A', '#1E3A5F', 1.4);
        drawCard(ctx, -30, -8 - bounce, 28, 28, 6, '#38BDF8');
        ctx.fillStyle = '#14B8A6';
        ctx.fillRect(-180, 34, 360, 8);

        ctx.direction = 'ltr';
        ctx.font = '700 15px "JetBrains Mono", monospace';
        ctx.fillStyle = '#6EE7B7';
        ctx.fillText('RUNNING 60 FPS · SOURCE CODE HIDDEN', 0, 90);
        ctx.restore();
      }
      break;
    }

    case 'seg-09': {
      // 126.8 - 154.5 (SYNCED TO REAL AUDIO!):
      // Sub-shot 1: 126.8 - 137.75 (Reverse flow nodes + smooth looping orb)
      const s1 = animWindow(t, 126.8, 137.75, 0.42, 0.3);
      if (s1.visible) {
        ctx.save();
        ctx.globalAlpha = s1.alpha;
        ctx.translate(0, s1.slideY);
        ctx.textAlign = 'center';
        ctx.font = '800 28px "Cairo", sans-serif';
        ctx.fillStyle = '#FDE68A';
        ctx.fillText('هنا تبدأ الهندسة العكسية:', cx, cy - 145);

        const arrowSt = staggerIn(t, 132.2, 0.4);
        if (arrowSt.active) {
          const beamP = easeInOutCubic(clamp((t - 132.2) / 1.5));
          ctx.save();
          ctx.globalAlpha = s1.alpha * arrowSt.alpha;
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.36)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(cx - 280, cy + 45);
          ctx.lineTo(cx - 280 + 560 * beamP, cy + 45);
          ctx.stroke();

          if (beamP >= 0.98) {
            drawSmoothPathOrb(ctx, cx - 280, cy + 45, cx + 280, cy + 45, (t - 133.7) * 0.58, 6.5, '#FBBF24', s1.alpha * arrowSt.alpha);
          }

          drawCard(ctx, cx - 150, cy + 72, 300, 52, 10, '#221D11', '#F59E0B', 2);
          ctx.fillStyle = '#FBBF24';
          drawFittedText(ctx, 'تحليل عكسي للبنية', cx, cy + 104, 260, 800, 21, 15);
          ctx.restore();
        }

        const drawNode = (x: number, y: number, title: string, color: string, at: number) => {
          const nst = staggerIn(t, at, 0.36);
          if (!nst.active) return;
          ctx.save();
          ctx.globalAlpha = s1.alpha * nst.alpha;
          ctx.translate(x, y + nst.slideY * 0.4);
          ctx.scale(nst.scale, nst.scale);
          drawCard(ctx, -128, -38, 256, 76, 12, 'rgba(17, 24, 39, 0.95)', color, 2);
          ctx.fillStyle = '#F8FAFC';
          drawFittedText(ctx, title, 0, 6, 224, 700, 19, 14);
          ctx.restore();
        };

        drawNode(cx + 280, cy - 45, '1. مشروع المطور', '#38BDF8', 127.0);
        drawNode(cx, cy - 45, '2. تصدير وتشغيل', '#38BDF8', 128.8);
        drawNode(cx - 280, cy - 45, '3. النسخة المنشورة', '#38BDF8', 130.6);
        ctx.restore();
      }

      // Sub-shot 2: 137.8 - 147.3 (Line-by-line looping Binary Scanner + ZERO overlapping Discovery Card!)
      const s2 = animWindow(t, 137.8, 147.3, 0.42, 0.3);
      if (s2.visible) {
        ctx.save();
        ctx.globalAlpha = s2.alpha;
        ctx.translate(cx, cy + s2.slideY);
        ctx.scale(s2.scale, s2.scale);
        drawCard(ctx, -400, -152, 800, 304, 16, 'rgba(19, 17, 11, 0.96)', '#F59E0B', 2);

        ctx.textAlign = 'center';
        ctx.fillStyle = '#FCD34D';
        drawFittedText(ctx, 'قراءة كيفية عمل البرنامج من نسخة اللعبة نفسها', 0, -114, 740, 800, 24, 16);

        // Left Code Inspector Pane (completely isolated from Right Discovery Card)
        const paneX = -374;
        const paneY = -84;
        const paneW = 496;
        const paneH = 212;
        drawCard(ctx, paneX, paneY, paneW, paneH, 12, '#0A0906', '#3A2E14', 1.4);

        const hexLines = [
          '0x4010:  MOV  [RSP+8], RBX',
          '0x4018:  MOVSS XMM0, [RDI+20]',
          '0x4022:  CALL Physics_Jump()',
          '0x402C:  CMP  EAX, 1 -> Damage()',
        ];
        const lineStep = 44;
        const firstLineY = paneY + 42;

        // Smooth line-by-line scanner loop: visits line 0 -> 1 -> 2 -> 3, then smoothly glides back to 0 and repeats!
        const cycle = ((Math.max(0, t - 138.1)) % 3.2) / 3.2;
        let scanLineIdx = 0;
        if (cycle < 0.22) {
          scanLineIdx = 0;
        } else if (cycle < 0.27) {
          scanLineIdx = easeInOutCubic((cycle - 0.22) / 0.05);
        } else if (cycle < 0.47) {
          scanLineIdx = 1;
        } else if (cycle < 0.52) {
          scanLineIdx = 1 + easeInOutCubic((cycle - 0.47) / 0.05);
        } else if (cycle < 0.72) {
          scanLineIdx = 2;
        } else if (cycle < 0.77) {
          scanLineIdx = 2 + easeInOutCubic((cycle - 0.72) / 0.05);
        } else if (cycle < 0.91) {
          scanLineIdx = 3;
        } else {
          // Return smoothly to line 0 to repeat!
          scanLineIdx = 3 * (1 - easeInOutCubic((cycle - 0.91) / 0.09));
        }

        const boxY = firstLineY + scanLineIdx * lineStep - 19;
        drawCard(ctx, paneX + 10, boxY, paneW - 20, 36, 8, 'rgba(245, 158, 11, 0.16)', '#FBBF24', 1.8);
        ctx.fillStyle = '#FBBF24';
        ctx.fillRect(paneX + 12, boxY + 5, 4, 26);

        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        hexLines.forEach((hl, i) => {
          const lst = staggerIn(t, 138.1 + i * 0.26, 0.24);
          if (!lst.active) return;
          const dist = Math.abs(scanLineIdx - i);
          const isFocused = dist < 0.35;
          ctx.save();
          ctx.globalAlpha = s2.alpha * lst.alpha;
          ctx.fillStyle = isFocused ? '#FEF3C7' : '#94A3B8';
          drawFittedText(ctx, hl, paneX + 26, firstLineY + i * lineStep + 5, paneW - 44, 600, 15, 11, '"JetBrains Mono", monospace');
          ctx.restore();
        });

        // Right Separated Discovery Panel (18px clear gap away from Code Pane: 122 + 18 = 140 .. 374)
        const sideX = 140;
        const sideY = -84;
        const sideW = 234;
        const sideH = 212;
        drawCard(ctx, sideX, sideY, sideW, sideH, 12, 'rgba(30, 23, 10, 0.92)', '#F59E0B66', 1.4);
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FBBF24';
        drawFittedText(ctx, 'نتيجة الفحص', sideX + sideW / 2, sideY + 34, sideW - 24, 800, 17, 13);

        const activeInsight =
          Math.round(scanLineIdx) === 2
            ? 'استدعاء دالة القفز'
            : Math.round(scanLineIdx) === 3
            ? 'منطق حساب الضرر'
            : 'قراءة سطور التنفيذ';

        drawCard(ctx, sideX + 14, sideY + 56, sideW - 28, 62, 10, '#1B1508', '#F59E0B88', 1.2);
        ctx.fillStyle = '#F8FAFC';
        drawFittedText(ctx, activeInsight, sideX + sideW / 2, sideY + 92, sideW - 46, 700, 16, 12);

        const hitSt = staggerIn(t, 141.6, 0.35);
        if (hitSt.active) {
          ctx.save();
          ctx.globalAlpha = s2.alpha * hitSt.alpha;
          ctx.translate(sideX + sideW / 2, sideY + 162);
          ctx.scale(hitSt.scale, hitSt.scale);
          drawCard(ctx, -(sideW - 28) / 2, -28, sideW - 28, 56, 10, 'rgba(245, 158, 11, 0.18)', '#FBBF24', 1.6);
          ctx.fillStyle = '#FEF3C7';
          drawFittedText(ctx, 'فهم عمل اللعبة بدون كودها', 0, 6, sideW - 44, 700, 14, 11);
          ctx.restore();
        }
        ctx.restore();
      }

      // Sub-shot 3: 147.35 - 154.5 ("بدل ما يكون عندك الكود الأصلي، تحاول تفهم البنية والوظائف")
      const s3 = animWindow(t, 147.35, 154.5, 0.4, 0.3);
      if (s3.visible) {
        ctx.save();
        ctx.globalAlpha = s3.alpha;
        ctx.translate(cx + 210, cy + s3.slideY);
        ctx.scale(s3.scale, s3.scale);
        drawCard(ctx, -170, -115, 340, 230, 14, 'rgba(30, 14, 18, 0.94)', '#EF4444', 2);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FCA5A5';
        drawFittedText(ctx, 'بدلًا من الكود الأصلي', 0, -68, 300, 800, 22, 16);
        ctx.direction = 'ltr';
        ctx.fillStyle = '#94A3B8';
        drawFittedText(ctx, 'source_code.gd [LOCKED]', 0, -12, 300, 600, 16, 12, '"JetBrains Mono", monospace');
        drawCard(ctx, -110, 24, 220, 46, 10, 'rgba(239, 68, 68, 0.18)', '#EF4444', 1.5);
        ctx.direction = 'rtl';
        ctx.fillStyle = '#FCA5A5';
        drawFittedText(ctx, 'غير متاح للمستخدم', 0, 52, 196, 800, 19, 14);
        ctx.restore();

        const leftSt = staggerIn(t, 150.2, 0.42);
        if (leftSt.active) {
          ctx.save();
          ctx.globalAlpha = s3.alpha * leftSt.alpha;
          ctx.translate(cx - 210, cy + s3.slideY + leftSt.slideY * 0.4);
          ctx.scale(leftSt.scale * (1 - s3.outP * 0.12), leftSt.scale * (1 - s3.outP * 0.12));
          drawCard(ctx, -185, -115, 370, 230, 14, 'rgba(28, 22, 12, 0.95)', '#F59E0B', 2);
          ctx.textAlign = 'center';
          ctx.fillStyle = '#FCD34D';
          drawFittedText(ctx, 'استنتاج البنية والوظائف', 0, -76, 330, 800, 22, 16);

          const nodes = [
            { lbl: 'الفيزياء', x: 95, y: -15, at: 150.6 },
            { lbl: 'المدخلات', x: -95, y: -15, at: 151.6 },
            { lbl: 'المنطق العام', x: 0, y: 65, at: 152.5 },
          ];
          ctx.strokeStyle = '#F59E0B88';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(95, -15);
          ctx.lineTo(0, 65);
          ctx.lineTo(-95, -15);
          ctx.stroke();

          nodes.forEach((n) => {
            const nst = staggerIn(t, n.at, 0.32);
            if (!nst.active) return;
            ctx.save();
            ctx.globalAlpha = s3.alpha * nst.alpha;
            ctx.translate(n.x, n.y);
            ctx.scale(nst.scale, nst.scale);
            drawCard(ctx, -64, -22, 128, 44, 8, '#1E1A12', '#FBBF24', 1.5);
            ctx.fillStyle = '#F8FAFC';
            drawFittedText(ctx, n.lbl, 0, 6, 110, 700, 15, 12);
            ctx.restore();
          });
          ctx.restore();
        }
      }
      break;
    }

    case 'seg-10': {
      // 154.5 - 166.5 (100% AUDIO-SYNCED!):
      const hud = animWindow(t, 154.5, 161.45, 0.4, 0.28);
      if (hud.visible) {
        ctx.save();
        ctx.globalAlpha = hud.alpha;
        ctx.translate(0, hud.slideY);
        ctx.textAlign = 'center';
        ctx.font = '800 28px "Cairo", sans-serif';
        ctx.fillStyle = '#6EE7B7';
        ctx.fillText('تحليل طريقة عمل مكونات اللعبة:', cx, cy - 155);

        const quads = [
          { title: 'أنظمة اللعب', sub: 'HP · Physics', x: cx + 195, y: cy - 52, at: 154.6, col: '#10B981' },
          { title: 'الواجهات UI', sub: 'HUD · Menus', x: cx - 195, y: cy - 52, at: 156.4, col: '#38BDF8' },
          { title: 'المراحل Levels', sub: 'Map · Spawns', x: cx + 195, y: cy + 82, at: 157.8, col: '#FBBF24' },
          { title: 'تفاعل المكونات', sub: 'Events · Sync', x: cx - 195, y: cy + 82, at: 159.4, col: '#A78BFA' },
        ];

        if (t >= 159.4) {
          const pulse = 0.45 + 0.45 * Math.sin(t * 7);
          ctx.strokeStyle = `rgba(167, 139, 250, ${pulse})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(cx + 195, cy - 52);
          ctx.lineTo(cx - 195, cy - 52);
          ctx.lineTo(cx - 195, cy + 82);
          ctx.lineTo(cx + 195, cy + 82);
          ctx.closePath();
          ctx.stroke();

          // Smooth signal orb circulating cleanly between cards
          const ph = (t - 159.4) * 0.9;
          drawSmoothPathOrb(ctx, cx + 195, cy - 52, cx - 195, cy - 52, ph, 5.5, '#A78BFA', hud.alpha);
          drawSmoothPathOrb(ctx, cx - 195, cy + 82, cx + 195, cy + 82, ph + 0.5, 5.5, '#10B981', hud.alpha);
        }

        quads.forEach((q, idx) => {
          const qst = staggerIn(t, q.at, 0.36);
          if (!qst.active) return;
          ctx.save();
          ctx.globalAlpha = hud.alpha * qst.alpha;
          ctx.translate(q.x, q.y + qst.slideY * 0.4);
          ctx.scale(qst.scale * (1 - hud.outP * 0.12), qst.scale * (1 - hud.outP * 0.12));
          drawCard(ctx, -165, -52, 330, 104, 12, 'rgba(8, 25, 23, 0.96)', q.col, 2);
          ctx.fillStyle = '#F8FAFC';
          drawFittedText(ctx, q.title, 0, -14, 290, 800, 23, 16);

          if (idx === 0) {
            const barW = 140 * (0.5 + 0.4 * Math.sin(t * 4));
            ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
            ctx.fillRect(-70, 14, 140, 12);
            ctx.fillStyle = '#10B981';
            ctx.fillRect(-70, 14, barW, 12);
          } else if (idx === 1) {
            ctx.strokeStyle = '#38BDF8';
            ctx.strokeRect(-75, 10, 42, 22);
            ctx.strokeRect(-22, 10, 42, 22);
            ctx.strokeRect(31, 10, 42, 22);
          } else if (idx === 2) {
            ctx.fillStyle = '#FBBF24';
            for (let k = -2; k <= 2; k++) {
              ctx.fillRect(k * 28 - 6, 14 + (k % 2) * 8, 14, 10);
            }
          } else {
            ctx.direction = 'ltr';
            ctx.font = '700 15px "JetBrains Mono", monospace';
            ctx.fillStyle = '#DDD6FE';
            ctx.fillText(q.sub, 0, 24);
          }
          ctx.restore();
        });
        ctx.restore();
      }

      // 161.5 - 166.5: Clean warning card (ZERO overlapping alert/cross icons!)
      const warn = animWindow(t, 161.5, 166.5, 0.38, 0.28);
      if (warn.visible) {
        ctx.save();
        ctx.globalAlpha = warn.alpha;
        ctx.translate(cx, cy + warn.slideY);
        ctx.scale(warn.scale, warn.scale);
        drawCard(ctx, -355, -135, 710, 270, 16, 'rgba(20, 15, 18, 0.96)', '#F59E0B', 2.4);
        ctx.textAlign = 'center';

        drawCard(ctx, -84, -110, 168, 32, 8, 'rgba(245, 158, 11, 0.16)', '#F59E0B', 1.2);
        ctx.fillStyle = '#FBBF24';
        drawFittedText(ctx, 'تنبيه مهم', 0, -89, 140, 800, 15, 12);

        ctx.fillStyle = '#F8FAFC';
        drawFittedText(ctx, 'لكن انتبهوا لنقطة مهمة', 0, -44, 620, 900, 30, 20);

        const xSt = staggerIn(t, 163.5, 0.38);
        if (xSt.active) {
          ctx.save();
          ctx.globalAlpha = warn.alpha * xSt.alpha;
          ctx.scale(xSt.scale, xSt.scale);
          drawCard(ctx, -295, -8, 590, 112, 12, 'rgba(239, 68, 68, 0.14)', '#EF4444', 1.8);
          ctx.fillStyle = '#FCA5A5';
          drawFittedText(ctx, 'لن يرجع مشروع Godot الأصلي', 0, 30, 540, 800, 24, 17);
          ctx.fillStyle = '#E2E8F0';
          drawFittedText(ctx, 'لا ملفات مرتبة ولا تعليقات المبرمج', 0, 72, 540, 600, 18, 14);
          ctx.restore();
        }
        ctx.restore();
      }
      break;
    }

    case 'seg-11': {
      // 166.5 - 180.0: Code Comments Missing (166.5 - 172.75) -> Protection Shields (172.8 - 180.0)
      const cmp = animWindow(t, 166.5, 172.75, 0.42, 0.28);
      if (cmp.visible) {
        ctx.save();
        ctx.globalAlpha = cmp.alpha;
        ctx.translate(cx + 200, cy + cmp.slideY);
        ctx.scale(cmp.scale, cmp.scale);
        drawCard(ctx, -175, -115, 350, 230, 14, 'rgba(30, 12, 16, 0.95)', '#EF4444', 2);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
        roundRect(ctx, -175, -115, 350, 50, 14);
        ctx.fill();
        ctx.fillRect(-175, -90, 350, 25);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FCA5A5';
        drawFittedText(ctx, 'الكود الأصلي المفقود', 0, -84, 310, 800, 20, 15);
        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.font = '600 14px "JetBrains Mono", monospace';
        ctx.fillStyle = '#64748B';
        ctx.fillText('# Clean Player Jump', -145, -20);
        ctx.fillText('func jump_height():', -145, 16);
        ctx.fillText('  return 420.0', -145, 50);
        ctx.restore();

        const leftSt = staggerIn(t, 169.5, 0.4);
        if (leftSt.active) {
          ctx.save();
          ctx.globalAlpha = cmp.alpha * leftSt.alpha;
          ctx.translate(cx - 200, cy + cmp.slideY + leftSt.slideY * 0.4);
          ctx.scale(leftSt.scale * (1 - cmp.outP * 0.12), leftSt.scale * (1 - cmp.outP * 0.12));
          drawCard(ctx, -175, -115, 350, 230, 14, 'rgba(7, 24, 34, 0.95)', '#22D3EE', 2);
          ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
          roundRect(ctx, -175, -115, 350, 50, 14);
          ctx.fill();
          ctx.fillRect(-175, -90, 350, 25);
          ctx.textAlign = 'center';
          ctx.fillStyle = '#67E8F9';
          drawFittedText(ctx, 'ما يمكن استنتاجه', 0, -84, 310, 800, 20, 15);
          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          ctx.font = '600 14px "JetBrains Mono", monospace';
          ctx.fillStyle = '#22D3EE';
          ctx.fillText('sub_401A20():', -145, -20);
          ctx.fillText('  vel_y = -0x1A4', -145, 16);
          ctx.fillText('  apply_gravity()', -145, 50);
          ctx.restore();
        }
      }

      const shd = animWindow(t, 172.8, 180.0, 0.42, 0.3);
      if (shd.visible) {
        const shieldLevel = t >= 176.8 ? 0.88 : t >= 174.8 ? 0.58 : 0.3;
        ctx.save();
        ctx.globalAlpha = shd.alpha;
        ctx.translate(cx, cy + shd.slideY);
        ctx.scale(shd.scale, shd.scale);
        drawCard(ctx, -355, -135, 710, 270, 16, 'rgba(7, 19, 26, 0.96)', '#22D3EE', 2);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#F8FAFC';
        drawFittedText(ctx, 'عملية تحليل وإعادة فهم حسب الحماية', 0, -84, 650, 800, 26, 18);

        const layers = [
          { ar: 'تعمية الكود', en: 'Obfuscation', col: '#FBBF24', at: 173.2 },
          { ar: 'تشفير الموارد', en: 'Encryption', col: '#38BDF8', at: 174.8 },
          { ar: 'حماية التعديل', en: 'Anti-Tamper', col: '#10B981', at: 176.8 },
        ];
        layers.forEach((ly, i) => {
          const lst = staggerIn(t, ly.at, 0.35);
          if (!lst.active) return;
          const x = (1 - i) * 215;
          ctx.save();
          ctx.globalAlpha = shd.alpha * lst.alpha;
          ctx.translate(x, 10 + lst.slideY * 0.4);
          ctx.scale(lst.scale, lst.scale);
          drawCard(ctx, -95, -44, 190, 88, 10, `${ly.col}1A`, ly.col, 1.8);
          ctx.fillStyle = '#F8FAFC';
          drawFittedText(ctx, ly.ar, 0, -6, 168, 700, 16, 12);
          ctx.direction = 'ltr';
          ctx.fillStyle = ly.col;
          drawFittedText(ctx, ly.en, 0, 22, 168, 600, 13, 10, '"JetBrains Mono", monospace');
          ctx.restore();
        });

        ctx.fillStyle = 'rgba(148, 163, 184, 0.2)';
        ctx.fillRect(-260, 86, 520, 14);
        ctx.fillStyle = t >= 176.8 ? '#10B981' : '#F59E0B';
        ctx.fillRect(-260, 86, 520 * shieldLevel, 14);
        ctx.restore();
      }
      break;
    }

    case 'seg-12': {
      // 180.0 - 203.0: Question (180-183.15) -> Link (183.2-186.95) -> Past Team (187.0-192.75) -> AI 3 Panels (192.8-203.0)
      const q1 = animWindow(t, 180.0, 183.15, 0.42, 0.26);
      if (q1.visible) {
        ctx.save();
        ctx.globalAlpha = q1.alpha;
        ctx.translate(cx, cy + q1.slideY);
        ctx.scale(q1.scale, q1.scale);
        ctx.textAlign = 'center';
        ctx.font = '900 50px "Cairo", sans-serif';
        ctx.fillStyle = '#C4B5FD';
        ctx.fillText('طيب... السؤال الأهم:', 0, -10);
        ctx.restore();
      }

      const q2 = animWindow(t, 183.2, 186.95, 0.4, 0.26);
      if (q2.visible) {
        ctx.save();
        ctx.globalAlpha = q2.alpha;
        ctx.translate(cx, cy + q2.slideY);
        ctx.scale(q2.scale, q2.scale);
        drawCard(ctx, -340, -100, 680, 200, 16, 'rgba(20, 16, 44, 0.95)', '#A78BFA', 2.2);
        ctx.textAlign = 'center';
        ctx.font = '800 36px "Cairo", sans-serif';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText('وش علاقة الذكاء الاصطناعي بكل هذا؟', 0, -12);
        ctx.direction = 'ltr';
        ctx.font = '700 18px "JetBrains Mono", monospace';
        ctx.fillStyle = '#A78BFA';
        ctx.fillText('REVERSE ENGINEERING  ×  AI ACCELERATION', 0, 42);
        ctx.restore();
      }

      const past = animWindow(t, 187.0, 192.75, 0.42, 0.28);
      if (past.visible) {
        const months = Math.min(6, Math.max(1, Math.floor((t - 187.6) * 1.4) + 1));
        ctx.save();
        ctx.globalAlpha = past.alpha;
        ctx.translate(cx, cy + past.slideY);
        ctx.scale(past.scale, past.scale);
        drawCard(ctx, -340, -130, 680, 260, 16, 'rgba(17, 14, 34, 0.96)', '#64748B', 2);
        ctx.textAlign = 'center';
        ctx.font = '800 28px "Cairo", sans-serif';
        ctx.fillStyle = '#94A3B8';
        ctx.fillText('في السابق: تحليل برنامج كبير كان يتطلب', 0, -78);

        for (let e = 0; e < 4; e++) {
          const ex = -165 + e * 65;
          drawCard(ctx, ex - 22, -26, 44, 52, 10, '#1E293B', '#64748B', 1.5);
          ctx.beginPath();
          ctx.arc(ex, -8, 10, 0, Math.PI * 2);
          ctx.fillStyle = '#94A3B8';
          ctx.fill();
        }
        ctx.font = '700 20px "Cairo", sans-serif';
        ctx.fillStyle = '#CBD5E1';
        ctx.fillText('فريق خبير', -68, 56);

        drawCard(ctx, 85, -34, 185, 98, 12, '#0F172A', '#94A3B8', 1.8);
        ctx.font = '800 32px "JetBrains Mono", monospace';
        ctx.fillStyle = '#FBBF24';
        ctx.fillText(`${months} شهور`, 178, 10);
        ctx.font = '600 15px "Cairo", sans-serif';
        ctx.fillStyle = '#94A3B8';
        ctx.fillText('وقت طويل جدًا', 178, 44);
        ctx.restore();
      }

      const pres = animWindow(t, 192.8, 203.0, 0.42, 0.3);
      if (pres.visible) {
        ctx.save();
        ctx.globalAlpha = pres.alpha;
        ctx.translate(0, pres.slideY);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#DDD6FE';
        drawFittedText(ctx, 'أما الحين... الذكاء الاصطناعي يساعد في:', cx, cy - 148, 860, 800, 28, 20);

        const panels = [
          { title: 'تحليل أجزاء البرنامج', code: 'scan_modules()', col: '#A78BFA', at: 194.2 },
          { title: 'شرح بنية الكود', code: 'explain_logic()', col: '#38BDF8', at: 196.2 },
          { title: 'فهم بعض الأنظمة', code: 'map_systems()', col: '#FBBF24', at: 198.1 },
          { title: 'إعادة كتابة وظائف', code: 'rewrite_fn()', col: '#34D399', at: 200.2 },
        ];
        const cardW = 215;
        const gap = 18;
        const rightMost = cx + (panels.length * cardW + (panels.length - 1) * gap) / 2 - cardW / 2;
        panels.forEach((pn, i) => {
          const pst = staggerIn(t, pn.at, 0.36);
          if (!pst.active) return;
          const x = rightMost - i * (cardW + gap);
          ctx.save();
          ctx.globalAlpha = pres.alpha * pst.alpha;
          ctx.translate(x, cy + 16 + pst.slideY * 0.4);
          ctx.scale(pst.scale * (1 - pres.outP * 0.12), pst.scale * (1 - pres.outP * 0.12));
          drawCard(ctx, -cardW / 2, -92, cardW, 184, 14, 'rgba(26, 20, 52, 0.96)', pn.col, 2.2);
          ctx.direction = 'rtl';
          ctx.fillStyle = '#F8FAFC';
          drawFittedText(ctx, pn.title, 0, -28, cardW - 24, 800, 19, 13);
          drawCard(ctx, -cardW / 2 + 16, 12, cardW - 32, 46, 8, '#0D0B1A', `${pn.col}66`, 1.2);
          ctx.direction = 'ltr';
          ctx.fillStyle = pn.col;
          drawFittedText(ctx, pn.code, 0, 40, cardW - 44, 600, 14, 11, '"JetBrains Mono", monospace');
          ctx.restore();
        });
        ctx.restore();
      }
      break;
    }

    case 'seg-13': {
      // 203.0 - 214.0: 5-step sequential pipeline
      const pipe = animWindow(t, 203.0, 214.0, 0.4, 0.3);
      if (pipe.visible) {
        const steps = [
          { text: '1. ملفات اللعبة', at: 204.2 },
          { text: '2. تحليل بنيتها', at: 206.0 },
          { text: '3. فهم الأنظمة', at: 207.8 },
          { text: '4. إعادة البناء', at: 209.6 },
          { text: '5. نموذج مشابه', at: 211.4 },
        ];
        ctx.save();
        ctx.globalAlpha = pipe.alpha;
        ctx.translate(0, pipe.slideY);
        ctx.textAlign = 'center';
        ctx.font = '800 30px "Cairo", sans-serif';
        ctx.fillStyle = '#93C5FD';
        ctx.fillText('وهنا تظهر المشكلة الحقيقية:', cx, cy - 140);

        const boxW = 192;
        const gap = 22;
        const totalW = steps.length * boxW + (steps.length - 1) * gap;
        const rightEdge = cx + totalW / 2;
        const startX = rightEdge - boxW / 2;
        const endX = startX - (totalW - boxW);

        const prog = clamp((t - 203.4) / 8.8);
        ctx.strokeStyle = 'rgba(96, 165, 250, 0.28)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(startX, cy + 10);
        ctx.lineTo(startX - (totalW - boxW) * prog, cy + 10);
        ctx.stroke();

        // Smooth looping signal orb gliding behind cards along the pipeline
        if (t >= 204.4) {
          drawSmoothPathOrb(ctx, startX, cy + 10, endX, cy + 10, (t - 204.4) * 0.42, 6.5, '#60A5FA', pipe.alpha * 0.92);
        }

        steps.forEach((st, i) => {
          const cst = staggerIn(t, st.at, 0.38);
          if (!cst.active) return;
          const x = rightEdge - i * (boxW + gap) - boxW / 2;
          ctx.save();
          ctx.globalAlpha = pipe.alpha * cst.alpha;
          ctx.translate(x, cy + 10 + cst.slideY * 0.4);
          ctx.scale(cst.scale * (1 - pipe.outP * 0.12), cst.scale * (1 - pipe.outP * 0.12));
          drawCard(
            ctx,
            -boxW / 2,
            -75,
            boxW,
            150,
            12,
            i === 4 ? 'rgba(54, 18, 26, 0.97)' : 'rgba(22, 42, 98, 0.97)',
            i === 4 ? '#F87171' : '#60A5FA',
            2.2
          );
          ctx.fillStyle = '#FFFFFF';
          drawFittedText(ctx, st.text, 0, 8, boxW - 26, 700, 20, 14);
          ctx.restore();
        });
        ctx.restore();
      }
      break;
    }

    case 'seg-14': {
      // 214.0 - 228.5: Clean Non-Overlapping Button Reject (214.0 - 220.45) -> 4-Stage Human Reality (220.5 - 228.5)
      const btn = animWindow(t, 214.0, 220.45, 0.4, 0.28);
      if (btn.visible) {
        const isStamped = t >= 216.8;
        const shake = isStamped && t < 217.25 ? Math.sin(t * 55) * 6 : 0;
        ctx.save();
        ctx.globalAlpha = btn.alpha;
        ctx.translate(cx + shake, cy + btn.slideY);
        ctx.scale(btn.scale, btn.scale);
        drawCard(ctx, -340, -135, 680, 270, 16, 'rgba(20, 20, 24, 0.96)', '#FBBF24', 2);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#F8FAFC';
        drawFittedText(ctx, 'الذكاء الاصطناعي لا يضغط زرًا واحدًا فقط!', 0, -78, 620, 800, 27, 19);

        drawCard(ctx, -185, -26, 370, 62, 12, isStamped ? 'rgba(239,68,68,0.14)' : '#0284C7', isStamped ? '#EF4444' : '#38BDF8', 2);
        ctx.fillStyle = isStamped ? '#FCA5A5' : '#FFFFFF';
        drawFittedText(ctx, 'استخراج لعبة كاملة 1-Click', 0, 11, 336, 800, 21, 15);

        const stp = staggerIn(t, 216.8, 0.32);
        if (stp.active) {
          const strikeP = easeOutCubic(clamp((t - 216.8) / 0.28));
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(-155, 5);
          ctx.lineTo(-155 + 310 * strikeP, 5);
          ctx.stroke();

          ctx.save();
          ctx.globalAlpha = btn.alpha * stp.alpha;
          ctx.translate(0, 82);
          ctx.scale(stp.scale, stp.scale);
          drawCard(ctx, -230, -24, 460, 48, 10, 'rgba(220, 38, 38, 0.22)', '#EF4444', 1.8);
          ctx.fillStyle = '#FCA5A5';
          drawFittedText(ctx, 'النتيجة: غير واقعي — لا يتم بضغطة زر واحدة', 0, 7, 424, 800, 18, 13);
          ctx.restore();
        }
        ctx.restore();
      }

      const bench = animWindow(t, 220.5, 228.5, 0.42, 0.3);
      if (bench.visible) {
        ctx.save();
        ctx.globalAlpha = bench.alpha;
        ctx.translate(0, bench.slideY);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FDE68A';
        drawFittedText(ctx, 'بل العملية تحتاج عملاً فعليًا:', cx, cy - 138, 760, 800, 28, 20);

        const stages = [
          { title: '1. تحليل بشري', sub: 'فهم الترابط', at: 220.65, col: '#FBBF24' },
          { title: '2. تجارب واختبارات', sub: 'تشغيل وملاحظة', at: 222.5, col: '#38BDF8' },
          { title: '3. إعادة برمجة', sub: 'تعديل الأنظمة', at: 224.4, col: '#34D399' },
          { title: '4. قد تفشل أحيانًا', sub: 'تحتاج تصحيحًا', at: 226.2, col: '#F87171' },
        ];
        const cardW = 220;
        const gap = 16;
        const rightMost = cx + (stages.length * cardW + (stages.length - 1) * gap) / 2 - cardW / 2;
        stages.forEach((st, i) => {
          const cst = staggerIn(t, st.at, 0.34);
          if (!cst.active) return;
          const x = rightMost - i * (cardW + gap);
          ctx.save();
          ctx.globalAlpha = bench.alpha * cst.alpha;
          ctx.translate(x, cy + 16 + cst.slideY * 0.4);
          ctx.scale(cst.scale * (1 - bench.outP * 0.12), cst.scale * (1 - bench.outP * 0.12));
          drawCard(ctx, -cardW / 2, -78, cardW, 156, 14, 'rgba(20, 20, 24, 0.96)', st.col, 2);
          ctx.fillStyle = '#F8FAFC';
          drawFittedText(ctx, st.title, 0, -14, cardW - 24, 800, 20, 14);
          ctx.fillStyle = st.col;
          drawFittedText(ctx, st.sub, 0, 28, cardW - 24, 600, 16, 12);
          ctx.restore();
        });
        ctx.restore();
      }
      break;
    }

    case 'seg-15': {
      // 228.5 - 246.5 (100% AUDIO-SYNCED!):
      // Effort Race (228.5 - 235.45) -> Lowering Barrier (235.5 - 242.45) -> Story Bridge (242.5 - 246.5)
      const race = animWindow(t, 228.5, 235.45, 0.42, 0.28);
      if (race.visible) {
        const shrinkP = easeInOutCubic(clamp((t - 231.0) / 3.0));
        ctx.save();
        ctx.globalAlpha = race.alpha;
        ctx.translate(cx, cy + race.slideY);
        ctx.scale(race.scale, race.scale);
        drawCard(ctx, -355, -135, 710, 270, 16, 'rgba(18, 19, 26, 0.96)', '#F59E0B', 2);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FBBF24';
        drawFittedText(ctx, 'تقليص الوقت والجهد بشكل هائل', 0, -82, 650, 800, 28, 20);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#94A3B8';
        drawFittedText(ctx, 'سابقًا (أسابيع طويلة)', 290, -34, 420, 700, 17, 13);
        ctx.fillStyle = '#475569';
        ctx.fillRect(-290, -22, 580, 24);

        ctx.fillStyle = '#FCD34D';
        drawFittedText(ctx, 'مع الذكاء الاصطناعي (ساعات)', 290, 38, 420, 700, 17, 13);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.2)';
        ctx.fillRect(-290, 50, 580, 26);
        const curW = 580 * (1 - shrinkP * 0.78);
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(290 - curW, 50, curW, 26);

        if (t >= 231.5) {
          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          ctx.font = '800 19px "JetBrains Mono", monospace';
          ctx.fillStyle = '#F87171';
          ctx.fillText(`-${Math.round(shrinkP * 85)}% EFFORT`, -284, 69);
          ctx.direction = 'rtl';
        }
        ctx.restore();
      }

      // 235.5 - 242.45: Upgraded Team-to-Solo AI Transformation Montage!
      const bar = animWindow(t, 235.5, 242.45, 0.42, 0.28);
      if (bar.visible) {
        const dropP = easeInOutCubic(clamp((t - 239.4) / 2.2));
        ctx.save();
        ctx.globalAlpha = bar.alpha;
        ctx.translate(cx, cy + bar.slideY);
        ctx.scale(bar.scale, bar.scale);
        drawCard(ctx, -400, -155, 800, 310, 16, 'rgba(18, 19, 26, 0.96)', '#F59E0B', 2);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#F8FAFC';
        drawFittedText(ctx, 'ما كان يتطلب فريقًا متخصصًا... صار أسهل مع الأدوات الحديثة:', 0, -108, 740, 800, 24, 17);

        // Connector line & smooth transfer orb drawn BEFORE cards so orb emerges/enters edges cleanly
        const bridgeSt = staggerIn(t, 238.2, 0.36);
        if (bridgeSt.active) {
          ctx.save();
          ctx.globalAlpha = bar.alpha * bridgeSt.alpha;
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(65, 14);
          ctx.lineTo(-65, 14);
          ctx.stroke();
          drawSmoothPathOrb(ctx, 65, 14, -65, 14, (t - 238.2) * 0.72, 6, '#FBBF24', bar.alpha * bridgeSt.alpha);
          drawCard(ctx, -48, -22, 96, 26, 8, 'rgba(245, 158, 11, 0.16)', '#F59E0B', 1.2);
          ctx.fillStyle = '#FCD34D';
          drawFittedText(ctx, 'تحوّل سريع', 0, -5, 84, 700, 13, 10);
          ctx.restore();
        }

        // Right Card: Past 5-Person Specialist Team + Long Time
        const teamSt = staggerIn(t, 235.6, 0.36);
        if (teamSt.active) {
          ctx.save();
          ctx.globalAlpha = bar.alpha * teamSt.alpha;
          ctx.translate(215, 16);
          ctx.scale(teamSt.scale, teamSt.scale);
          drawCard(ctx, -150, -92, 300, 184, 12, '#0F172A', '#64748B', 1.8);
          ctx.fillStyle = '#CBD5E1';
          drawFittedText(ctx, 'سابقًا: فريق متخصص', 0, -56, 268, 800, 19, 14);

          for (let p = 0; p < 5; p++) {
            const px = (p - 2) * 44;
            ctx.beginPath();
            ctx.arc(px, -16, 10, 0, Math.PI * 2);
            ctx.fillStyle = '#94A3B8';
            ctx.fill();
            drawCard(ctx, px - 12, 0, 24, 24, 6, '#334155', '#64748B', 1);
          }

          drawCard(ctx, -124, 42, 248, 34, 8, 'rgba(100, 116, 139, 0.18)', '#64748B', 1);
          ctx.fillStyle = '#94A3B8';
          drawFittedText(ctx, 'وقت طويل جدًا وخبرة عالية', 0, 64, 230, 700, 15, 11);
          ctx.restore();
        }

        // Left Card: Today Solo Creator + Modern AI Tools + Lowering Experience Barrier
        const soloSt = staggerIn(t, 238.5, 0.38);
        if (soloSt.active) {
          ctx.save();
          ctx.globalAlpha = bar.alpha * soloSt.alpha;
          ctx.translate(-215, 16);
          ctx.scale(soloSt.scale, soloSt.scale);
          drawCard(ctx, -150, -92, 300, 184, 12, 'rgba(30, 20, 12, 0.96)', '#F59E0B', 2);
          ctx.fillStyle = '#FCD34D';
          drawFittedText(ctx, 'الآن: شخص واحد + أدوات حديثة', 0, -56, 268, 800, 19, 14);

          // Single user + 2 glowing AI chips
          ctx.beginPath();
          ctx.arc(72, -16, 12, 0, Math.PI * 2);
          ctx.fillStyle = '#FBBF24';
          ctx.fill();
          drawCard(ctx, 56, 0, 32, 26, 6, '#78350F', '#F59E0B', 1.2);

          drawCard(ctx, -126, -24, 156, 46, 8, 'rgba(56, 189, 248, 0.16)', '#38BDF8', 1.4);
          ctx.fillStyle = '#7DD3FC';
          drawFittedText(ctx, 'AI Tools · أتمتة', -48, 4, 140, 700, 15, 11);

          // Animated lowering barrier meter inside bottom area
          drawCard(ctx, -126, 40, 252, 38, 8, 'rgba(245, 158, 11, 0.12)', '#F59E0B', 1.2);
          ctx.fillStyle = '#1E293B';
          ctx.fillRect(-114, 52, 92, 14);
          const meterW = 92 * (1 - dropP * 0.65);
          ctx.fillStyle = dropP > 0.45 ? '#34D399' : '#EF4444';
          ctx.fillRect(-114, 52, meterW, 14);
          ctx.fillStyle = '#FDE68A';
          drawFittedText(ctx, 'خبرة أقل · وصول أسهل', 48, 64, 140, 700, 15, 11);
          ctx.restore();
        }
        ctx.restore();
      }

      // 242.5 - 246.5: "والحين نصل إلى قصة تثبت إن الموضوع مو مجرد خوف على الإنترنت"
      const br = animWindow(t, 242.5, 246.5, 0.4, 0.28);
      if (br.visible) {
        ctx.save();
        ctx.globalAlpha = br.alpha;
        ctx.translate(cx, cy + br.slideY);
        ctx.scale(br.scale, br.scale);
        drawCard(ctx, -330, -95, 660, 190, 16, 'rgba(20, 16, 26, 0.96)', '#F59E0B', 2.2);
        ctx.textAlign = 'center';
        ctx.font = '800 30px "Cairo", sans-serif';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText('قصة واقعية تثبت أن القلق حقيقي', 0, -18);
        ctx.font = '600 20px "Cairo", sans-serif';
        ctx.fillStyle = '#FBBF24';
        ctx.fillText('ليست مجرد مخاوف نظرية على الإنترنت', 0, 34);
        ctx.restore();
      }
      break;
    }

    case 'seg-16': {
      // 246.5 - 262.5 (100% AUDIO-SYNCED!):
      // (1) Breaking Case Study: Oct 2026 + Digital Sun + Moonlighter (246.5 - 251.15)
      // (2) ReVamp Game Preview + Interactive Public Playtest Click (251.2 - 254.75)
      // (3) 3-Node Natural Playtest Feedback Cycle (254.8 - 262.5)
      const ds = animWindow(t, 246.5, 251.15, 0.4, 0.28);
      if (ds.visible) {
        const tickerP = easeOutCubic(clamp((t - 246.55) / 0.8));
        ctx.save();
        ctx.globalAlpha = ds.alpha;
        ctx.translate(cx, cy + ds.slideY);
        ctx.scale(ds.scale, ds.scale);

        // Top Breaking News Header Strip
        drawCard(ctx, -370, -172, 740, 56, 12, 'rgba(30, 11, 18, 0.96)', '#F43F5E', 1.8);
        ctx.fillStyle = '#F43F5E';
        ctx.fillRect(-356, -120, 712 * tickerP, 3);
        ctx.beginPath();
        ctx.arc(336, -144, 6, 0, Math.PI * 2);
        ctx.fillStyle = Math.floor(t * 4) % 2 === 0 ? '#F43F5E' : '#FDA4AF';
        ctx.fill();
        ctx.direction = 'ltr';
        ctx.textAlign = 'center';
        ctx.font = '800 18px "JetBrains Mono", monospace';
        ctx.fillStyle = '#FDA4AF';
        ctx.fillText('OCTOBER 2026 · DOCUMENTARY CASE STUDY', 0, -138);

        // Right Card: Digital Sun Studio + Rotating Sun Emblem (247.6s)
        const sunSt = staggerIn(t, 247.55, 0.36);
        if (sunSt.active) {
          ctx.save();
          ctx.globalAlpha = ds.alpha * sunSt.alpha;
          ctx.translate(185, 18 + sunSt.slideY * 0.45);
          ctx.scale(sunSt.scale, sunSt.scale);
          drawCard(ctx, -172, -108, 344, 216, 16, 'rgba(22, 12, 18, 0.96)', '#F59E0B', 2);

          // Vector rotating sun emblem
          ctx.save();
          ctx.translate(0, -46);
          ctx.rotate((t - 247.5) * 0.8);
          for (let r = 0; r < 8; r++) {
            const a = (r / 8) * Math.PI * 2;
            ctx.strokeStyle = '#FBBF24';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * 18, Math.sin(a) * 18);
            ctx.lineTo(Math.cos(a) * 26, Math.sin(a) * 26);
            ctx.stroke();
          }
          ctx.restore();
          ctx.beginPath();
          ctx.arc(0, -46, 13, 0, Math.PI * 2);
          ctx.fillStyle = '#F59E0B';
          ctx.fill();

          ctx.direction = 'rtl';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#F8FAFC';
          drawFittedText(ctx, 'استوديو Digital Sun', 0, 14, 304, 900, 28, 18);
          ctx.fillStyle = '#FDE68A';
          drawFittedText(ctx, 'استوديو تطوير ألعاب مستقل', 0, 56, 304, 600, 16, 12);
          ctx.restore();
        }

        // Left Card: Known for Moonlighter (249.2s)
        const mlSt = staggerIn(t, 249.2, 0.36);
        if (mlSt.active) {
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.38)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(12, 18);
          ctx.lineTo(-12, 18);
          ctx.stroke();
          drawSmoothPathOrb(ctx, 12, 18, -12, 18, (t - 249.2) * 1.4, 4.5, '#FBBF24', ds.alpha);

          ctx.save();
          ctx.globalAlpha = ds.alpha * mlSt.alpha;
          ctx.translate(-185, 18 + mlSt.slideY * 0.45);
          ctx.scale(mlSt.scale, mlSt.scale);
          drawCard(ctx, -172, -108, 344, 216, 16, 'rgba(13, 20, 34, 0.96)', '#38BDF8', 2);

          // Vector Moonlighter Shop/Shield Emblem
          drawVectorShield(ctx, 0, -46, 44, '#38BDF8');
          ctx.direction = 'rtl';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#7DD3FC';
          drawFittedText(ctx, 'المعروف بلعبة', 0, 6, 300, 700, 16, 12);
          ctx.direction = 'ltr';
          ctx.font = '900 30px "Outfit", "Cairo", sans-serif';
          ctx.fillStyle = '#F8FAFC';
          ctx.fillText('Moonlighter', 0, 48);
          ctx.restore();
        }
        ctx.restore();
      }

      // (2) ReVamp Showcase & Public Playtest Button Click (251.2 - 254.75)
      const rv = animWindow(t, 251.2, 254.75, 0.38, 0.28);
      if (rv.visible) {
        const clickPhase = clamp((t - 253.0) / 1.1);
        const isClicked = t >= 253.85;
        ctx.save();
        ctx.globalAlpha = rv.alpha;
        ctx.translate(cx, cy + rv.slideY);
        ctx.scale(rv.scale, rv.scale);

        drawCard(ctx, -370, -155, 740, 310, 18, 'rgba(22, 12, 20, 0.96)', '#F43F5E', 2.2);

        // Mini Animated Game Preview Viewport on Left
        drawCard(ctx, -342, -126, 260, 252, 12, '#080D16', '#334155', 1.4);
        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.fillStyle = '#FDA4AF';
        ctx.fillText('REVAMP · BUILD 0.4', -324, -100);
        // Animated action bars + hero sprite inside mini game viewport
        drawCard(ctx, -324, -84, 140, 10, 4, '#1E293B');
        drawCard(ctx, -322, -82, 106, 6, 3, '#F43F5E');
        drawCard(ctx, -324, -68, 100, 8, 4, '#1E293B');
        drawCard(ctx, -322, -66, 78, 4, 2, '#38BDF8');

        const bob = Math.sin((t - 251.2) * 5) * 6;
        drawCard(ctx, -236, -14 + bob, 48, 48, 10, '#F43F5E', '#FDA4AF', 2);
        ctx.strokeStyle = '#FBBF24';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(-212, 10 + bob, 44, -0.6 + (t - 251.2) * 3, 0.8 + (t - 251.2) * 3);
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.fillStyle = '#94A3B8';
        ctx.fillText('PUBLIC DEMO READY', -212, 98);

        // Right side title & playtest CTA
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.font = '900 44px "Outfit", "Cairo", sans-serif';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText('لعبة ReVamp', 135, -74);
        ctx.fillStyle = '#CBD5E1';
        drawFittedText(ctx, 'كان يستعد لإطلاق تجربة عامة للجميع', 135, -22, 390, 700, 21, 14);

        const bSt = staggerIn(t, 252.6, 0.32);
        if (bSt.active) {
          const btnScale = isClicked ? 0.96 + Math.sin((t - 253.85) * 16) * 0.03 : 1;
          ctx.save();
          ctx.globalAlpha = rv.alpha * bSt.alpha;
          ctx.translate(135, 58);
          ctx.scale(bSt.scale * btnScale, bSt.scale * btnScale);

          if (isClicked) {
            const rip = clamp((t - 253.85) / 0.65);
            ctx.strokeStyle = `rgba(74, 222, 128, ${1 - rip})`;
            ctx.lineWidth = 3;
            roundRect(ctx, -185 - rip * 16, -34 - rip * 10, 370 + rip * 32, 68 + rip * 20, 14);
            ctx.stroke();
          }

          drawCard(ctx, -180, -30, 360, 60, 12, isClicked ? '#15803D' : '#16A34A', '#4ADE80', 2);
          ctx.fillStyle = '#FFFFFF';
          drawFittedText(ctx, 'تحميل التجربة العامة · Playtest', 0, 7, 326, 800, 20, 14);

          // Animated cursor moving onto button and clicking
          const curX = 110 - easeOutCubic(clickPhase) * 80;
          const curY = 54 - easeOutCubic(clickPhase) * 34;
          ctx.fillStyle = '#F8FAFC';
          ctx.strokeStyle = '#0F172A';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(curX, curY);
          ctx.lineTo(curX + 16, curY + 11);
          ctx.lineTo(curX + 7, curY + 13);
          ctx.lineTo(curX + 4, curY + 22);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.restore();
        }
        ctx.restore();
      }

      // (3) 3-Stage Natural Playtest Loop (254.8 - 262.5)
      const loopW = animWindow(t, 254.8, 262.5, 0.4, 0.3);
      if (loopW.visible) {
        const dlProg = easeOutCubic(clamp((t - 254.95) / 1.45));
        const loopPhase = (t - 254.8) * 0.62;
        const playSt = staggerIn(t, 256.45, 0.34);
        const fbSt = staggerIn(t, 258.0, 0.36);
        const sealSt = staggerIn(t, 259.9, 0.34);

        ctx.save();
        ctx.globalAlpha = loopW.alpha;
        ctx.translate(cx, cy + loopW.slideY);
        ctx.scale(loopW.scale, loopW.scale);

        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#F8FAFC';
        drawFittedText(ctx, 'الفكرة الطبيعية لتجارب الألعاب:', 0, -172, 680, 800, 26, 18);

        // Connector path triangle between Studio (0, -90), Download (+250, +38), Playtest (-250, +38)
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(95, -80);
        ctx.lineTo(250, -18);
        ctx.stroke();
        drawSmoothPathOrb(ctx, 95, -80, 250, -18, loopPhase, 5.5, '#38BDF8', loopW.alpha);

        if (playSt.active) {
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.38)';
          ctx.beginPath();
          ctx.moveTo(130, 38);
          ctx.lineTo(-130, 38);
          ctx.stroke();
          drawSmoothPathOrb(ctx, 130, 38, -130, 38, loopPhase + 0.33, 5.5, '#FBBF24', loopW.alpha * playSt.alpha);
        }

        if (fbSt.active) {
          ctx.strokeStyle = 'rgba(52, 211, 153, 0.42)';
          ctx.beginPath();
          ctx.moveTo(-250, -18);
          ctx.lineTo(-95, -80);
          ctx.stroke();
          drawSmoothPathOrb(ctx, -250, -18, -95, -80, loopPhase + 0.66, 5.5, '#34D399', loopW.alpha * fbSt.alpha);
        }

        // Top Node: Studio Digital Sun
        drawCard(ctx, -125, -138, 250, 82, 14, 'rgba(22, 12, 18, 0.96)', '#F43F5E', 2);
        ctx.fillStyle = '#FDA4AF';
        drawFittedText(ctx, 'استوديو Digital Sun', 0, -104, 220, 800, 20, 14);
        ctx.fillStyle = '#CBD5E1';
        drawFittedText(ctx, 'ReVamp Demo', 0, -74, 220, 600, 14, 11);

        // Right Node (1): Players Download Build (254.8s)
        drawCard(ctx, 132, -16, 236, 108, 14, 'rgba(11, 22, 38, 0.96)', '#38BDF8', 2);
        ctx.fillStyle = '#7DD3FC';
        drawFittedText(ctx, '1. تحميل النسخة', 250, 18, 210, 800, 19, 14);
        drawCard(ctx, 154, 42, 192, 16, 6, '#0F172A', '#1E3A5F', 1);
        drawCard(ctx, 157, 45, Math.max(8, 186 * dlProg), 10, 4, '#38BDF8');
        ctx.direction = 'ltr';
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.fillStyle = '#BAE6FD';
        ctx.fillText(`${Math.round(dlProg * 100)}% DOWNLOADED`, 250, 76);
        ctx.direction = 'rtl';

        // Left Node (2): Players Play & Test (256.45s)
        if (playSt.active) {
          ctx.save();
          ctx.globalAlpha = loopW.alpha * playSt.alpha;
          ctx.translate(-250, 38 + playSt.slideY * 0.4);
          ctx.scale(playSt.scale, playSt.scale);
          drawCard(ctx, -118, -54, 236, 108, 14, 'rgba(24, 18, 10, 0.96)', '#FBBF24', 2);
          ctx.fillStyle = '#FDE68A';
          drawFittedText(ctx, '2. تجربة اللعب', 0, -16, 210, 800, 19, 14);
          ctx.fillStyle = '#E2E8F0';
          drawFittedText(ctx, 'اكتشاف المزايا والأخطاء', 0, 20, 210, 600, 15, 11);
          ctx.restore();
        }

        // Bottom Return Badge (3): Feedback sent to Studio + "شيء طبيعي جدًا ✓"
        if (fbSt.active) {
          ctx.save();
          ctx.globalAlpha = loopW.alpha * fbSt.alpha;
          ctx.translate(0, 128 + fbSt.slideY * 0.4);
          ctx.scale(fbSt.scale, fbSt.scale);
          drawCard(ctx, -270, -24, 540, 48, 12, 'rgba(10, 32, 26, 0.96)', '#34D399', 1.8);
          drawVectorCheck(ctx, 236, 0, 12, '#34D399');
          ctx.fillStyle = '#6EE7B7';
          drawFittedText(
            ctx,
            sealSt.active ? '3. إرسال الملاحظات للاستوديو · شيء طبيعي جدًا' : '3. إرسال الملاحظات لتحسين اللعبة',
            -14,
            6,
            456,
            700,
            17,
            13
          );
          ctx.restore();
        }

        ctx.restore();
      }
      break;
    }

    case 'seg-17': {
      // 262.5 - 282.2 (100% AUDIO-SYNCED!):
      // (1) Plan Pivot Stamp (262.5 - 265.15)
      // (2) Discord Private Lounge with Super-Smooth Seal & Depth-Fade Exit (265.2 - 271.55)
      // (3) "طيب ليش؟" + 3-Step Threat Pipeline + Clone vs Original Race (271.6 - 282.2)
      const cancel = animWindow(t, 262.5, 265.15, 0.34, 0.25);
      if (cancel.visible) {
        const stamped = t >= 263.1;
        const stampSt = staggerIn(t, 263.1, 0.24);
        const shake = stamped && t < 263.55 ? Math.sin(t * 62) * 5 : 0;

        ctx.save();
        ctx.globalAlpha = cancel.alpha;
        ctx.translate(cx + shake, cy + cancel.slideY);
        ctx.scale(cancel.scale, cancel.scale);

        drawCard(ctx, -340, -135, 680, 270, 16, 'rgba(22, 13, 24, 0.96)', stamped ? '#EF4444' : '#38BDF8', 2.2);

        // Diagonal hazard bars once cancelled
        if (stamped) {
          ctx.save();
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.14)';
          ctx.lineWidth = 10;
          for (let x = -320; x < 340; x += 38) {
            ctx.beginPath();
            ctx.moveTo(x, -125);
            ctx.lineTo(x - 45, 125);
            ctx.stroke();
          }
          ctx.restore();
        }

        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#CBD5E1';
        drawFittedText(ctx, 'لكن الاستوديو غيّر خطته بالكامل!', 0, -82, 620, 800, 27, 18);

        drawCard(ctx, -200, -48, 400, 48, 10, '#0F172A', '#475569', 1.4);
        ctx.fillStyle = '#94A3B8';
        drawFittedText(ctx, 'التجربة العامة للجميع · Public Playtest', 0, -18, 360, 700, 17, 12);

        if (stampSt.active) {
          ctx.save();
          ctx.globalAlpha = cancel.alpha * stampSt.alpha;
          ctx.translate(0, 48);
          ctx.scale(stampSt.scale, stampSt.scale);
          ctx.rotate(-0.06);
          drawCard(ctx, -195, -34, 390, 68, 10, 'rgba(220, 38, 38, 0.96)', '#FCA5A5', 2.4);
          ctx.fillStyle = '#FFFFFF';
          drawFittedText(ctx, 'تم تغيير الخطة · CANCELLED', 0, 8, 356, 900, 24, 16);
          ctx.restore();
        }
        ctx.restore();
      }

      // (2) 265.2 - 271.55: Clean 670px Discord UI + Graceful Seal & Depth-Fade Exit
      if (t >= 265.2 && t < 271.55) {
        const dp = easeOutBack(clamp((t - 265.2) / 0.4));
        const exitStart = 270.65;
        const exitDur = 0.88;
        const exitRaw = clamp((t - exitStart) / exitDur);
        const exitEase = easeInOutCubic(exitRaw);
        const exitAlpha = t >= exitStart ? clamp(1 - Math.pow(exitEase, 1.35)) : 1;
        const winScale = t >= exitStart ? 1 - exitEase * 0.14 : dp;
        const winSlideY = t >= exitStart ? -exitEase * 32 : 0;

        const winW = 670;
        const winH = 356;
        const winX = -winW / 2;
        const winY = -winH / 2 + 4;

        ctx.save();
        ctx.translate(cx, cy + winSlideY);

        // Soft expanding indigo/cyan halo rings on graceful exit (no jarring flat squash!)
        if (t >= exitStart) {
          const ringR = 140 + exitEase * 240;
          ctx.save();
          ctx.globalAlpha = (1 - exitEase) * 0.55;
          ctx.beginPath();
          ctx.arc(0, 0, ringR, 0, Math.PI * 2);
          ctx.strokeStyle = '#818CF8';
          ctx.lineWidth = 3;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(0, 0, ringR * 0.78, 0, Math.PI * 2);
          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.globalAlpha = exitAlpha;
        ctx.scale(winScale, winScale);

        drawCard(ctx, winX, winY, winW, winH, 16, '#313338', '#5865F2', 2);

        const railW = 54;
        const sideW = 168;
        drawCard(ctx, winX + winW - railW, winY, railW, winH, 14, '#1E1F22');
        ctx.fillRect(winX + winW - railW, winY, 14, winH);

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(winX + winW - 4, winY + 24, 4, 30);
        drawCard(ctx, winX + winW - 45, winY + 19, 36, 36, 12, '#5865F2');
        ctx.textAlign = 'center';
        ctx.direction = 'ltr';
        ctx.font = '800 14px "Outfit", sans-serif';
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText('DS', winX + winW - 27, winY + 42);
        drawCard(ctx, winX + winW - 45, winY + 66, 36, 36, 18, '#313338');
        ctx.fillStyle = '#23A55A';
        ctx.fillText('+', winX + winW - 27, winY + 89);

        const sideX = winX + winW - railW - sideW;
        ctx.fillStyle = '#2B2D31';
        ctx.fillRect(sideX, winY + 2, sideW, winH - 4);
        ctx.strokeStyle = 'rgba(0,0,0,0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sideX, winY);
        ctx.lineTo(sideX, winY + winH);
        ctx.stroke();

        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.fillStyle = '#F2F3F5';
        drawFittedText(ctx, 'Digital Sun · ReVamp', sideX + sideW - 12, winY + 27, sideW - 24, 800, 14, 10);
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(sideX + 8, winY + 44, sideW - 16, 1);

        const channels = [
          { name: '# إعلانات-اللعبة', active: false, locked: false, y: 66 },
          { name: '# تجربة-محدودة', active: true, locked: true, y: 102 },
          { name: '# بلاغات-الأخطاء', active: false, locked: true, y: 140 },
          { name: '# نقاش-المطورين', active: false, locked: true, y: 174 },
        ];
        channels.forEach((ch) => {
          if (ch.active) {
            drawCard(ctx, sideX + 6, winY + ch.y - 14, sideW - 12, 30, 6, 'rgba(88, 101, 242, 0.25)', '#5865F2', 1);
          }
          if (ch.locked) {
            drawVectorLock(ctx, sideX + 18, winY + ch.y + 1, 9, ch.active ? '#C7D2FE' : '#64748B', false);
          }
          ctx.fillStyle = ch.active ? '#FFFFFF' : '#949BA4';
          drawFittedText(ctx, ch.name, sideX + sideW - 14, winY + ch.y + 5, sideW - 44, ch.active ? 700 : 600, 13, 10);
        });

        ctx.fillStyle = '#232428';
        ctx.fillRect(sideX, winY + winH - 48, sideW, 46);
        ctx.beginPath();
        ctx.arc(sideX + sideW - 22, winY + winH - 25, 12, 0, Math.PI * 2);
        ctx.fillStyle = '#5865F2';
        ctx.fill();
        ctx.fillStyle = '#F2F3F5';
        drawFittedText(ctx, 'مختبر موثق', sideX + sideW - 40, winY + winH - 21, sideW - 52, 700, 12, 10);

        const chatX = winX;
        const chatW = winW - railW - sideW;
        ctx.fillStyle = '#313338';
        ctx.fillRect(chatX + 2, winY + 2, chatW - 2, 44);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(chatX + 2, winY + 45, chatW - 2, 1);

        drawVectorLock(ctx, chatX + chatW - 20, winY + 23, 10, '#A5B4FC', false);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#F2F3F5';
        drawFittedText(ctx, 'تجربة-محدودة', chatX + chatW - 34, winY + 27, 170, 800, 15, 11);

        drawCard(ctx, chatX + 12, winY + 11, 144, 24, 6, 'rgba(88, 101, 242, 0.22)', '#5865F288', 1);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#C7D2FE';
        drawFittedText(ctx, 'دخول بدعوة خاصة', chatX + 84, winY + 27, 128, 700, 11, 9);

        const messages = [
          {
            at: 266.2,
            author: 'Digital Sun',
            tag: 'DEV',
            tagCol: '#5865F2',
            avatarCol: '#F43F5E',
            text: 'تم قصر تجربة ReVamp داخل مجتمع Discord الخاص',
            y: winY + 66,
          },
          {
            at: 267.6,
            author: 'أحمد · Tester',
            tag: 'موثق',
            tagCol: '#23A55A',
            avatarCol: '#10B981',
            text: 'وصلت النسخة المغلقة، جاري اختبار القتال والحركة',
            y: winY + 138,
          },
          {
            at: 269.0,
            author: 'سارة · Tester',
            tag: 'موثق',
            tagCol: '#23A55A',
            avatarCol: '#F59E0B',
            text: 'بدلًا من فتح نسخة عامة للجميع · التجربة محمية',
            y: winY + 210,
          },
        ];

        messages.forEach((m) => {
          const mst = staggerIn(t, m.at, 0.34);
          if (!mst.active) return;
          ctx.save();
          ctx.globalAlpha = exitAlpha * mst.alpha;
          const slide = mst.slideY;

          ctx.beginPath();
          ctx.arc(chatX + chatW - 28, m.y + 18 + slide, 14, 0, Math.PI * 2);
          ctx.fillStyle = m.avatarCol;
          ctx.fill();

          ctx.textAlign = 'right';
          ctx.fillStyle = '#F2F3F5';
          drawFittedText(ctx, m.author, chatX + chatW - 50, m.y + 13 + slide, 220, 800, 13, 10);

          const authorW = ctx.measureText(m.author).width;
          drawCard(ctx, chatX + chatW - 50 - authorW - 46, m.y - 1 + slide, 40, 18, 5, m.tagCol);
          ctx.textAlign = 'center';
          ctx.font = '800 10px "Cairo", sans-serif';
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(m.tag, chatX + chatW - 50 - authorW - 26, m.y + 11 + slide);

          ctx.textAlign = 'right';
          ctx.fillStyle = '#DBDEE1';
          drawFittedText(ctx, m.text, chatX + chatW - 50, m.y + 36 + slide, chatW - 72, 600, 13, 10);
          ctx.restore();
        });

        drawCard(ctx, chatX + 12, winY + winH - 50, chatW - 24, 36, 10, '#383A40');
        if (t >= 270.0) {
          ctx.textAlign = 'right';
          ctx.fillStyle = '#B5BAC1';
          drawFittedText(ctx, 'Digital Sun يكتب تحديثًا جديدًا...', chatX + chatW - 24, winY + winH - 28, chatW - 86, 600, 12, 10);

          for (let d = 0; d < 3; d++) {
            const dy = Math.sin(t * 9 - d * 0.9) * 3;
            ctx.beginPath();
            ctx.arc(chatX + 30 + d * 10, winY + winH - 32 + dy, 2.8, 0, Math.PI * 2);
            ctx.fillStyle = '#818CF8';
            ctx.fill();
          }
        } else {
          ctx.textAlign = 'right';
          ctx.fillStyle = '#949BA4';
          drawFittedText(ctx, 'الرسائل محصورة لأعضاء #تجربة-محدودة', chatX + chatW - 24, winY + winH - 28, chatW - 48, 600, 12, 10);
        }

        // Smooth Lock-Seal Overlay during the final exit phase (270.65 -> 271.55)
        if (t >= exitStart) {
          const sealPulse = easeOutBack(clamp((t - exitStart) / 0.25));
          ctx.fillStyle = `rgba(17, 19, 38, ${0.42 * (1 - exitEase * 0.5)})`;
          roundRect(ctx, winX, winY, winW, winH, 16);
          ctx.fill();

          ctx.save();
          ctx.scale(sealPulse, sealPulse);
          drawCard(ctx, -120, -48, 240, 96, 14, 'rgba(30, 27, 75, 0.96)', '#818CF8', 2.2);
          drawVectorLock(ctx, 0, -14, 20, '#A5B4FC', false);
          ctx.direction = 'rtl';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#E0E7FF';
          drawFittedText(ctx, 'تجربة محدودة ومحمية', 0, 26, 210, 800, 15, 11);
          ctx.restore();
        }

        ctx.restore();
        ctx.restore();
      }

      // (3) 271.6 - 282.2: "طيب ليش؟" + Connected Threat Pipeline + Clone Race Bar
      const chainW = animWindow(t, 271.6, 282.2, 0.38, 0.3);
      if (chainW.visible) {
        const pipePhase = (t - 271.6) * 0.72;
        ctx.save();
        ctx.globalAlpha = chainW.alpha;
        ctx.translate(cx, cy + chainW.slideY);
        ctx.scale(chainW.scale, chainW.scale);

        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        drawCard(ctx, -280, -178, 560, 52, 12, 'rgba(28, 12, 22, 0.95)', '#F43F5E', 1.8);
        ctx.fillStyle = t < 273.0 ? '#FBBF24' : '#FDA4AF';
        drawFittedText(
          ctx,
          t < 273.0 ? 'طيب ليش؟ ما الذي أثار قلق الاستوديو؟' : 'القلق الحقيقي: تحليل اللعبة واستنساخها!',
          0,
          -145,
          520,
          800,
          23,
          15
        );

        // Animated connecting pipes & flowing threat orbs
        const c2Ready = t >= 275.8;
        const c3Ready = t >= 278.4;
        if (c2Ready) {
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(154, -22);
          ctx.lineTo(120, -22);
          ctx.stroke();
          drawSmoothPathOrb(ctx, 154, -22, 120, -22, pipePhase, 4.5, '#FBBF24', chainW.alpha);
        }
        if (c3Ready) {
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(-120, -22);
          ctx.lineTo(-154, -22);
          ctx.stroke();
          drawSmoothPathOrb(ctx, -120, -22, -154, -22, pipePhase + 0.4, 4.5, '#EF4444', chainW.alpha);
        }

        const chain = [
          { lbl: '1. تحليل بالهندسة العكسية', sub: 'فحص ملفات وبنية اللعبة', col: '#38BDF8', at: 273.2, x: 274 },
          { lbl: '2. إعادة البناء بالـ AI', sub: 'توليد أنظمة مشابهة', col: '#FBBF24', at: 275.8, x: 0 },
          { lbl: '3. نشر نسخة مقلدة!', sub: 'CLONE PUBLISHED', col: '#EF4444', at: 278.4, x: -274 },
        ];
        chain.forEach((ch, idx) => {
          const cst = staggerIn(t, ch.at, 0.36);
          if (!cst.active) return;
          ctx.save();
          ctx.globalAlpha = chainW.alpha * cst.alpha;
          ctx.translate(ch.x, -22 + cst.slideY * 0.4);
          ctx.scale(cst.scale, cst.scale);
          drawCard(ctx, -118, -76, 236, 152, 14, 'rgba(22, 12, 22, 0.96)', ch.col, 2);

          // Live mini-telemetry bar inside each card
          drawCard(ctx, -96, -54, 192, 24, 6, '#090D16', `${ch.col}66`, 1);
          const localBar = easeOutCubic(clamp((t - ch.at) / 1.4));
          drawCard(ctx, -93, -51, Math.max(8, 186 * localBar), 18, 4, `${ch.col}88`);

          ctx.direction = idx === 2 ? 'rtl' : 'rtl';
          ctx.fillStyle = '#F8FAFC';
          drawFittedText(ctx, ch.lbl, 0, 8, 210, 800, 18, 13);
          ctx.fillStyle = ch.col;
          drawFittedText(ctx, ch.sub, 0, 44, 210, 700, 14, 11);
          ctx.restore();
        });

        // Bottom Timeline Race Bar ("قبل صدور اللعبة الأصلية" at 280.0s!)
        const alSt = staggerIn(t, 280.0, 0.34);
        if (alSt.active) {
          const raceP = easeOutCubic(clamp((t - 280.05) / 1.4));
          ctx.save();
          ctx.globalAlpha = chainW.alpha * alSt.alpha;
          ctx.translate(0, 116 + alSt.slideY * 0.4);
          ctx.scale(alSt.scale, alSt.scale);
          drawCard(ctx, -370, -36, 740, 74, 12, 'rgba(32, 12, 18, 0.96)', '#EF4444', 1.8);

          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.fillStyle = '#FCA5A5';
          drawFittedText(ctx, 'النسخة المقلدة تصدر أولًا!', 346, -10, 320, 800, 16, 12);
          ctx.textAlign = 'left';
          ctx.fillStyle = '#94A3B8';
          drawFittedText(ctx, 'اللعبة الأصلية لم تصدر بعد...', -346, -10, 320, 700, 15, 11);

          drawCard(ctx, -346, 10, 692, 14, 6, '#0F172A');
          drawCard(ctx, -344, 12, Math.max(12, 688 * raceP), 10, 4, '#EF4444');
          ctx.restore();
        }
        ctx.restore();
      }
      break;
    }

    case 'seg-18': {
      // 282.2 - 312.2 (100% AUDIO-SYNCED!):
      // (1) Indie Studio Bug-Hunting Radar (282.2 - 289.15)
      // (2) Download Exposure & File Disassembly Breach (289.2 - 297.15)
      // (3) Enhanced Hard-Choice Balance Scale (297.2 - 312.2)
      const dil = animWindow(t, 282.2, 289.15, 0.4, 0.28);
      if (dil.visible) {
        const sweepAngle = (t - 282.2) * 2.1;
        ctx.save();
        ctx.globalAlpha = dil.alpha;
        ctx.translate(cx, cy + dil.slideY);
        ctx.scale(dil.scale, dil.scale);

        drawCard(ctx, -370, -160, 740, 320, 18, 'rgba(11, 16, 27, 0.96)', '#38BDF8', 2.2);
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#7DD3FC';
        drawFittedText(ctx, 'معضلة الاستوديوهات المستقلة', 0, -118, 660, 800, 26, 18);

        // Animated Circular QA Bug Radar on Right Side
        const radX = 195;
        const radY = 18;
        ctx.save();
        ctx.translate(radX, radY);
        ctx.beginPath();
        ctx.arc(0, 0, 88, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(8, 22, 38, 0.95)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, 0, 54, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Sweeping radar cone
        ctx.save();
        ctx.rotate(sweepAngle);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 86, -0.45, 0);
        ctx.closePath();
        ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
        ctx.fill();
        ctx.restore();

        // 3 Detected Bug Dots on Radar
        const bugs = [
          { bx: 36, by: -32, at: 283.6 },
          { bx: -44, by: -18, at: 284.4 },
          { bx: 18, by: 46, at: 285.1 },
        ];
        bugs.forEach((b) => {
          if (t < b.at) return;
          const fixed = t >= b.at + 1.4;
          ctx.beginPath();
          ctx.arc(b.bx, b.by, 6, 0, Math.PI * 2);
          ctx.fillStyle = fixed ? '#34D399' : '#EF4444';
          ctx.fill();
        });
        ctx.restore();

        // Left Side Tester Cards discovering & reporting bugs (285.4s)
        const rSt = staggerIn(t, 285.4, 0.36);
        if (rSt.active) {
          ctx.save();
          ctx.globalAlpha = dil.alpha * rSt.alpha;
          ctx.translate(-120, 16 + rSt.slideY * 0.4);
          ctx.scale(rSt.scale, rSt.scale);
          drawCard(ctx, -215, -94, 430, 188, 14, 'rgba(15, 29, 48, 0.96)', '#38BDF8', 1.8);
          ctx.fillStyle = '#F8FAFC';
          drawFittedText(ctx, 'تحتاج لاعبين لاكتشاف الأخطاء', 0, -42, 390, 800, 22, 15);
          ctx.fillStyle = '#93C5FD';
          drawFittedText(ctx, 'تجربة حقيقية تحسّن توازن وجودة اللعبة', 0, -4, 390, 600, 16, 12);

          drawCard(ctx, -185, 24, 370, 44, 10, 'rgba(16, 185, 129, 0.14)', '#34D399', 1.4);
          drawVectorCheck(ctx, 155, 46, 11, '#34D399');
          ctx.fillStyle = '#6EE7B7';
          drawFittedText(ctx, 'رصد الأخطاء وإصلاحها قبل الإطلاق', -12, 51, 300, 700, 15, 12);
          ctx.restore();
        }
        ctx.restore();
      }

      // (2) 289.2 - 297.15: Download Exposure & X-Ray File Extraction Breach
      const risk = animWindow(t, 289.2, 297.15, 0.4, 0.28);
      if (risk.visible) {
        const isScanning = t >= 291.6;
        const scanLineY = -28 + ((Math.sin(t * 4.4) + 1) / 2) * 58;
        ctx.save();
        ctx.globalAlpha = risk.alpha;
        ctx.translate(cx, cy + risk.slideY);
        ctx.scale(risk.scale, risk.scale);

        drawCard(ctx, -370, -158, 740, 316, 18, 'rgba(30, 12, 20, 0.96)', '#F43F5E', 2.2);
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FDA4AF';
        drawFittedText(ctx, 'لكن مجرد ما تعطيهم نسخة للتنزيل...', 0, -110, 660, 800, 26, 18);

        // Central Unlocked Demo Build Package with X-Ray laser scan
        drawCard(ctx, -185, -52, 370, 74, 12, '#0F172A', isScanning ? '#EF4444' : '#F43F5E', 2);
        drawVectorLock(ctx, 138, -14, 18, '#F87171', true);
        ctx.direction = 'ltr';
        ctx.font = '800 19px "JetBrains Mono", monospace';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText('Demo_Build.exe', -14, -9);

        if (isScanning) {
          ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
          ctx.fillRect(-176, scanLineY, 352, 3);
        }

        // Extracted File Chips + Warning Banner (293.4s)
        const r2 = staggerIn(t, 293.4, 0.36);
        if (r2.active) {
          const chips = [
            { txt: 'Assets & UI', x: 210, col: '#FBBF24' },
            { txt: 'Game Logic', x: 0, col: '#F43F5E' },
            { txt: 'Level Data', x: -210, col: '#38BDF8' },
          ];
          chips.forEach((ch, idx) => {
            const cst = staggerIn(t, 293.4 + idx * 0.25, 0.3);
            if (!cst.active) return;
            ctx.save();
            ctx.globalAlpha = risk.alpha * cst.alpha;
            ctx.translate(ch.x, 58 + cst.slideY * 0.4);
            ctx.scale(cst.scale, cst.scale);
            drawCard(ctx, -84, -18, 168, 36, 8, '#090D16', ch.col, 1.5);
            ctx.direction = 'ltr';
            ctx.font = '700 13px "JetBrains Mono", monospace';
            ctx.fillStyle = ch.col;
            ctx.fillText(ch.txt, 0, 5);
            ctx.restore();
          });

          ctx.direction = 'rtl';
          ctx.fillStyle = '#FCA5A5';
          drawFittedText(ctx, 'تفتح احتمال تحليل ملفاتها وإعادة بنائها!', 0, 122 + r2.slideY * 0.3, 640, 800, 21, 15);
        }
        ctx.restore();
      }

      // (3) 297.2 - 312.2: Enhanced Hard-Choice Balance Scale
      const scl = animWindow(t, 297.2, 312.2, 0.44, 0.32);
      if (scl.visible) {
        ctx.save();
        ctx.globalAlpha = scl.alpha;
        ctx.translate(0, scl.slideY);
        ctx.textAlign = 'center';
        ctx.font = '800 30px "Cairo", sans-serif';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(
          t >= 308.0 ? 'خيار صعب بين الانتشار والحماية!' : 'وهنا خيار صعب أمام الاستوديو:',
          cx,
          cy - 172
        );

        const baseY = cy + 148;
        const baseEnter = easeOutBack(clamp((t - 297.2) / 0.45));
        const pillarH = 195 * easeOutCubic(clamp((t - 297.4) / 0.55));
        const pivotY = baseY - 62 - pillarH;

        ctx.save();
        ctx.translate(cx, baseY);
        ctx.scale(baseEnter * (1 - scl.outP * 0.1), baseEnter * (1 - scl.outP * 0.1));
        ctx.beginPath();
        ctx.arc(0, 0, 68, Math.PI, 0);
        ctx.closePath();
        const baseGrad = ctx.createLinearGradient(0, -68, 0, 0);
        baseGrad.addColorStop(0, '#38BDF8');
        baseGrad.addColorStop(1, '#0369A1');
        ctx.fillStyle = baseGrad;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#7DD3FC';
        ctx.stroke();
        drawCard(ctx, -84, -4, 168, 12, 6, '#0F172A', '#38BDF8', 1.5);
        ctx.restore();

        if (pillarH > 2) {
          ctx.strokeStyle = '#94A3B8';
          ctx.lineWidth = 8;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(cx, baseY - 66);
          ctx.lineTo(cx, pivotY);
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(cx, pivotY, 10, 0, Math.PI * 2);
          ctx.fillStyle = '#FBBF24';
          ctx.fill();
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = '#0F172A';
          ctx.stroke();
        }

        const beamSt = staggerIn(t, 298.4, 0.38);
        if (beamSt.active) {
          let tilt = 0;
          if (t >= 299.8 && t < 303.6) {
            tilt = 0.14 * easeOutCubic((t - 299.8) / 0.7);
          } else if (t >= 303.6) {
            tilt = 0.14 - 0.24 * easeOutCubic(clamp((t - 303.6) / 0.9)) + Math.sin((t - 304.6) * 1.8) * 0.065;
          }

          const beamHalfW = 245 * clamp(beamSt.scale);
          const rightTipX = cx + Math.cos(tilt) * beamHalfW;
          const rightTipY = pivotY + Math.sin(tilt) * beamHalfW;
          const leftTipX = cx - Math.cos(tilt) * beamHalfW;
          const leftTipY = pivotY - Math.sin(tilt) * beamHalfW;

          ctx.strokeStyle = '#CBD5E1';
          ctx.lineWidth = 7;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(leftTipX, leftTipY);
          ctx.lineTo(rightTipX, rightTipY);
          ctx.stroke();

          [
            [rightTipX, rightTipY],
            [leftTipX, leftTipY],
          ].forEach(([tx, ty]) => {
            ctx.beginPath();
            ctx.arc(tx, ty, 6, 0, Math.PI * 2);
            ctx.fillStyle = '#38BDF8';
            ctx.fill();
          });

          const rpSt = staggerIn(t, 299.8, 0.38);
          if (rpSt.active) {
            const panY = rightTipY + 84;
            ctx.save();
            ctx.globalAlpha = scl.alpha * rpSt.alpha;
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.7)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(rightTipX, rightTipY);
            ctx.lineTo(rightTipX - 90, panY);
            ctx.moveTo(rightTipX, rightTipY);
            ctx.lineTo(rightTipX + 90, panY);
            ctx.stroke();
            drawCard(ctx, rightTipX - 130, panY, 260, 94, 12, 'rgba(15, 23, 42, 0.96)', '#38BDF8', 2);
            ctx.textAlign = 'center';
            ctx.fillStyle = '#7DD3FC';
            drawFittedText(ctx, 'توسيع تجربة اللعب', rightTipX, panY + 32, 232, 800, 19, 14);
            ctx.fillStyle = '#E2E8F0';
            drawFittedText(ctx, 'تكسب انتشارًا أكبر وملاحظات', rightTipX, panY + 64, 232, 600, 15, 11);
            ctx.restore();
          }

          const lpSt = staggerIn(t, 303.6, 0.38);
          if (lpSt.active) {
            const panY = leftTipY + 84;
            ctx.save();
            ctx.globalAlpha = scl.alpha * lpSt.alpha;
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.7)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(leftTipX, leftTipY);
            ctx.lineTo(leftTipX - 90, panY);
            ctx.moveTo(leftTipX, leftTipY);
            ctx.lineTo(leftTipX + 90, panY);
            ctx.stroke();
            drawCard(ctx, leftTipX - 130, panY, 260, 94, 12, 'rgba(30, 15, 24, 0.96)', '#F43F5E', 2);
            drawVectorShield(ctx, leftTipX + 96, panY + 30, 16, '#F43F5E');
            ctx.textAlign = 'center';
            ctx.fillStyle = '#FDA4AF';
            drawFittedText(ctx, 'تقليل الوصول للنسخة', leftTipX - 10, panY + 32, 200, 800, 19, 14);
            ctx.fillStyle = '#E2E8F0';
            drawFittedText(ctx, 'عشان تحمي المشروع', leftTipX, panY + 64, 232, 600, 15, 11);
            ctx.restore();
          }
        }
        ctx.restore();
      }
      break;
    }

    case 'seg-19': {
      // 312.2 - 333.8: Question & "لا!" (312.2 - 316.95) -> Compare (317.0 - 325.75) -> IP Shield (325.8 - 333.8)
      const q = animWindow(t, 312.2, 316.95, 0.4, 0.28);
      if (q.visible) {
        ctx.save();
        ctx.globalAlpha = q.alpha;
        ctx.translate(cx, cy + q.slideY);
        ctx.scale(q.scale, q.scale);
        ctx.textAlign = 'center';
        ctx.font = '800 36px "Cairo", sans-serif';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText('هل صار الذكاء الاصطناعي عدوًا للمبرمجين؟', 0, -45);

        const nSt = staggerIn(t, 314.8, 0.34);
        if (nSt.active) {
          ctx.save();
          ctx.globalAlpha = q.alpha * nSt.alpha;
          ctx.translate(0, 42);
          ctx.scale(nSt.scale, nSt.scale);
          drawCard(ctx, -110, -42, 220, 84, 14, 'rgba(16, 185, 129, 0.2)', '#10B981', 2.5);
          ctx.font = '900 44px "Cairo", sans-serif';
          ctx.fillStyle = '#34D399';
          ctx.fillText('لا!', 0, 14);
          ctx.restore();
        }
        ctx.restore();
      }

      const cmp = animWindow(t, 317.0, 325.75, 0.42, 0.28);
      if (cmp.visible) {
        ctx.save();
        ctx.globalAlpha = cmp.alpha;
        ctx.translate(0, cmp.slideY);
        ctx.textAlign = 'center';
        ctx.font = '800 28px "Cairo", sans-serif';
        ctx.fillStyle = '#CBD5E1';
        ctx.fillText('الفرق واضح بين حالتين:', cx, cy - 145);

        ctx.save();
        ctx.translate(cx + 195, cy + 12);
        ctx.scale(cmp.scale, cmp.scale);
        drawCard(ctx, -170, -105, 340, 210, 14, 'rgba(6, 35, 28, 0.96)', '#10B981', 2.2);
        drawCard(ctx, -78, -82, 156, 30, 8, 'rgba(16, 185, 129, 0.2)', '#10B981', 1);
        ctx.fillStyle = '#6EE7B7';
        drawFittedText(ctx, 'مسار إبداعي', 0, -62, 136, 700, 14, 11);
        drawFittedText(ctx, 'بناء لعبة أصلية', 0, -6, 300, 800, 26, 18);
        ctx.fillStyle = '#E2E8F0';
        drawFittedText(ctx, 'مطور مبدع يستفيد من التقنية', 0, 46, 300, 600, 19, 14);
        ctx.restore();

        const rSt = staggerIn(t, 321.2, 0.38);
        if (rSt.active) {
          ctx.save();
          ctx.globalAlpha = cmp.alpha * rSt.alpha;
          ctx.translate(cx - 195, cy + 12 + rSt.slideY * 0.4);
          ctx.scale(rSt.scale * (1 - cmp.outP * 0.12), rSt.scale * (1 - cmp.outP * 0.12));
          drawCard(ctx, -170, -105, 340, 210, 14, 'rgba(40, 12, 18, 0.96)', '#F43F5E', 2.2);
          drawCard(ctx, -78, -82, 156, 30, 8, 'rgba(244, 63, 94, 0.2)', '#F43F5E', 1);
          ctx.fillStyle = '#FDA4AF';
          drawFittedText(ctx, 'مخالفة حقوق', 0, -62, 136, 700, 14, 11);
          drawFittedText(ctx, 'إعادة إنتاج دون إذن', 0, -6, 300, 800, 26, 18);
          ctx.fillStyle = '#E2E8F0';
          drawFittedText(ctx, 'نسخ تعب ومجهود الآخرين', 0, 46, 300, 600, 19, 14);
          ctx.restore();
        }
        ctx.restore();
      }

      const ip = animWindow(t, 325.8, 333.8, 0.42, 0.3);
      if (ip.visible) {
        ctx.save();
        ctx.globalAlpha = ip.alpha;
        ctx.translate(cx, cy + ip.slideY);
        ctx.scale(ip.scale, ip.scale);
        drawCard(ctx, -350, -135, 700, 270, 16, 'rgba(18, 14, 24, 0.96)', '#F43F5E', 2.2);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#6EE7B7';
        drawFittedText(ctx, 'الأول: مطور مبدع يبني مستقبله', 0, -74, 640, 800, 28, 20);

        const sSt = staggerIn(t, 329.2, 0.38);
        if (sSt.active) {
          ctx.save();
          ctx.globalAlpha = ip.alpha * sSt.alpha;
          ctx.translate(0, 32);
          ctx.scale(sSt.scale, sSt.scale);
          drawCard(ctx, -290, -58, 580, 116, 12, 'rgba(244, 63, 94, 0.16)', '#F43F5E', 2);
          drawVectorShield(ctx, 0, -24, 19, '#FDA4AF');
          ctx.fillStyle = '#FDA4AF';
          drawFittedText(ctx, 'الثاني: مشكلات حقوق الملكية الفكرية', 0, 30, 530, 800, 25, 17);
          ctx.restore();
        }
        ctx.restore();
      }
      break;
    }

    case 'seg-20': {
      // 333.8 - 363.2 (100% AUDIO-SYNCED!):
      // Claude Code (333.8 - 339.95) -> Renamed Blocked (340.0 - 342.75) -> Balance Policy (342.8 - 352.45) -> Core Equation (352.5 - 363.2)
      const c1 = animWindow(t, 333.8, 339.95, 0.4, 0.26);
      if (c1.visible) {
        ctx.save();
        ctx.globalAlpha = c1.alpha;
        ctx.translate(cx, cy + c1.slideY);
        ctx.scale(c1.scale, c1.scale);
        drawCard(ctx, -345, -135, 690, 270, 16, 'rgba(22, 17, 14, 0.96)', '#F59E0B', 2.2);
        ctx.textAlign = 'center';

        ctx.save();
        ctx.translate(0, -76);
        ctx.rotate(localT * 0.45);
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        for (let r = 0; r < 8; r++) {
          ctx.rotate(Math.PI / 4);
          ctx.beginPath();
          ctx.moveTo(0, 6);
          ctx.lineTo(0, 22);
          ctx.stroke();
        }
        ctx.restore();

        ctx.direction = 'ltr';
        ctx.font = '800 28px "Outfit", sans-serif';
        ctx.fillStyle = '#FDE68A';
        ctx.fillText('Anthropic · Claude Code', 0, -18);
        ctx.direction = 'rtl';

        const rSt = staggerIn(t, 337.0, 0.36);
        if (rSt.active) {
          ctx.save();
          ctx.globalAlpha = c1.alpha * rSt.alpha;
          ctx.scale(rSt.scale, rSt.scale);
          ctx.font = '700 23px "Cairo", sans-serif';
          ctx.fillStyle = '#F8FAFC';
          ctx.fillText('توجيهات تمنع إعادة إنشاء لعبة محددة لشخص آخر', 0, 42);
          ctx.restore();
        }
        ctx.restore();
      }

      const c2 = animWindow(t, 340.0, 342.75, 0.36, 0.25);
      if (c2.visible) {
        ctx.save();
        ctx.globalAlpha = c2.alpha;
        ctx.translate(cx, cy + c2.slideY);
        ctx.scale(c2.scale, c2.scale);
        drawCard(ctx, -365, -130, 730, 260, 16, 'rgba(24, 14, 18, 0.96)', '#F43F5E', 2.2);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FDA4AF';
        drawFittedText(ctx, 'حتى لو تغير اسم اللعبة!', 0, -76, 660, 800, 25, 18);

        drawCard(ctx, 115, -28, 210, 64, 10, '#0F172A', '#38BDF8', 1.5);
        ctx.fillStyle = '#7DD3FC';
        drawFittedText(ctx, 'لعبة أصلية', 220, 10, 185, 700, 18, 14);

        drawCard(ctx, -325, -28, 210, 64, 10, '#1F1216', '#EF4444', 1.5);
        ctx.fillStyle = '#FCA5A5';
        drawFittedText(ctx, 'نسخة باسم جديد', -220, 10, 185, 700, 18, 14);

        drawCard(ctx, -95, -20, 190, 48, 10, 'rgba(239, 68, 68, 0.22)', '#EF4444', 1.8);
        ctx.fillStyle = '#FCA5A5';
        drawFittedText(ctx, 'محظور · BLOCKED', 0, 10, 168, 800, 17, 13);

        ctx.fillStyle = '#CBD5E1';
        drawFittedText(ctx, 'السياسة تمنع استنساخ نفس التجربة بعينها', 0, 88, 660, 600, 18, 14);
        ctx.restore();
      }

      const c3 = animWindow(t, 342.8, 352.45, 0.42, 0.28);
      if (c3.visible) {
        ctx.save();
        ctx.globalAlpha = c3.alpha;
        ctx.translate(0, c3.slideY);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FDE68A';
        drawFittedText(ctx, 'التعديل الجديد: توازن أفضل', cx, cy - 145, 700, 800, 28, 20);

        ctx.save();
        ctx.translate(cx + 195, cy + 12);
        ctx.scale(c3.scale, c3.scale);
        drawCard(ctx, -170, -100, 340, 200, 14, 'rgba(30, 14, 18, 0.96)', '#F43F5E', 2);
        drawVectorShield(ctx, 0, -56, 22, '#FDA4AF');
        ctx.fillStyle = '#FDA4AF';
        drawFittedText(ctx, 'حماية الألعاب الأصلية', 0, -4, 300, 800, 24, 17);
        ctx.fillStyle = '#E2E8F0';
        drawFittedText(ctx, 'منع النسخ المباشر', 0, 42, 300, 600, 18, 14);
        ctx.restore();

        const p2St = staggerIn(t, 347.8, 0.38);
        if (p2St.active) {
          ctx.save();
          ctx.globalAlpha = c3.alpha * p2St.alpha;
          ctx.translate(cx - 195, cy + 12 + p2St.slideY * 0.4);
          ctx.scale(p2St.scale * (1 - c3.outP * 0.12), p2St.scale * (1 - c3.outP * 0.12));
          drawCard(ctx, -170, -100, 340, 200, 14, 'rgba(8, 34, 26, 0.96)', '#10B981', 2);
          drawVectorCheck(ctx, 0, -56, 13, '#6EE7B7');
          ctx.fillStyle = '#6EE7B7';
          drawFittedText(ctx, 'ألعاب مستوحاة جديدة', 0, -4, 300, 800, 24, 17);
          ctx.fillStyle = '#E2E8F0';
          drawFittedText(ctx, 'السماح بالإلهام والأسلوب', 0, 42, 300, 600, 18, 14);
          ctx.restore();
        }
        ctx.restore();
      }

      const c4 = animWindow(t, 352.5, 363.2, 0.42, 0.3);
      if (c4.visible) {
        ctx.save();
        ctx.globalAlpha = c4.alpha;
        ctx.translate(cx, cy + c4.slideY);
        ctx.scale(c4.scale, c4.scale);
        drawCard(ctx, -390, -135, 780, 270, 16, 'rgba(22, 17, 14, 0.96)', '#F59E0B', 2.2);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#F8FAFC';
        drawFittedText(ctx, 'السؤال الصعب لأي أداة ذكاء اصطناعي:', 0, -78, 710, 800, 26, 19);

        drawCard(ctx, 45, -26, 310, 96, 12, 'rgba(16, 185, 129, 0.16)', '#10B981', 1.8);
        ctx.fillStyle = '#6EE7B7';
        drawFittedText(ctx, 'مساعدة الناس على الإبداع', 200, 26, 280, 800, 21, 15);

        const sSt = staggerIn(t, 358.2, 0.38);
        if (sSt.active) {
          ctx.save();
          ctx.globalAlpha = c4.alpha * sSt.alpha;
          ctx.translate(-200, 22);
          ctx.scale(sSt.scale, sSt.scale);
          drawCard(ctx, -155, -48, 310, 96, 12, 'rgba(244, 63, 94, 0.16)', '#F43F5E', 1.8);
          ctx.fillStyle = '#FDA4AF';
          drawFittedText(ctx, 'دون نسخ أعمال الآخرين', 0, 6, 280, 800, 21, 15);
          ctx.restore();
        }
        ctx.restore();
      }
      break;
    }

    case 'seg-21': {
      // 363.2 - 377.2: Full Motion Graphics Overhaul!
      // (1) Golden AI Toolset Core & 4 Orbiting Nodes (363.2 - 368.15)
      const g1 = animWindow(t, 363.2, 368.15, 0.42, 0.28);
      if (g1.visible) {
        ctx.save();
        ctx.globalAlpha = g1.alpha;
        ctx.translate(cx, cy + g1.slideY);
        ctx.scale(g1.scale, g1.scale);

        // Rotating concentric golden halos
        const spin = (t - 363.2) * 0.45;
        ctx.save();
        ctx.rotate(spin);
        ctx.beginPath();
        ctx.arc(0, 0, 138, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
        ctx.lineWidth = 2;
        ctx.setLineDash([12, 10]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        ctx.save();
        ctx.rotate(-spin * 1.3);
        ctx.beginPath();
        ctx.arc(0, 0, 108, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();

        // 4 Orbiting Dev Capability Nodes connected to Center Core
        const devNodes = [
          { label: 'تسريع البرمجة', x: 280, y: -96, col: '#FBBF24' },
          { label: 'نماذج أولية ذكية', x: -280, y: -96, col: '#38BDF8' },
          { label: 'اكتشاف الأخطاء', x: 280, y: 96, col: '#34D399' },
          { label: 'توسيع الإبداع', x: -280, y: 96, col: '#A78BFA' },
        ];
        devNodes.forEach((nd, idx) => {
          const nst = staggerIn(t, 365.4 + idx * 0.22, 0.34);
          ctx.save();
          ctx.strokeStyle = `${nd.col}44`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(nd.x, nd.y);
          ctx.stroke();
          drawSmoothPathOrb(ctx, 0, 0, nd.x, nd.y, (t - 363.2) * 0.75 + idx * 0.25, 4.5, nd.col, g1.alpha);

          if (nst.active) {
            ctx.globalAlpha = g1.alpha * nst.alpha;
            ctx.translate(nd.x, nd.y + nst.slideY * 0.4);
            ctx.scale(nst.scale, nst.scale);
            drawCard(ctx, -108, -32, 216, 64, 12, 'rgba(18, 16, 12, 0.96)', nd.col, 1.8);
            const nodeStart = 365.4 + idx * 0.22;
            drawWordByWordRTL(ctx, nd.label, 0, 6, 190, 700, 17, 13, t, nodeStart, nodeStart + 0.65, 'center', '#F8FAFC', nd.col);
          }
          ctx.restore();
        });

        // Central Golden AI Core Card (text begins immediately with card entrance!)
        drawCard(ctx, -162, -88, 324, 176, 18, 'rgba(24, 19, 9, 0.97)', '#FBBF24', 2.4);
        drawWordByWordRTL(ctx, 'من أعظم الأدوات', 0, -26, 290, 900, 30, 20, t, 363.4, 365.65, 'center', '#FBBF24', '#FEF3C7');
        drawWordByWordRTL(ctx, 'لمطوري الألعاب المبدعين', 0, 20, 290, 700, 20, 14, t, 365.5, 367.7, 'center', '#F8FAFC', '#FBBF24');
        ctx.direction = 'ltr';
        ctx.textAlign = 'center';
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.fillStyle = '#FDE68A';
        ctx.fillText('AI · CREATIVE ACCELERATOR', 0, 56);
        ctx.restore();
      }

      // (2) Neutrality Precision Lens ("المشكلة مو في استخدامه") (368.2 - 372.15)
      const g2 = animWindow(t, 368.2, 372.15, 0.4, 0.28);
      if (g2.visible) {
        const dialAngle = (t - 368.2) * 0.9;
        const pulse = 0.5 + 0.5 * Math.sin((t - 368.2) * 5);
        const expandG2 = easeInOutCubic(clamp((t - 370.0) / 0.35));
        const g2H = 132 + expandG2 * 84;
        const g2Top = -66 - expandG2 * 42;

        ctx.save();
        ctx.globalAlpha = g2.alpha;
        ctx.translate(cx, cy + g2.slideY);
        ctx.scale(g2.scale, g2.scale);

        // Rotating calibration lens ring
        ctx.save();
        ctx.rotate(dialAngle);
        for (let tick = 0; tick < 16; tick++) {
          const a = (tick / 16) * Math.PI * 2;
          ctx.strokeStyle = tick % 4 === 0 ? '#38BDF8' : 'rgba(56, 189, 248, 0.32)';
          ctx.lineWidth = tick % 4 === 0 ? 3 : 1.5;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 142, Math.sin(a) * 142);
          ctx.lineTo(Math.cos(a) * 158, Math.sin(a) * 158);
          ctx.stroke();
        }
        ctx.restore();

        drawCard(ctx, -320, g2Top, 640, g2H, 16, 'rgba(11, 18, 30, 0.97)', '#38BDF8', 2.2);

        // Clean check badge on top-right
        drawVectorCheck(ctx, 250, g2Top + 68, 22 + pulse * 1.5, '#34D399');

        drawWordByWordRTL(ctx, 'المشكلة ليست في استخدام التقنية', -24, g2Top + 76, 490, 900, 31, 20, t, 368.2, 370.4, 'center', '#7DD3FC', '#F8FAFC');

        // Bottom twin rectangular readouts enter smoothly WITH their words at 370.05s & 370.65s!
        const b1St = staggerIn(t, 370.05, 0.3);
        if (b1St.active) {
          ctx.save();
          ctx.globalAlpha = g2.alpha * b1St.alpha;
          ctx.translate(150, 51 + b1St.slideY * 0.3);
          ctx.scale(b1St.scale, b1St.scale);
          drawCard(ctx, -128, -27, 256, 54, 10, 'rgba(16, 185, 129, 0.14)', '#10B981', 1.4);
          drawWordByWordRTL(ctx, 'التقنية نفسها أداة محايدة', 0, 5, 232, 700, 16, 12, t, 370.1, 371.4, 'center', '#6EE7B7', '#FFFFFF');
          ctx.restore();
        }

        const b2St = staggerIn(t, 370.65, 0.3);
        if (b2St.active) {
          ctx.save();
          ctx.globalAlpha = g2.alpha * b2St.alpha;
          ctx.translate(-150, 51 + b2St.slideY * 0.3);
          ctx.scale(b2St.scale, b2St.scale);
          drawCard(ctx, -128, -27, 256, 54, 10, 'rgba(56, 189, 248, 0.14)', '#38BDF8', 1.4);
          drawWordByWordRTL(ctx, 'الاستخدام البنّاء مشروع', 0, 5, 232, 700, 16, 12, t, 370.7, 371.9, 'center', '#BAE6FD', '#FFFFFF');
          ctx.restore();
        }
        ctx.restore();
      }

      // (3) Effort Shield vs Exploitation Red-Line Confrontation (372.2 - 377.2)
      const g3 = animWindow(t, 372.2, 377.2, 0.4, 0.3);
      if (g3.visible) {
        const stamped = t >= 373.8;
        const stampSt = staggerIn(t, 373.8, 0.28);
        const shake = stamped && t < 374.25 ? Math.sin(t * 60) * 5 : 0;

        ctx.save();
        ctx.globalAlpha = g3.alpha;
        ctx.translate(cx + shake, cy + g3.slideY);
        ctx.scale(g3.scale, g3.scale);

        // Top headline bar (word-by-word synced with narrator!)
        drawCard(ctx, -350, -172, 700, 62, 12, 'rgba(24, 12, 16, 0.95)', stamped ? '#EF4444' : '#F59E0B', 1.8);
        drawWordByWordRTL(ctx, 'المشكلة الحقيقية: استغلال تعب غيرك دون حق!', 0, -134, 650, 800, 26, 17, t, 372.2, 376.4, 'center', '#F8FAFC', '#FBBF24');

        // Right Card: Original Developer Effort
        drawCard(ctx, 132, -76, 250, 178, 14, 'rgba(20, 18, 10, 0.96)', '#FBBF24', 2);
        drawWordByWordRTL(ctx, 'تعب المطور الأصلي', 257, -28, 220, 800, 20, 14, t, 372.25, 373.7, 'center', '#FBBF24', '#FFFFFF');
        ctx.direction = 'ltr';
        ctx.textAlign = 'center';
        ctx.font = '800 28px "JetBrains Mono", monospace';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText('365 DAYS', 257, 18);
        const rightSubSt = staggerIn(t, 373.5, 0.28);
        if (rightSubSt.active) {
          ctx.save();
          ctx.globalAlpha = g3.alpha * rightSubSt.alpha;
          drawWordByWordRTL(ctx, 'جهد وابتكار وحقوق', 257, 62, 220, 600, 15, 12, t, 373.55, 375.0, 'center', '#FDE68A', '#FFFFFF');
          ctx.restore();
        }

        // Left Card: Exploitation Attempt enters cleanly at 373.35s WITH its spoken text!
        const leftCardSt = staggerIn(t, 373.35, 0.34);
        if (leftCardSt.active) {
          ctx.save();
          ctx.globalAlpha = g3.alpha * leftCardSt.alpha;
          ctx.translate(-257, 13 + leftCardSt.slideY * 0.4);
          ctx.scale(leftCardSt.scale, leftCardSt.scale);
          drawCard(ctx, -125, -89, 250, 178, 14, 'rgba(38, 11, 16, 0.96)', '#EF4444', 2);
          drawWordByWordRTL(ctx, 'استغلال دون حق', 0, -41, 220, 800, 20, 14, t, 373.4, 375.2, 'center', '#FCA5A5', '#FFFFFF');
          ctx.direction = 'ltr';
          ctx.textAlign = 'center';
          ctx.font = '800 28px "JetBrains Mono", monospace';
          ctx.fillStyle = '#EF4444';
          ctx.fillText('NO CREDIT', 0, 5);
          const leftSubSt = staggerIn(t, 374.75, 0.28);
          if (leftSubSt.active) {
            ctx.save();
            ctx.globalAlpha = g3.alpha * leftCardSt.alpha * leftSubSt.alpha;
            drawWordByWordRTL(ctx, 'نسخ وسلب للجهد', 0, 49, 220, 600, 15, 12, t, 374.8, 376.2, 'center', '#FECACA', '#FFFFFF');
            ctx.restore();
          }
          ctx.restore();

          // Energy beam between them (blocked at center once shield slams down at 373.8s!)
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.4)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(130, 12);
          ctx.lineTo(stamped ? 18 : -130, 12);
          ctx.stroke();
          if (!stamped) {
            drawSmoothPathOrb(ctx, 130, 12, -130, 12, (t - 373.35) * 1.5, 5, '#EF4444', g3.alpha);
          }
        }

        // Center Shield & "خط أحمر!" Barrier (373.8s)
        if (stampSt.active) {
          ctx.save();
          ctx.globalAlpha = g3.alpha * stampSt.alpha;
          ctx.scale(stampSt.scale, stampSt.scale);
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(0, -86);
          ctx.lineTo(0, 110);
          ctx.stroke();

          drawCard(ctx, -74, -44, 148, 112, 14, 'rgba(15, 23, 42, 0.98)', '#FBBF24', 2.2);
          drawVectorShield(ctx, 0, -4, 40, '#FBBF24');
          drawWordByWordRTL(ctx, 'خط أحمر!', 0, 50, 130, 900, 18, 14, t, 373.85, 374.6, 'center', '#FCA5A5', '#FFFFFF');
          ctx.restore();
        }
        ctx.restore();
      }
      break;
    }

    case 'seg-22': {
      // 377.2 - 394.18 (100% AUDIO-SYNCED + WORD-BY-WORD REVEAL!):
      // Debate Arena Poll (377.2 - 384.45) -> YouTube 16:9 Watch & Comments (384.5 - 388.85) -> Salam Outro (388.9 - 394.18)
      const poll = animWindow(t, 377.2, 384.45, 0.4, 0.3);
      if (poll.visible) {
        ctx.save();
        ctx.globalAlpha = poll.alpha;
        ctx.translate(0, poll.slideY);
        ctx.textAlign = 'center';
        drawCard(ctx, cx - 220, cy - 172, 440, 52, 12, 'rgba(15, 23, 42, 0.94)', '#FBBF24', 1.8);
        drawWordByWordRTL(ctx, 'والحين أبي أسألك سؤال:', cx, cy - 139, 400, 800, 26, 18, t, 377.2, 378.85, 'center', '#FDE68A', '#FFFFFF');

        // Center VS Medallion
        ctx.save();
        ctx.translate(cx, cy + 6);
        ctx.rotate((t - 377.2) * 0.7);
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI, true);
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI, false);
        ctx.strokeStyle = '#F43F5E';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();

        drawCard(ctx, cx - 26, cy - 20, 52, 52, 26, '#0F172A', '#FBBF24', 2);
        ctx.direction = 'ltr';
        ctx.font = '900 18px "JetBrains Mono", monospace';
        ctx.fillStyle = '#FBBF24';
        ctx.fillText('VS', cx, cy + 12);
        ctx.direction = 'rtl';

        const o1 = staggerIn(t, 379.0, 0.36);
        const bar1 = o1.active ? easeOutCubic(clamp((t - 379.1) / 1.1)) : 0;
        if (o1.active) {
          ctx.save();
          ctx.globalAlpha = poll.alpha * o1.alpha;
          ctx.translate(cx + 225, cy + 6 + o1.slideY * 0.4);
          ctx.scale(o1.scale * (1 - poll.outP * 0.12), o1.scale * (1 - poll.outP * 0.12));
          drawCard(ctx, -172, -92, 344, 184, 14, 'rgba(12, 24, 42, 0.96)', '#38BDF8', 2.2);
          ctx.fillStyle = '#38BDF8';
          drawFittedText(ctx, 'الخيار الأول', 0, -56, 300, 700, 14, 11);
          drawWordByWordRTL(ctx, 'تطور طبيعي في التقنية', 0, -16, 304, 800, 24, 16, t, 379.0, 381.1, 'center', '#E0F2FE', '#38BDF8');
          drawCard(ctx, -134, 22, 268, 22, 6, 'rgba(56, 189, 248, 0.16)');
          drawCard(ctx, -131, 25, Math.max(8, 128 * bar1), 16, 4, '#38BDF8');
          ctx.direction = 'ltr';
          ctx.font = '800 15px "JetBrains Mono", monospace';
          ctx.fillStyle = '#7DD3FC';
          ctx.fillText(`${Math.round(46 * bar1)}%`, 0, 68);
          ctx.restore();
        }

        const o2 = staggerIn(t, 381.4, 0.36);
        const bar2 = o2.active ? easeOutCubic(clamp((t - 381.5) / 1.1)) : 0;
        if (o2.active) {
          ctx.save();
          ctx.globalAlpha = poll.alpha * o2.alpha;
          ctx.translate(cx - 225, cy + 6 + o2.slideY * 0.4);
          ctx.scale(o2.scale * (1 - poll.outP * 0.12), o2.scale * (1 - poll.outP * 0.12));
          drawCard(ctx, -172, -92, 344, 184, 14, 'rgba(38, 12, 20, 0.96)', '#F43F5E', 2.2);
          ctx.fillStyle = '#F43F5E';
          drawFittedText(ctx, 'الخيار الثاني', 0, -56, 300, 700, 14, 11);
          drawWordByWordRTL(ctx, 'تهديد حقيقي للمستقلين', 0, -16, 304, 800, 24, 16, t, 381.4, 383.95, 'center', '#FFE4E6', '#F43F5E');
          drawCard(ctx, -134, 22, 268, 22, 6, 'rgba(244, 63, 94, 0.16)');
          drawCard(ctx, -131, 25, Math.max(8, 152 * bar2), 16, 4, '#F43F5E');
          ctx.direction = 'ltr';
          ctx.font = '800 15px "JetBrains Mono", monospace';
          ctx.fillStyle = '#FDA4AF';
          ctx.fillText(`${Math.round(54 * bar2)}%`, 0, 68);
          ctx.restore();
        }

        // Bottom Live Balance Bar
        if (o1.active) {
          const shareCyan = o2.active ? 0.5 - 0.04 * bar2 : 0.72;
          const totalW = 560;
          drawCard(ctx, cx - totalW / 2, cy + 128, totalW, 14, 7, 'rgba(15, 23, 42, 0.9)', '#334155', 1);
          drawCard(ctx, cx - totalW / 2 + 2, cy + 130, (totalW - 4) * (1 - shareCyan), 10, 5, '#F43F5E');
          drawCard(ctx, cx + totalW / 2 - 2 - (totalW - 4) * shareCyan, cy + 130, (totalW - 4) * shareCyan, 10, 5, '#38BDF8');
        }
        ctx.restore();
      }

      // 384.5 - 388.85: True 16:9 YouTube Watch Card + Live Comment Typing + Viewer Comments
      const yt = animWindow(t, 384.5, 388.85, 0.4, 0.9);
      if (yt.visible) {
        const scrollExitY = t >= 387.85 ? easeInOutCubic(clamp((t - 387.85) / 0.95)) * 75 : 0;
        ctx.save();
        ctx.globalAlpha = yt.alpha;
        ctx.translate(cx, cy + yt.slideY - scrollExitY);
        ctx.scale(yt.scale, yt.scale);

        drawCard(ctx, -280, -206, 560, 412, 16, 'rgba(13, 17, 28, 0.97)', '#334155', 1.8);

        const vidW = 304;
        const vidH = 171;
        const vidX = -vidW / 2;
        const vidY = -192;
        drawCard(ctx, vidX, vidY, vidW, vidH, 10, '#070B14', '#475569', 1.4);

        const vidGlow = ctx.createRadialGradient(0, vidY + vidH / 2, 10, 0, vidY + vidH / 2, 150);
        vidGlow.addColorStop(0, 'rgba(251, 191, 36, 0.16)');
        vidGlow.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.fillStyle = vidGlow;
        ctx.fillRect(vidX + 2, vidY + 2, vidW - 4, vidH - 4);

        ctx.textAlign = 'center';
        ctx.fillStyle = '#F8FAFC';
        drawFittedText(ctx, 'هل أصبح الذكاء الاصطناعي', 0, vidY + 62, vidW - 32, 800, 15, 11);
        ctx.fillStyle = '#FBBF24';
        drawFittedText(ctx, 'يسرق ألعاب المطورين؟', 0, vidY + 86, vidW - 32, 800, 15, 11);

        drawCard(ctx, -22, vidY + 102, 44, 30, 8, 'rgba(220, 38, 38, 0.92)');
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.moveTo(7, vidY + 117);
        ctx.lineTo(-6, vidY + 110);
        ctx.lineTo(-6, vidY + 124);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.fillRect(vidX + 10, vidY + vidH - 22, vidW - 20, 3.5);
        const ytProg = clamp((t - 384.5) / 4.3);
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(vidX + 10, vidY + vidH - 22, (vidW - 20) * (0.86 + ytProg * 0.14), 3.5);
        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.fillStyle = '#CBD5E1';
        ctx.fillText('06:24 / 06:28', vidX + 12, vidY + vidH - 8);
        ctx.textAlign = 'right';
        ctx.fillText('HD 1080p', vidX + vidW - 12, vidY + vidH - 8);

        drawWordByWordRTL(ctx, 'اكتب رأيك في التعليقات', 0, -2, 500, 800, 15, 12, t, 384.5, 386.2, 'center', '#F8FAFC', '#38BDF8');

        drawCard(ctx, -260, 14, 520, 50, 10, '#090D16', '#38BDF8', 1.6);
        ctx.beginPath();
        ctx.arc(232, 39, 14, 0, Math.PI * 2);
        ctx.fillStyle = '#F59E0B';
        ctx.fill();
        ctx.textAlign = 'center';
        ctx.font = '800 12px "Cairo", sans-serif';
        ctx.fillStyle = '#0F172A';
        ctx.fillText('أنت', 232, 43);

        const fullChars = Array.from('التقنية رائعة لكن حفظ حقوق المطورين ضروري');
        const typeP = clamp((t - 384.8) / 2.5);
        const charCount = Math.floor(fullChars.length * typeP);
        const visibleText = fullChars.slice(0, charCount).join('');
        const cursorVisible = Math.floor(t * 4) % 2 === 0;

        ctx.textAlign = 'right';
        ctx.fillStyle = '#F8FAFC';
        drawFittedText(ctx, visibleText + (cursorVisible ? '|' : ''), 208, 43, 376, 600, 14, 10);

        const isReady = typeP >= 0.95;
        drawCard(ctx, -250, 24, 62, 30, 8, isReady ? '#38BDF8' : '#1E293B');
        ctx.textAlign = 'center';
        ctx.font = '700 12px "Cairo", sans-serif';
        ctx.fillStyle = isReady ? '#090D16' : '#64748B';
        ctx.fillText('إرسال', -219, 43);

        const comments = [
          {
            user: 'مطور ألعاب مستقل',
            text: 'تعب سنة كاملة ما ينفع يضيع في 4 ساعات!',
            col: '#14B8A6',
            at: 385.6,
            baseY: 76,
          },
          {
            user: 'متابع مهتم بالتقنية',
            text: 'نحتاج توازن يحمي الأفكار الأصلية ويشجع الإبداع',
            col: '#A78BFA',
            at: 386.6,
            baseY: 132,
          },
        ];

        comments.forEach((cm) => {
          const cst = staggerIn(t, cm.at, 0.36);
          if (!cst.active) return;
          ctx.save();
          ctx.globalAlpha = yt.alpha * cst.alpha;
          ctx.translate(0, cm.baseY + cst.slideY * 0.4 - scrollExitY * 0.5);
          drawCard(ctx, -260, 0, 520, 48, 10, 'rgba(30, 41, 59, 0.72)', 'rgba(148, 163, 184, 0.2)', 1);

          ctx.beginPath();
          ctx.arc(232, 24, 12, 0, Math.PI * 2);
          ctx.fillStyle = cm.col;
          ctx.fill();

          ctx.textAlign = 'right';
          ctx.fillStyle = cm.col;
          drawFittedText(ctx, cm.user, 210, 17, 436, 700, 12, 10);

          drawWordByWordRTL(ctx, cm.text, 210, 37, 436, 600, 13, 10, t, cm.at + 0.12, cm.at + 1.5, 'right', '#E2E8F0', cm.col);
          ctx.restore();
        });

        ctx.restore();
      }

      // 388.9 - 394.18: Graceful Word-by-Word "السلام عليكم ورحمة الله وبركاته" before gradual black fade
      const greet = animWindow(t, 388.9, 394.18, 0.45, 0.6);
      if (greet.visible) {
        const lineSweep = easeOutCubic(clamp((t - 389.2) / 1.4));
        ctx.save();
        ctx.globalAlpha = greet.alpha;
        ctx.translate(cx, cy + greet.slideY);
        ctx.scale(greet.scale, greet.scale);
        ctx.textAlign = 'center';

        drawCard(ctx, -330, -82, 660, 164, 18, 'rgba(16, 14, 10, 0.92)', '#FBBF24', 2);
        drawWordByWordRTL(ctx, 'السلام عليكم ورحمة الله وبركاته', 0, -4, 600, 900, 38, 22, t, 388.95, 391.85, 'center', '#F8FAFC', '#FBBF24');

        ctx.fillStyle = '#FBBF24';
        ctx.fillRect(-190 * lineSweep, 34, 380 * lineSweep, 4);
        ctx.restore();
      }
      break;
    }
  }
}
