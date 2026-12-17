import React from 'react';
import { useMediaUrl } from '../services/mediaStore';

interface BrandLogoProps {
  logoMediaId?: string;
  businessName: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg';
  compact?: boolean;
}

export function BrandLogo({
  logoMediaId,
  businessName,
  subtitle,
  size = 'md',
  compact = false,
}: BrandLogoProps) {
  const logoSrc = useMediaUrl(logoMediaId);

  const boxSize =
    size === 'sm' ? 'w-7 h-7 rounded-md' : size === 'lg' ? 'w-11 h-11 rounded-lg' : 'w-8 h-8 rounded-lg';

  return (
    <div className="flex items-center gap-2.5 min-w-0">
      {logoSrc ? (
        <img
          src={logoSrc}
          alt={businessName}
          referrerPolicy="no-referrer"
          className={`${boxSize} object-contain bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] shrink-0 p-0.5`}
        />
      ) : (
        <div
          aria-hidden="true"
          className={`${boxSize} bg-[#18181B] dark:bg-[#27272A] border border-[#E7E5E4] dark:border-[#27272A] flex items-center justify-center shrink-0`}
        >
          <svg viewBox="0 0 32 32" className="w-5 h-5" fill="none">
            <path
              d="M9 7H23L21.2 16.5C20.7 19.1 18.6 21 16 21C13.4 21 11.3 19.1 10.8 16.5L9 7Z"
              stroke="#FAFAFA"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path d="M10 12.2H22" stroke="#B45309" strokeWidth="2" strokeLinecap="round" />
            <path d="M16 21V26" stroke="#FAFAFA" strokeWidth="2" strokeLinecap="round" />
            <path d="M11.5 26H20.5" stroke="#FAFAFA" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>
      )}
      {!compact && (
        <div className="min-w-0">
          <span className="block text-sm font-semibold font-display tracking-tight text-[#18181B] dark:text-[#FAFAFA] truncate">
            {businessName || 'Barcito de Diana'}
          </span>
          {subtitle && (
            <span className="block text-[11px] text-[#71717A] dark:text-[#A1A1AA] truncate">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
