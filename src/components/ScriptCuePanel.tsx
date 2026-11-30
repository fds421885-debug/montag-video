import React, { useState } from 'react';
import {
  Film,
  FileText,
  Layers,
  Volume2,
} from 'lucide-react';
import { SfxAudioEngine } from '../audio/sfxEngine';
import {
  CAPTIONS,
  SCENES,
  SEGMENTS,
  SFX_CUES,
  START_OFFSET,
  formatTimecode,
} from '../data/timeline';

interface ScriptCuePanelProps {
  currentTime: number;
  onSeek: (time: number) => void;
  sfxEngine: SfxAudioEngine;
}

export const ScriptCuePanel: React.FC<ScriptCuePanelProps> = ({
  currentTime,
  onSeek,
  sfxEngine,
}) => {
  const [activeTab, setActiveTab] = useState<'segments' | 'script' | 'sfx'>('segments');
  const safeT = Math.max(START_OFFSET, currentTime);

  return (
    <aside className="flex flex-col bg-[#0E131F] border border-slate-800/90 rounded-xl overflow-hidden h-[560px] lg:h-[620px]">
      {/* Segmented Control Tabs */}
      <div className="p-2 border-b border-slate-800/80 bg-[#0B0F19]">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-900/90">
          <button
            type="button"
            onClick={() => setActiveTab('segments')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'segments'
                ? 'bg-slate-800 text-amber-400'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>الانتقالات ({SEGMENTS.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('script')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'script'
                ? 'bg-slate-800 text-amber-400'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>السكريبت المتزامن</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sfx')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'sfx'
                ? 'bg-slate-800 text-amber-400'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5 shrink-0" />
            <span>المؤثرات ({SFX_CUES.length})</span>
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60">
        {activeTab === 'segments' &&
          SEGMENTS.map((seg) => {
            const isActive = safeT >= seg.start && safeT < seg.end;
            const scene = SCENES.find((s) => s.id === seg.sceneId);
            return (
              <button
                key={seg.id}
                type="button"
                onClick={() => onSeek(seg.start)}
                className={`w-full text-right px-4 py-3 transition-colors cursor-pointer block ${
                  isActive
                    ? 'bg-slate-800/75'
                    : 'hover:bg-slate-800/35'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2 h-2 rounded-sm shrink-0"
                      style={{ backgroundColor: seg.accentColor }}
                    />
                    <span className={`text-xs font-bold truncate ${isActive ? 'text-amber-300' : 'text-slate-200'}`}>
                      {seg.title}
                    </span>
                  </div>
                  <span className="font-mono-nums text-[11px] text-slate-400 shrink-0">
                    {formatTimecode(seg.start - START_OFFSET)} – {formatTimecode(seg.end - START_OFFSET)}
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed mb-1">
                  {seg.visualIdea}
                </p>
                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                  <span>{scene?.title.split(':')[0]}</span>
                  <span aria-hidden="true">·</span>
                  <span>{seg.bgLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-nums">{seg.transition}</span>
                </div>
              </button>
            );
          })}

        {activeTab === 'script' &&
          CAPTIONS.map((cap) => {
            const isActive = safeT >= cap.start && safeT <= cap.end;
            return (
              <button
                key={cap.id}
                type="button"
                onClick={() => onSeek(cap.start)}
                className={`w-full text-right px-4 py-3 transition-colors cursor-pointer block ${
                  isActive ? 'bg-amber-500/10' : 'hover:bg-slate-800/35'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 mb-1">
                  <span className="font-semibold text-slate-300">
                    المشهد {cap.sceneId}
                  </span>
                  <span className="font-mono-nums">
                    {formatTimecode(cap.start - START_OFFSET)}
                  </span>
                </div>
                <p
                  className={`text-sm leading-relaxed ${
                    isActive ? 'text-amber-300 font-bold' : 'text-slate-300'
                  }`}
                >
                  {cap.text}
                </p>
              </button>
            );
          })}

        {activeTab === 'sfx' &&
          SFX_CUES.map((cue) => {
            const isNear = Math.abs(safeT - cue.time) < 0.8;
            return (
              <div
                key={cue.id}
                className={`px-4 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                  isNear ? 'bg-amber-500/10' : 'hover:bg-slate-800/30'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSeek(cue.time)}
                  className="flex-1 text-right min-w-0 cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <Film className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className={`text-xs font-semibold truncate ${isNear ? 'text-amber-300' : 'text-slate-200'}`}>
                      {cue.label}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2">
                    <span className="font-mono-nums">{formatTimecode(cue.time - START_OFFSET)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-nums">{cue.kind}</span>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => sfxEngine.previewSfx(cue.kind)}
                  className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  سماع
                </button>
              </div>
            );
          })}
      </div>
    </aside>
  );
};
