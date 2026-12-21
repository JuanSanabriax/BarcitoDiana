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
    size === 'sm' ? 'w-8 h-8 rounded-lg' : size === 'lg' ? 'w-12 h-12 rounded-xl' : 'w-9 h-9 rounded-xl';

  return (
    <div className="flex items-center gap-2.5 min-w-0">
      {logoSrc ? (
        <img
          src={logoSrc}
          alt={businessName}
          referrerPolicy="no-referrer"
          className={`${boxSize} object-contain bg-white dark:bg-[#171920] border border-[#C89F46]/30 shrink-0 p-0.5 shadow-sm`}
        />
      ) : (
        <div
          aria-hidden="true"
          className={`${boxSize} bg-gradient-to-b from-[#252831] to-[#111318] border border-[#C89F46]/45 flex items-center justify-center shrink-0 relative overflow-hidden shadow-[inset_0_1px_0_rgba(255,244,210,0.28),0_4px_12px_-4px_rgba(0,0,0,0.65)]`}
        >
          <span className="glass-sheen absolute inset-0 pointer-events-none" />
          <svg viewBox="0 0 32 32" className="w-5 h-5 relative" fill="none">
            <path
              d="M9 7H23L21.2 16.5C20.7 19.1 18.6 21 16 21C13.4 21 11.3 19.1 10.8 16.5L9 7Z"
              stroke="#F6F2E8"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path d="M10 12.2H22" stroke="#D8AE4D" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M16 21V26" stroke="#F6F2E8" strokeWidth="2" strokeLinecap="round" />
            <path d="M11.5 26H20.5" stroke="#D8AE4D" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>
      )}
      {!compact && (
        <div className="min-w-0">
          <span className="block text-sm font-semibold font-display tracking-tight text-[#181512] dark:text-[#F6F2E8] truncate">
            {businessName || 'Barcito de Diana'}
          </span>
          {subtitle && (
            <span className="block text-[11px] text-[#6D6557] dark:text-[#ACA391] truncate">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
