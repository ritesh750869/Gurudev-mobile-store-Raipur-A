import React, { useEffect, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Smartphone } from 'lucide-react';
import type { Banner } from '../types/store';
import {
  resolveOptimizedDisplayImageUrl,
  resolveResponsiveBannerSrcSet,
} from '../utils/security';

interface BannerSliderProps {
  banners: Banner[];
  onBannerAction: (banner: Banner) => void;
}

export const BannerSlider: React.FC<BannerSliderProps> = ({
  banners,
  onBannerAction,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const count = banners.length;

  useEffect(() => {
    if (currentIndex >= count) {
      setCurrentIndex(0);
    }
  }, [count, currentIndex]);

  useEffect(() => {
    if (count <= 1 || isPaused) return;
    const timer = window.setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % count);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [count, isPaused]);

  if (count === 0) return null;

  const activeBanner = banners[currentIndex] || banners[0];
  const safeBannerImageUrl = resolveOptimizedDisplayImageUrl(activeBanner.imageUrl);
  const bannerSrcSet = resolveResponsiveBannerSrcSet(activeBanner.imageUrl);
  const isFullArtworkBanner =
    safeBannerImageUrl.startsWith('/assets/aistudio/') ||
    activeBanner.description.trim() === '[artwork]';

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    setCurrentIndex((prev) => (prev - 1 + count) % count);
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    setCurrentIndex((prev) => (prev + 1) % count);
  };

  return (
    <section
      aria-label="Featured Smartphone Banners"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className="relative rounded-2xl overflow-hidden bg-[#040B24] text-white shadow-md border border-blue-900/50"
    >
      {isFullArtworkBanner ? (
        <button
          type="button"
          onClick={() => onBannerAction(activeBanner)}
          aria-label={`${activeBanner.title} — ${activeBanner.subtitle}`}
          className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <div className="relative w-full aspect-[8/3] max-h-[460px] bg-[#01071D] overflow-hidden flex items-center justify-center">
            {safeBannerImageUrl ? (
              <img
                key={activeBanner.id}
                src={safeBannerImageUrl}
                srcSet={bannerSrcSet}
                sizes="(max-width: 640px) calc(100vw - 32px), (max-width: 1280px) calc(100vw - 48px), 1216px"
                width={1280}
                height={480}
                loading="eager"
                decoding="sync"
                fetchPriority={currentIndex === 0 ? 'high' : 'auto'}
                alt={`${activeBanner.title} — ${activeBanner.subtitle}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain object-center block"
              />
            ) : (
              <div className="py-14 flex items-center justify-center">
                <Smartphone className="w-12 h-12 text-blue-400" />
              </div>
            )}
          </div>
        </button>
      ) : (
        <div className="relative grid grid-cols-12 items-stretch aspect-[8/3] max-h-[460px] min-h-[140px]">
          <div className="col-span-7 sm:col-span-6 p-4 sm:p-7 lg:p-9 flex flex-col justify-center relative z-10 bg-gradient-to-r from-[#040B24] via-[#06133B]/95 to-transparent">
            {activeBanner.brandTag && (
              <div className="inline-flex items-center gap-1.5 text-blue-200 font-display text-xs sm:text-sm font-semibold tracking-wide mb-1">
                {activeBanner.brandTag.toLowerCase() === 'apple' && (
                  <svg
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                    className="w-4 h-4 text-white shrink-0 -mt-0.5"
                  >
                    <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
                  </svg>
                )}
                <span className="truncate">{activeBanner.brandTag}</span>
              </div>
            )}

            <h1 className="font-display text-lg sm:text-2xl lg:text-3xl font-extrabold leading-tight tracking-tight text-white truncate">
              {activeBanner.title}
            </h1>

            <p className="font-display text-xs sm:text-base lg:text-lg font-bold text-blue-100 mt-0.5 truncate">
              {activeBanner.subtitle}
            </p>

            {activeBanner.description && (
              <p className="hidden md:block text-blue-100/80 text-xs mt-1.5 max-w-md line-clamp-2">
                {activeBanner.description}
              </p>
            )}

            <div className="mt-2.5 sm:mt-4">
              <button
                type="button"
                onClick={() => onBannerAction(activeBanner)}
                className="inline-flex items-center gap-1.5 px-4 sm:px-6 py-1.5 sm:py-2.5 rounded-full bg-gradient-to-r from-[#0B5CFF] to-[#1D4ED8] hover:brightness-110 text-white font-semibold text-xs sm:text-sm shadow-sm transition-all whitespace-nowrap shrink-0"
              >
                <span>{activeBanner.ctaLabel || 'Book Now'}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="col-span-5 sm:col-span-6 relative h-full overflow-hidden flex items-center justify-center bg-[#06133B]">
            {safeBannerImageUrl ? (
              <img
                key={activeBanner.id}
                src={safeBannerImageUrl}
                width={640}
                height={360}
                loading="eager"
                decoding="async"
                fetchPriority={currentIndex === 0 ? 'high' : 'auto'}
                alt={activeBanner.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain object-center"
              />
            ) : (
              <Smartphone className="w-12 h-12 text-blue-400" />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-[#040B24] via-[#040B24]/30 to-transparent pointer-events-none" />
          </div>
        </div>
      )}

      {/* Previous / Next Slide Controls */}
      {count > 1 && (
        <>
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous banner slide"
            className="hidden sm:flex absolute left-2.5 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-slate-950/50 hover:bg-blue-600 text-white border border-white/15 items-center justify-center transition-colors backdrop-blur-xs"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleNext}
            aria-label="Next banner slide"
            className="hidden sm:flex absolute right-2.5 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-slate-950/50 hover:bg-blue-600 text-white border border-white/15 items-center justify-center transition-colors backdrop-blur-xs"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>

          {/* Bottom Center Indicator Dots (visually compact pill with generous 36px touch area) */}
          <div
            className="absolute bottom-1 left-1/2 -translate-x-1/2 z-20 flex items-center gap-0.5 px-1.5 rounded-full bg-slate-950/40 backdrop-blur-xs"
            role="tablist"
            aria-label="Banner slide selector"
          >
            {banners.map((b, idx) => {
              const active = idx === currentIndex;
              return (
                <button
                  key={b.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Show banner ${idx + 1}: ${b.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setCurrentIndex(idx);
                  }}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-full"
                >
                  <span
                    className={`h-2 rounded-full transition-all block ${
                      active
                        ? 'w-5 bg-white shadow-xs'
                        : 'w-2 bg-white/60 hover:bg-white/90'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
};
