import React, { useState } from 'react';
import { Download, Eye, X } from 'lucide-react';

interface ThumbnailConcept {
  id: string;
  imageSrc: string;
  badgeText: string;
  badgeColor: string;
  headlineTop: string;
  headlineHighlight: string;
  highlightColor: string;
  conceptTitle: string;
  angleNote: string;
  styleTag: string;
}

const THUMBNAIL_CONCEPTS: ThumbnailConcept[] = [
  {
    id: 'thumb-1',
    imageSrc: '/src/assets/images/thumb_time_theft_1795975474596.jpg',
    badgeText: '04:39 فقط!',
    badgeColor: '#EF4444',
    headlineTop: 'تعب سنة كاملة',
    headlineHighlight: 'انسرق في ساعات؟',
    highlightColor: '#FBBF24',
    conceptTitle: 'المقارنة الزمنية الصادمة',
    angleNote: 'تركز على التناقض بين جهد سنة كاملة ونسخها بالذكاء الاصطناعي في 4 ساعات',
    styleTag: 'انقسام بصري عالي التباين',
  },
  {
    id: 'thumb-2',
    imageSrc: '/src/assets/images/thumb_tetris_clone_1795975475387.jpg',
    badgeText: '90° دوران',
    badgeColor: '#14B8A6',
    headlineTop: 'سرقوا لعبتها',
    headlineHighlight: 'من فيديو فقط!',
    highlightColor: '#5EEAD4',
    conceptTitle: 'لغز تتريس والنسخ المرئي',
    angleNote: 'تجذب الفضول حول قصة فريا هولمير واستنساخ اللعبة بمجرد مشاهدة المقطع',
    styleTag: 'لقطة ثلاثية الأبعاد تقنية',
  },
  {
    id: 'thumb-3',
    imageSrc: '/src/assets/images/thumb_reverse_shield_1795975475189.jpg',
    badgeText: 'الهندسة العكسية',
    badgeColor: '#F59E0B',
    headlineTop: 'كيف يخترقون',
    headlineHighlight: 'أفكار الألعاب؟',
    highlightColor: '#FDE68A',
    conceptTitle: 'أسرار الهندسة العكسية',
    angleNote: 'مثالية للجمهور المهتم بالجانب التقني وكيفية تحليل الألعاب وحمايتها',
    styleTag: 'تشخيص وتشفير أمني',
  },
  {
    id: 'thumb-4',
    imageSrc: '/src/assets/images/thumb_scale_verdict_1795975476676.jpg',
    badgeText: 'الحقيقة الكاملة',
    badgeColor: '#38BDF8',
    headlineTop: 'عدو المطورين',
    headlineHighlight: 'أم أداة إبداع؟',
    highlightColor: '#FBBF24',
    conceptTitle: 'الميزان: إبداع أم سرقة؟',
    angleNote: 'تثير النقاش وتدفع المشاهد للنقر لمعرفة الحكم النهائي وموقف Claude Code',
    styleTag: 'رمزية درامية متوازنة',
  },
];

export const ThumbnailShowcase: React.FC = () => {
  const [previewItem, setPreviewItem] = useState<ThumbnailConcept | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const handleDownloadPng = async (item: ThumbnailConcept) => {
    setDownloadingId(item.id);
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = item.imageSrc;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('تعذر تحميل الصورة'));
      });

      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Draw full 16:9 artwork
      ctx.drawImage(img, 0, 0, 1280, 720);

      // Measured dark contrast scrim for crisp Arabic legibility
      const scrim = ctx.createLinearGradient(0, 0, 1280, 720);
      scrim.addColorStop(0, 'rgba(6, 9, 16, 0.25)');
      scrim.addColorStop(0.55, 'rgba(6, 9, 16, 0.45)');
      scrim.addColorStop(1, 'rgba(6, 9, 16, 0.88)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, 1280, 720);

      const bottomScrim = ctx.createLinearGradient(0, 360, 0, 720);
      bottomScrim.addColorStop(0, 'rgba(6, 9, 16, 0)');
      bottomScrim.addColorStop(1, 'rgba(6, 9, 16, 0.92)');
      ctx.fillStyle = bottomScrim;
      ctx.fillRect(0, 360, 1280, 360);

      // Top-right accent badge
      ctx.save();
      ctx.direction = 'rtl';
      ctx.font = '900 32px "Cairo", sans-serif';
      const badgeW = ctx.measureText(item.badgeText).width + 54;
      const bx = 1280 - 52 - badgeW;
      const by = 46;
      ctx.fillStyle = item.badgeColor;
      ctx.beginPath();
      ctx.roundRect(bx, by, badgeW, 56, 10);
      ctx.fill();
      ctx.fillStyle = '#090C12';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.badgeText, bx + badgeW / 2, by + 29);

      // Bold YouTube Arabic Headline (Bottom-Right anchor)
      ctx.textAlign = 'right';
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 6;

      ctx.font = '900 76px "Cairo", sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(item.headlineTop, 1228, 540);

      ctx.font = '900 84px "Cairo", sans-serif';
      ctx.fillStyle = item.highlightColor;
      ctx.fillText(item.headlineHighlight, 1228, 638);
      ctx.restore();

      const pngUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = pngUrl;
      link.download = `youtube-thumbnail-${item.id}-1280x720.png`;
      link.click();
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <section id="thumbnails" className="space-y-4 pt-2 border-t border-slate-800/70">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-100">
            صور مصغرة مقترحة للفيديو (YouTube Thumbnails)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            4 تصاميم مقترحة عالية التباين بمقاس يوتيوب القياسي 16:9 جاهزة للمعاينة والتنزيل بجودة 1280×720
          </p>
        </div>
        <span className="text-xs text-slate-400 font-mono-nums">
          1280 × 720 PNG
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {THUMBNAIL_CONCEPTS.map((item, idx) => (
          <article
            key={item.id}
            className="bg-[#0E131F] border border-slate-800/90 rounded-xl overflow-hidden flex flex-col"
          >
            {/* 16:9 YouTube Thumbnail Visual Frame */}
            <div
              onClick={() => setPreviewItem(item)}
              className="relative w-full aspect-video bg-slate-950 overflow-hidden cursor-pointer group select-none"
            >
              <img
                src={item.imageSrc}
                alt={item.conceptTitle}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
              {/* Measured Contrast Scrim */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-black/20" />

              {/* Top-right Focal Accent Tag */}
              <div
                className="absolute top-3.5 right-3.5 px-3 py-1 rounded-md text-xs font-black text-slate-950 shadow-md"
                style={{ backgroundColor: item.badgeColor }}
              >
                {item.badgeText}
              </div>

              {/* Bottom-left simulated YouTube duration indicator */}
              <div className="absolute bottom-3 left-3 px-2 py-0.5 rounded bg-black/85 text-[11px] font-mono-nums font-bold text-slate-100">
                06:28
              </div>

              {/* Bold Arabic YouTube Typography Overlay */}
              <div className="absolute bottom-3.5 right-4 left-16 text-right">
                <div className="text-xl sm:text-2xl font-black text-white leading-tight drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)]">
                  {item.headlineTop}
                </div>
                <div
                  className="text-2xl sm:text-3xl font-black leading-tight drop-shadow-[0_3px_12px_rgba(0,0,0,0.95)]"
                  style={{ color: item.highlightColor }}
                >
                  {item.headlineHighlight}
                </div>
              </div>
            </div>

            {/* Clean Unboxed Metadata & Functional Actions */}
            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-400 mb-0.5">
                  <span className="font-mono-nums text-amber-400 font-bold">
                    0{idx + 1}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{item.styleTag}</span>
                </div>
                <h3 className="text-sm font-bold text-slate-100 truncate">
                  {item.conceptTitle}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  {item.angleNote}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPreviewItem(item)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>معاينة</span>
                </button>
                <button
                  type="button"
                  disabled={downloadingId === item.id}
                  onClick={() => void handleDownloadPng(item)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{downloadingId === item.id ? 'جارٍ التجهيز...' : 'تنزيل PNG'}</span>
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      {/* Fullscreen Lightbox Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="w-full max-w-4xl bg-[#0E131F] border border-slate-700/80 rounded-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-100 truncate">
                  {previewItem.conceptTitle}
                </h3>
                <p className="text-xs text-slate-400 truncate">
                  {previewItem.angleNote}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
                aria-label="إغلاق المعاينة"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative w-full aspect-video bg-black">
              <img
                src={previewItem.imageSrc}
                alt={previewItem.conceptTitle}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-black/20" />
              <div
                className="absolute top-6 right-6 px-4 py-1.5 rounded-lg text-base font-black text-slate-950 shadow-lg"
                style={{ backgroundColor: previewItem.badgeColor }}
              >
                {previewItem.badgeText}
              </div>
              <div className="absolute bottom-6 right-7 left-20 text-right">
                <div className="text-3xl sm:text-4xl font-black text-white leading-tight drop-shadow-[0_4px_14px_rgba(0,0,0,0.95)]">
                  {previewItem.headlineTop}
                </div>
                <div
                  className="text-4xl sm:text-5xl font-black leading-tight drop-shadow-[0_4px_16px_rgba(0,0,0,0.98)]"
                  style={{ color: previewItem.highlightColor }}
                >
                  {previewItem.headlineHighlight}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#0B0F19] border-t border-slate-800 flex items-center justify-between gap-4">
              <span className="text-xs text-slate-400">
                المقاس الجاهز للرفع على يوتيوب: 1280×720 بكسل
              </span>
              <button
                type="button"
                onClick={() => void handleDownloadPng(previewItem)}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>تنزيل الصورة المصغرة HD</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
