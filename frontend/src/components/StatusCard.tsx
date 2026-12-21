import React from 'react';
import type { LucideIcon } from 'lucide-react';

interface StatusCardProps {
  title: string;
  value: string | number;
  subValue?: string;
  icon: LucideIcon;
  statusColor?: 'emerald' | 'amber' | 'red' | 'sky' | 'purple' | 'healthy' | 'warning' | 'critical' | 'intervention' | 'execution';
  trend?: string;
  badgeText?: string;
}

export const StatusCard: React.FC<StatusCardProps> = ({
  title,
  value,
  subValue,
  icon: Icon,
  statusColor = 'healthy',
  trend,
  badgeText,
}) => {
  const colorMap = {
    healthy: {
      text: 'text-[#22C55E]',
      border: 'border-[#22C55E]/40',
      bg: 'bg-[#22C55E]/10',
      iconBg: 'bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/40',
    },
    emerald: {
      text: 'text-[#22C55E]',
      border: 'border-[#22C55E]/40',
      bg: 'bg-[#22C55E]/10',
      iconBg: 'bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/40',
    },
    warning: {
      text: 'text-[#F59E0B]',
      border: 'border-[#F59E0B]/40',
      bg: 'bg-[#F59E0B]/10',
      iconBg: 'bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/40',
    },
    amber: {
      text: 'text-[#F59E0B]',
      border: 'border-[#F59E0B]/40',
      bg: 'bg-[#F59E0B]/10',
      iconBg: 'bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/40',
    },
    critical: {
      text: 'text-[#EF4444]',
      border: 'border-[#EF4444]/40',
      bg: 'bg-[#EF4444]/10',
      iconBg: 'bg-[#EF4444]/15 text-[#EF4444] border border-[#EF4444]/40',
    },
    red: {
      text: 'text-[#EF4444]',
      border: 'border-[#EF4444]/40',
      bg: 'bg-[#EF4444]/10',
      iconBg: 'bg-[#EF4444]/15 text-[#EF4444] border border-[#EF4444]/40',
    },
    intervention: {
      text: 'text-[#E6EDF7]',
      border: 'border-[#1E2635]',
      bg: 'bg-[#181F2E]',
      iconBg: 'bg-[#0B0E14] text-[#38BDF8] border border-[#1E2635]',
    },
    execution: {
      text: 'text-[#E6EDF7]',
      border: 'border-[#1E2635]',
      bg: 'bg-[#181F2E]',
      iconBg: 'bg-[#0B0E14] text-[#38BDF8] border border-[#1E2635]',
    },
    sky: {
      text: 'text-[#E6EDF7]',
      border: 'border-[#1E2635]',
      bg: 'bg-[#181F2E]',
      iconBg: 'bg-[#0B0E14] text-[#8B97AB] border border-[#1E2635]',
    },
    purple: {
      text: 'text-[#E6EDF7]',
      border: 'border-[#1E2635]',
      bg: 'bg-[#181F2E]',
      iconBg: 'bg-[#0B0E14] text-[#38BDF8] border border-[#1E2635]',
    },
  };

  const theme = colorMap[statusColor] || colorMap.healthy;

  return (
    <div className="p-4 bg-[#121722] border border-[#1E2635] hover:border-[#2C374D] rounded font-sans transition-colors">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] font-semibold text-[#8B97AB] uppercase tracking-[0.06em]">
          {title}
        </span>
        <div className={`p-1.5 rounded ${theme.iconBg}`}>
          <Icon className="w-3.5 h-3.5" />
        </div>
      </div>

      <div className="flex items-baseline justify-between">
        <div className="flex items-baseline space-x-2">
          <span className={`text-[26px] font-semibold tracking-[-0.03em] leading-[30px] font-mono ${theme.text}`}>
            {value}
          </span>
          {subValue && (
            <span className="text-[11px] text-[#8B97AB] font-normal">
              {subValue}
            </span>
          )}
        </div>

        {badgeText && (
          <span className={`text-[10px] px-2 py-0.5 rounded font-semibold tracking-[0.04em] border uppercase font-sans ${theme.bg} ${theme.text} ${theme.border}`}>
            {badgeText}
          </span>
        )}
      </div>

      {trend && (
        <div className="mt-2.5 text-[11px] text-[#8B97AB] flex items-center justify-between border-t border-[#1E2635] pt-2">
          <span>{trend}</span>
          <span className="text-[#8B97AB] font-mono text-[10px]">1s tick</span>
        </div>
      )}
    </div>
  );
};
