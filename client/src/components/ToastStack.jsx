import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useDistribution } from '../context/DistributionContext';

export default function ToastStack() {
  const { toasts, dismissToast } = useDistribution();

  if (!toasts.length) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {toasts.map((t) => {
        const isWarn = t.type === 'warning';
        const isSuccess = t.type === 'success';
        const Icon = isWarn ? AlertTriangle : isSuccess ? CheckCircle2 : Info;
        const style = isWarn
          ? 'bg-rose-950/95 border-rose-500 text-rose-50'
          : isSuccess
            ? 'bg-emerald-950/95 border-emerald-500 text-emerald-50'
            : 'bg-slate-900/95 border-indigo-400 text-slate-50';

        return (
          <div
            key={t.id}
            className={`pointer-events-auto animate-slide-up rounded-xl border-l-4 p-3.5 shadow-xl backdrop-blur flex items-start gap-3 ${style}`}
          >
            <Icon className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold leading-snug">{t.title}</p>
              {t.message && <p className="text-xs opacity-85 mt-0.5 leading-snug">{t.message}</p>}
            </div>
            <button
              onClick={() => dismissToast(t.id)}
              className="p-1 rounded hover:bg-white/10 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
