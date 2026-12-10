import React from 'react';

export default function StatusBadge({ status, label }) {
    const text = label ?? (status === 'active' ? 'Active' : status === 'inactive' ? 'Inactive' : String(status).charAt(0).toUpperCase() + String(status).slice(1));
    const variant = status === 'active' ? 'active' : status === 'inactive' ? 'inactive' : 'default';

    return (
        <span className={`status-badge status-badge--${variant}`} aria-label={`${text} status`}>
            {text}
        </span>
    );
}
