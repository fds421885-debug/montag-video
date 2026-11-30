import {
  BackgroundThemeId,
  CAPTIONS,
  MontageSegment,
  SCENES,
  SEGMENTS,
  START_OFFSET,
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

  const words = text.split(' ');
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

function drawCaptions(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  accent: string
): void {
  const active = CAPTIONS.find((c) => t >= c.start && t <= c.end);
  if (!active) return;

  const aw = animWindow(t, active.start, active.end, 0.24, 0.2);
  ctx.save();
  ctx.globalAlpha = aw.alpha;
  ctx.direction = 'rtl';
  ctx.font = '700 23px "Cairo", sans-serif';
  const maxTextW = w * 0.78;
  const lines = wrapArabicText(ctx, active.text, maxTextW);
  const lineH = 33;
  const boxH = lines.length * lineH + 20;
  const longest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const boxW = Math.min(w * 0.86, longest + 52);
  const boxX = (w - boxW) / 2;
  const boxY = h - boxH - 20 + aw.slideY * 0.35;

  drawCard(ctx, boxX, boxY, boxW, boxH, 10, 'rgba(6, 9, 15, 0.86)', `${accent}55`, 1.2);

  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, idx) => {
    ctx.fillText(line, w / 2, boxY + 10 + lineH * (idx + 0.5));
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

        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.font = '600 14px "JetBrains Mono", monospace';
        const codeLines = [
          { text: 'func _physics(delta):', at: 11.1, col: '#7DD3FC' },
          { text: '  player.velocity.y += 9.8', at: 11.5, col: '#CBD5E1' },
          { text: '  if input.jump():', at: 11.9, col: '#FBBF24' },
          { text: '    player.jump(420)', at: 12.3, col: '#A78BFA' },
          { text: '  collect_coin()', at: 13.5, col: '#34D399' },
        ];
        codeLines.forEach((ln, idx) => {
          const st = staggerIn(t, ln.at, 0.28);
          if (!st.active) return;
          ctx.save();
          ctx.globalAlpha = eng.alpha * st.alpha;
          ctx.fillStyle = ln.col;
          drawFittedText(
            ctx,
            ln.text,
            codeX + 14,
            codeY + 34 + idx * 32 + st.slideY * 0.45,
            codeW - 28,
            600,
            14,
            11,
            '"JetBrains Mono", monospace'
          );
          ctx.restore();
        });

        // Bug fix status line (14.4 -> 15.2 fix) with clean pulsing LED dot (zero alert clutter)
        const bugSt = staggerIn(t, 14.4, 0.3);
        if (bugSt.active) {
          const isFixed = t >= 15.2;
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
            isFixed ? 'rgba(16, 185, 129, 0.18)' : 'rgba(239, 68, 68, 0.2)',
            isFixed ? '#10B981' : '#EF4444',
            1.4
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
            isFixed ? 'تم إصلاح الخطأ بنجاح' : 'خطأ تصادم · جاري الإصلاح',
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
        drawCard(ctx, gameX, gameY, gameW, gameH, 10, '#091426', '#1E3A5F', 1.4);

        ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
        for (let s = 0; s < 12; s++) {
          ctx.fillRect(gameX + 24 + s * 39, gameY + 20 + ((s * 29) % 70), 2, 2);
        }

        // Platforms enter at 11.9s ("تصمم")
        const lvlSt = staggerIn(t, 11.9, 0.4);
        if (lvlSt.active) {
          const groundY = gameY + gameH - 36;
          drawCard(ctx, gameX + 12, groundY, (gameW - 24) * clamp(lvlSt.scale), 24, 6, '#14B8A6');

          const p1 = staggerIn(t, 12.15, 0.35);
          if (p1.active) {
            ctx.save();
            ctx.translate(gameX + 190, gameY + 150);
            ctx.scale(p1.scale, p1.scale);
            drawCard(ctx, -65, -10, 130, 20, 6, '#38BDF8', '#7DD3FC', 1);
            ctx.restore();
          }
          const p2 = staggerIn(t, 12.4, 0.35);
          if (p2.active) {
            ctx.save();
            ctx.translate(gameX + 365, gameY + 115);
            ctx.scale(p2.scale, p2.scale);
            drawCard(ctx, -65, -10, 130, 20, 6, '#818CF8', '#C7D2FE', 1);
            ctx.restore();
          }

          if (t < 14.1) {
            const coinScaleX = Math.cos(t * 6);
            ctx.save();
            ctx.translate(gameX + 195, gameY + 118);
            ctx.scale(Math.max(0.25, Math.abs(coinScaleX)) * clamp(lvlSt.scale), clamp(lvlSt.scale));
            ctx.beginPath();
            ctx.arc(0, 0, 13, 0, Math.PI * 2);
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
            ctx.fillText('+100', gameX + 195, gameY + 112 - burstP * 28);
            ctx.restore();
          }

          ctx.fillStyle = '#E2E8F0';
          ctx.fillRect(gameX + 395, gameY + 62, 3, 44);
          ctx.fillStyle = '#F43F5E';
          ctx.beginPath();
          ctx.moveTo(gameX + 398, gameY + 62);
          ctx.lineTo(gameX + 422, gameY + 72);
          ctx.lineTo(gameX + 398, gameY + 82);
          ctx.closePath();
          ctx.fill();
        }

        // Playable Hero ("تجرب" at 12.9s)
        const heroSt = staggerIn(t, 12.6, 0.35);
        if (heroSt.active) {
          let hx = gameX + 52;
          let hy = gameY + gameH - 66;
          if (t >= 12.9 && t < 14.1) {
            const jp = (t - 12.9) / 1.2;
            hx = gameX + 52 + jp * 140;
            hy = gameY + gameH - 66 - Math.sin(jp * Math.PI) * 115 - jp * 36;
          } else if (t >= 14.1 && t < 15.1) {
            const jp2 = (t - 14.1) / 1.0;
            hx = gameX + 192 + jp2 * 165;
            hy = gameY + 110 - Math.sin(jp2 * Math.PI) * 75 - jp2 * 35;
          } else if (t >= 15.1) {
            hx = gameX + 357;
            hy = gameY + 75;
          }

          ctx.save();
          ctx.translate(hx, hy);
          ctx.scale(heroSt.scale, heroSt.scale);
          drawCard(ctx, -15, -15, 30, 30, 8, '#F59E0B', '#FEF3C7', 2);
          drawCard(ctx, -4, -8, 15, 9, 4, '#0F172A');
          ctx.fillStyle = '#38BDF8';
          ctx.fillRect(1, -6, 8, 5);
          ctx.restore();

          if (t >= 14.4 && t < 15.2) {
            ctx.fillStyle = '#EF4444';
            ctx.font = '800 14px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillText('BUG!', hx + Math.sin(t * 40) * 4, hy - 26);
          } else if (t >= 15.2 && t < 16.2) {
            ctx.strokeStyle = '#34D399';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(gameX + gameW - 20, gameY + 25);
            ctx.lineTo(hx, hy);
            ctx.stroke();
          }
        }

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
      // 22.2 - 37.5: 04:39 Shock (22.2 - 30.5) -> Sequential Split (30.55 - 37.5)
      const alarm = animWindow(t, 22.2, 30.45, 0.42, 0.3);
      if (alarm.visible) {
        const shake = localT < 0.65 ? Math.sin(localT * 45) * 6 : 0;
        ctx.save();
        ctx.globalAlpha = alarm.alpha;
        ctx.translate(cx + shake, cy + alarm.slideY);
        ctx.scale(alarm.scale, alarm.scale);
        drawCard(ctx, -300, -135, 600, 260, 16, 'rgba(30, 10, 16, 0.94)', '#EF4444', 2.5);
        ctx.textAlign = 'center';
        ctx.font = '700 22px "Cairo", sans-serif';
        ctx.fillStyle = '#FCA5A5';
        ctx.fillText('تم نشر نسخة تشبه فكرتك بعد:', 0, -82);

        ctx.direction = 'ltr';
        ctx.font = '800 76px "JetBrains Mono", monospace';
        ctx.fillStyle = '#EF4444';
        ctx.fillText('04:39:00', 0, -2);

        const aiTag = staggerIn(t, 25.8, 0.38);
        if (aiTag.active) {
          ctx.save();
          ctx.globalAlpha = alarm.alpha * aiTag.alpha;
          ctx.translate(0, 76 + aiTag.slideY * 0.5);
          ctx.scale(aiTag.scale, aiTag.scale);
          drawCard(ctx, -210, -24, 420, 48, 8, 'rgba(239, 68, 68, 0.18)', '#EF4444', 1.4);
          ctx.direction = 'rtl';
          ctx.font = '700 20px "Cairo", sans-serif';
          ctx.fillStyle = '#F8FAFC';
          ctx.fillText('صُنع باستخدام الذكاء الاصطناعي', 0, 7);
          ctx.restore();
        }
        ctx.restore();
      }

      const split = animWindow(t, 30.55, 37.5, 0.42, 0.32);
      if (split.visible) {
        const boxW = 370;
        const boxH = 245;

        const rightBar = easeOutCubic(clamp((t - 30.8) / 1.4));
        ctx.save();
        ctx.globalAlpha = split.alpha;
        ctx.translate(cx + 24 + boxW / 2, cy + split.slideY);
        ctx.scale(split.scale, split.scale);
        drawCard(ctx, -boxW / 2, -boxH / 2, boxW, boxH, 14, 'rgba(15, 23, 42, 0.94)', '#38BDF8', 2);
        ctx.textAlign = 'center';
        ctx.font = '700 22px "Cairo", sans-serif';
        ctx.fillStyle = '#7DD3FC';
        ctx.fillText('أنت كمطور', 0, -68);
        ctx.font = '800 46px "Cairo", sans-serif';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText('سنة كاملة', 0, -4);
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(-boxW / 2 + 30, 48, (boxW - 60) * rightBar, 18);
        ctx.direction = 'ltr';
        ctx.font = '600 16px "JetBrains Mono", monospace';
        ctx.fillStyle = '#94A3B8';
        ctx.fillText('365 DAYS · FULL EFFORT', 0, 96);
        ctx.restore();

        const leftSt = staggerIn(t, 33.8, 0.42);
        if (leftSt.active) {
          const leftBar = easeOutCubic(clamp((t - 34.0) / 0.8));
          const leftShake = t < 34.3 ? Math.sin(t * 50) * 5 : 0;
          ctx.save();
          ctx.globalAlpha = split.alpha * leftSt.alpha;
          ctx.translate(cx - 24 - boxW / 2 + leftShake, cy + split.slideY + leftSt.slideY * 0.5);
          ctx.scale(leftSt.scale * (1 - split.outP * 0.12), leftSt.scale * (1 - split.outP * 0.12));
          drawCard(ctx, -boxW / 2, -boxH / 2, boxW, boxH, 14, 'rgba(35, 11, 18, 0.95)', '#EF4444', 2.2);
          ctx.textAlign = 'center';
          ctx.fillStyle = '#FCA5A5';
          drawFittedText(ctx, 'شخص آخر بالذكاء الاصطناعي', 0, -68, boxW - 44, 700, 22, 16);
          ctx.fillStyle = '#EF4444';
          drawFittedText(ctx, 'خلال ساعات!', 0, -4, boxW - 44, 800, 42, 28);
          ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
          ctx.fillRect(-boxW / 2 + 30, 48, boxW - 60, 18);
          ctx.fillStyle = '#EF4444';
          ctx.fillRect(boxW / 2 - 30 - 38 * leftBar, 48, 38 * leftBar, 18);
          ctx.direction = 'ltr';
          ctx.font = '600 16px "JetBrains Mono", monospace';
          ctx.fillStyle = '#FCA5A5';
          ctx.fillText('04H 39M · AI CLONE', 0, 96);
          ctx.restore();
        }
      }
      break;
    }

    case 'seg-04': {
      // 37.5 - 51.0: Stop (37.5 - 40.0) -> Reverse Engineering (40.0 - 51.0)
      const stopW = animWindow(t, 37.5, 40.0, 0.36, 0.28);
      if (stopW.visible) {
        ctx.save();
        ctx.globalAlpha = stopW.alpha;
        ctx.translate(cx, cy + stopW.slideY);
        ctx.scale(stopW.scale, stopW.scale);
        drawCard(ctx, -190, -72, 380, 144, 16, 'rgba(8, 20, 30, 0.96)', '#06B6D4', 2.5);
        ctx.textAlign = 'center';
        ctx.font = '900 48px "Cairo", sans-serif';
        ctx.fillStyle = '#22D3EE';
        ctx.fillText('لكن وقف...', 0, 14);
        ctx.restore();
      }

      const revW = animWindow(t, 40.0, 51.0, 0.42, 0.3);
      if (revW.visible) {
        ctx.save();
        ctx.globalAlpha = revW.alpha;
        ctx.translate(cx, cy - 30 + revW.slideY);
        ctx.scale(revW.scale, revW.scale);
        drawCard(ctx, -295, -75, 590, 145, 16, 'rgba(10, 26, 40, 0.94)', '#06B6D4', 2);
        ctx.textAlign = 'center';
        ctx.font = '800 46px "Cairo", sans-serif';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText('الهندسة العكسية', 0, -10);
        ctx.direction = 'ltr';
        ctx.font = '600 20px "JetBrains Mono", monospace';
        ctx.fillStyle = '#22D3EE';
        ctx.fillText('REVERSE ENGINEERING', 0, 38);
        ctx.restore();

        const badges = [
          { lbl: 'كيف تعمل؟', at: 44.8 },
          { lbl: 'قلق الاستوديوهات', at: 46.5 },
          { lbl: 'خوف العرض للجمهور', at: 48.2 },
        ];
        badges.forEach((b, idx) => {
          const bst = staggerIn(t, b.at, 0.36);
          if (!bst.active) return;
          const lx = cx + (1 - idx) * 255;
          const ly = cy + 115 + revW.slideY + bst.slideY * 0.5;
          ctx.save();
          ctx.globalAlpha = revW.alpha * bst.alpha;
          ctx.translate(lx, ly);
          ctx.scale(bst.scale * (1 - revW.outP * 0.12), bst.scale * (1 - revW.outP * 0.12));
          drawCard(ctx, -112, -26, 224, 52, 8, 'rgba(15, 36, 54, 0.94)', '#06B6D488', 1.5);
          ctx.textAlign = 'center';
          ctx.fillStyle = '#E2E8F0';
          drawFittedText(ctx, b.lbl, 0, 6, 198, 700, 17, 13);
          ctx.restore();
        });
      }
      break;
    }

    case 'seg-05': {
      // 51.0 - 76.5: Freya Intro (51.0 - 59.4) -> Tetris 90° Rotation (59.4 - 76.5)
      const intro = animWindow(t, 51.0, 59.35, 0.44, 0.3);
      if (intro.visible) {
        ctx.save();
        ctx.globalAlpha = intro.alpha;
        ctx.translate(cx, cy + intro.slideY);
        ctx.scale(intro.scale, intro.scale);
        drawCard(ctx, -330, -135, 660, 260, 16, 'rgba(9, 27, 30, 0.94)', '#14B8A6', 2);
        ctx.textAlign = 'center';

        const dSt = staggerIn(t, 52.8, 0.35);
        if (dSt.active) {
          ctx.save();
          ctx.globalAlpha = intro.alpha * dSt.alpha;
          ctx.scale(dSt.scale, dSt.scale);
          ctx.direction = 'ltr';
          ctx.font = '700 20px "JetBrains Mono", monospace';
          ctx.fillStyle = '#5EEAD4';
          ctx.fillText('MARCH 2026', 0, -82);
          ctx.restore();
        }
        const fSt = staggerIn(t, 54.8, 0.42);
        if (fSt.active) {
          ctx.save();
          ctx.globalAlpha = intro.alpha * fSt.alpha;
          ctx.scale(fSt.scale, fSt.scale);
          ctx.direction = 'rtl';
          ctx.fillStyle = '#F8FAFC';
          drawFittedText(ctx, 'فريا هولمير · Freya Holmér', 0, -16, 600, 800, 44, 28);
          ctx.fillStyle = '#CBD5E1';
          drawFittedText(ctx, 'نشرت مقطعًا قصيرًا لتجربة لعبة جديدة', 0, 42, 600, 600, 22, 16);
          ctx.restore();
        }
        ctx.restore();
      }

      const tet = animWindow(t, 59.4, 76.5, 0.45, 0.32);
      if (tet.visible) {
        let angle = 0;
        let statusText = 'فكرة مستوحاة من تتريس...';
        let freezeBadge = false;
        if (t >= 64.9 && t < 66.8) {
          statusText = 'تستقر القطعة في مكانها';
        } else if (t >= 66.8 && t < 68.5) {
          freezeBadge = true;
          statusText = 'إيقاف مؤقت · لحظة الاستقرار';
        } else if (t >= 68.5 && t < 73.8) {
          const rotP = easeInOutCubic((t - 68.5) / 5.2);
          angle = (Math.PI / 2) * rotP;
          statusText = 'إعادة بالحركة البطيئة · دوران اللوحة 90°';
        } else if (t >= 73.8) {
          angle = Math.PI / 2;
          statusText = 'لوحة اللعب كاملة دارت 90°!';
        }

        ctx.save();
        ctx.globalAlpha = tet.alpha;
        ctx.textAlign = 'center';
        ctx.font = '700 22px "Cairo", sans-serif';
        const statusW = ctx.measureText(statusText).width;
        ctx.fillStyle = freezeBadge ? '#FBBF24' : '#5EEAD4';
        if (freezeBadge) {
          drawVectorPause(ctx, cx + statusW / 2 + 22, cy - 177 + tet.slideY, 15, '#FBBF24');
        }
        ctx.fillText(statusText, cx, cy - 172 + tet.slideY);

        ctx.save();
        ctx.translate(cx, cy + 12 + tet.slideY);
        ctx.scale(tet.scale, tet.scale);
        ctx.rotate(angle);

        const boardSize = 256;
        drawCard(ctx, -boardSize / 2, -boardSize / 2, boardSize, boardSize, 12, '#061216', freezeBadge ? '#FBBF24' : '#14B8A6', 3);

        const cell = boardSize / 8;
        ctx.strokeStyle = 'rgba(94, 234, 212, 0.14)';
        ctx.lineWidth = 1;
        for (let i = 1; i < 8; i++) {
          ctx.beginPath();
          ctx.moveTo(-boardSize / 2 + i * cell, -boardSize / 2);
          ctx.lineTo(-boardSize / 2 + i * cell, boardSize / 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-boardSize / 2, -boardSize / 2 + i * cell);
          ctx.lineTo(boardSize / 2, -boardSize / 2 + i * cell);
          ctx.stroke();
        }

        const blocks: Array<[number, number, string]> = [
          [0, 7, '#0D9488'], [1, 7, '#0D9488'], [2, 7, '#0D9488'], [2, 6, '#0D9488'],
          [5, 7, '#F59E0B'], [6, 7, '#F59E0B'], [7, 7, '#F59E0B'], [6, 6, '#F59E0B'],
          [0, 6, '#38BDF8'], [1, 6, '#38BDF8'], [1, 5, '#38BDF8'],
        ];
        const dropY = t < 64.9 ? 1 + 4 * easeOutCubic(clamp((t - 61.5) / 3.2)) : 5;
        blocks.push([3, dropY, '#F43F5E'], [4, dropY, '#F43F5E'], [5, dropY, '#F43F5E'], [4, dropY - 1, '#F43F5E']);

        blocks.forEach(([bx, by, col]) => {
          const px = -boardSize / 2 + bx * cell + 2;
          const py = -boardSize / 2 + by * cell + 2;
          drawCard(ctx, px, py, cell - 4, cell - 4, 4, col, 'rgba(255,255,255,0.28)', 1);
        });
        ctx.restore();

        const arcSt = staggerIn(t, 66.8, 0.35);
        if (arcSt.active) {
          ctx.save();
          ctx.globalAlpha = tet.alpha * arcSt.alpha;
          ctx.beginPath();
          ctx.arc(cx, cy + 12 + tet.slideY, 165, -Math.PI / 4, Math.PI / 4);
          ctx.strokeStyle = '#FBBF24';
          ctx.lineWidth = 3;
          ctx.setLineDash([8, 6]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.direction = 'ltr';
          ctx.font = '800 26px "JetBrains Mono", monospace';
          ctx.fillStyle = '#FBBF24';
          ctx.fillText('90°', cx + 220, cy + 16 + tet.slideY);
          ctx.restore();
        }
        ctx.restore();
      }
      break;
    }

    case 'seg-06': {
      // 76.5 - 105.0: Viral + Clone (76.5 - 86.75) -> Quote (86.85 - 94.35) -> No Files vs Visual Demo (94.45 - 105.0)
      const viral = animWindow(t, 76.5, 86.75, 0.42, 0.3);
      if (viral.visible) {
        const views = Math.round(480 * easeOutCubic(clamp((t - 76.5) / 3.5)));
        ctx.save();
        ctx.globalAlpha = viral.alpha;
        ctx.translate(cx, cy - 82 + viral.slideY);
        ctx.scale(viral.scale, viral.scale);
        drawCard(ctx, -365, -56, 730, 112, 14, 'rgba(15, 23, 42, 0.92)', '#818CF8', 1.8);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#C7D2FE';
        drawFittedText(
          ctx,
          `انتشار المقطع: ${views},000 مشاهدة · "نريد نسخة قابلة للعب!"`,
          0,
          8,
          670,
          700,
          23,
          16
        );
        ctx.restore();

        const clSt = staggerIn(t, 80.5, 0.42);
        if (clSt.active) {
          ctx.save();
          ctx.globalAlpha = viral.alpha * clSt.alpha;
          ctx.translate(cx, cy + 68 + viral.slideY + clSt.slideY * 0.5);
          ctx.scale(clSt.scale * (1 - viral.outP * 0.12), clSt.scale * (1 - viral.outP * 0.12));
          drawCard(ctx, -340, -64, 680, 128, 14, 'rgba(40, 12, 22, 0.94)', '#EF4444', 2);
          ctx.textAlign = 'center';
          ctx.fillStyle = '#FCA5A5';
          drawFittedText(ctx, 'شخص شاهد الفيديو واستخدم الذكاء الاصطناعي', 0, -14, 620, 800, 26, 18);
          ctx.direction = 'ltr';
          ctx.font = '700 24px "JetBrains Mono", monospace';
          ctx.fillStyle = '#EF4444';
          ctx.fillText('+04:39:00 · CLONE PUBLISHED', 0, 30);
          ctx.restore();
        }
      }

      const quote = animWindow(t, 86.85, 94.35, 0.44, 0.3);
      if (quote.visible) {
        ctx.save();
        ctx.globalAlpha = quote.alpha;
        ctx.translate(cx, cy + quote.slideY);
        ctx.scale(quote.scale, quote.scale);
        drawCard(ctx, -365, -120, 730, 235, 16, 'rgba(15, 23, 42, 0.94)', '#6366F1', 1.8);
        ctx.textAlign = 'center';
        ctx.font = '700 20px "Cairo", sans-serif';
        ctx.fillStyle = '#A5B4FC';
        ctx.fillText('رد فعل فريا هولمير', 0, -70);
        ctx.fillStyle = '#F8FAFC';
        drawFittedText(ctx, '"هذه التصرفات تقلل رغبتي في مشاركة', 0, -10, 660, 800, 30, 20);
        drawFittedText(ctx, 'تقدم مشاريعي مع الجمهور"', 0, 36, 660, 800, 30, 20);
        ctx.restore();
      }

      const comp = animWindow(t, 94.45, 105.0, 0.44, 0.32);
      if (comp.visible) {
        ctx.save();
        ctx.globalAlpha = comp.alpha;
        ctx.translate(cx + 195, cy + comp.slideY);
        ctx.scale(comp.scale, comp.scale);
        drawCard(ctx, -172, -105, 344, 210, 14, 'rgba(15, 23, 42, 0.92)', '#475569', 1.8);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#94A3B8';
        drawFittedText(ctx, 'ملفات اللعبة الأصلية', 0, -34, 300, 800, 26, 18);
        drawCard(ctx, -108, 12, 216, 46, 10, 'rgba(239, 68, 68, 0.16)', '#EF4444', 1.5);
        ctx.fillStyle = '#FCA5A5';
        drawFittedText(ctx, 'لم يحتج إليها', 0, 41, 188, 700, 20, 15);
        ctx.restore();

        const leftSt = staggerIn(t, 99.8, 0.42);
        if (leftSt.active) {
          ctx.save();
          ctx.globalAlpha = comp.alpha * leftSt.alpha;
          ctx.translate(cx - 195, cy + comp.slideY + leftSt.slideY * 0.5);
          ctx.scale(leftSt.scale * (1 - comp.outP * 0.12), leftSt.scale * (1 - comp.outP * 0.12));
          drawCard(ctx, -172, -105, 344, 210, 14, 'rgba(30, 27, 75, 0.94)', '#818CF8', 2);
          ctx.textAlign = 'center';
          ctx.fillStyle = '#F8FAFC';
          drawFittedText(ctx, 'عرض مرئي فقط', 0, -34, 300, 800, 26, 18);
          drawCard(ctx, -124, 12, 248, 46, 10, 'rgba(16, 185, 129, 0.16)', '#34D399', 1.5);
          ctx.fillStyle = '#6EE7B7';
          drawFittedText(ctx, 'يكفي لاستنساخ الفكرة', 0, 41, 224, 700, 20, 14);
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
      // Oct 2026 Digital Sun (246.5 - 251.15) -> ReVamp Card (251.2 - 254.75) -> Feedback Loop (254.8 - 262.5)
      const ds = animWindow(t, 246.5, 251.15, 0.42, 0.28);
      if (ds.visible) {
        ctx.save();
        ctx.globalAlpha = ds.alpha;
        ctx.translate(cx, cy + ds.slideY);
        ctx.scale(ds.scale, ds.scale);
        drawCard(ctx, -340, -125, 680, 250, 16, 'rgba(25, 12, 18, 0.96)', '#F43F5E', 2.2);
        ctx.textAlign = 'center';
        ctx.direction = 'ltr';
        ctx.font = '800 22px "JetBrains Mono", monospace';
        ctx.fillStyle = '#FDA4AF';
        ctx.fillText('OCTOBER 2026 · CASE STUDY', 0, -68);
        ctx.direction = 'rtl';

        const nSt = staggerIn(t, 248.2, 0.36);
        if (nSt.active) {
          ctx.save();
          ctx.globalAlpha = ds.alpha * nSt.alpha;
          ctx.scale(nSt.scale, nSt.scale);
          ctx.font = '900 40px "Cairo", sans-serif';
          ctx.fillStyle = '#F8FAFC';
          ctx.fillText('استوديو Digital Sun', 0, -4);
          ctx.font = '700 22px "Cairo", sans-serif';
          ctx.fillStyle = '#CBD5E1';
          ctx.fillText('(مطورو لعبة Moonlighter الشهيرة)', 0, 48);
          ctx.restore();
        }
        ctx.restore();
      }

      const rv = animWindow(t, 251.2, 254.75, 0.38, 0.28);
      if (rv.visible) {
        ctx.save();
        ctx.globalAlpha = rv.alpha;
        ctx.translate(cx, cy + rv.slideY);
        ctx.scale(rv.scale, rv.scale);
        drawCard(ctx, -350, -135, 700, 270, 16, 'rgba(25, 12, 18, 0.96)', '#F43F5E', 2);
        ctx.textAlign = 'center';
        ctx.font = '900 42px "Outfit", "Cairo", sans-serif';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText('لعبة ReVamp الجديدة', 0, -64);
        ctx.font = '600 22px "Cairo", sans-serif';
        ctx.fillStyle = '#CBD5E1';
        ctx.fillText('كان الاستوديو يستعد لإجراء تجربة عامة للاعبين', 0, -10);

        const bSt = staggerIn(t, 252.6, 0.34);
        if (bSt.active) {
          ctx.save();
          ctx.globalAlpha = rv.alpha * bSt.alpha;
          ctx.translate(0, 68);
          ctx.scale(bSt.scale, bSt.scale);
          drawCard(ctx, -185, -30, 370, 60, 12, '#16A34A', '#4ADE80', 1.8);
          ctx.font = '800 22px "Cairo", sans-serif';
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText('تحميل التجربة العامة · Playtest', 0, 7);
          ctx.restore();
        }
        ctx.restore();
      }

      const loopW = animWindow(t, 254.8, 262.5, 0.42, 0.3);
      if (loopW.visible) {
        ctx.save();
        ctx.globalAlpha = loopW.alpha;
        ctx.translate(cx, cy + loopW.slideY);
        ctx.scale(loopW.scale, loopW.scale);
        drawCard(ctx, -365, -138, 730, 276, 16, 'rgba(20, 12, 20, 0.96)', '#38BDF8', 2);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#F8FAFC';
        drawFittedText(ctx, 'دورة التجربة الطبيعية في صناعة الألعاب:', 0, -90, 670, 800, 24, 18);

        // Connector lines + smooth edge-to-edge orbs drawn BEFORE the cards so they physically emerge out of card borders and enter smoothly into the opposite card
        const loopPhase = (t - 254.8) * 0.52;
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(115, -14);
        ctx.lineTo(-115, -14);
        ctx.stroke();
        drawSmoothPathOrb(ctx, 115, -14, -115, -14, loopPhase, 6.5, '#38BDF8', loopW.alpha);

        const fbSt = staggerIn(t, 257.4, 0.36);
        if (fbSt.active) {
          ctx.strokeStyle = 'rgba(52, 211, 153, 0.38)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(-115, 24);
          ctx.lineTo(115, 24);
          ctx.stroke();
          drawSmoothPathOrb(ctx, -115, 24, 115, 24, loopPhase + 0.5, 6.5, '#34D399', loopW.alpha * fbSt.alpha);
        }

        // Studio Card (Right)
        drawCard(ctx, 115, -45, 210, 110, 12, '#0F172A', '#F43F5E', 1.8);
        ctx.fillStyle = '#FDA4AF';
        drawFittedText(ctx, 'الاستوديو', 220, 4, 180, 800, 20, 14);
        ctx.fillStyle = '#CBD5E1';
        drawFittedText(ctx, 'Digital Sun', 220, 34, 180, 600, 15, 11);

        // Players Card (Left)
        drawCard(ctx, -325, -45, 210, 110, 12, '#0F172A', '#38BDF8', 1.8);
        ctx.fillStyle = '#7DD3FC';
        drawFittedText(ctx, 'اللاعبون', -220, 4, 180, 800, 20, 14);
        ctx.fillStyle = '#CBD5E1';
        drawFittedText(ctx, 'تجربة + اختبار', -220, 34, 180, 600, 15, 11);

        if (fbSt.active) {
          ctx.save();
          ctx.globalAlpha = loopW.alpha * fbSt.alpha;
          ctx.translate(0, 96);
          ctx.scale(fbSt.scale, fbSt.scale);
          drawCard(ctx, -230, -20, 460, 40, 10, 'rgba(16, 185, 129, 0.14)', '#34D399', 1.4);
          ctx.fillStyle = '#6EE7B7';
          drawFittedText(ctx, 'إرسال الملاحظات والأخطاء لتحسين اللعبة', 0, 6, 420, 700, 17, 13);
          ctx.restore();
        }
        ctx.restore();
      }
      break;
    }

    case 'seg-17': {
      // 262.5 - 282.2 (100% AUDIO-SYNCED!):
      // Cancelled Stamp (262.5 - 265.15) -> Discord Private Lounge (265.2 - 271.55) -> Clone Chain (271.6 - 282.2)
      const cancel = animWindow(t, 262.5, 265.15, 0.36, 0.25);
      if (cancel.visible) {
        ctx.save();
        ctx.globalAlpha = cancel.alpha;
        ctx.translate(cx, cy + cancel.slideY);
        ctx.scale(cancel.scale, cancel.scale);
        drawCard(ctx, -320, -120, 640, 240, 16, 'rgba(20, 14, 24, 0.96)', '#EF4444', 2);
        ctx.textAlign = 'center';
        ctx.font = '700 22px "Cairo", sans-serif';
        ctx.fillStyle = '#94A3B8';
        ctx.fillText('Public Playtest · التجربة العامة', 0, -48);

        ctx.save();
        ctx.translate(0, 14);
        ctx.rotate(-0.07);
        drawCard(ctx, -165, -34, 330, 68, 8, 'rgba(220, 38, 38, 0.95)', '#FCA5A5', 2.2);
        ctx.font = '900 26px "Cairo", sans-serif';
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText('تم تغيير الخطة · CANCELLED', 0, 9);
        ctx.restore();
        ctx.restore();
      }

      // 265.2 - 271.55: Clean 670px Discord UI (ZERO overlaps/stickers!) + Epic Lock-Collapse Exit
      if (t >= 265.2 && t < 271.58) {
        const dp = easeOutBack(clamp((t - 265.2) / 0.42));
        const exitT = clamp((t - 270.65) / 0.9);
        const exitEase = easeInOutCubic(exitT);
        const exitAlpha = t >= 270.65 ? 1 - Math.pow(exitEase, 1.5) : 1;
        const scaleX = t >= 270.65 ? 1 + exitEase * 0.18 : dp;
        const scaleY = t >= 270.65 ? Math.max(0.02, 1 - exitEase * 0.98) : dp;
        const rot = t >= 270.65 ? -0.04 * exitEase : 0;

        const winW = 670;
        const winH = 356;
        const winX = -winW / 2;
        const winY = -winH / 2 + 4;

        ctx.save();
        ctx.translate(cx, cy);

        if (t >= 270.65) {
          const ringR = 60 + exitEase * 290;
          ctx.save();
          ctx.globalAlpha = (1 - exitEase) * 0.75;
          ctx.beginPath();
          ctx.arc(0, 0, ringR, 0, Math.PI * 2);
          ctx.strokeStyle = '#818CF8';
          ctx.lineWidth = 4 * (1 - exitEase) + 1;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(0, 0, ringR * 0.68, 0, Math.PI * 2);
          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.globalAlpha = exitAlpha;
        ctx.rotate(rot);
        ctx.scale(scaleX, scaleY);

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
            text: 'تم إرسال تقرير الملاحظات للفريق بنجاح',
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

        if (t >= 270.65) {
          const flashA = (1 - clamp((t - 270.65) / 0.3)) * 0.55;
          ctx.fillStyle = `rgba(129, 140, 248, ${flashA})`;
          roundRect(ctx, winX, winY, winW, winH, 16);
          ctx.fill();
        }

        ctx.restore();
        ctx.restore();
      }

      // 271.6 - 282.2: Clone Threat Chain
      const chainW = animWindow(t, 271.6, 282.2, 0.4, 0.3);
      if (chainW.visible) {
        ctx.save();
        ctx.globalAlpha = chainW.alpha;
        ctx.translate(0, chainW.slideY);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FDA4AF';
        drawFittedText(ctx, 'سبب القلق الحقيقي للاستوديو:', cx, cy - 140, 740, 800, 28, 20);

        const chain = [
          { lbl: '1. تنزيل النسخة', col: '#38BDF8', at: 273.2 },
          { lbl: '2. هندسة عكسية + AI', col: '#FBBF24', at: 275.8 },
          { lbl: '3. نشر نسخة مقلدة!', col: '#EF4444', at: 278.4 },
        ];
        chain.forEach((ch, idx) => {
          const cst = staggerIn(t, ch.at, 0.38);
          if (!cst.active) return;
          const x = cx + (1 - idx) * 265;
          ctx.save();
          ctx.globalAlpha = chainW.alpha * cst.alpha;
          ctx.translate(x, cy + 4 + cst.slideY * 0.4);
          ctx.scale(cst.scale * (1 - chainW.outP * 0.12), cst.scale * (1 - chainW.outP * 0.12));
          drawCard(ctx, -118, -68, 236, 136, 12, 'rgba(24, 12, 22, 0.96)', ch.col, 2);
          ctx.fillStyle = '#F8FAFC';
          drawFittedText(ctx, ch.lbl, 0, 8, 208, 800, 20, 14);
          ctx.restore();
        });

        const alSt = staggerIn(t, 280.0, 0.34);
        if (alSt.active) {
          ctx.save();
          ctx.globalAlpha = chainW.alpha * alSt.alpha;
          ctx.translate(cx, cy + 114);
          ctx.scale(alSt.scale, alSt.scale);
          drawCard(ctx, -250, -24, 500, 48, 10, 'rgba(239, 68, 68, 0.22)', '#EF4444', 1.8);
          ctx.fillStyle = '#FCA5A5';
          drawFittedText(ctx, 'حتى قبل صدور اللعبة الأصلية رسميًا', 0, 7, 456, 800, 19, 14);
          ctx.restore();
        }
        ctx.restore();
      }
      break;
    }

    case 'seg-18': {
      // 282.2 - 312.2: Indie Dilemma (282.2 - 289.15) -> Download Risk (289.2 - 297.15) -> Semicircle Scale (297.2 - 312.2)
      const dil = animWindow(t, 282.2, 289.15, 0.42, 0.28);
      if (dil.visible) {
        ctx.save();
        ctx.globalAlpha = dil.alpha;
        ctx.translate(cx, cy + dil.slideY);
        ctx.scale(dil.scale, dil.scale);
        drawCard(ctx, -350, -130, 700, 260, 16, 'rgba(11, 16, 27, 0.96)', '#38BDF8', 2);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#7DD3FC';
        drawFittedText(ctx, 'معضلة الاستوديوهات المستقلة', 0, -76, 640, 800, 28, 20);

        const rSt = staggerIn(t, 285.4, 0.36);
        if (rSt.active) {
          ctx.save();
          ctx.globalAlpha = dil.alpha * rSt.alpha;
          ctx.scale(rSt.scale, rSt.scale);
          drawCard(ctx, -270, -26, 540, 108, 12, 'rgba(56, 189, 248, 0.12)', '#38BDF8', 1.6);
          ctx.fillStyle = '#F8FAFC';
          drawFittedText(ctx, 'تحتاج لاعبين لاكتشاف الأخطاء وتحسين اللعبة', 0, 14, 500, 700, 22, 15);
          ctx.fillStyle = '#93C5FD';
          drawFittedText(ctx, 'جمع الملاحظات الواقعية ضروري جدًا', 0, 50, 500, 600, 17, 13);
          ctx.restore();
        }
        ctx.restore();
      }

      const risk = animWindow(t, 289.2, 297.15, 0.42, 0.28);
      if (risk.visible) {
        ctx.save();
        ctx.globalAlpha = risk.alpha;
        ctx.translate(cx, cy + risk.slideY);
        ctx.scale(risk.scale, risk.scale);
        drawCard(ctx, -350, -130, 700, 260, 16, 'rgba(30, 12, 20, 0.96)', '#F43F5E', 2.2);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FDA4AF';
        drawFittedText(ctx, 'لكن مجرد إعطاء نسخة قابلة للتنزيل...', 0, -74, 640, 800, 27, 19);

        drawCard(ctx, -180, -24, 360, 62, 10, '#0F172A', '#F43F5E', 2);
        drawVectorLock(ctx, 130, 8, 16, '#F43F5E', true);
        ctx.direction = 'ltr';
        ctx.font = '700 18px "JetBrains Mono", monospace';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText('Demo_Build.exe', -16, 13);
        ctx.direction = 'rtl';

        const r2 = staggerIn(t, 293.4, 0.36);
        if (r2.active) {
          ctx.save();
          ctx.globalAlpha = risk.alpha * r2.alpha;
          ctx.fillStyle = '#F87171';
          drawFittedText(ctx, 'يفتح احتمال تحليل ملفاتها وإعادة بنائها!', 0, 82 + r2.slideY * 0.4, 630, 700, 21, 15);
          ctx.restore();
        }
        ctx.restore();
      }

      const scl = animWindow(t, 297.2, 312.2, 0.44, 0.32);
      if (scl.visible) {
        ctx.save();
        ctx.globalAlpha = scl.alpha;
        ctx.translate(0, scl.slideY);
        ctx.textAlign = 'center';
        ctx.font = '800 30px "Cairo", sans-serif';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(
          t >= 308.0 ? 'خيار خطير على المطورين المستقلين!' : 'الاستوديو صار أمام خيار صعب:',
          cx,
          cy - 165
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
            drawCard(ctx, rightTipX - 125, panY, 250, 86, 12, 'rgba(15, 23, 42, 0.96)', '#38BDF8', 2);
            ctx.textAlign = 'center';
            ctx.fillStyle = '#7DD3FC';
            drawFittedText(ctx, 'توسيع تجربة اللعب', rightTipX, panY + 32, 224, 800, 19, 14);
            ctx.fillStyle = '#E2E8F0';
            drawFittedText(ctx, 'ملاحظات + انتشار أكبر', rightTipX, panY + 62, 224, 600, 16, 12);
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
            drawCard(ctx, leftTipX - 125, panY, 250, 86, 12, 'rgba(30, 15, 24, 0.96)', '#F43F5E', 2);
            ctx.textAlign = 'center';
            ctx.fillStyle = '#FDA4AF';
            drawFittedText(ctx, 'تقليل الوصول للنسخة', leftTipX, panY + 32, 224, 800, 19, 14);
            ctx.fillStyle = '#E2E8F0';
            drawFittedText(ctx, 'حماية المشروع', leftTipX, panY + 62, 224, 600, 16, 12);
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
      // 363.2 - 377.2: Greatest Tool (363.2 - 368.15) -> Not Usage Problem (368.2 - 372.15) -> Exploiting Effort (372.2 - 377.2)
      const g1 = animWindow(t, 363.2, 368.15, 0.42, 0.28);
      if (g1.visible) {
        ctx.save();
        ctx.globalAlpha = g1.alpha;
        ctx.translate(cx, cy + g1.slideY);
        ctx.scale(g1.scale, g1.scale);
        drawCard(ctx, -340, -115, 680, 230, 16, 'rgba(24, 20, 10, 0.96)', '#FBBF24', 2.4);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FBBF24';
        drawFittedText(ctx, 'الذكاء الاصطناعي قد يكون أعظم أداة', 0, -24, 620, 900, 34, 22);
        ctx.fillStyle = '#F8FAFC';
        drawFittedText(ctx, 'لمطوري الألعاب حول العالم', 0, 32, 620, 700, 24, 16);
        ctx.restore();
      }

      const g2 = animWindow(t, 368.2, 372.15, 0.4, 0.28);
      if (g2.visible) {
        ctx.save();
        ctx.globalAlpha = g2.alpha;
        ctx.translate(cx, cy + g2.slideY);
        ctx.scale(g2.scale, g2.scale);
        drawCard(ctx, -310, -100, 620, 200, 16, 'rgba(18, 20, 28, 0.96)', '#38BDF8', 2.2);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#7DD3FC';
        drawFittedText(ctx, 'المشكلة ليست في استخدام التقنية...', 0, -10, 560, 800, 32, 20);
        ctx.fillStyle = '#CBD5E1';
        drawFittedText(ctx, 'التقنية نفسها محايدة وتختصر الطريق', 0, 42, 560, 600, 20, 15);
        ctx.restore();
      }

      const g3 = animWindow(t, 372.2, 377.2, 0.4, 0.3);
      if (g3.visible) {
        const sweep = easeOutCubic(clamp((t - 372.8) / 1.0));
        ctx.save();
        ctx.globalAlpha = g3.alpha;
        ctx.translate(cx, cy + g3.slideY);
        ctx.scale(g3.scale, g3.scale);
        drawCard(ctx, -345, -105, 690, 210, 16, 'rgba(30, 14, 16, 0.96)', '#EF4444', 2.4);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#F8FAFC';
        drawFittedText(ctx, 'بل في استغلال تعب شخص آخر دون حق!', 0, -8, 630, 900, 32, 20);
        ctx.fillStyle = '#FBBF24';
        ctx.fillRect(-250 * sweep, 34, 500 * sweep, 5);
        ctx.restore();
      }
      break;
    }

    case 'seg-22': {
      // 377.2 - 394.18 (100% AUDIO-SYNCED!):
      // Poll (377.2 - 384.45) -> YouTube 16:9 Watch & Comments (384.5 - 388.85) -> Salam Outro (388.9 - 394.18)
      const poll = animWindow(t, 377.2, 384.45, 0.4, 0.3);
      if (poll.visible) {
        ctx.save();
        ctx.globalAlpha = poll.alpha;
        ctx.translate(0, poll.slideY);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FDE68A';
        drawFittedText(ctx, 'أبي أسألك سؤالًا:', cx, cy - 135, 640, 800, 32, 22);

        const o1 = staggerIn(t, 379.0, 0.36);
        if (o1.active) {
          const bar1 = easeOutCubic(clamp((t - 379.2) / 1.1));
          ctx.save();
          ctx.globalAlpha = poll.alpha * o1.alpha;
          ctx.translate(cx + 195, cy + 14 + o1.slideY * 0.4);
          ctx.scale(o1.scale * (1 - poll.outP * 0.12), o1.scale * (1 - poll.outP * 0.12));
          drawCard(ctx, -170, -84, 340, 168, 14, 'rgba(15, 23, 42, 0.96)', '#38BDF8', 2);
          ctx.fillStyle = '#7DD3FC';
          drawFittedText(ctx, 'تطور طبيعي في التقنية', 0, -24, 300, 800, 25, 17);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.2)';
          ctx.fillRect(-130, 20, 260, 18);
          ctx.fillStyle = '#38BDF8';
          ctx.fillRect(-130, 20, 150 * bar1, 18);
          ctx.restore();
        }

        const o2 = staggerIn(t, 381.4, 0.36);
        if (o2.active) {
          const bar2 = easeOutCubic(clamp((t - 381.6) / 1.1));
          ctx.save();
          ctx.globalAlpha = poll.alpha * o2.alpha;
          ctx.translate(cx - 195, cy + 14 + o2.slideY * 0.4);
          ctx.scale(o2.scale * (1 - poll.outP * 0.12), o2.scale * (1 - poll.outP * 0.12));
          drawCard(ctx, -170, -84, 340, 168, 14, 'rgba(35, 12, 18, 0.96)', '#F43F5E', 2);
          ctx.fillStyle = '#FDA4AF';
          drawFittedText(ctx, 'تهديد حقيقي للمستقلين', 0, -24, 300, 800, 25, 17);
          ctx.fillStyle = 'rgba(244, 63, 94, 0.2)';
          ctx.fillRect(-130, 20, 260, 18);
          ctx.fillStyle = '#F43F5E';
          ctx.fillRect(-130, 20, 180 * bar2, 18);
          ctx.restore();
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

        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#F8FAFC';
        drawFittedText(ctx, 'اكتب رأيك في التعليقات', 0, -2, 500, 800, 15, 12);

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

          ctx.fillStyle = '#E2E8F0';
          drawFittedText(ctx, cm.text, 210, 37, 436, 600, 13, 10);
          ctx.restore();
        });

        ctx.restore();
      }

      // 388.9 - 394.18: Graceful "السلام عليكم ورحمة الله وبركاته" before gradual black fade
      const greet = animWindow(t, 388.9, 394.18, 0.5, 0.6);
      if (greet.visible) {
        const lineSweep = easeOutCubic(clamp((t - 389.3) / 0.85));
        ctx.save();
        ctx.globalAlpha = greet.alpha;
        ctx.translate(cx, cy + greet.slideY);
        ctx.scale(greet.scale, greet.scale);
        ctx.textAlign = 'center';

        drawCard(ctx, -330, -82, 660, 164, 18, 'rgba(16, 14, 10, 0.92)', '#FBBF24', 2);
        ctx.fillStyle = '#F8FAFC';
        drawFittedText(ctx, 'السلام عليكم ورحمة الله وبركاته', 0, -4, 600, 900, 38, 22);

        ctx.fillStyle = '#FBBF24';
        ctx.fillRect(-190 * lineSweep, 34, 380 * lineSweep, 4);
        ctx.restore();
      }
      break;
    }
  }
}
