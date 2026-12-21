import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import PageLoader from '../../components/PageLoader/PageLoader';
import ProductCard from '../../components/ProductCard/ProductCard';
import { useProducts } from '../../context/ProductContext';
import './Home.css';

const heroSlides = [
    {
        id: 'royal-oud',
        eyebrow: 'The art of authentic attars',
        headline: 'Timeless attars, rooted in tradition.',
        description: 'Discover pure, non-alcoholic fragrances crafted for evening rituals and everyday wear.',
        cta: 'Explore Collection',
        secondary: 'Shop Attars',
        image: '/Eight Royal Oud Attar Label Designs.png',
        target: '/shop',
        secondaryTarget: '/shop?collection=Attar'
    },
    {
        id: 'citrus-oud',
        eyebrow: 'Signature scents',
        headline: 'Rose, musk and sandalwood in every drop.',
        description: 'Warm, intimate fragrances inspired by Indian gardens and sacred evenings.',
        cta: 'Browse Bestsellers',
        secondary: 'Shop Attars',
        image: '/Citrus Oud Perfume in Rippling Blue Water.png',
        target: '/shop?collection=best-sellers',
        secondaryTarget: '/shop'
    }
];

const youtubeVideos = [
    // TODO: Replace these placeholders with verified YouTube video IDs/titles from https://www.youtube.com/@SaadAttarwala-f3c
    { id: 'b0OdWHWBb2o', title: 'Surrati New Stock 2026' },
    { id: '2LWpoJeOmqE', title: '66 New Cobra Brand Attars' },
    { id: '1n1L07ZrrZU', title: 'NEW STOCK AUGUST 2026' }
];

const Home = () => {
    const { products, loading, error } = useProducts();
    const [currentSlide, setCurrentSlide] = useState(0);
    const [prevSlide, setPrevSlide] = useState(null);
    const [isAnimating, setIsAnimating] = useState(false);
    const [isPaused, setIsPaused] = useState(false);
    const [isDragging, setIsDragging] = useState(false);
    const [cursorVisible, setCursorVisible] = useState(false);
    const [activeVideo, setActiveVideo] = useState(null);
    const dragStartX = useRef(0);
    const dragDelta = useRef(0);
    const cursorRef = useRef(null);
    const sliderRef = useRef(null);

    const transitionToSlide = useCallback((index) => {
        if (isAnimating || index === currentSlide) return;
        setPrevSlide(currentSlide);
        setIsAnimating(true);
        setCurrentSlide(index);
        window.setTimeout(() => setIsAnimating(false), 700);
    }, [currentSlide, isAnimating]);

    const handleSlideChange = useCallback((dir) => {
        if (isAnimating) return;
        const nextIndex = dir === 'next'
            ? (currentSlide + 1) % heroSlides.length
            : (currentSlide - 1 + heroSlides.length) % heroSlides.length;
        transitionToSlide(nextIndex);
    }, [currentSlide, isAnimating, transitionToSlide]);

    useEffect(() => {
        const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        if (mediaQuery.matches || isPaused || isDragging) {
            return undefined;
        }

        const timer = window.setTimeout(() => {
            handleSlideChange('next');
        }, 5000);

        return () => window.clearTimeout(timer);
    }, [currentSlide, isPaused, isDragging, handleSlideChange]);

    const categories = useMemo(() => {
        const uniqueCategories = [...new Set(products.map(product => product.fragranceType))];
        return uniqueCategories.slice(0, 6);
    }, [products]);

    const featuredProducts = useMemo(() => {
        return [...products]
            .sort((a, b) => Number(b.featured) - Number(a.featured) || Number(b.isNew) - Number(a.isNew) || b.reviews - a.reviews)
            .slice(0, 4);
    }, [products]);

    const handlePointerDown = (e) => {
        if (e.target.closest('button, a')) return;
        setIsDragging(true);
        setIsPaused(true);
        dragStartX.current = e.clientX;
        dragDelta.current = 0;
        sliderRef.current?.setPointerCapture(e.pointerId);
    };

    const handlePointerMove = (e) => {
        if (isDragging) {
            dragDelta.current = e.clientX - dragStartX.current;
        }
        if (cursorRef.current) {
            const rect = sliderRef.current?.getBoundingClientRect();
            if (rect) {
                cursorRef.current.style.transform = `translate(${e.clientX - rect.left}px, ${e.clientY - rect.top}px) translate(-50%, -50%)`;
            }
        }
    };

    const handlePointerUp = (_e) => {
        if (!isDragging) return;
        const delta = dragDelta.current;
        if (Math.abs(delta) > 50) {
            handleSlideChange(delta < 0 ? 'next' : 'prev');
        }
        setIsDragging(false);
        dragDelta.current = 0;
        setTimeout(() => setIsPaused(false), 500);
    };

    const handlePointerLeave = () => {
        setCursorVisible(false);
        if (isDragging) {
            setIsDragging(false);
            dragDelta.current = 0;
        }
        setIsPaused(false);
    };

    const handleMouseEnter = (e) => {
        setCursorVisible(true);
        setIsPaused(true);
        if (cursorRef.current && sliderRef.current) {
            const rect = sliderRef.current.getBoundingClientRect();
            cursorRef.current.style.transform = `translate(${e.clientX - rect.left}px, ${e.clientY - rect.top}px) translate(-50%, -50%)`;
        }
    };

    if (loading) {
        return (
            <main className="home-page">
                <PageLoader />
            </main>
        );
    }

    if (error) {
        return (
            <main className="home-page">
                <section className="home-section container" style={{ textAlign: 'center', padding: '60px 20px' }}>
                    <h2 style={{ fontSize: '1.8rem', fontWeight: 300, marginBottom: '16px', color: 'var(--text-color)' }}>{error}</h2>
                </section>
            </main>
        );
    }

    return (
        <main className="home-page">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify({"@context":"https://schema.org","@type":"Organization","name":"MS Fragrance","url":"https://msfragrance.in","description":"Pure attars and natural fragrances in India."})}} />
            <h1 className="visually-hidden">Pure Attars &amp; Natural Fragrances Online in India</h1>
            <p className="visually-hidden">MS Fragrance offers pure attars and natural fragrances delivered across India.</p>
            <section
                className="home-hero"
                aria-label="Featured fragrance highlights"
                onMouseEnter={() => setIsPaused(true)}
                onMouseLeave={() => setIsPaused(false)}
                onFocus={() => setIsPaused(true)}
                onBlur={() => setIsPaused(false)}
            >
                <div
                    className="hero-slider"
                    ref={sliderRef}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    onPointerLeave={handlePointerLeave}
                    onMouseEnter={handleMouseEnter}
                    onMouseMove={handlePointerMove}
                    style={{ touchAction: 'pan-y' }}
                >
                    {heroSlides.map((slide, index) => (
                        <div
                            key={slide.id}
                            className={`hero-slide ${index === currentSlide ? 'active' : ''} ${isAnimating && index === prevSlide ? 'leaving' : ''}`}
                            aria-hidden={index !== currentSlide}
                        >
                            <img
                                src={slide.image}
                                alt={slide.headline}
                                className="hero-slide-image"
                                loading={index === 0 ? 'eager' : 'lazy'}
                                fetchPriority={index === 0 ? 'high' : undefined}
                                decoding="async"
                                draggable={false}
                            />
                            <div className="container hero-inner">
                                <div className="hero-content">
                                    <span className="eyebrow hero-eyebrow">{slide.eyebrow}</span>
                                    <h2 className="hero-title">{slide.headline}</h2>
                                    <p className="hero-description">{slide.description}</p>

                                    <div className="hero-actions">
                                        <Link
                                            to={slide.target}
                                            className="btn hero-primary"
                                            tabIndex={index === currentSlide ? 0 : -1}
                                        >
                                            {slide.cta}
                                        </Link>
                                        <Link
                                            to={slide.secondaryTarget}
                                            className="btn hero-secondary"
                                            tabIndex={index === currentSlide ? 0 : -1}
                                        >
                                            {slide.secondary}
                                        </Link>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                    <div
                        ref={cursorRef}
                        className={`hero-cursor ${cursorVisible ? 'visible' : ''}`}
                        aria-hidden="true"
                    >
                        DRAG
                    </div>
                </div>
                <div className="container hero-controls" aria-label="Hero controls">
                    <button
                        type="button"
                        className="hero-arrow"
                        onClick={() => handleSlideChange('prev')}
                        aria-label="Previous slide"
                    >
                        <ChevronLeft size={18} strokeWidth={1.5} />
                    </button>
                    <div className="hero-dots" role="group" aria-label="Choose a slide">
                        {heroSlides.map((slide, index) => (
                            <button
                                key={`${slide.id}-dot`}
                                type="button"
                                className={`hero-dot ${index === currentSlide ? 'active' : ''}`}
                                onClick={() => transitionToSlide(index)}
                                aria-label={`Show slide ${index + 1}: ${slide.headline}`}
                                aria-pressed={index === currentSlide}
                            />
                        ))}
                    </div>
                    <button
                        type="button"
                        className="hero-arrow"
                        onClick={() => handleSlideChange('next')}
                        aria-label="Next slide"
                    >
                        <ChevronRight size={18} strokeWidth={1.5} />
                    </button>
                </div>
            </section>

            <section className="home-section container">
                <div className="section-header">
                    <div>
                        <span className="eyebrow section-eyebrow">Shop by Fragrance</span>
                        <h2>Explore fragrances that feel like home.</h2>
                    </div>
                    <Link to="/shop" className="section-link">Browse all</Link>
                </div>

                <div className="category-grid">
                    {categories.map(category => {
                        const categoryProduct = products.find(product => product.fragranceType === category) || products[0];

                        return (
                            <Link
                                key={category}
                                to={`/shop?collection=${encodeURIComponent(category)}`}
                                className="category-card"
                            >
                                <img
                                    src={categoryProduct.imageUrl}
                                    alt={category}
                                    width="600"
                                    height="400"
                                    loading="lazy"
                                    decoding="async"
                                />
                                <div className="category-card-overlay">
                                    <span>Collection</span>
                                    <h3>{category}</h3>
                                </div>
                            </Link>
                        );
                    })}
                </div>
            </section>

            <section className="home-section container featured-section">
                <div className="section-header">
                    <div>
                        <span className="eyebrow section-eyebrow">Featured Fragrances</span>
                        <h2>Our most-loved attars.</h2>
                    </div>
                </div>

                <div className="featured-grid">
                    {featuredProducts.map(product => (
                        <ProductCard key={product.id} product={product} />
                    ))}
                </div>

                <div className="section-action">
                    <Link to="/shop" className="btn btn-outline">View All Fragrances</Link>
                </div>
            </section>

            {/* <section className="home-story container">
                <div className="story-visual">
                    <img
                        src="https://images.unsplash.com/photo-1523293182086-7651a899d37f?auto=format&fit=crop&w=1200&q=80"
                        alt="Fragrance bottles and ingredients"
                    />
                </div>

                <div className="story-copy">
                    <span className="eyebrow section-eyebrow">Our Story</span>
                    <h2>Traditional craft, softened for modern living.</h2>
                    <p>
                        MS Fragrance brings together the richness of classic Indian perfumery with an effortless contemporary feel.
                        Every scent is thoughtfully composed to feel warm, natural and deeply personal — designed to linger in the memory long after the day is over.
                    </p>
                    <Link to="/about" className="btn btn-outline">Discover Our Story</Link>
                </div>
            </section> */}

            <section className="home-section video-section container">
                <div className="section-header">
                    <div>
                        <span className="eyebrow section-eyebrow">Discover</span>
                        <h2>Discover the World of Fragrance</h2>
                        <p className="video-subtitle">Stories, insights and experiences from the world of attars.</p>
                    </div>
                </div>
                <div className="video-grid">
                    {youtubeVideos.map((video) => (
                        <button
                            key={video.id}
                            type="button"
                            className="video-card"
                            onClick={() => setActiveVideo(video)}
                        >
                            <div className="video-thumb">
                                <img
                                    src={`https://img.youtube.com/vi/${video.id}/hqdefault.jpg`}
                                    alt={video.title}
                                    width="480"
                                    height="360"
                                    loading="lazy"
                                    decoding="async"
                                />
                                <span className="video-play">▶</span>
                            </div>
                            <h3 className="video-title">{video.title}</h3>
                        </button>
                    ))}
                </div>
            </section>

            {activeVideo && (
                <div
                    className="video-modal"
                    role="dialog"
                    aria-modal="true"
                    aria-label={activeVideo.title}
                    onClick={() => setActiveVideo(null)}
                >
                    <div className="video-modal-content" onClick={(e) => e.stopPropagation()}>
                        <button
                            type="button"
                            className="video-modal-close"
                            aria-label="Close video"
                            onClick={() => setActiveVideo(null)}
                        >
                            ×
                        </button>
                        <iframe
                            src={`https://www.youtube.com/embed/${activeVideo.id}?autoplay=1`}
                            title={activeVideo.title}
                            loading="lazy"
                            allow="autoplay; encrypted-media"
                            allowFullScreen
                        />
                    </div>
                </div>
            )}

            <section className="home-cta container">
                <div>
                    <span className="eyebrow section-eyebrow">Find your signature</span>
                    <h2>Find a fragrance that feels like you.</h2>
                    <p>Warm, fresh, floral or woody — discover an attar that settles softly and stays beautifully with you.</p>
                </div>

                <Link to="/shop" className="btn btn-primary">Explore the Collection</Link>
            </section>
        </main>
    );
};

export default Home;
