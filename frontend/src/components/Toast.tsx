import React, { useEffect } from 'react';
import { X, AlertCircle, CheckCircle, AlertTriangle } from 'lucide-react';

export type ToastType = 'success' | 'warning' | 'error' | 'info';

interface ToastProps {
  message: string;
  type?: ToastType;
  duration?: number;
  onClose: () => void;
}

const getToastStyles = (type: ToastType) => {
  switch (type) {
    case 'success':
      return {
        bg: 'bg-emerald-50',
        border: 'border-emerald-200',
        text: 'text-emerald-800',
        icon: <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />,
      };
    case 'warning':
      return {
        bg: 'bg-amber-50',
        border: 'border-amber-200',
        text: 'text-amber-800',
        icon: <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />,
      };
    case 'error':
      return {
        bg: 'bg-red-50',
        border: 'border-red-200',
        text: 'text-red-800',
        icon: <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />,
      };
    case 'info':
    default:
      return {
        bg: 'bg-blue-50',
        border: 'border-blue-200',
        text: 'text-blue-800',
        icon: <AlertCircle className="w-5 h-5 text-blue-600 shrink-0" />,
      };
  }
};

export const Toast: React.FC<ToastProps> = ({ message, type = 'info', duration = 4000, onClose }) => {
  useEffect(() => {
    const timer = setTimeout(onClose, duration);
    return () => clearTimeout(timer);
  }, [duration, onClose]);

  const styles = getToastStyles(type);

  return (
    <div
      className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 text-xs ${styles.bg} ${styles.border}`}
      role="alert"
    >
      <div className="flex items-center gap-3">
        {styles.icon}
        <span className={`${styles.text}`}>{message}</span>
      </div>
      <button
        type="button"
        onClick={onClose}
        className={`${styles.text} hover:opacity-70 cursor-pointer`}
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};

export const ToastContainer: React.FC<{
  toasts: Array<{ id: string; message: string; type: ToastType }>;
  onRemove: (id: string) => void;
}> = ({ toasts, onRemove }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 space-y-3 z-50 max-w-sm">
      {toasts.map((toast) => (
        <Toast
          key={toast.id}
          message={toast.message}
          type={toast.type}
          duration={4000}
          onClose={() => onRemove(toast.id)}
        />
      ))}
    </div>
  );
};
