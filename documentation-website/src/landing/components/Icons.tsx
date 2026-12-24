import React from 'react';

interface IconProps {
  className?: string;
}

/* Phosphor-style regular (1.5px stroke) icons for the home page */

export const PhBookOpen: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M128 88a32 32 0 0 1 32-32h64v144h-64a32 32 0 0 0-32 32" />
    <path d="M24 200h64a32 32 0 0 1 32 32V88a32 32 0 0 0-32-32H24Z" />
  </svg>
);

export const PhArrowRight: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <line x1="40" y1="128" x2="216" y2="128" />
    <polyline points="144 56 216 128 144 200" />
  </svg>
);

export const PhPlay: React.FC<IconProps> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <polygon points="72 40 208 128 72 216 72 40" />
  </svg>
);

export const PhPause: React.FC<IconProps> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <rect x="156" y="40" width="44" height="176" rx="8" />
    <rect x="56" y="40" width="44" height="176" rx="8" />
  </svg>
);

export const PhCheck: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <polyline points="40 144 96 200 224 72" />
  </svg>
);

export const PhCopy: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <rect x="88" y="88" width="128" height="128" rx="8" />
    <path d="M168 88V40H40v128h48" />
  </svg>
);

export const PhCaretDown: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <polyline points="208 96 128 176 48 96" />
  </svg>
);

export const PhTerminal: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <polyline points="40 64 112 128 40 192" />
    <line x1="120" y1="192" x2="216" y2="192" />
  </svg>
);

export const PhShieldCheck: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M216 112V56a8 8 0 0 0-8-8H48a8 8 0 0 0-8 8v56c0 96 88 120 88 120s88-24 88-120Z" />
    <polyline points="88 136 112 160 168 104" />
  </svg>
);

export const PhLock: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <rect x="40" y="88" width="176" height="128" rx="8" />
    <path d="M88 88V56a40 40 0 0 1 80 0v32" />
  </svg>
);

export const PhServer: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <rect x="32" y="48" width="192" height="64" rx="8" />
    <rect x="32" y="144" width="192" height="64" rx="8" />
    <circle cx="72" cy="80" r="8" fill="currentColor" stroke="none" />
    <circle cx="72" cy="176" r="8" fill="currentColor" stroke="none" />
  </svg>
);

export const PhGitBranch: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <circle cx="64" cy="56" r="24" />
    <circle cx="192" cy="88" r="24" />
    <circle cx="64" cy="200" r="24" />
    <line x1="64" y1="80" x2="64" y2="176" />
    <path d="M192 112c0 48-128 16-128 64" />
  </svg>
);

export const PhMagnifyingGlass: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <circle cx="112" cy="112" r="80" />
    <line x1="168.57" y1="168.57" x2="224" y2="224" />
  </svg>
);

export const PhActivity: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <polyline points="24 128 64 128 96 40 160 216 192 128 232 128" />
  </svg>
);

export const PhLayout: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <rect x="32" y="48" width="192" height="160" rx="8" />
    <line x1="32" y1="104" x2="224" y2="104" />
    <line x1="104" y1="104" x2="104" y2="208" />
  </svg>
);

export const PhNetwork: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <rect x="104" y="32" width="48" height="48" rx="8" />
    <rect x="40" y="176" width="48" height="48" rx="8" />
    <rect x="168" y="176" width="48" height="48" rx="8" />
    <path d="M128 80v48m0 0H64v48m64-48h64v48" />
  </svg>
);

export const PhWarning: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M114.2 40.3 25.5 196a16 16 0 0 0 13.8 24h177.4a16 16 0 0 0 13.8-24L141.8 40.3a16 16 0 0 0-27.6 0Z" />
    <line x1="128" y1="104" x2="128" y2="144" />
    <circle cx="128" cy="180" r="8" fill="currentColor" stroke="none" />
  </svg>
);
