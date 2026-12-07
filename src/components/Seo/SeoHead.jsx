import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useSeoMetadata } from '../../hooks/useSeoMetadata';

const NON_INDEXABLE_PREFIXES = ['/cart', '/checkout', '/wishlist', '/account', '/login', '/register', '/admin'];
const DEFAULT_TITLE = 'MS Fragrance';

function isNonIndexable(pathname) {
    return NON_INDEXABLE_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + '/'));
}

function upsertMeta(attr, name, content) {
    let el = document.head.querySelector(`meta[${attr}="${name}"]`);
    if (content === undefined || content === null || content === '') {
        if (el) el.remove();
        return;
    }
    if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, name);
        document.head.appendChild(el);
    }
    el.setAttribute('content', content);
}

function setMeta(name, content, attr = 'name') {
    upsertMeta(attr, name, content);
}

function removeMeta(attr, name) {
    const el = document.head.querySelector(`meta[${attr}="${name}"]`);
    if (el) el.remove();
}

function setLink(rel, href) {
    let el = document.head.querySelector(`link[rel="${rel}"]`);
    if (!href) {
        if (el) el.remove();
        return;
    }
    if (!el) {
        el = document.createElement('link');
        el.setAttribute('rel', rel);
        document.head.appendChild(el);
    }
    el.setAttribute('href', href);
}

function isValidUrl(value) {
    if (!value) return false;
    try {
        const u = new URL(value);
        return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
        return false;
    }
}

function canonicalFor(pathname, data) {
    if (data && data.canonical_url && isValidUrl(data.canonical_url)) {
        return data.canonical_url;
    }
    try {
        return new URL(pathname, window.location.origin).href;
    } catch {
        return window.location.origin + pathname;
    }
}

function clearRouteSeo() {
    document.title = DEFAULT_TITLE;
    removeMeta('name', 'description');
    removeMeta('name', 'robots');
    removeMeta('property', 'og:title');
    removeMeta('property', 'og:description');
    removeMeta('property', 'og:image');
    removeMeta('property', 'og:url');
    removeMeta('property', 'og:type');
    removeMeta('name', 'twitter:card');
    removeMeta('name', 'twitter:title');
    removeMeta('name', 'twitter:description');
    removeMeta('name', 'twitter:image');
    setLink('canonical', '');
    const script = document.getElementById('seo-jsonld');
    if (script) script.remove();
}

const SeoHead = () => {
    const location = useLocation();
    const pathname = location.pathname;
    const nonIndexable = isNonIndexable(pathname);
    const { data } = useSeoMetadata(nonIndexable ? null : pathname);

    useEffect(() => {
        if (nonIndexable) {
            clearRouteSeo();
            setMeta('robots', 'noindex,nofollow');
            return;
        }

        // Reset stale metadata on route changes / before new data applies.
        clearRouteSeo();

        if (!data) return;

        document.title = data.seo_title || DEFAULT_TITLE;
        setMeta('description', data.meta_description);
        setMeta('robots', data.robots || 'index,follow');

        const canonical = canonicalFor(pathname, data);
        setLink('canonical', canonical);

        setMeta('og:title', data.og_title || data.seo_title, 'property');
        setMeta('og:description', data.og_description || data.meta_description, 'property');
        setMeta('og:image', data.og_image, 'property');
        setMeta('og:url', canonical, 'property');
        setMeta('og:type', 'website', 'property');

        setMeta('twitter:card', data.twitter_card || 'summary_large_image');
        setMeta('twitter:title', data.twitter_title || data.seo_title);
        setMeta('twitter:description', data.twitter_description || data.meta_description);
        setMeta('twitter:image', data.twitter_image || data.og_image);

        const sd = data.structured_data;
        const hasSd = sd && typeof sd === 'object' && !Array.isArray(sd) && Object.keys(sd).length > 0;
        if (hasSd) {
            const script = document.createElement('script');
            script.type = 'application/ld+json';
            script.id = 'seo-jsonld';
            script.textContent = JSON.stringify(sd);
            document.head.appendChild(script);
        }
    }, [pathname, data, nonIndexable]);

    useEffect(() => {
        return () => {
            const script = document.getElementById('seo-jsonld');
            if (script) script.remove();
        };
    }, []);

    return null;
};

export default SeoHead;