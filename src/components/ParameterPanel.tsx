import { Car, SlidersHorizontal, Trash2, Waves, X } from 'lucide-react';
import type {
  PhysicsEntity,
  SimulationParams,
  VectorVisibility,
} from '../types/whiteboard';

interface ParameterPanelProps {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  params: SimulationParams;
  selectedEntity: PhysicsEntity | null;
  onChangeWaveHeight: (waveHeight: number) => void;
  onChangeMass: (mass: number) => void;
  onChangeVelocity: (velocity: number) => void;
  onDeselect: () => void;
  onDeleteSelected: () => void;
  vectorVisibility: VectorVisibility;
  onToggleVector: (key: keyof VectorVisibility) => void;
  onSpawnWaveAndBoat: () => void;
  onSpawnVehicle: () => void;
  isPlaying: boolean;
}

function getEntityTypeLabel(entity: PhysicsEntity): string {
  if (entity.type === 'water') return 'Suv zonasi';
  if (entity.type === 'boat') return 'Suzuvchi jism';
  return 'G‘ildirakli aravacha';
}

export function ParameterPanel({
  isOpen,
  onOpen,
  onClose,
  params,
  selectedEntity,
  onChangeWaveHeight,
  onChangeMass,
  onChangeVelocity,
  onDeselect,
  onDeleteSelected,
  vectorVisibility,
  onToggleVector,
  onSpawnWaveAndBoat,
  onSpawnVehicle,
  isPlaying,
}: ParameterPanelProps) {
  const isRigidSelected =
    selectedEntity !== null &&
    (selectedEntity.type === 'boat' || selectedEntity.type === 'vehicle');
  const isWaterSelected = selectedEntity?.type === 'water';

  const activeMass = isRigidSelected ? selectedEntity.mass : params.mass;
  const activeVelocity = isRigidSelected ? selectedEntity.velocity : params.velocity;

  const vectorItems: Array<{
    key: keyof VectorVisibility;
    symbol: string;
    label: string;
    dotClass: string;
    textClass: string;
  }> = [
    {
      key: 'velocity',
      symbol: 'v',
      label: 'Tezlik',
      dotClass: 'bg-blue-600',
      textClass: 'text-blue-700',
    },
    {
      key: 'gravity',
      symbol: 'Fg',
      label: 'Og‘irlik kuchi',
      dotClass: 'bg-red-600',
      textClass: 'text-red-700',
    },
    {
      key: 'buoyancy',
      symbol: 'Fa',
      label: 'Arximed kuchi',
      dotClass: 'bg-emerald-600',
      textClass: 'text-emerald-700',
    },
  ];

  const panelBody = (
    <>
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
          <h2 className="text-xs font-semibold tracking-wide text-slate-800 uppercase">
            Parametrlar
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          title="Panelni yopish"
          aria-label="Panelni yopish"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {selectedEntity ? (
        <div className="mb-3.5 flex items-center justify-between gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/75 px-2.5 py-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-indigo-950">
              {selectedEntity.name}
            </p>
            <p className="text-[10.5px] text-indigo-700">
              {getEntityTypeLabel(selectedEntity)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onDeleteSelected}
              className="cursor-pointer rounded-lg p-1 text-rose-600 hover:bg-rose-100"
              title="Tanlangan jismni o‘chirish"
              aria-label="Tanlangan jismni o‘chirish"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onDeselect}
              className="cursor-pointer rounded-lg p-1 text-indigo-600 hover:bg-indigo-100"
              title="Tanlovni bekor qilish"
              aria-label="Tanlovni bekor qilish"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <p className="mb-3 text-[11px] text-slate-500">Umumiy sozlamalar</p>
      )}

      <div className="space-y-3.5">
        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label htmlFor="wave-height-slider" className="font-medium text-slate-700">
              To‘lqin balandligi
            </label>
            <span className="font-mono text-[11px] font-semibold text-sky-700 tabular-nums">
              {params.waveHeight} px
            </span>
          </div>
          <input
            id="wave-height-slider"
            type="range"
            min={0}
            max={40}
            step={1}
            value={params.waveHeight}
            onChange={(e) => onChangeWaveHeight(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer accent-sky-600"
          />
        </div>

        <div className={isWaterSelected ? 'opacity-45' : ''}>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label htmlFor="mass-slider" className="font-medium text-slate-700">
              Jism massasi
            </label>
            <span className="font-mono text-[11px] font-semibold text-slate-800 tabular-nums">
              {activeMass.toFixed(1)} kg
            </span>
          </div>
          <input
            id="mass-slider"
            type="range"
            min={0.5}
            max={8.0}
            step={0.1}
            disabled={isWaterSelected}
            value={activeMass}
            onChange={(e) => onChangeMass(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer accent-indigo-600 disabled:cursor-not-allowed"
          />
        </div>

        <div className={isWaterSelected ? 'opacity-45' : ''}>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label htmlFor="velocity-slider" className="font-medium text-slate-700">
              Tezlik
            </label>
            <span className="font-mono text-[11px] font-semibold text-blue-700 tabular-nums">
              {activeVelocity.toFixed(1)} m/s
            </span>
          </div>
          <input
            id="velocity-slider"
            type="range"
            min={-8.0}
            max={8.0}
            step={0.5}
            disabled={isWaterSelected}
            value={activeVelocity}
            onChange={(e) => onChangeVelocity(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer accent-blue-600 disabled:cursor-not-allowed"
          />
        </div>
      </div>

      <div className="mt-4 border-t border-slate-100 pt-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            Vektorlar
          </span>
          <span
            className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
              isPlaying
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            {isPlaying ? 'Faol' : 'Boshlashda'}
          </span>
        </div>

        <div className="space-y-1.5">
          {vectorItems.map((item) => {
            const enabled = vectorVisibility[item.key];
            return (
              <div
                key={item.key}
                className="flex items-center justify-between text-[11px] text-slate-600"
              >
                <div className="flex items-center gap-2">
                  <span className={`inline-block h-2 w-2 rounded-full ${item.dotClass}`} />
                  <span>
                    <strong className={`font-semibold ${item.textClass}`}>{item.symbol}</strong> —{' '}
                    {item.label}
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={`${item.label} vektorini ko‘rsatish`}
                  onClick={() => onToggleVector(item.key)}
                  className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                    enabled ? 'bg-indigo-600' : 'bg-slate-200'
                  }`}
                >
                  <span
                    className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-xs transition-transform ${
                      enabled ? 'translate-x-3.5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-3.5 border-t border-slate-100 pt-3">
        <p className="mb-2 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          Tezkor namunalar
        </p>
        <div className="grid grid-cols-1 gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onSpawnWaveAndBoat();
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-xl border border-sky-200 bg-sky-50/80 px-2.5 py-2 text-left text-[11.5px] font-medium text-sky-900 transition-colors hover:bg-sky-100/80"
          >
            <Waves className="h-3.5 w-3.5 shrink-0 text-sky-600" />
            <span>To‘lqin + Qayiq qo‘shish</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onSpawnVehicle();
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/80 px-2.5 py-2 text-left text-[11.5px] font-medium text-indigo-900 transition-colors hover:bg-indigo-100/80"
          >
            <Car className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
            <span>Aravacha qo‘shish</span>
          </button>
        </div>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop (>= 768px): floating right-side card or compact expand chip */}
      <div className="hidden md:block">
        {!isOpen ? (
          <button
            type="button"
            onClick={onOpen}
            className="fixed top-20 right-4 z-20 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs font-semibold text-slate-700 shadow-md backdrop-blur-md hover:bg-slate-50"
          >
            <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
            <span>Parametrlar</span>
          </button>
        ) : (
          <aside
            aria-label="Fizik parametrlar paneli"
            className="fixed top-20 right-4 z-20 max-h-[calc(100vh-11rem)] w-68 overflow-y-auto rounded-2xl border border-slate-200/90 bg-white/95 p-4 text-slate-900 shadow-lg shadow-slate-900/5 backdrop-blur-md"
          >
            {panelBody}
          </aside>
        )}
      </div>

      {/* Mobile (< 768px): clean bottom sheet drawer */}
      {isOpen && (
        <div className="md:hidden">
          <div
            onClick={onClose}
            aria-hidden="true"
            className="fixed inset-0 z-30 bg-slate-900/25 backdrop-blur-[1px]"
          />
          <aside
            aria-label="Fizik parametrlar paneli"
            className="fixed inset-x-0 bottom-0 z-40 max-h-[75vh] overflow-y-auto rounded-t-3xl border-t border-slate-200 bg-white px-4 pt-2.5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-slate-900 shadow-2xl"
          >
            <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-300" />
            {panelBody}
          </aside>
        </div>
      )}
    </>
  );
}
