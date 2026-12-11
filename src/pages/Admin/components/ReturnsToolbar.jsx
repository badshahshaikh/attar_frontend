import React from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { RETURN_STATUS_OPTIONS, statusLabel } from '../returnsConstants';

// Search + status filter toolbar. Both inputs reset pagination to page 1,
// mirroring the original inline behaviour.
export default function ReturnsToolbar({ search, statusFilter, onSearchChange, onStatusChange }) {
    return (
        <div className="admin-toolbar returns-toolbar">
            <div className="returns-search">
                <label htmlFor="return-search">Search returns</label>
                <div className="returns-search-box">
                    <span className="returns-search-icon" aria-hidden="true"><Search size={16} /></span>
                    <input
                        id="return-search"
                        type="search"
                        value={search}
                        onChange={(event) => onSearchChange(event.target.value)}
                        placeholder="Search returns..."
                    />
                    {search && (
                        <button
                            type="button"
                            className="returns-search-clear"
                            aria-label="Clear search"
                            onClick={() => onSearchChange('')}
                        >
                            <X size={16} aria-hidden="true" />
                        </button>
                    )}
                </div>
            </div>
            <div className="returns-filter">
                <label htmlFor="return-status-filter">Status</label>
                <span className="returns-select-wrap">
                    <select
                        id="return-status-filter"
                        value={statusFilter}
                        onChange={(event) => onStatusChange(event.target.value)}
                        className="admin-select"
                    >
                        <option value="">All statuses</option>
                        {RETURN_STATUS_OPTIONS.map((value) => (
                            <option key={value} value={value}>{statusLabel(value)}</option>
                        ))}
                    </select>
                    <ChevronDown className="returns-select-chevron" size={16} aria-hidden="true" />
                </span>
            </div>
        </div>
    );
}
