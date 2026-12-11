import React from 'react';
import { Search, X } from 'lucide-react';

// Shared admin search box: labelled 40px input with search icon and a clear
// button. Used by DataTable (Customers), Orders, Returns, Products and the
// Customers mobile toolbar so every admin search looks and behaves the same.
// `onChange` receives the raw string value; debounce stays with the caller
// (DataTable debounces internally, the pages apply changes immediately).
export default function SearchField({
    id,
    label,
    value = '',
    onChange,
    placeholder = 'Search...',
    className = '',
}) {
    const handleChange = (event) => onChange?.(event.target.value);

    return (
        <div className={`admin-search-field${className ? ` ${className}` : ''}`}>
            <label htmlFor={id}>{label}</label>
            <div className="admin-search-field-box">
                <span className="admin-search-field-icon" aria-hidden="true"><Search size={16} /></span>
                <input
                    id={id}
                    type="search"
                    value={value}
                    placeholder={placeholder}
                    onChange={handleChange}
                />
                {value && (
                    <button
                        type="button"
                        className="admin-search-field-clear"
                        aria-label="Clear search"
                        onClick={() => onChange?.('')}
                    >
                        <X size={16} aria-hidden="true" />
                    </button>
                )}
            </div>
        </div>
    );
}
