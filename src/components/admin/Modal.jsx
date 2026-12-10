import React, { useCallback, useEffect, useRef, useId, useState } from 'react';

const FOCUSABLE_SELECTOR =
    'button:not([disabled]), [href]:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-"]):not([disabled])';

export default function Modal({
    isOpen = true,
    title,
    onClose,
    dirty = false,
    submitting = false,
    primaryLabel = 'Save',
    onPrimary,
    cancelLabel = 'Cancel',
    children,
    size = 'default',
    className = '',
    bodyClassName = '',
    footer
}) {
    const dialogRef = useRef(null);
    const previousFocusRef = useRef(null);
    const [confirming, setConfirming] = useState(false);
    const modalId = useId();

    const requestClose = useCallback(() => {
        if (dirty && !confirming) {
            setConfirming(true);
            return;
        }
        onClose();
    }, [dirty, confirming, onClose]);

    const handlePrimary = useCallback(() => {
        if (confirming || typeof onPrimary !== 'function') return;
        onPrimary();
    }, [confirming, onPrimary]);

    const handleKeyDown = useCallback(
        (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                requestClose();
                return;
            }
            if (event.key !== 'Tab') return;
            const dialog = dialogRef.current;
            if (!dialog) return;
            event.preventDefault();
            const focusables = Array.from(dialog.querySelectorAll(FOCUSABLE_SELECTOR));
            if (!focusables.length) return;
            const index = focusables.indexOf(document.activeElement);
            const next = event.shiftKey
                ? index <= 0 ? focusables.length - 1 : index - 1
                : index === focusables.length - 1 ? 0 : index + 1;
            focusables[next].focus();
        },
        [requestClose]
    );

    const handleFocusIn = useCallback((event) => {
        const dialog = dialogRef.current;
        if (!dialog || dialog.contains(event.target)) return;
        const first = dialog.querySelector(FOCUSABLE_SELECTOR);
        first?.focus();
    }, []);

    useEffect(() => {
        if (!isOpen) return;

        previousFocusRef.current = document.activeElement;
        document.documentElement.style.overflow = 'hidden';
        document.body.style.overflow = 'hidden';

        document.addEventListener('keydown', handleKeyDown);
        document.addEventListener('focusin', handleFocusIn, true);

        const dialog = dialogRef.current;
        const closeButton = dialog?.querySelector('[aria-label="Close dialog"]');
        const firstFocusable = closeButton ?? dialog?.querySelector(FOCUSABLE_SELECTOR);
        firstFocusable?.focus();

        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            document.removeEventListener('focusin', handleFocusIn, true);
            document.documentElement.style.overflow = '';
            document.body.style.overflow = '';
            previousFocusRef.current?.focus();
        };
    }, [isOpen, handleKeyDown, handleFocusIn]);

    if (!isOpen) return null;

    const dialogClass = [
        'admin-popup',
        size === 'wide' ? 'admin-popup--wide' : '',
        className
    ].filter(Boolean).join(' ');

    const footerContent = footer === null
        ? null
        : footer !== undefined
            ? <div className="admin-popup-footer">{footer}</div>
            : (
                <div className="admin-popup-footer">
                    <button type="button" className="btn btn-outline" onClick={requestClose} disabled={submitting}>
                        {cancelLabel}
                    </button>
                    <button
                        type="button"
                        className="btn btn-primary"
                        onClick={handlePrimary}
                        disabled={submitting}
                    >
                        {submitting ? 'Saving…' : primaryLabel}
                    </button>
                </div>
            );

    return (
        <div
            className="admin-popup-backdrop"
            data-testid="modal-backdrop"
            onClick={(event) => {
                if (event.target === event.currentTarget) requestClose();
            }}
        >
            <section
                ref={dialogRef}
                className={dialogClass}
                role="dialog"
                aria-modal="true"
                aria-labelledby={`admin-popup-title-${modalId}`}
            >
                <div className="admin-popup-header">
                    <h2 id={`admin-popup-title-${modalId}`}>{title}</h2>
                    <button
                        type="button"
                        className="admin-popup-close"
                        aria-label="Close dialog"
                        onClick={requestClose}
                        disabled={submitting}
                    >
                        <span aria-hidden="true">×</span>
                    </button>
                </div>
                <div className={`admin-popup-body${bodyClassName ? ` ${bodyClassName}` : ''}`}>
                    {confirming ? (
                        <div className="admin-popup-confirm">
                            <p>You have unsaved changes. Discard them?</p>
                            <div className="admin-popup-confirm-actions">
                                <button type="button" className="btn btn-outline" onClick={() => setConfirming(false)} autoFocus>
                                    Keep editing
                                </button>
                                <button type="button" className="btn btn-primary" onClick={requestClose}>
                                    Discard changes
                                </button>
                            </div>
                        </div>
                    ) : (
                        children
                    )}
                </div>
                {!confirming && footerContent}
            </section>
        </div>
    );
}
