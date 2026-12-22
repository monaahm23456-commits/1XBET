import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastItem {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface ToastStackProps {
  items: ToastItem[];
  onDismiss: (id: number) => void;
}

export function ToastStack({ items, onDismiss }: ToastStackProps) {
  if (items.length === 0) return null;
  return (
    <div
      className="fixed top-4 left-1/2 -translate-x-1/2 z-[120] flex flex-col gap-2 w-[92vw] max-w-md pointer-events-none"
      role="status"
      aria-live="polite"
    >
      {items.map((item) => {
        const isErr = item.type === 'error';
        const isOk = item.type === 'success';
        return (
          <div
            key={item.id}
            className={`pointer-events-auto animate-slide-up flex items-center gap-3 px-4 py-3 rounded-xl shadow-lg border text-sm font-semibold ${
              isErr
                ? 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]'
                : isOk
                ? 'bg-[#ecfdf5] border-[#a7f3d0] text-[#065f46]'
                : 'bg-[#eff6ff] border-[#bfdbfe] text-[#1e40af]'
            }`}
          >
            {isErr ? (
              <AlertCircle className="w-5 h-5 shrink-0" />
            ) : isOk ? (
              <CheckCircle2 className="w-5 h-5 shrink-0" />
            ) : (
              <Info className="w-5 h-5 shrink-0" />
            )}
            <span className="flex-1 leading-snug">{item.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(item.id)}
              aria-label="إغلاق التنبيه"
              className="p-1 rounded-lg opacity-70 hover:opacity-100 transition-opacity"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
