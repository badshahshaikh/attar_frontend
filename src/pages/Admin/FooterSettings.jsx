import React from 'react';
import PageHeader from '../../components/admin/PageHeader';
import { useFooterSettings } from '../../features/footer-settings/hooks/useFooterSettings';
import '../../styles/admin/shared/admin-shared.css';
import './FooterSettings.css';

export default function FooterSettings() {
    const {
        settings,
        loading,
        saving,
        error,
        success,
        showJsonEditor,
        jsonText,
        jsonError,
        handleInputChange,
        handleToggleChange,
        handleSave,
        handleJsonSave,
        handleCancel,
        setShowJsonEditor,
        setJsonText
    } = useFooterSettings();

    if (loading) {
        return (
            <section className="admin-page">
                <div className="admin-state">Loading footer settings...</div>
            </section>
        );
    }

    return (
        <section className="admin-page">
            <PageHeader
                eyebrow="Website"
                title="Footer Settings"
                subtitle="Manage your website footer content and contact information."
                actions={(
                    <button
                        className="btn btn-outline"
                        onClick={() => setShowJsonEditor(!showJsonEditor)}
                    >
                        {showJsonEditor ? 'Form Editor' : 'JSON Editor'}
                    </button>
                )}
            />

            {error && <div className="admin-alert">{error}</div>}
            {success && <div className="admin-alert admin-alert-success">{success}</div>}

            {showJsonEditor ? (
                <div className="admin-form footer-settings-form">
                    <section className="admin-form-section footer-settings-section footer-settings-section--advanced" aria-labelledby="footer-section-json">
                        <div className="admin-form-section-head">
                            <span className="admin-form-section-index" aria-hidden="true" />
                            <h3 id="footer-section-json">JSON Configuration</h3>
                        </div>
                        <div className="admin-field">
                            <label htmlFor="footer-json">JSON Configuration</label>
                            <textarea
                                id="footer-json"
                                className="footer-settings-json"
                                value={jsonText}
                                onChange={(e) => setJsonText(e.target.value)}
                                rows={20}
                            />
                            {jsonError && <div className="admin-alert">{jsonError}</div>}
                        </div>
                    </section>
                    <div className="admin-form-actions">
                        <button className="btn btn-outline" onClick={handleCancel}>Cancel</button>
                        <button className="btn btn-primary" onClick={handleJsonSave} disabled={saving}>
                            {saving ? 'Saving...' : 'Save Changes'}
                        </button>
                    </div>
                </div>
            ) : (
                <form className="admin-form footer-settings-form" onSubmit={(e) => { e.preventDefault(); handleSave(); }}>
                    {/* Brand Information */}
                    <section className="admin-form-section footer-settings-section footer-settings-section--brand" aria-labelledby="footer-section-brand">
                        <div className="admin-form-section-head">
                            <span className="admin-form-section-index" aria-hidden="true" />
                            <h3 id="footer-section-brand">Brand Information</h3>
                        </div>
                        <div className="admin-form-section-grid">
                            <div className="admin-field">
                                <label htmlFor="footer-brand-name">Brand Name</label>
                                <input
                                    id="footer-brand-name"
                                    type="text"
                                    value={settings.brand.name}
                                    onChange={(e) => handleInputChange('brand', 'name', e.target.value)}
                                    placeholder="MS Fragrance"
                                />
                            </div>
                            <div className="admin-field">
                                <label htmlFor="footer-brand-logo">Logo URL</label>
                                <input
                                    id="footer-brand-logo"
                                    type="text"
                                    value={settings.brand.logo}
                                    onChange={(e) => handleInputChange('brand', 'logo', e.target.value)}
                                    placeholder="https://..."
                                />
                                {settings.brand.logo && (
                                    <span className="footer-settings-logo-preview">
                                        <img
                                            key={settings.brand.logo}
                                            src={settings.brand.logo}
                                            alt="Brand logo preview"
                                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                        />
                                        <span>Logo preview</span>
                                    </span>
                                )}
                            </div>
                            <div className="admin-field admin-field-wide">
                                <label htmlFor="footer-brand-description">Brand Description</label>
                                <textarea
                                    id="footer-brand-description"
                                    value={settings.brand.description}
                                    onChange={(e) => handleInputChange('brand', 'description', e.target.value)}
                                    rows={3}
                                    placeholder="Your brand description"
                                />
                            </div>
                        </div>
                    </section>

                    {/* Contact Information */}
                    <section className="admin-form-section footer-settings-section footer-settings-section--contact" aria-labelledby="footer-section-contact">
                        <div className="admin-form-section-head">
                            <span className="admin-form-section-index" aria-hidden="true" />
                            <h3 id="footer-section-contact">Contact Information</h3>
                        </div>
                        <div className="admin-form-section-grid">
                            <div className="admin-field">
                                <label htmlFor="footer-contact-email">Email</label>
                                <input
                                    id="footer-contact-email"
                                    type="email"
                                    value={settings.contact.email}
                                    onChange={(e) => handleInputChange('contact', 'email', e.target.value)}
                                    placeholder="example@email.com"
                                />
                            </div>
                            <div className="admin-field">
                                <label htmlFor="footer-contact-phone">Phone</label>
                                <input
                                    id="footer-contact-phone"
                                    type="text"
                                    value={settings.contact.phone}
                                    onChange={(e) => handleInputChange('contact', 'phone', e.target.value)}
                                    placeholder="+91 XXXXX XXXXX"
                                />
                            </div>
                            <div className="admin-field">
                                <label htmlFor="footer-contact-whatsapp">WhatsApp</label>
                                <input
                                    id="footer-contact-whatsapp"
                                    type="text"
                                    value={settings.contact.whatsapp}
                                    onChange={(e) => handleInputChange('contact', 'whatsapp', e.target.value)}
                                    placeholder="+91 XXXXX XXXXX"
                                />
                            </div>
                            <div className="admin-field">
                                <label htmlFor="footer-contact-address">Address</label>
                                <textarea
                                    id="footer-contact-address"
                                    value={settings.contact.address}
                                    onChange={(e) => handleInputChange('contact', 'address', e.target.value)}
                                    rows={2}
                                    placeholder="Your business address"
                                />
                            </div>
                        </div>
                    </section>

                    {/* Social Media */}
                    <section className="admin-form-section footer-settings-section footer-settings-section--social" aria-labelledby="footer-section-social">
                        <div className="admin-form-section-head">
                            <span className="admin-form-section-index" aria-hidden="true" />
                            <h3 id="footer-section-social">Social Media</h3>
                        </div>
                        <div className="admin-form-section-grid">
                            <div className="admin-field">
                                <label htmlFor="footer-social-instagram">Instagram URL</label>
                                <input
                                    id="footer-social-instagram"
                                    type="text"
                                    value={settings.socialMedia.instagram}
                                    onChange={(e) => handleInputChange('socialMedia', 'instagram', e.target.value)}
                                    placeholder="https://instagram.com/..."
                                />
                            </div>
                            <div className="admin-field">
                                <label htmlFor="footer-social-facebook">Facebook URL</label>
                                <input
                                    id="footer-social-facebook"
                                    type="text"
                                    value={settings.socialMedia.facebook}
                                    onChange={(e) => handleInputChange('socialMedia', 'facebook', e.target.value)}
                                    placeholder="https://facebook.com/..."
                                />
                            </div>
                            <div className="admin-field">
                                <label htmlFor="footer-social-youtube">YouTube URL</label>
                                <input
                                    id="footer-social-youtube"
                                    type="text"
                                    value={settings.socialMedia.youtube}
                                    onChange={(e) => handleInputChange('socialMedia', 'youtube', e.target.value)}
                                    placeholder="https://youtube.com/..."
                                />
                            </div>
                            <div className="admin-field">
                                <label htmlFor="footer-social-twitter">Twitter/X URL</label>
                                <input
                                    id="footer-social-twitter"
                                    type="text"
                                    value={settings.socialMedia.twitter}
                                    onChange={(e) => handleInputChange('socialMedia', 'twitter', e.target.value)}
                                    placeholder="https://twitter.com/..."
                                />
                            </div>
                        </div>
                    </section>

                    {/* Footer Links */}
                    <section className="admin-form-section footer-settings-section footer-settings-section--links" aria-labelledby="footer-section-links">
                        <div className="admin-form-section-head">
                            <span className="admin-form-section-index" aria-hidden="true" />
                            <h3 id="footer-section-links">Footer Links</h3>
                        </div>
                        <div className="footer-settings-toggle-grid">
                            <label className="footer-setting-toggle">
                                <input
                                    type="checkbox"
                                    checked={settings.links.shop}
                                    onChange={() => handleToggleChange('links', 'shop')}
                                />
                                <span>Show Shop Link</span>
                            </label>
                            <label className="footer-setting-toggle">
                                <input
                                    type="checkbox"
                                    checked={settings.links.about}
                                    onChange={() => handleToggleChange('links', 'about')}
                                />
                                <span>Show About Link</span>
                            </label>
                            <label className="footer-setting-toggle">
                                <input
                                    type="checkbox"
                                    checked={settings.links.collections}
                                    onChange={() => handleToggleChange('links', 'collections')}
                                />
                                <span>Show Collections Link</span>
                            </label>
                            <label className="footer-setting-toggle">
                                <input
                                    type="checkbox"
                                    checked={settings.links.contact}
                                    onChange={() => handleToggleChange('links', 'contact')}
                                />
                                <span>Show Contact Link</span>
                            </label>
                        </div>
                    </section>

                    {/* Newsletter */}
                    <section className="admin-form-section footer-settings-section footer-settings-section--newsletter" aria-labelledby="footer-section-newsletter">
                        <div className="admin-form-section-head">
                            <span className="admin-form-section-index" aria-hidden="true" />
                            <h3 id="footer-section-newsletter">Newsletter</h3>
                        </div>
                        <label className="footer-setting-toggle">
                            <input
                                type="checkbox"
                                checked={settings.newsletter.enabled}
                                onChange={() => handleToggleChange('newsletter', 'enabled')}
                            />
                            <span>Enable Newsletter</span>
                        </label>
                        <div className="admin-form-section-grid">
                            <div className="admin-field">
                                <label htmlFor="footer-newsletter-title">Newsletter Title</label>
                                <input
                                    id="footer-newsletter-title"
                                    type="text"
                                    value={settings.newsletter.title}
                                    onChange={(e) => handleInputChange('newsletter', 'title', e.target.value)}
                                    placeholder="Stay Updated"
                                />
                            </div>
                            <div className="admin-field">
                                <label htmlFor="footer-newsletter-description">Newsletter Description</label>
                                <textarea
                                    id="footer-newsletter-description"
                                    value={settings.newsletter.description}
                                    onChange={(e) => handleInputChange('newsletter', 'description', e.target.value)}
                                    rows={2}
                                    placeholder="Subscribe to receive updates and exclusive offers."
                                />
                            </div>
                        </div>
                    </section>

                    {/* Copyright */}
                    <section className="admin-form-section footer-settings-section footer-settings-section--copyright" aria-labelledby="footer-section-copyright">
                        <div className="admin-form-section-head">
                            <span className="admin-form-section-index" aria-hidden="true" />
                            <h3 id="footer-section-copyright">Copyright</h3>
                        </div>
                        <div className="admin-form-section-grid">
                            <div className="admin-field admin-field-wide">
                                <label htmlFor="footer-copyright-text">Copyright Text</label>
                                <input
                                    id="footer-copyright-text"
                                    type="text"
                                    value={settings.copyright.text}
                                    onChange={(e) => handleInputChange('copyright', 'text', e.target.value)}
                                    placeholder="© 2026 MS Fragrance. All rights reserved."
                                />
                            </div>
                        </div>
                    </section>

                    <div className="admin-form-actions">
                        <button type="button" className="btn btn-outline" onClick={handleCancel}>Cancel</button>
                        <button type="submit" className="btn btn-primary" disabled={saving}>
                            {saving ? 'Saving...' : 'Save Changes'}
                        </button>
                    </div>
                </form>
            )}
        </section>
    );
}
