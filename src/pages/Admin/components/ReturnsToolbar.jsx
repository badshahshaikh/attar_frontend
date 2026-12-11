import React from 'react';
import { ChevronDown } from 'lucide-react';
import SearchField from '../../../components/admin/SearchField';
import { RETURN_STATUS_OPTIONS, statusLabel } from '../returnsConstants';

// Search + status filter toolbar. Both inputs reset pagination to page 1,
// mirroring the original inline behaviour.
export default function ReturnsToolbar({ search, statusFilter, onSearchChange, onStatusChange }) {
    return (
        <div className="admin-toolbar returns-toolbar">
            <SearchField
                id="return-search"
                label="Search returns"
                value={search}
                placeholder="Search returns..."
                onChange={onSearchChange}
                className="returns-search-field"
            />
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
