import { useRef } from 'react';
import {
  Eraser,
  ImagePlus,
  MousePointer2,
  Pause,
  Pen,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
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
  onUploadImageFile: (file: File) => void;
  onClear: () => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  canResetSimulation: boolean;
  onResetSimulation: () => void;
  hasSelection: boolean;
  onDeleteSelected: () => void;
  isPanelOpen: boolean;
  onTogglePanel: () => void;
}

export function FloatingToolbar({
  tool,
  onSelectTool,
  penSettings,
  onChangePenSettings,
  onUploadImageFile,
  onClear,
  isPlaying,
  onTogglePlay,
  canResetSimulation,
  onResetSimulation,
  hasSelection,
  onDeleteSelected,
  isPanelOpen,
  onTogglePanel,
}: FloatingToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const toolButtonClass = (active: boolean) =>
    `inline-flex items-center justify-center gap-1.5 rounded-xl min-h-9 min-w-8 px-1.5 py-1.5 sm:min-h-10 sm:px-3 sm:py-2 text-xs font-medium transition-colors select-none cursor-pointer ${
      active
        ? 'bg-slate-900 text-white shadow-xs'
        : 'text-slate-700 hover:bg-slate-100 active:bg-slate-200'
    }`;

  const smartButtonClass = (active: boolean) =>
    `inline-flex items-center justify-center gap-1.5 rounded-xl min-h-9 min-w-8 px-1.5 py-1.5 sm:min-h-10 sm:px-3 sm:py-2 text-xs font-medium transition-colors select-none cursor-pointer ${
      active
        ? 'bg-indigo-600 text-white shadow-xs'
        : 'text-indigo-700 hover:bg-indigo-50 active:bg-indigo-100'
    }`;

  return (
    <header className="pointer-events-none fixed inset-x-0 top-[calc(0.625rem+env(safe-area-inset-top))] z-20 flex flex-col items-center gap-2 px-2 sm:top-3 sm:px-3">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            onUploadImageFile(file);
          }
          e.target.value = '';
        }}
      />

      <nav
        aria-label="Asosiy boshqaruv paneli"
        className="pointer-events-auto flex max-w-full items-center justify-center gap-0.5 rounded-2xl border border-slate-200/90 bg-white/95 p-1 text-slate-900 shadow-lg shadow-slate-900/5 backdrop-blur-md sm:gap-1 sm:p-1.5"
      >
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onSelectTool('select');
          }}
          className={toolButtonClass(tool === 'select')}
          title="Tanlash va ko‘chirish"
          aria-label="Tanlash"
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
          aria-label="Qalam"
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
          aria-label="Aqlli fizika"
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
          aria-label="O‘chirg‘ich"
        >
          <Eraser className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">O‘chirg‘ich</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            fileInputRef.current?.click();
          }}
          className="inline-flex min-h-9 min-w-8 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-1.5 py-1.5 text-xs font-medium text-slate-700 transition-colors select-none hover:bg-slate-100 sm:min-h-10 sm:px-2.5 sm:py-2"
          title="Masala rasmini yuklash (yoki Ctrl+V)"
          aria-label="Rasm qo‘shish"
        >
          <ImagePlus className="h-4 w-4 shrink-0" />
          <span className="hidden lg:inline">Rasm</span>
        </button>

        <div className="mx-0.5 h-5 w-px bg-slate-200 sm:mx-1 sm:h-6" />

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onClear();
          }}
          className="inline-flex min-h-9 min-w-8 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-1.5 py-1.5 text-xs font-medium text-rose-600 transition-colors select-none hover:bg-rose-50 sm:min-h-10 sm:px-2.5 sm:py-2"
          title="Doskani tozalash"
          aria-label="Tozalash"
        >
          <Trash2 className="h-4 w-4 shrink-0" />
          <span className="hidden md:inline">Tozalash</span>
        </button>

        <div className="mx-0.5 h-5 w-px bg-slate-200 sm:mx-1 sm:h-6" />

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onTogglePlay();
          }}
          className={`inline-flex min-h-9 min-w-8 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 text-xs font-semibold shadow-xs transition-colors select-none sm:min-h-10 sm:px-3.5 sm:py-2 ${
            isPlaying
              ? 'bg-amber-500 text-white hover:bg-amber-600'
              : 'bg-emerald-600 text-white hover:bg-emerald-700'
          }`}
          title="Simulyatsiyani boshlash / to‘xtatish (Space)"
          aria-label={isPlaying ? 'To‘xtatish' : 'Boshlash'}
        >
          {isPlaying ? (
            <>
              <Pause className="h-4 w-4 shrink-0" />
              <span className="hidden min-[500px]:inline">To‘xtatish</span>
            </>
          ) : (
            <>
              <Play className="h-4 w-4 shrink-0" />
              <span className="hidden min-[500px]:inline">Boshlash</span>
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
          className="inline-flex min-h-9 min-w-8 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-1.5 py-1.5 text-xs font-medium text-slate-700 transition-colors select-none hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-10 sm:px-2.5 sm:py-2"
          title="Jismlarni boshlang‘ich holatga qaytarish"
          aria-label="Qayta"
        >
          <RotateCcw className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">Qayta</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onTogglePanel();
          }}
          className={`relative inline-flex min-h-9 min-w-8 cursor-pointer items-center justify-center rounded-xl px-1.5 py-1.5 text-xs font-medium transition-colors select-none md:hidden ${
            isPanelOpen
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
          title="Parametrlar paneli"
          aria-label="Parametrlar"
          aria-expanded={isPanelOpen}
        >
          <SlidersHorizontal className="h-4 w-4 shrink-0" />
          {hasSelection && !isPanelOpen && (
            <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-indigo-600" />
          )}
        </button>
      </nav>

      {tool === 'pen' && (
        <div
          aria-label="Qalam rangi va qalinligi"
          className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-slate-200/90 bg-white/95 px-3 py-1.5 text-slate-900 shadow-md shadow-slate-900/5 backdrop-blur-md"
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

      {tool === 'select' && hasSelection && (
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-indigo-200 bg-white/95 px-3 py-1 text-[11px] text-slate-700 shadow-sm backdrop-blur-md">
          <span>Sudrab ko‘chiring yoki o‘lchamini o‘zgartiring</span>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onDeleteSelected();
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 font-medium text-rose-600 hover:bg-rose-100"
            title="Tanlanganni o‘chirish (Delete)"
          >
            <Trash2 className="h-3 w-3" />
            <span>O‘chirish</span>
          </button>
        </div>
      )}
    </header>
  );
}
