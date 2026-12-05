import React, { useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { getCleanStudioPhoneUrl } from '../utils/imageBackground';
import { getSafeDisplayImageUrl } from '../utils/security';

interface PhoneStudioImageProps {
  src: string;
  alt: string;
  className?: string;
  containerClassName?: string;
  imgClassName?: string;
  iconSizeClass?: string;
  showFallbackTitle?: boolean;
}

/**
 * Renders every smartphone inside a consistent light grey-blue studio box
 * with automatic background removal so white or colored backgrounds disappear
 * cleanly while preserving real device colors, cameras, and full front/back view.
 */
export const PhoneStudioImage: React.FC<PhoneStudioImageProps> = ({
  src,
  alt,
  className = '',
  containerClassName = '',
  imgClassName = '',
  iconSizeClass = 'w-10 h-10',
  showFallbackTitle = true,
}) => {
  const safeInputSrc = getSafeDisplayImageUrl(src);
  const [resolvedSrc, setResolvedSrc] = useState<string>(safeInputSrc);
  const [imageFailed, setImageFailed] = useState(!safeInputSrc);

  useEffect(() => {
    let active = true;
    const sanitized = getSafeDisplayImageUrl(src);
    setImageFailed(!sanitized);
    setResolvedSrc(sanitized);

    if (!sanitized) {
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
          referrerPolicy="no-referrer"
          onError={() => setImageFailed(true)}
          className={`w-full h-full object-contain drop-shadow-[0_10px_16px_rgba(15,35,75,0.12)] ${imgClassName}`}
        />
      )}
    </div>
  );
};
