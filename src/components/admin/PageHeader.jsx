import React from 'react';

export default function PageHeader({ eyebrow, title, subtitle, actions }) {
    return (
        <div className="admin-page-heading">
            <div className="admin-page-heading__text">
                {eyebrow ? <p className="admin-eyebrow">{eyebrow}</p> : null}
                <h1 className="admin-page-title">{title}</h1>
                {subtitle ? <p className="admin-page-subtitle">{subtitle}</p> : null}
            </div>
            {actions ? <div className="admin-page-actions">{actions}</div> : null}
        </div>
    );
}
