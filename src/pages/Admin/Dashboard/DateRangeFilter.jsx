import React from 'react';
import { RANGE_OPTIONS } from '../../../utils/dateRange';

/**
 * DateRangeFilter — Preset range select plus custom from/to date inputs.
 * Controlled: value = { range, from, to }.
 */
export default function DateRangeFilter({ value, onChange }) {
    const isCustom = value.range === 'custom';

    const handleRange = (event) => {
        const range = event.target.value;
        onChange({ range, from: isCustom ? value.from : '', to: isCustom ? value.to : '' });
    };

    return (
        <div className="dash-filter">
            <label className="dash-filter__field">
                <span className="dash-filter__label">Period</span>
                <select className="dash-filter__select" value={value.range} onChange={handleRange}>
                    {RANGE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                            {option.label}
                        </option>
                    ))}
                </select>
            </label>

            {isCustom ? (
                <>
                    <label className="dash-filter__field">
                        <span className="dash-filter__label">From</span>
                        <input
                            type="date"
                            className="dash-filter__input"
                            value={value.from || ''}
                            max={value.to || undefined}
                            onChange={(event) => onChange({ ...value, from: event.target.value })}
                        />
                    </label>
                    <label className="dash-filter__field">
                        <span className="dash-filter__label">To (exclusive)</span>
                        <input
                            type="date"
                            className="dash-filter__input"
                            value={value.to || ''}
                            min={value.from || undefined}
                            onChange={(event) => onChange({ ...value, to: event.target.value })}
                        />
                    </label>
                </>
            ) : null}
        </div>
    );
}