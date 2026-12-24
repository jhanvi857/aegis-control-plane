import React from 'react';

type CardTint = 'purple' | 'blue' | 'indigo' | 'teal';

interface DevZeroCardProps {
  title: string;
  description: string;
  tint: CardTint;
  icon: React.ReactNode;
  illustration: React.ReactNode;
  onClick?: () => void;
}

const TINT_STYLES: Record<CardTint, string> = {
  purple:
    'bg-gradient-to-br from-[#17171B] via-[#121215] to-[#0B0B0D] border-[#26262C] hover:border-[#F3F3F1]/65',
  blue:
    'bg-gradient-to-br from-[#141A26] via-[#12161F] to-[#121216] border-[#212B3E] hover:border-blue-500/50',
  indigo:
    'bg-gradient-to-br from-[#171828] via-[#141420] to-[#121216] border-[#262842] hover:border-indigo-500/55',
  teal:
    'bg-gradient-to-br from-[#101E1D] via-[#101818] to-[#111314] border-[#1D3331] hover:border-emerald-500/50',
};

const ICON_BOX_STYLES: Record<CardTint, string> = {
  purple: 'bg-[#17171B] border-[#26262C] text-zinc-200',
  blue: 'bg-[#192234] border-[#283650] text-blue-300',
  indigo: 'bg-[#1D1F35] border-[#2F3256] text-indigo-300',
  teal: 'bg-[#152826] border-[#23403D] text-emerald-300',
};

export const DevZeroCard: React.FC<DevZeroCardProps> = ({
  title,
  description,
  tint,
  icon,
  illustration,
  onClick,
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative overflow-hidden text-left rounded-xl border p-7 transition-all duration-200 cursor-pointer group min-h-[205px] flex flex-col justify-between ${TINT_STYLES[tint]}`}
    >
      {/* Right-side wireframe illustration */}
      <div className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 w-44 h-36 opacity-60 group-hover:opacity-90 transition-opacity flex items-center justify-end">
        {illustration}
      </div>

      <div className="relative z-10 max-w-[62%] flex flex-col h-full justify-between">
        <div
          className={`w-9 h-9 rounded-lg border flex items-center justify-center mb-6 ${ICON_BOX_STYLES[tint]}`}
        >
          {icon}
        </div>
        <div>
          <h3 className="text-[18px] font-semibold text-[#F4F4F5] mb-1.5 tracking-[-0.01em] leading-6">
            {title}
          </h3>
          <p className="text-[14.5px] leading-[1.6] text-[#9E9CA8] font-normal">
            {description}
          </p>
        </div>
      </div>
    </button>
  );
};

/* Crisp wireframe SVG illustrations matching the DevZero Docs cards */
export const QuickstartWireframe = () => (
  <svg viewBox="0 0 160 120" fill="none" className="w-full h-full text-zinc-400/50">
    <rect x="28" y="16" width="96" height="62" rx="6" stroke="currentColor" strokeWidth="1.2" />
    <line x1="28" y1="30" x2="124" y2="30" stroke="currentColor" strokeWidth="1.2" />
    <circle cx="37" cy="23" r="1.8" fill="currentColor" />
    <circle cx="44" cy="23" r="1.8" fill="currentColor" />
    <circle cx="51" cy="23" r="1.8" fill="currentColor" />
    <line x1="40" y1="44" x2="88" y2="44" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    <line x1="40" y1="54" x2="72" y2="54" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    <line x1="40" y1="64" x2="102" y2="64" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    <path d="M124 47 H144 M124 47 L142 29 M124 47 L142 65" stroke="currentColor" strokeWidth="1.1" />
    <circle cx="146" cy="29" r="3" stroke="currentColor" strokeWidth="1.2" />
    <circle cx="146" cy="47" r="3" stroke="currentColor" strokeWidth="1.2" />
    <circle cx="146" cy="65" r="3" stroke="currentColor" strokeWidth="1.2" />
    <circle cx="56" cy="100" r="4" stroke="currentColor" strokeWidth="1.2" />
    <circle cx="76" cy="100" r="4" stroke="currentColor" strokeWidth="1.2" />
    <circle cx="96" cy="100" r="4" stroke="currentColor" strokeWidth="1.2" />
    <path d="M76 78 V96 M56 100 L76 86 L96 100" stroke="currentColor" strokeWidth="1" />
  </svg>
);

export const ArchitectureWireframe = () => (
  <svg viewBox="0 0 160 120" fill="none" className="w-full h-full text-blue-400/45">
    <rect x="44" y="10" width="84" height="28" rx="4" stroke="currentColor" strokeWidth="1.2" />
    <path d="M56 29 L72 21 L86 25 L108 16" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    <rect x="44" y="48" width="84" height="24" rx="4" stroke="currentColor" strokeWidth="1.2" />
    <circle cx="66" cy="60" r="5" stroke="currentColor" strokeWidth="1.2" />
    <circle cx="86" cy="60" r="5" stroke="currentColor" strokeWidth="1.2" />
    <circle cx="106" cy="60" r="5" stroke="currentColor" strokeWidth="1.2" />
    <rect x="44" y="82" width="84" height="26" rx="4" stroke="currentColor" strokeWidth="1.2" />
    <line x1="54" y1="92" x2="88" y2="92" stroke="currentColor" strokeWidth="1.2" />
    <line x1="54" y1="99" x2="74" y2="99" stroke="currentColor" strokeWidth="1.2" />
    <line x1="86" y1="38" x2="86" y2="48" stroke="currentColor" strokeWidth="1.1" />
    <line x1="86" y1="72" x2="86" y2="82" stroke="currentColor" strokeWidth="1.1" />
  </svg>
);

export const PipelineWireframe = () => (
  <svg viewBox="0 0 160 120" fill="none" className="w-full h-full text-indigo-400/50">
    <rect x="20" y="24" width="32" height="24" rx="4" stroke="currentColor" strokeWidth="1.2" />
    <line x1="27" y1="33" x2="45" y2="33" stroke="currentColor" strokeWidth="1.2" />
    <line x1="27" y1="40" x2="39" y2="40" stroke="currentColor" strokeWidth="1.2" />
    <circle cx="88" cy="36" r="14" stroke="currentColor" strokeWidth="1.2" />
    <rect x="122" y="24" width="28" height="24" rx="4" stroke="currentColor" strokeWidth="1.2" />
    <rect x="122" y="72" width="28" height="28" rx="5" stroke="currentColor" strokeWidth="1.2" />
    <path d="M130 86 L134 90 L143 81" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M52 36 H74 M102 36 H122 M136 48 V72" stroke="currentColor" strokeWidth="1.2" />
  </svg>
);

export const GraphWireframe = () => (
  <svg viewBox="0 0 160 120" fill="none" className="w-full h-full text-emerald-400/45">
    <circle cx="92" cy="60" r="14" stroke="currentColor" strokeWidth="1.2" />
    <circle cx="92" cy="60" r="4" stroke="currentColor" strokeWidth="1.2" />
    <circle cx="48" cy="24" r="9" stroke="currentColor" strokeWidth="1.2" />
    <circle cx="136" cy="24" r="9" stroke="currentColor" strokeWidth="1.2" />
    <circle cx="48" cy="96" r="9" stroke="currentColor" strokeWidth="1.2" />
    <circle cx="136" cy="96" r="9" stroke="currentColor" strokeWidth="1.2" />
    <line x1="55" y1="30" x2="81" y2="50" stroke="currentColor" strokeWidth="1.1" />
    <line x1="129" y1="30" x2="103" y2="50" stroke="currentColor" strokeWidth="1.1" />
    <line x1="55" y1="90" x2="81" y2="70" stroke="currentColor" strokeWidth="1.1" />
    <line x1="129" y1="90" x2="103" y2="70" stroke="currentColor" strokeWidth="1.1" />
  </svg>
);
