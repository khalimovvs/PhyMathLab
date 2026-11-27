import {
  Eraser,
  MousePointer2,
  Pause,
  Pen,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { PenSettings, PenThickness, ToolType } from '../types/whiteboard';

const PEN_COLORS: Array<{ value: string; label: string }> = [
  { value: '#111827', label: 'Qora' },
  { value: '#2563EB', label: 'Ko‘k' },
  { value: '#DC2626', label: 'Qizil' },
  { value: '#16A34A', label: 'Yashil' },
  { value: '#7C3AED', label: 'Binafsha' },
];

const PEN_THICKNESSES: Array<{ value: PenThickness; label: string; dotSize: number }> = [
  { value: 'thin', label: 'Ingichka', dotSize: 4 },
  { value: 'medium', label: 'O‘rta', dotSize: 7 },
  { value: 'thick', label: 'Qalin', dotSize: 11 },
];

interface FloatingToolbarProps {
  tool: ToolType;
  onSelectTool: (tool: ToolType) => void;
  penSettings: PenSettings;
  onChangePenSettings: (next: PenSettings) => void;
  onUndo: () => void;
  canUndo: boolean;
  onClear: () => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  canResetSimulation: boolean;
  onResetSimulation: () => void;
  hasSelectedEntity: boolean;
  onDeleteSelected: () => void;
}

export function FloatingToolbar({
  tool,
  onSelectTool,
  penSettings,
  onChangePenSettings,
  onUndo,
  canUndo,
  onClear,
  isPlaying,
  onTogglePlay,
  canResetSimulation,
  onResetSimulation,
  hasSelectedEntity,
  onDeleteSelected,
}: FloatingToolbarProps) {
  const toolButtonClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors select-none cursor-pointer min-h-10 ${
      active
        ? 'bg-slate-900 text-white shadow-xs'
        : 'text-slate-700 hover:bg-slate-100 active:bg-slate-200'
    }`;

  const smartButtonClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors select-none cursor-pointer min-h-10 ${
      active
        ? 'bg-indigo-600 text-white shadow-xs'
        : 'text-indigo-700 hover:bg-indigo-50 active:bg-indigo-100'
    }`;

  return (
    <header className="pointer-events-none fixed inset-x-0 top-3 z-20 flex flex-col items-center gap-2 px-3">
      <nav
        aria-label="Asosiy boshqaruv paneli"
        className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-2xl border border-slate-200/90 bg-white/94 p-1.5 shadow-lg shadow-slate-900/5 backdrop-blur-md"
      >
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onSelectTool('select');
          }}
          className={toolButtonClass(tool === 'select')}
          title="Jismni tanlash va ko‘chirish"
        >
          <MousePointer2 className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">Tanlash</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onSelectTool('pen');
          }}
          className={toolButtonClass(tool === 'pen')}
          title="Oddiy qalam"
        >
          <Pen className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">Qalam</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onSelectTool('smart');
          }}
          className={smartButtonClass(tool === 'smart')}
          title="Aqlli fizika qalami (shakllarni taniydi)"
        >
          <Sparkles className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">Aqlli fizika</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onSelectTool('eraser');
          }}
          className={toolButtonClass(tool === 'eraser')}
          title="O‘chirg‘ich"
        >
          <Eraser className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">O‘chirg‘ich</span>
        </button>

        <div className="mx-1 h-6 w-px bg-slate-200" />

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onUndo();
          }}
          disabled={!canUndo}
          className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors select-none hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
          title="Ortga qaytarish (Ctrl+Z)"
        >
          <Undo2 className="h-4 w-4 shrink-0" />
          <span className="hidden md:inline">Ortga</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onClear();
          }}
          className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium text-rose-600 transition-colors select-none hover:bg-rose-50"
          title="Doskani tozalash"
        >
          <Trash2 className="h-4 w-4 shrink-0" />
          <span className="hidden md:inline">Tozalash</span>
        </button>

        <div className="mx-1 h-6 w-px bg-slate-200" />

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onTogglePlay();
          }}
          className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold shadow-xs transition-colors select-none ${
            isPlaying
              ? 'bg-amber-500 text-white hover:bg-amber-600'
              : 'bg-emerald-600 text-white hover:bg-emerald-700'
          }`}
          title="Simulyatsiyani boshlash / to‘xtatish (Space)"
        >
          {isPlaying ? (
            <>
              <Pause className="h-4 w-4 shrink-0" />
              <span>To‘xtatish</span>
            </>
          ) : (
            <>
              <Play className="h-4 w-4 shrink-0" />
              <span>Boshlash</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onResetSimulation();
          }}
          disabled={!canResetSimulation}
          className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors select-none hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
          title="Jismlarni boshlang‘ich holatga qaytarish"
        >
          <RotateCcw className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">Qayta</span>
        </button>
      </nav>

      {tool === 'pen' && (
        <div
          aria-label="Qalam rangi va qalinligi"
          className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-slate-200/90 bg-white/95 px-3 py-1.5 shadow-md shadow-slate-900/5 backdrop-blur-md"
        >
          <div className="flex items-center gap-1.5">
            {PEN_COLORS.map((c) => {
              const selected = penSettings.color === c.value;
              return (
                <button
                  key={c.value}
                  type="button"
                  title={c.label}
                  aria-label={`Qalam rangi: ${c.label}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onChangePenSettings({ ...penSettings, color: c.value });
                  }}
                  className={`h-6 w-6 cursor-pointer rounded-full border transition-transform ${
                    selected
                      ? 'scale-110 border-slate-900 ring-2 ring-slate-900/20'
                      : 'border-slate-300 hover:scale-105'
                  }`}
                  style={{ backgroundColor: c.value }}
                />
              );
            })}
          </div>

          <div className="mx-0.5 h-5 w-px bg-slate-200" />

          <div className="flex items-center gap-1">
            {PEN_THICKNESSES.map((t) => {
              const active = penSettings.thickness === t.value;
              return (
                <button
                  key={t.value}
                  type="button"
                  title={`${t.label} chiziq`}
                  aria-label={`Qalinlik: ${t.label}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onChangePenSettings({ ...penSettings, thickness: t.value });
                  }}
                  className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors ${
                    active ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span
                    className="rounded-full bg-current"
                    style={{ width: t.dotSize, height: t.dotSize }}
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {tool === 'select' && hasSelectedEntity && (
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-indigo-200 bg-white/95 px-3 py-1 text-[11px] text-slate-600 shadow-sm backdrop-blur-md">
          <span>Jismni sudrab joyini o‘zgartiring</span>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onDeleteSelected();
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 font-medium text-rose-600 hover:bg-rose-100"
            title="Tanlangan jismni o‘chirish (Delete)"
          >
            <Trash2 className="h-3 w-3" />
            <span>O‘chirish</span>
          </button>
        </div>
      )}
    </header>
  );
}
