import React from 'react';
import PageHeader from '../../../components/admin/PageHeader';

// Page header for the Returns list: title, live count and the "New Return" CTA.
export default function ReturnsListHeader({ totalReturns, pageMessage, onNewReturn }) {
    return (
        <>
            <PageHeader
                eyebrow="Sales"
                title="Returns"
                subtitle={`${totalReturns} customer return${totalReturns === 1 ? '' : 's'}`}
                actions={(
                    <button type="button" className="btn btn-primary" onClick={onNewReturn}>
                        New Return
                    </button>
                )}
            />

            {pageMessage && <div className="admin-message">{pageMessage}</div>}
        </>
    );
}
