import React from 'react';

export type DotStatus = 'healthy' | 'warning' | 'critical' | 'unknown';

interface StatusCardProps {
  title: string;
  value?: string | number;
  subText?: string;
  hasData?: boolean;
  status?: DotStatus;
  tooltip?: string;
  sparkline?: number[];
}

export const StatusCard: React.FC<StatusCardProps> = ({
  title,
  value,
  subText,
  hasData = true,
  status = 'unknown',
  tooltip,
  sparkline,
}) => {
  const dotColor =
    status === 'healthy'
      ? 'bg-[#73BF69]'
      : status === 'warning'
      ? 'bg-[#FF9830]'
      : status === 'critical'
      ? 'bg-[#F2495C]'
      : 'bg-[#9CA3AF]';

  const renderSparkline = (data: number[]) => {
    if (data.length < 2) return null;
    const width = 64;
    const height = 20;
    const min = Math.min(...data);
    const max = Math.max(...data);
    const range = max - min || 1;
    const points = data
      .map((v, i) => {
        const x = (i / (data.length - 1)) * width;
        const y = height - ((v - min) / range) * (height - 4) - 2;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

    return (
      <svg width={width} height={height} className="shrink-0 overflow-visible" aria-hidden="true">
        <polyline
          fill="none"
          stroke="#3C8BCE"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={points}
        />
      </svg>
    );
  };

  return (
    <div className="p-4 bg-[#232427] border border-[#33353A] rounded font-sans flex flex-col justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <span
          className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotColor}`}
          title={tooltip || title}
          aria-label={tooltip || status}
        />
        <span className="text-sm font-medium text-[#9CA3AF] truncate" title={tooltip}>
          {title}
        </span>
      </div>

      <div className="flex items-end justify-between gap-2">
        {hasData && value !== undefined && value !== null && value !== '' ? (
          <div>
            <div className="text-2xl leading-7 font-mono font-semibold text-[#E5E7EB]">
              {value}
            </div>
            {subText && (
              <div className="text-[13px] text-[#9CA3AF] mt-1">{subText}</div>
            )}
          </div>
        ) : (
          <div>
            <div className="text-xl leading-6 font-mono text-[#9CA3AF]">—</div>
            <div className="text-[13px] text-[#9CA3AF] mt-1">No data</div>
          </div>
        )}

        {hasData && sparkline && sparkline.length >= 2 && renderSparkline(sparkline)}
      </div>
    </div>
  );
};
