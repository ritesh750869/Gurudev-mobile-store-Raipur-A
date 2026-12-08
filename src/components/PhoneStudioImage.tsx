import React, { useEffect, useRef, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { getCleanStudioPhoneUrl } from '../utils/imageBackground';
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

/**
 * Renders every smartphone inside a consistent light grey-blue studio box
 * with viewport-aware idle background removal so white or colored backgrounds disappear
 * cleanly without blocking initial mobile render or LCP.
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
  const [resolvedSrc, setResolvedSrc] = useState<string>(safeInputSrc);
  const [imageFailed, setImageFailed] = useState(!safeInputSrc);
  const [isNearViewport, setIsNearViewport] = useState(priority);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (priority || isNearViewport) return;
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setIsNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsNearViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: '180px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [priority, isNearViewport]);

  useEffect(() => {
    let active = true;
    const sanitized = resolveOptimizedDisplayImageUrl(src);
    setImageFailed(!sanitized);
    setResolvedSrc(sanitized);

    if (!sanitized || !isNearViewport) {
      return;
    }

    void getCleanStudioPhoneUrl(sanitized).then((cleanedUrl) => {
      if (active) {
        const safeCleaned = getSafeDisplayImageUrl(cleanedUrl);
        if (safeCleaned) {
          setResolvedSrc(safeCleaned);
        }
      }
    });

    return () => {
      active = false;
    };
  }, [src, isNearViewport]);

  return (
    <div
      ref={containerRef}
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
          onError={() => setImageFailed(true)}
          className={`w-full h-full object-contain drop-shadow-[0_10px_16px_rgba(15,35,75,0.12)] ${imgClassName}`}
        />
      )}
    </div>
  );
};
