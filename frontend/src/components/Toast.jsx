import React, { useEffect } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';

export const ToastContainer = ({ toasts, removeToast }) => {
  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onClose={() => removeToast(toast.id)} />
      ))}
    </div>
  );
};

const ToastItem = ({ toast, onClose }) => {
  useEffect(() => {
    const timer = setTimeout(() => {
      onClose();
    }, toast.duration || 4500);
    return () => clearTimeout(timer);
  }, [toast, onClose]);

  const icons = {
    success: <CheckCircle2 className="w-5 h-5 text-[#165e33] shrink-0" />,
    error: <AlertCircle className="w-5 h-5 text-[#be123c] shrink-0" />,
    warning: <AlertTriangle className="w-5 h-5 text-[#a84408] shrink-0" />,
    info: <Info className="w-5 h-5 text-[#b93f0a] shrink-0" />,
  };

  const styles = {
    success: 'border-[#86c59d] bg-[#f4fbf6] border-l-4 border-l-[#165e33]',
    error: 'border-[#e8a8b2] bg-[#fdf4f5] border-l-4 border-l-[#be123c]',
    warning: 'border-[#e6c08a] bg-[#fffaf0] border-l-4 border-l-[#a84408]',
    info: 'border-[#e6b39a] bg-[#fff7f2] border-l-4 border-l-[#b93f0a]',
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-auto flex items-start justify-between gap-3 p-4 rounded-md border shadow-xl transition-all animate-in fade-in slide-in-from-bottom-2 ${
        styles[toast.type] || styles.info
      }`}
    >
      <div className="flex items-start gap-3">
        {icons[toast.type] || icons.info}
        <div>
          {toast.title && (
            <h4 className="font-bold text-sm leading-tight text-[#111111]">{toast.title}</h4>
          )}
          <p className="text-xs font-medium text-[#333333] mt-0.5 leading-relaxed">
            {toast.message}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close notification"
        className="text-[#595959] hover:text-[#111111] hover:bg-black/5 transition-colors p-1 -mr-1 -mt-1 rounded-sm shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
