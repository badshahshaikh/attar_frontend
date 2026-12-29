import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

const SUCCESS_TIMEOUT = 4000;
const ERROR_TIMEOUT = 6000;
const INFO_TIMEOUT = 4000;

const ToastContext = createContext({
    toast: () => {},
    success: () => {},
    error: () => {},
    info: () => {},
});

export function useToast() {
    return useContext(ToastContext);
}

export function ToastProvider({ children }) {
    const [toasts, setToasts] = useState([]);
    const idRef = useRef(0);
    const timersRef = useRef(new Map());

    const dismiss = useCallback((id) => {
        setToasts((prev) => prev.filter((entry) => entry.id !== id));
        const timer = timersRef.current.get(id);
        if (timer) {
            window.clearTimeout(timer);
            timersRef.current.delete(id);
        }
    }, []);

    const push = useCallback((type, message) => {
        if (!message) return;
        const id = ++idRef.current;
        const timeout = type === 'error' ? ERROR_TIMEOUT : type === 'info' ? INFO_TIMEOUT : SUCCESS_TIMEOUT;
        setToasts((prev) => [...prev.slice(-4), { id, type, message }]);
        const timer = window.setTimeout(() => dismiss(id), timeout);
        timersRef.current.set(id, timer);
    }, [dismiss]);

    const toast = useCallback((type, message) => push(type, message), [push]);
    const success = useCallback((message) => push('success', message), [push]);
    const error = useCallback((message) => push('error', message), [push]);
    const info = useCallback((message) => push('info', message), [push]);

    return (
        <ToastContext.Provider value={{ toast, success, error, info }}>
            {children}
            <div className="admin-toast-viewport" aria-live="polite">
                {toasts.map((entry) => (
                    <div
                        key={entry.id}
                        className={`admin-toast admin-toast--${entry.type}`}
                        role={entry.type === 'error' ? 'alert' : 'status'}
                        data-testid="admin-toast"
                    >
                        <span className="admin-toast-icon" aria-hidden="true">
                            {entry.type === 'success' ? <CheckCircle2 size={18} strokeWidth={1.8} /> : entry.type === 'error' ? <AlertCircle size={18} strokeWidth={1.8} /> : <Info size={18} strokeWidth={1.8} />}
                        </span>
                        <span className="admin-toast-message">{entry.message}</span>
                        <button
                            type="button"
                            className="admin-toast-close"
                            aria-label="Dismiss notification"
                            onClick={() => dismiss(entry.id)}
                        >
                            <X size={16} strokeWidth={2} aria-hidden="true" />
                        </button>
                    </div>
                ))}
            </div>
        </ToastContext.Provider>
    );
}

export default ToastContext;
