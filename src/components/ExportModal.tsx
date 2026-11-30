import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Download,
  ExternalLink,
  Film,
  Loader2,
  Monitor,
  RefreshCw,
  X,
  AlertCircle,
} from 'lucide-react';
import { START_OFFSET, formatTimecode } from '../data/timeline';

export type ExportResolution = '720p' | '1080p' | '2k' | '4k';
export type ExportScope = 'scene' | 'full';

interface GithubStatus {
  configured: boolean;
  owner: string | null;
  repo: string | null;
  branch: string;
  workflowId: string;
}

interface GithubArtifact {
  id: number;
  name: string;
  sizeInBytes: number;
  expired: boolean;
}

interface GithubRun {
  id: number;
  status: string;
  conclusion: string | null;
  createdAt: string;
  updatedAt: string;
  htmlUrl: string;
  displayTitle: string;
  artifacts: GithubArtifact[];
}

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  currentSceneId: number;
  currentSceneStart: number;
  currentSceneEnd: number;
  playableDuration: number;
  showCaptions: boolean;
  showChapterTag: boolean;
  voiceVol: number;
  sfxVol: number;
  // Browser direct export props
  exportScope: ExportScope;
  onChangeScope: (scope: ExportScope) => void;
  exportResolution: ExportResolution;
  onChangeResolution: (res: ExportResolution) => void;
  isExporting: boolean;
  exportProgress: number;
  exportError: string | null;
  downloadUrl: string | null;
  downloadFilename: string;
  onStartBrowserExport: () => void;
  onCancelBrowserExport: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  currentSceneId,
  currentSceneStart,
  currentSceneEnd,
  playableDuration,
  showCaptions,
  showChapterTag,
  voiceVol,
  sfxVol,
  exportScope,
  onChangeScope,
  exportResolution,
  onChangeResolution,
  isExporting,
  exportProgress,
  exportError,
  downloadUrl,
  downloadFilename,
  onStartBrowserExport,
  onCancelBrowserExport,
}) => {
  const [mode, setMode] = useState<'github' | 'browser'>('github');
  const [fps, setFps] = useState<'60' | '30'>('60');
  const [ghStatus, setGhStatus] = useState<GithubStatus | null>(null);
  const [ghLoading, setGhLoading] = useState<boolean>(false);
  const [ghDispatching, setGhDispatching] = useState<boolean>(false);
  const [ghError, setGhError] = useState<string | null>(null);
  const [ghSuccessMsg, setGhSuccessMsg] = useState<string | null>(null);
  const [runs, setRuns] = useState<GithubRun[]>([]);
  const [polling, setPolling] = useState<boolean>(false);

  const fetchRuns = useCallback(async () => {
    try {
      const res = await fetch('/api/github/runs');
      if (!res.ok) return;
      const data = (await res.json()) as { runs?: GithubRun[] };
      const list = data.runs ?? [];
      setRuns(list);
      const hasActive = list.some(
        (r) =>
          r.status === 'queued' ||
          r.status === 'in_progress' ||
          r.status === 'waiting' ||
          r.status === 'requested' ||
          r.status === 'pending'
      );
      setPolling(hasActive);
    } catch {
      // ignore transient network errors
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const loadStatus = async () => {
      setGhLoading(true);
      setGhError(null);
      try {
        const res = await fetch('/api/github/status');
        if (!res.ok) throw new Error('تعذر فحص حالة الخادم');
        const data = (await res.json()) as GithubStatus;
        if (!cancelled) {
          setGhStatus(data);
          if (data.configured) {
            await fetchRuns();
          }
        }
      } catch {
        if (!cancelled) {
          setGhStatus({
            configured: false,
            owner: null,
            repo: null,
            branch: 'main',
            workflowId: 'render-video.yml',
          });
        }
      } finally {
        if (!cancelled) setGhLoading(false);
      }
    };
    void loadStatus();
    return () => {
      cancelled = true;
    };
  }, [open, fetchRuns]);

  useEffect(() => {
    if (!open || !polling || !ghStatus?.configured) return;
    const id = window.setInterval(() => {
      void fetchRuns();
    }, 4500);
    return () => window.clearInterval(id);
  }, [open, polling, ghStatus?.configured, fetchRuns]);

  if (!open) return null;

  const handleDispatchGithub = async () => {
    setGhDispatching(true);
    setGhError(null);
    setGhSuccessMsg(null);
    try {
      const res = await fetch('/api/github/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resolution: exportResolution,
          fps,
          scope: exportScope,
          sceneId: currentSceneId,
          showCaptions,
          showChapterTag,
          voiceVol,
          sfxVol,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? 'تعذر إرسال طلب التصيير إلى GitHub Actions.');
      }
      setGhSuccessMsg('تم إرسال الفيديو إلى GitHub Actions بنجاح! جاري التصيير بدقة عالية...');
      setPolling(true);
      window.setTimeout(() => {
        void fetchRuns();
      }, 2200);
    } catch (err) {
      setGhError(err instanceof Error ? err.message : 'حدث خطأ أثناء الاتصال بـ GitHub.');
    } finally {
      setGhDispatching(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-[#111726] border border-slate-700/80 rounded-2xl p-6 space-y-5 my-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-100">
              تصدير الفيديو بدقة 4K و 2K و 1080p
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              تصيير متزامن 100% مع الصوت الأصلي والمؤثرات الصوتية لكل حركة
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (isExporting) onCancelBrowserExport();
              onClose();
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Export Mode Switch */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-900/90 border border-slate-800">
          <button
            type="button"
            disabled={isExporting}
            onClick={() => setMode('github')}
            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              mode === 'github'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Cloud className="w-4 h-4" />
            <span>GitHub Actions (4K MP4 @ 60fps)</span>
          </button>
          <button
            type="button"
            disabled={ghDispatching}
            onClick={() => setMode('browser')}
            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              mode === 'browser'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Monitor className="w-4 h-4" />
            <span>التصدير المباشر من المتصفح</span>
          </button>
        </div>

        {/* Shared Options: Scope + Resolution */}
        <div className="space-y-4 text-sm">
          <div>
            <p className="text-slate-300 font-semibold mb-2 text-xs">نطاق التصدير</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isExporting || ghDispatching}
                onClick={() => onChangeScope('full')}
                className={`p-3 rounded-xl border text-right transition-colors cursor-pointer ${
                  exportScope === 'full'
                    ? 'border-amber-500 bg-amber-500/10 text-slate-100'
                    : 'border-slate-800 bg-slate-900/50 text-slate-400 hover:text-slate-200'
                }`}
              >
                <div className="font-bold text-xs">الفيديو كامل لليوتيوب</div>
                <div className="text-[11px] text-slate-400 mt-0.5 font-mono-nums">
                  00:00 – {formatTimecode(playableDuration)}
                </div>
              </button>
              <button
                type="button"
                disabled={isExporting || ghDispatching}
                onClick={() => onChangeScope('scene')}
                className={`p-3 rounded-xl border text-right transition-colors cursor-pointer ${
                  exportScope === 'scene'
                    ? 'border-amber-500 bg-amber-500/10 text-slate-100'
                    : 'border-slate-800 bg-slate-900/50 text-slate-400 hover:text-slate-200'
                }`}
              >
                <div className="font-bold text-xs">المشهد الحالي فقط (مشهد 0{currentSceneId})</div>
                <div className="text-[11px] text-slate-400 mt-0.5 font-mono-nums">
                  {formatTimecode(Math.max(0, currentSceneStart - START_OFFSET))} –{' '}
                  {formatTimecode(Math.max(0, currentSceneEnd - START_OFFSET))}
                </div>
              </button>
            </div>
          </div>

          <div>
            <p className="text-slate-300 font-semibold mb-2 text-xs">الدقة النهائية</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: '4k', title: '4K Ultra HD', sub: '3840 × 2160' },
                  { id: '2k', title: '2K QHD', sub: '2560 × 1440' },
                  { id: '1080p', title: '1080p Full HD', sub: '1920 × 1080' },
                  { id: '720p', title: '720p HD', sub: '1280 × 720' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={isExporting || ghDispatching}
                  onClick={() => onChangeResolution(item.id)}
                  className={`p-2.5 rounded-xl border text-center transition-colors cursor-pointer ${
                    exportResolution === item.id
                      ? 'border-sky-500 bg-sky-500/10 text-sky-300'
                      : 'border-slate-800 bg-slate-900/50 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="text-xs font-extrabold">{item.title}</div>
                  <div className="text-[11px] font-mono-nums opacity-80 mt-0.5">{item.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {mode === 'github' ? (
            <div className="space-y-4">
              {/* FPS selector for GitHub Actions */}
              <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="flex items-center gap-2 text-xs text-slate-200 font-semibold">
                  <Film className="w-4 h-4 text-amber-400" />
                  <span>معدل الإطارات (FFmpeg H.264 + AAC 320k MP4)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {(['60', '30'] as const).map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      disabled={ghDispatching}
                      onClick={() => setFps(rate)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold font-mono-nums cursor-pointer ${
                        fps === rate
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:text-white'
                      }`}
                    >
                      {rate} FPS
                    </button>
                  ))}
                </div>
              </div>

              {ghLoading ? (
                <div className="flex items-center gap-2 p-4 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-300">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                  <span>جارٍ التحقق من ربط مستودع GitHub Actions...</span>
                </div>
              ) : ghStatus?.configured ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-emerald-950/35 border border-emerald-500/35 text-xs">
                    <div className="flex items-center gap-2 text-emerald-200 font-semibold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>
                        متصل بالمستودع:{' '}
                        <span className="font-mono-nums text-emerald-300">
                          {ghStatus.owner}/{ghStatus.repo}
                        </span>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void fetchRuns()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${polling ? 'animate-spin' : ''}`} />
                      <span>تحديث</span>
                    </button>
                  </div>

                  {ghError && (
                    <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                      <span>{ghError}</span>
                    </div>
                  )}

                  {ghSuccessMsg && (
                    <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-200">
                      {ghSuccessMsg}
                    </div>
                  )}

                  {/* Recent GitHub Actions Runs & Artifact Downloads */}
                  {runs.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-bold text-slate-300">
                        أحدث مهام التصيير على GitHub Actions
                      </p>
                      <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                        {runs.map((run) => {
                          const isDone = run.status === 'completed';
                          const isOk = isDone && run.conclusion === 'success';
                          const isFail = isDone && run.conclusion !== 'success';
                          return (
                            <div
                              key={run.id}
                              className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                            >
                              <div className="space-y-0.5 min-w-0">
                                <div className="flex items-center gap-2">
                                  {isOk ? (
                                    <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold text-[11px]">
                                      مكتمل
                                    </span>
                                  ) : isFail ? (
                                    <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold text-[11px]">
                                      {run.conclusion ?? 'فشل'}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold text-[11px]">
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                      <span>{run.status === 'queued' ? 'في الانتظار' : 'جارٍ التصيير'}</span>
                                    </span>
                                  )}
                                  <span className="text-slate-200 font-semibold truncate">
                                    {run.displayTitle}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-400 font-mono-nums">
                                  #{run.id} · {new Date(run.createdAt).toLocaleString('ar-EG')}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {run.artifacts
                                  .filter((a) => !a.expired)
                                  .map((art) => (
                                    <a
                                      key={art.id}
                                      href={`/api/github/artifacts/${art.id}/download`}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px]"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      <span>
                                        تنزيل ({(art.sizeInBytes / (1024 * 1024)).toFixed(1)} MB)
                                      </span>
                                    </a>
                                  ))}
                                <a
                                  href={run.htmlUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold"
                                >
                                  <span>التفاصيل</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2.5 text-xs">
                  <div className="font-bold text-amber-300">
                    تم تجهيز ملفات التصيير السحابي في المشروع بنجاح
                  </div>
                  <p className="text-slate-300 leading-relaxed">
                    يرسل هذا الوضع مهمة تصيير إلى سيرفرات GitHub لتصيير كل إطار بدقة 4K / 2K / 1080p حقيقية (60fps + FFmpeg MP4) دون إسقاط أي إطار ودون الضغط على جهازك. لتفعيل الزر التلقائي:
                  </p>
                  <ol className="list-decimal list-inside space-y-1 text-slate-400">
                    <li>ارفع المشروع إلى مستودعك على GitHub (ملف التشغيل مرفق تلقائيًا داخل المستودع).</li>
                    <li>
                      أضف متغيرات{' '}
                      <code className="text-amber-300 font-mono-nums">GITHUB_TOKEN</code> و{' '}
                      <code className="text-amber-300 font-mono-nums">GITHUB_OWNER</code> و{' '}
                      <code className="text-amber-300 font-mono-nums">GITHUB_REPO</code> في إعدادات Secrets بالمنصة.
                    </li>
                    <li>أو استخدم التبويب الثاني «التصدير المباشر من المتصفح» للتنزيل الفوري الآن حتى بدقة 4K.</li>
                  </ol>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-slate-400 leading-relaxed">
                يتم تسجيل الفيديو مباشرة من المتصفح بدقة {exportResolution.toUpperCase()} مع دمج الصوت الأصلي والمؤثرات الصوتية في الزمن الحقيقي. (دقة 4K في المتصفح تحتاج جهازًا قويًا، وللموثوقية القصوى يُفضّل GitHub Actions).
              </p>

              {isExporting && (
                <div className="space-y-2 p-3 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-amber-400 font-semibold">جارٍ تسجيل المونتاج...</span>
                    <span className="font-mono-nums text-slate-200">{exportProgress}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-amber-500 transition-all"
                      style={{ width: `${exportProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {exportError && (
                <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
                  {exportError}
                </div>
              )}

              {downloadUrl && (
                <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/40 flex items-center justify-between gap-3">
                  <span className="text-xs text-emerald-200 font-semibold">
                    اكتمل التصدير بنجاح!
                  </span>
                  <a
                    href={downloadUrl}
                    download={downloadFilename}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0"
                  >
                    <Download className="w-4 h-4" />
                    <span>تنزيل الملف</span>
                  </a>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
          {mode === 'github' ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-slate-300 hover:bg-slate-800 text-xs font-semibold cursor-pointer"
              >
                إغلاق
              </button>
              {ghStatus?.configured ? (
                <button
                  type="button"
                  disabled={ghDispatching}
                  onClick={() => void handleDispatchGithub()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-xs font-extrabold cursor-pointer"
                >
                  {ghDispatching ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Cloud className="w-4 h-4" />
                  )}
                  <span>إرسال للتصيير ({exportResolution.toUpperCase()} · {fps}fps)</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setMode('browser')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                >
                  <Monitor className="w-4 h-4" />
                  <span>التبديل للتصدير المباشر الآن</span>
                </button>
              )}
            </>
          ) : isExporting ? (
            <button
              type="button"
              onClick={onCancelBrowserExport}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
            >
              إيقاف التصدير
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-slate-300 hover:bg-slate-800 text-xs font-semibold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={onStartBrowserExport}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>بدء التسجيل ({exportResolution.toUpperCase()})</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
