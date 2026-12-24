import React from 'react';
import { ArrowRight } from 'lucide-react';

export const H2: React.FC<{ id: string; children: React.ReactNode }> = ({
  id,
  children,
}) => (
  <h2
    id={id}
    className="text-[25px] font-semibold tracking-[-0.015em] text-[#F3F3F1] border-b border-[#26262C] pt-7 pb-2 scroll-mt-20"
  >
    {children}
  </h2>
);

export const H3: React.FC<{ id: string; children: React.ReactNode }> = ({
  id,
  children,
}) => (
  <h3
    id={id}
    className="text-[19px] font-semibold text-zinc-100 pt-4 scroll-mt-20"
  >
    {children}
  </h3>
);

export const IC: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <code className="px-1.5 py-0.5 rounded-md bg-[#17171B] border border-[#26262C] text-[14px] font-mono text-zinc-200">
    {children}
  </code>
);

export const FeatureCard: React.FC<{
  title: string;
  description: string;
  badge?: string;
  onClick?: () => void;
}> = ({ title, description, badge, onClick }) => {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`text-left p-4 rounded-xl border border-[#26262C] bg-[#121215] ${
        onClick
          ? 'hover:border-zinc-500 hover:bg-[#17171B] transition-colors cursor-pointer group'
          : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="font-semibold text-sm text-white">{title}</span>
        {badge && (
          <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/10 text-zinc-200 border border-white/20">
            {badge}
          </span>
        )}
        {onClick && !badge && (
          <ArrowRight className="w-3.5 h-3.5 text-zinc-400 group-hover:text-zinc-200 group-hover:translate-x-0.5 transition-all" />
        )}
      </div>
      <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-5">
        {description}
      </p>
    </Tag>
  );
};
