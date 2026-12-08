import React, { useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';
import {
  getSafeDisplayImageUrl,
  resolveOptimizedDisplayImageUrl,
} from '../utils/security';

interface PhoneStudioImageProps {
  src: string;
  alt: string;
  className?: string;
  containerClassName?: string;
  imgClassName?: string;
  iconSizeClass?: string;
  showFallbackTitle?: boolean;
  priority?: boolean;
  width?: number;
  height?: number;
}

// Synchronous memory cache so once a phone cutout is prepared, every card & modal renders
// it at full cropped size on frame 0 with zero small-to-big size jump.
const cleanedImageMemoryCache = new Map<string, string>();

function needsStudioBackgroundClean(sanitizedUrl: string): boolean {
  if (!sanitizedUrl) return false;
  if (sanitizedUrl.startsWith('blob:')) return false;
  if (sanitizedUrl.startsWith('data:image/webp;')) return false;
  if (cleanedImageMemoryCache.has(sanitizedUrl)) return false;
  return true;
}

/**
 * Renders every smartphone inside a consistent light grey-blue studio box.
 * Already-transparent WebP phone photos render immediately on frame 0; legacy JPEG/PNG
 * images finish studio background removal & tight cropping before reveal so the phone
 * always appears directly at its final full size without starting small and jumping larger.
 */
export const PhoneStudioImage: React.FC<PhoneStudioImageProps> = ({
  src,
  alt,
  className = '',
  containerClassName = '',
  imgClassName = '',
  iconSizeClass = 'w-10 h-10',
  showFallbackTitle = true,
  priority = false,
  width = 600,
  height = 448,
}) => {
  const safeInputSrc = resolveOptimizedDisplayImageUrl(src);
  const initialCached = safeInputSrc ? cleanedImageMemoryCache.get(safeInputSrc) : undefined;
  const initialNeedsClean = needsStudioBackgroundClean(safeInputSrc);

  const [resolvedSrc, setResolvedSrc] = useState<string>(initialCached || safeInputSrc);
  const [isReadyToShow, setIsReadyToShow] = useState<boolean>(!initialNeedsClean);
  const [imageFailed, setImageFailed] = useState(!safeInputSrc);

  useEffect(() => {
    let active = true;
    const sanitized = resolveOptimizedDisplayImageUrl(src);
    setImageFailed(!sanitized);

    if (!sanitized) {
      setResolvedSrc('');
      setIsReadyToShow(true);
      return;
    }

    const cached = cleanedImageMemoryCache.get(sanitized);
    if (cached) {
      setResolvedSrc(cached);
      setIsReadyToShow(true);
      return;
    }

    // Already-transparent WebP or Blob URLs render directly at final full size
    if (
      sanitized.startsWith('blob:') ||
      sanitized.startsWith('data:image/webp;')
    ) {
      setResolvedSrc(sanitized);
      setIsReadyToShow(true);
      return;
    }

    // Hold reveal briefly while cropping white studio padding so the phone never
    // flashes small first and jumps large afterward.
    setIsReadyToShow(false);
    setResolvedSrc(sanitized);

    const safetyRevealTimer = window.setTimeout(() => {
      if (active) {
        setIsReadyToShow(true);
      }
    }, 450);

    void import('../utils/imageBackground')
      .then(({ getCleanStudioPhoneUrl }) => getCleanStudioPhoneUrl(sanitized))
      .then((cleanedUrl) => {
        if (!active) return;
        const safeCleaned = getSafeDisplayImageUrl(cleanedUrl) || sanitized;
        cleanedImageMemoryCache.set(sanitized, safeCleaned);
        setResolvedSrc(safeCleaned);
        setIsReadyToShow(true);
      })
      .catch(() => {
        if (!active) return;
        setResolvedSrc(sanitized);
        setIsReadyToShow(true);
      });

    return () => {
      active = false;
      window.clearTimeout(safetyRevealTimer);
    };
  }, [src]);

  return (
    <div
      className={`relative overflow-hidden flex items-center justify-center bg-gradient-to-b from-[#EDF2FA] to-[#DFE7F3] border border-[#CFDCEF]/80 ${containerClassName} ${className}`}
    >
      {imageFailed || !resolvedSrc ? (
        <div className="w-full h-full flex flex-col items-center justify-center text-blue-600 p-3 text-center">
          <Smartphone className={`${iconSizeClass} mb-1`} aria-hidden="true" />
          {showFallbackTitle && (
            <span className="text-xs font-medium text-slate-600 line-clamp-2">
              {alt}
            </span>
          )}
        </div>
      ) : (
        <img
          src={resolvedSrc}
          alt={alt}
          width={width}
          height={height}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={priority ? 'high' : undefined}
          referrerPolicy="no-referrer"
          onError={() => {
            setImageFailed(true);
            setIsReadyToShow(true);
          }}
          className={`w-full h-full object-contain drop-shadow-[0_10px_16px_rgba(15,35,75,0.12)] transition-opacity duration-150 ${
            isReadyToShow ? 'opacity-100' : 'opacity-0'
          } ${imgClassName}`}
        />
      )}
    </div>
  );
};
