import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export function ToastStack({ toasts, onDismiss }) {
  if (!toasts.length) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-md w-[calc(100vw-2.5rem)]">
      {toasts.map((t) => {
        const isError = t.type === 'error';
        const isSuccess = t.type === 'success';
        const Icon = isError ? AlertCircle : isSuccess ? CheckCircle2 : Info;
        const styles = isError
          ? 'bg-rose-50 border-rose-200 text-rose-900'
          : isSuccess
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
            : 'bg-white border-slate-200 text-slate-900';
        const iconColor = isError ? 'text-rose-600' : isSuccess ? 'text-emerald-600' : 'text-blue-600';

        return (
          <div
            key={t.id}
            className={`flex items-start gap-3 p-3.5 rounded-xl border shadow-lg text-sm leading-snug ${styles}`}
          >
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
            <div className="flex-1 min-w-0">
              {t.title && <p className="font-semibold text-[13px] mb-0.5">{t.title}</p>}
              <p className="text-[13px] opacity-90 break-words">{t.message}</p>
            </div>
            <button
              onClick={() => onDismiss(t.id)}
              className="p-0.5 rounded hover:bg-black/5 text-current opacity-60 hover:opacity-100"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
