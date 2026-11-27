import { Minus, Plus, Redo2, Undo2 } from 'lucide-react';
import type { BackgroundMode } from '../types/whiteboard';

const BG_MODES: Array<{ value: BackgroundMode; label: string }> = [
  { value: 'white', label: 'Oq' },
  { value: 'grid', label: 'Katakli' },
  { value: 'dots', label: 'Nuqtali' },
];

interface CanvasControlsProps {
  backgroundMode: BackgroundMode;
  onChangeBackground: (mode: BackgroundMode) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
}

export function CanvasControls({
  backgroundMode,
  onChangeBackground,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  zoom,
  onZoomIn,
  onZoomOut,
  onResetZoom,
}: CanvasControlsProps) {
  return (
    <>
      {/* Bottom-left: Background mode + Undo/Redo */}
      <div className="pointer-events-auto fixed bottom-4 left-3 z-20 flex flex-wrap items-center gap-1 rounded-2xl border border-slate-200/90 bg-white/94 p-1.5 shadow-lg shadow-slate-900/5 backdrop-blur-md sm:left-4">
        <div role="group" aria-label="Doska foni" className="flex items-center gap-0.5">
          {BG_MODES.map((m) => {
            const active = backgroundMode === m.value;
            return (
              <button
                key={m.value}
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onChangeBackground(m.value);
                }}
                className={`cursor-pointer rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors select-none ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        <div className="mx-1 h-5 w-px bg-slate-200" />

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onUndo();
          }}
          disabled={!canUndo}
          className="inline-flex cursor-pointer items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-medium text-slate-700 transition-colors select-none hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
          title="Ortga (Ctrl+Z)"
        >
          <Undo2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Ortga</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onRedo();
          }}
          disabled={!canRedo}
          className="inline-flex cursor-pointer items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-medium text-slate-700 transition-colors select-none hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
          title="Oldinga (Ctrl+Y)"
        >
          <Redo2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Oldinga</span>
        </button>
      </div>

      {/* Bottom-right: Zoom controls */}
      <div
        aria-label="Masshtab boshqaruvi"
        className="pointer-events-auto fixed right-3 bottom-4 z-20 flex items-center gap-0.5 rounded-2xl border border-slate-200/90 bg-white/94 p-1.5 shadow-lg shadow-slate-900/5 backdrop-blur-md sm:right-4"
      >
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onZoomOut();
          }}
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100"
          title="Kichiklashtirish"
          aria-label="Kichiklashtirish"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onResetZoom();
          }}
          className="min-w-12 cursor-pointer rounded-xl px-2 py-1 text-center font-mono text-xs font-semibold text-slate-700 tabular-nums transition-colors hover:bg-slate-100"
          title="100% ga qaytarish"
        >
          {Math.round(zoom * 100)}%
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onZoomIn();
          }}
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100"
          title="Kattalashtirish"
          aria-label="Kattalashtirish"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </>
  );
}
