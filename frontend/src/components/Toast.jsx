import { CheckCircle2, XCircle, AlertTriangle, Info } from 'lucide-react';
import './Toast.css';

const icons = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

const Toast = ({ toasts }) => {
  if (!toasts.length) return null;

  return (
    <div className="toast-container" role="status" aria-live="polite">
      {toasts.map(toast => {
        const Icon = icons[toast.type] || icons.success;
        return (
          <div key={toast.id} className={`toast-item toast-${toast.type || 'success'}`}>
            <Icon size={18} className="toast-icon" />
            <span className="toast-message">{toast.message}</span>
          </div>
        );
      })}
    </div>
  );
};

export default Toast;
