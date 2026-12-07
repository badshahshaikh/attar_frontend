export const DEFAULT_SEO_SETTINGS = {
    page_type: 'shop',
    route_path: '',
    seo_title: '',
    meta_description: '',
    canonical_url: '',
    robots: 'index,follow',
    og_title: '',
    og_description: '',
    og_image: '',
    twitter_card: 'summary_large_image',
    twitter_title: '',
    twitter_description: '',
    twitter_image: '',
    structured_data: {},
    product_id: null,
    is_published: true,
};

export const CORE_PAGE_PRESETS = [
    { route_path: '/', page_type: 'homepage', seo_title: 'MS Fragrance', meta_description: 'Pure attars and natural fragrances.' },
    { route_path: '/shop', page_type: 'shop', seo_title: 'Shop | MS Fragrance', meta_description: 'Explore our collection of pure attars and natural fragrances.' },
    { route_path: '/collections', page_type: 'category', seo_title: 'Collections | MS Fragrance', meta_description: 'Browse fragrance collections from MS Fragrance.' },
    { route_path: '/about', page_type: 'shop', seo_title: 'About | MS Fragrance', meta_description: 'Learn about MS Fragrance and our craft.' },
];

export const PAGE_TYPE_LABELS = {
    homepage: 'Home page',
    shop: 'Shop / general page',
    category: 'Collection',
    product: 'Product',
};
