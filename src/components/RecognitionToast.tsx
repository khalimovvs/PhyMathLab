import type { ToastMessage } from '../types/whiteboard';

interface RecognitionToastProps {
  toast: ToastMessage | null;
}

export function RecognitionToast({ toast }: RecognitionToastProps) {
  if (!toast) return null;

  const badgeStyle =
    toast.variant === 'success'
      ? 'border-emerald-200 bg-emerald-50/95 text-emerald-800'
      : toast.variant === 'hint'
        ? 'border-indigo-200 bg-indigo-50/95 text-indigo-800'
        : 'border-slate-200 bg-white/95 text-slate-700';

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-20 flex justify-center px-4 md:bottom-4">
      <div
        role="status"
        aria-live="polite"
        className={`rounded-full border px-4 py-1.5 text-xs font-medium shadow-md backdrop-blur-md transition-all ${badgeStyle}`}
      >
        {toast.text}
      </div>
    </div>
  );
}
