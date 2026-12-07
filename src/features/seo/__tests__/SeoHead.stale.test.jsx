import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import SeoHead from '../../../components/Seo/SeoHead';
import { clearSeoMetadataCache } from '../../../hooks/useSeoMetadata';

vi.mock('../../../services/seoService', () => ({
    getPublicSeo: vi.fn(),
}));

import * as seoService from '../../../services/seoService';

const sample = {
    seo_title: 'Shop Title',
    meta_description: 'Shop desc',
    canonical_url: 'https://msfragrance.in/shop',
    robots: 'index,follow',
    og_title: 'OG Shop',
    og_description: 'OG desc',
    og_image: 'https://img/x.png',
    twitter_card: 'summary_large_image',
    twitter_title: 'TW Shop',
    twitter_description: 'TW desc',
    twitter_image: 'https://img/tw.png',
    structured_data: { '@type': 'WebPage', name: 'Shop' },
};

function renderAt(path) {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <Routes>
                <Route path="*" element={<SeoHead />} />
            </Routes>
        </MemoryRouter>
    );
}

describe('SeoHead stale metadata', () => {
    beforeEach(() => {
        clearSeoMetadataCache();
        vi.clearAllMocks();
        document.head.querySelectorAll('meta,link[rel="canonical"],script#seo-jsonld').forEach((n) => n.remove());
        document.title = 'MS Fragrance';
    });
    afterEach(() => {
        document.head.querySelectorAll('meta,link[rel="canonical"],script#seo-jsonld').forEach((n) => n.remove());
    });

    it('removes stale OG/Twitter image when next page has no image', async () => {
        seoService.getPublicSeo.mockResolvedValueOnce(sample);
        const { unmount } = renderAt('/shop');
        await waitFor(() => expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe('https://img/x.png'));
        unmount();

        seoService.getPublicSeo.mockResolvedValueOnce({ ...sample, og_image: '', twitter_image: '', seo_title: 'About', og_title: '', twitter_title: '' });
        renderAt('/about');
        await waitFor(() => expect(document.title).toBe('About'));
        expect(document.head.querySelector('meta[property="og:image"]')).toBeNull();
        expect(document.head.querySelector('meta[name="twitter:image"]')).toBeNull();
    });

    it('clears stale metadata when SEO fetch fails', async () => {
        seoService.getPublicSeo.mockResolvedValueOnce(sample);
        const { unmount } = renderAt('/shop');
        await waitFor(() => expect(document.title).toBe('Shop Title'));
        unmount();

        seoService.getPublicSeo.mockRejectedValueOnce(new Error('boom'));
        renderAt('/about');
        await waitFor(() => expect(seoService.getPublicSeo).toHaveBeenCalledWith('/about'));
        await waitFor(() => expect(document.title).toBe('MS Fragrance'));
        expect(document.head.querySelector('meta[property="og:image"]')).toBeNull();
        expect(document.head.querySelector('meta[name="description"]')).toBeNull();
        expect(document.getElementById('seo-jsonld')).toBeNull();
    });
});
