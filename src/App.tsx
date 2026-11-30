import { useCallback, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { SfxAudioEngine } from './audio/sfxEngine';
import { ScriptCuePanel } from './components/ScriptCuePanel';
import { ThumbnailShowcase } from './components/ThumbnailShowcase';
import { VideoStudioPlayer } from './components/VideoStudioPlayer';
import {
  SCENES,
  SEGMENTS,
  SFX_CUES,
  START_OFFSET,
  TOTAL_DURATION,
  formatTimecode,
} from './data/timeline';

export default function App() {
  const sfxEngine = useMemo(() => new SfxAudioEngine(), []);
  const [currentTime, setCurrentTime] = useState<number>(START_OFFSET);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [seekRequest, setSeekRequest] = useState<{ time: number; seq: number } | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);

  const handleSeek = useCallback((time: number) => {
    setSeekRequest((prev) => ({ time, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  return (
    <div className="min-h-screen bg-[#090C12] text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="border-b border-slate-800/80 bg-[#0B0F19]">
        <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#player"
            className="text-lg font-extrabold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            مونتاج ستوديو
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-slate-400">
            <a
              href="#player"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              المعاينة الكاملة
            </a>
            <a
              href="#thumbnails"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              الصور المصغرة
            </a>
            <a
              href="#chapters"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              المشاهد السبع
            </a>
            <button
              type="button"
              onClick={() => handleSeek(64.9)}
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              لقطة تتريس 90°
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setExportModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>تصدير الفيديو</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Container */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6 space-y-8">
        {/* Video Headline & Unboxed Metadata */}
        <section id="player" className="space-y-4">
          <div className="flex flex-col gap-1.5">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-100 [text-wrap:balance]">
              هل أصبح الذكاء الاصطناعي يسرق ألعاب المطورين؟
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="font-mono-nums text-slate-300">
                {formatTimecode(TOTAL_DURATION - START_OFFSET)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{SCENES.length} مشاهد رئيسية</span>
              <span aria-hidden="true">·</span>
              <span>{SEGMENTS.length} خلفية وانتقال متزامن</span>
              <span aria-hidden="true">·</span>
              <span>{SFX_CUES.length} مؤثر صوتي للدخول والخروج</span>
            </div>
          </div>

          {/* 2-Column Balanced Studio Viewport */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8">
              <VideoStudioPlayer
                currentTime={currentTime}
                isPlaying={isPlaying}
                onTimeUpdate={setCurrentTime}
                onPlayStateChange={setIsPlaying}
                seekRequest={seekRequest}
                sfxEngine={sfxEngine}
                exportModalOpen={exportModalOpen}
                onCloseExportModal={() => setExportModalOpen(false)}
              />
            </div>

            <div className="lg:col-span-4">
              <ScriptCuePanel
                currentTime={currentTime}
                onSeek={handleSeek}
                sfxEngine={sfxEngine}
              />
            </div>
          </div>
        </section>

        {/* Suggested YouTube Thumbnails Showcase */}
        <ThumbnailShowcase />

        {/* 7 Scenes Chapter Navigation Grid */}
        <section id="chapters" className="space-y-4 pt-2 border-t border-slate-800/70">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-100">
              فهرس المشاهد السبع المتزامن مع الصوت
            </h2>
            <span className="text-xs text-slate-400">
              اضغط على أي مشهد للانتقال الفوري
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {SCENES.map((scene) => {
              const isCurrent = currentTime >= scene.start && currentTime < scene.end;
              return (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => handleSeek(scene.start)}
                  className={`text-right p-4 rounded-xl border transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-[#131B2E] border-amber-500/60'
                      : 'bg-[#0E131F] border-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span
                      className="text-xs font-bold"
                      style={{ color: scene.accentColor }}
                    >
                      0{scene.id}
                    </span>
                    <span className="font-mono-nums text-xs text-slate-400">
                      {formatTimecode(scene.start - START_OFFSET)} – {formatTimecode(scene.end - START_OFFSET)}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-100 mb-1 leading-snug">
                    {scene.title}
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {scene.subtitle}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
