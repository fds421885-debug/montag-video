import React, { useEffect, useRef, useState } from 'react';
import {
  Captions,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Sparkles,
  Tag,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SfxAudioEngine } from '../audio/sfxEngine';
import { ExportModal, ExportResolution, ExportScope } from './ExportModal';
import {
  SCENES,
  SEGMENTS,
  START_OFFSET,
  TOTAL_DURATION,
  VIDEO_SRC,
  formatTimecode,
} from '../data/timeline';
import { getSegmentAtTime, renderMontageFrame } from '../render/canvasRenderer';

interface VideoStudioPlayerProps {
  currentTime: number;
  isPlaying: boolean;
  onTimeUpdate: (t: number) => void;
  onPlayStateChange: (playing: boolean) => void;
  seekRequest: { time: number; seq: number } | null;
  sfxEngine: SfxAudioEngine;
  exportModalOpen: boolean;
  onCloseExportModal: () => void;
}

export const VideoStudioPlayer: React.FC<VideoStudioPlayerProps> = ({
  currentTime,
  isPlaying,
  onTimeUpdate,
  onPlayStateChange,
  seekRequest,
  sfxEngine,
  exportModalOpen,
  onCloseExportModal,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);

  const [duration, setDuration] = useState<number>(TOTAL_DURATION);
  const [showCaptions, setShowCaptions] = useState<boolean>(true);
  const [showChapterTag, setShowChapterTag] = useState<boolean>(true);
  const [voiceVol, setVoiceVol] = useState<number>(1.0);
  const [sfxVol, setSfxVol] = useState<number>(0.72);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPercent, setHoverPercent] = useState<number>(0);

  // Export state
  const [exportScope, setExportScope] = useState<ExportScope>('full');
  const [exportResolution, setExportResolution] = useState<ExportResolution>('4k');
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<number>(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadFilename, setDownloadFilename] = useState<string>('youtube-montage.webm');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const exportCancelRef = useRef<boolean>(false);

  const showCaptionsRef = useRef(showCaptions);
  const showChapterTagRef = useRef(showChapterTag);
  showCaptionsRef.current = showCaptions;
  showChapterTagRef.current = showChapterTag;

  const playableDuration = Math.max(1, duration - START_OFFSET);

  // Handle external seek requests (from timeline or script clicks)
  useEffect(() => {
    if (!seekRequest || !videoRef.current) return;
    const target = Math.max(START_OFFSET, Math.min(duration, seekRequest.time));
    videoRef.current.currentTime = target;
    sfxEngine.resetTracking(target);
    onTimeUpdate(target);
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        renderMontageFrame(ctx, canvas.width, canvas.height, target, {
          showCaptions: showCaptionsRef.current,
          showChapterTag: showChapterTagRef.current,
        });
      }
    }
  }, [seekRequest, duration, onTimeUpdate, sfxEngine]);

  // Master 60fps render & audio sync loop
  useEffect(() => {
    let rafId = 0;
    let lastUiSync = -1;
    const loop = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas) {
        const t = Math.max(START_OFFSET, video.currentTime);
        const playing = !video.paused && !video.ended;
        if (Math.abs(t - lastUiSync) >= 0.2) {
          lastUiSync = t;
          onTimeUpdate(t);
        }
        sfxEngine.update(t, playing);

        const ctx = canvas.getContext('2d');
        if (ctx) {
          renderMontageFrame(ctx, canvas.width, canvas.height, t, {
            showCaptions: showCaptionsRef.current,
            showChapterTag: showChapterTagRef.current,
          });
        }
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [onTimeUpdate, sfxEngine]);

  // Sync volume settings
  useEffect(() => {
    sfxEngine.setVoiceVolume(isMuted ? 0 : voiceVol);
    sfxEngine.setSfxVolume(isMuted ? 0 : sfxVol);
  }, [voiceVol, sfxVol, isMuted, sfxEngine]);

  // Keyboard shortcuts (Space for play/pause, arrows for ±5s)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (exportModalOpen) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Space') {
        e.preventDefault();
        void togglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        skipBy(5); // RTL: left moves forward
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        skipBy(-5); // RTL: right moves backward
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const togglePlay = async () => {
    const video = videoRef.current;
    if (!video) return;
    sfxEngine.initWithVideo(video);
    await sfxEngine.resume();

    if (video.paused || video.ended) {
      if (video.ended || video.currentTime < START_OFFSET) {
        video.currentTime = START_OFFSET;
        sfxEngine.resetTracking(START_OFFSET - 0.1);
      }
      await video.play();
      onPlayStateChange(true);
    } else {
      video.pause();
      onPlayStateChange(false);
    }
  };

  const skipBy = (delta: number) => {
    const video = videoRef.current;
    if (!video) return;
    const next = Math.max(START_OFFSET, Math.min(duration, video.currentTime + delta));
    video.currentTime = next;
    sfxEngine.resetTracking(next);
    onTimeUpdate(next);
  };

  const handleTimelineScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const video = videoRef.current;
    if (!video) return;
    const rect = e.currentTarget.getBoundingClientRect();
    // RTL: right edge is START_OFFSET, left edge is duration
    const ratio = clamp01((rect.right - e.clientX) / rect.width);
    const next = START_OFFSET + ratio * playableDuration;
    video.currentTime = next;
    sfxEngine.resetTracking(next);
    onTimeUpdate(next);
  };

  const handleTimelineHover = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = clamp01((rect.right - e.clientX) / rect.width);
    setHoverPercent(ratio * 100);
    setHoverTime(START_OFFSET + ratio * playableDuration);
  };

  const toggleFullscreen = async () => {
    if (!playerContainerRef.current) return;
    if (!document.fullscreenElement) {
      await playerContainerRef.current.requestFullscreen();
    } else {
      await document.exitFullscreen();
    }
  };

  const startExport = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    setExportError(null);
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      setDownloadUrl(null);
    }

    const activeSeg = getSegmentAtTime(Math.max(START_OFFSET, video.currentTime));
    const activeScene = SCENES.find((s) => s.id === activeSeg.sceneId) ?? SCENES[0];
    const startSec = exportScope === 'scene' ? activeScene.start : START_OFFSET;
    const endSec = exportScope === 'scene' ? activeScene.end : duration;
    const targetDuration = Math.max(1, endSec - startSec);

    // Resize canvas temporarily for target resolution (4K, 2K, 1080p, or 720p)
    const prevW = canvas.width;
    const prevH = canvas.height;
    if (exportResolution === '4k') {
      canvas.width = 3840;
      canvas.height = 2160;
    } else if (exportResolution === '2k') {
      canvas.width = 2560;
      canvas.height = 1440;
    } else if (exportResolution === '1080p') {
      canvas.width = 1920;
      canvas.height = 1080;
    } else {
      canvas.width = 1280;
      canvas.height = 720;
    }

    try {
      sfxEngine.initWithVideo(video);
      await sfxEngine.resume();

      const canvasStream = canvas.captureStream(30);
      const audioStream = sfxEngine.getExportAudioStream();
      const tracks = [...canvasStream.getVideoTracks()];
      if (audioStream) {
        tracks.push(...audioStream.getAudioTracks());
      }
      const combinedStream = new MediaStream(tracks);

      const mimeCandidates = [
        'video/mp4;codecs=avc1,mp4a.40.2',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ];
      const mimeType =
        mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';

      const videoBitrate =
        exportResolution === '4k'
          ? 18_000_000
          : exportResolution === '2k'
            ? 12_000_000
            : exportResolution === '1080p'
              ? 8_000_000
              : 4_000_000;

      const recorder = new MediaRecorder(
        combinedStream,
        mimeType
          ? {
              mimeType,
              videoBitsPerSecond: videoBitrate,
              audioBitsPerSecond: 192_000,
            }
          : undefined
      );
      recorderRef.current = recorder;
      exportCancelRef.current = false;

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = () => {
        canvas.width = prevW;
        canvas.height = prevH;
        video.pause();
        onPlayStateChange(false);
        setIsExporting(false);

        if (!exportCancelRef.current && chunks.length > 0) {
          const finalType = mimeType || 'video/webm';
          const ext = finalType.includes('mp4') ? 'mp4' : 'webm';
          const blob = new Blob(chunks, { type: finalType });
          const url = URL.createObjectURL(blob);
          setDownloadUrl(url);
          setDownloadFilename(
            exportScope === 'scene'
              ? `scene-${activeScene.id}-${exportResolution}.${ext}`
              : `full-youtube-montage-${exportResolution}.${ext}`
          );
          setExportProgress(100);
        }
      };

      setIsExporting(true);
      setExportProgress(0);
      video.currentTime = startSec;
      sfxEngine.resetTracking(startSec);

      recorder.start(500);
      await video.play();
      onPlayStateChange(true);

      const monitor = window.setInterval(() => {
        if (exportCancelRef.current || !video) {
          window.clearInterval(monitor);
          return;
        }
        const elapsed = Math.max(0, video.currentTime - startSec);
        const pct = Math.min(99, Math.round((elapsed / targetDuration) * 100));
        setExportProgress(pct);
        if (video.currentTime >= endSec - 0.08 || video.ended) {
          window.clearInterval(monitor);
          if (recorder.state !== 'inactive') {
            recorder.stop();
          }
        }
      }, 150);
    } catch (err) {
      canvas.width = prevW;
      canvas.height = prevH;
      setIsExporting(false);
      setExportError(
        err instanceof Error
          ? err.message
          : 'تعذر بدء التصدير في هذا المتصفح.'
      );
    }
  };

  const cancelExport = () => {
    exportCancelRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    videoRef.current?.pause();
    onPlayStateChange(false);
    setIsExporting(false);
    setExportProgress(0);
  };

  const safeTime = Math.max(START_OFFSET, currentTime);
  const currentSeg = getSegmentAtTime(safeTime);
  const currentScene = SCENES.find((s) => s.id === currentSeg.sceneId) ?? SCENES[0];
  const progressPct = clamp01((safeTime - START_OFFSET) / playableDuration) * 100;

  return (
    <div
      ref={playerContainerRef}
      className="flex flex-col bg-[#0E131F] border border-slate-800/90 rounded-xl overflow-hidden"
    >
      {/* Hidden Master Audio/Video Source */}
      <video
        ref={videoRef}
        src={VIDEO_SRC}
        playsInline
        preload="auto"
        className="hidden"
        onLoadedMetadata={() => {
          if (videoRef.current && Number.isFinite(videoRef.current.duration)) {
            setDuration(videoRef.current.duration);
            if (videoRef.current.currentTime < START_OFFSET) {
              videoRef.current.currentTime = START_OFFSET;
              onTimeUpdate(START_OFFSET);
            }
          }
        }}
        onEnded={() => onPlayStateChange(false)}
      />

      {/* 16:9 Broadcast Canvas Viewport */}
      <div
        className="relative w-full aspect-video bg-black cursor-pointer group select-none"
        onClick={() => void togglePlay()}
      >
        <canvas
          ref={canvasRef}
          width={1280}
          height={720}
          className="w-full h-full object-contain block"
        />

        {/* Instant Start Overlay when paused at opening ("تخيل معي") */}
        {!isPlaying && safeTime <= START_OFFSET + 0.25 && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/55 transition-opacity">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void togglePlay();
              }}
              className="flex items-center gap-3 px-7 py-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-lg shadow-lg transition-transform active:scale-95 cursor-pointer"
            >
              <Play className="w-6 h-6 fill-slate-950" />
              <span className="whitespace-nowrap">تشغيل المونتاج من "تخيل معي..."</span>
            </button>
            <p className="mt-3 text-xs text-slate-300 font-medium">
              يبدأ مباشرة مع الصوت عند تخيل معي ومؤثرات متزامنة لكل عنصر ({formatTimecode(playableDuration)})
            </p>
          </div>
        )}

        {/* Brief Pause Indicator when paused mid-video */}
        {!isPlaying && safeTime > START_OFFSET + 0.25 && !isExporting && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity">
            <div className="w-16 h-16 rounded-full bg-slate-950/85 border border-slate-700 flex items-center justify-center text-amber-400">
              <Play className="w-7 h-7 fill-amber-400" />
            </div>
          </div>
        )}
      </div>

      {/* Interactive Scrubbable Multi-Segment Timeline */}
      <div className="px-4 pt-3 pb-2 bg-[#0B0F19] border-t border-slate-800/80">
        <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-sm shrink-0"
              style={{ backgroundColor: currentSeg.accentColor }}
            />
            <span className="text-slate-200 font-semibold truncate">
              {currentScene.title}
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="text-slate-400 truncate hidden sm:inline">
              {currentSeg.bgLabel} ({currentSeg.transition})
            </span>
          </div>
          <div className="font-mono-nums text-slate-300 shrink-0">
            {formatTimecode(safeTime - START_OFFSET)} / {formatTimecode(playableDuration)}
          </div>
        </div>

        {/* Segment-coded scrub bar (RTL: right to left) */}
        <div
          className="relative h-6 flex items-center cursor-pointer group/bar"
          onClick={handleTimelineScrub}
          onMouseMove={handleTimelineHover}
          onMouseLeave={() => setHoverTime(null)}
        >
          <div className="relative w-full h-2 rounded-full bg-slate-800 overflow-hidden flex">
            {SEGMENTS.map((seg) => {
              const segStart = Math.max(START_OFFSET, seg.start);
              const segWidthPct = (Math.max(0, seg.end - segStart) / playableDuration) * 100;
              const isActive = currentSeg.id === seg.id;
              return (
                <div
                  key={seg.id}
                  style={{
                    width: `${segWidthPct}%`,
                    backgroundColor: isActive ? seg.accentColor : `${seg.accentColor}40`,
                  }}
                  className="h-full border-l border-[#0B0F19]/80 first:border-l-0 transition-colors"
                />
              );
            })}
            {/* Played progress overlay */}
            <div
              className="absolute top-0 right-0 bottom-0 bg-white/25 pointer-events-none"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Playhead thumb */}
          <div
            className="absolute top-1/2 -translate-y-1/2 translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white border-2 border-amber-500 shadow pointer-events-none"
            style={{ right: `${progressPct}%` }}
          />

          {/* Hover Tooltip */}
          {hoverTime !== null && (
            <div
              className="absolute -top-9 translate-x-1/2 px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-100 whitespace-nowrap pointer-events-none z-20"
              style={{ right: `${hoverPercent}%` }}
            >
              <span className="font-mono-nums text-amber-400 ml-1.5">
                {formatTimecode(hoverTime - START_OFFSET)}
              </span>
              <span>{getSegmentAtTime(hoverTime).title}</span>
            </div>
          )}
        </div>

        {/* Transport & Mixer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 pb-1">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void togglePlay()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
            >
              {isPlaying ? (
                <>
                  <Pause className="w-4 h-4 fill-slate-950" />
                  <span>إيقاف</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-slate-950" />
                  <span>تشغيل</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => skipBy(-10)}
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              title="ترجيع 10 ثوانٍ"
              aria-label="ترجيع 10 ثوانٍ"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => skipBy(10)}
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              title="تقديم 10 ثوانٍ"
              aria-label="تقديم 10 ثوانٍ"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          {/* Audio Mixer + Visual Toggles */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                title={isMuted ? 'إلغاء الكتم' : 'كتم الصوت'}
              >
                {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <label className="hidden sm:flex items-center gap-1.5">
                <span className="text-slate-400 whitespace-nowrap">الصوت</span>
                <input
                  type="range"
                  min={0}
                  max={1.2}
                  step={0.05}
                  value={isMuted ? 0 : voiceVol}
                  onChange={(e) => {
                    setIsMuted(false);
                    setVoiceVol(parseFloat(e.target.value));
                  }}
                  className="w-16 accent-amber-500 cursor-pointer"
                />
              </label>
              <label className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="text-slate-400 whitespace-nowrap">المؤثرات</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : sfxVol}
                  onChange={(e) => {
                    setIsMuted(false);
                    setSfxVol(parseFloat(e.target.value));
                  }}
                  className="w-16 accent-amber-500 cursor-pointer"
                />
              </label>
            </div>

            <div className="h-4 w-px bg-slate-800 hidden sm:block" />

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowCaptions((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showCaptions
                    ? 'bg-slate-800 text-amber-400 border border-amber-500/30'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                <Captions className="w-3.5 h-3.5" />
                <span>الترجمة</span>
              </button>
              <button
                type="button"
                onClick={() => setShowChapterTag((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showChapterTag
                    ? 'bg-slate-800 text-sky-400 border border-sky-500/30'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                <Tag className="w-3.5 h-3.5" />
                <span>عنوان المشهد</span>
              </button>
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                title="ملء الشاشة"
                aria-label="ملء الشاشة"
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      <ExportModal
        open={exportModalOpen}
        onClose={onCloseExportModal}
        currentSceneId={currentScene.id}
        currentSceneStart={currentScene.start}
        currentSceneEnd={currentScene.end}
        playableDuration={playableDuration}
        showCaptions={showCaptions}
        showChapterTag={showChapterTag}
        voiceVol={isMuted ? 0 : voiceVol}
        sfxVol={isMuted ? 0 : sfxVol}
        exportScope={exportScope}
        onChangeScope={setExportScope}
        exportResolution={exportResolution}
        onChangeResolution={setExportResolution}
        isExporting={isExporting}
        exportProgress={exportProgress}
        exportError={exportError}
        downloadUrl={downloadUrl}
        downloadFilename={downloadFilename}
        onStartBrowserExport={() => void startExport()}
        onCancelBrowserExport={cancelExport}
      />
    </div>
  );
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}
