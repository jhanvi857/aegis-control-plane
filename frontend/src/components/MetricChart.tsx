import React from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

interface DataPoint {
  timestamp: string;
  observedSignals?: string[];
  [key: string]: any;
}

interface MetricChartProps {
  title: string;
  data: DataPoint[];
  dataKey: string;
  lineColor?: string;
  unit?: string;
  height?: number;
}

export const MetricChart: React.FC<MetricChartProps> = ({
  title,
  data,
  dataKey,
  lineColor = '#73BF69',
  unit = '',
  height = 210,
}) => {
  const latestPoint = data.length > 0 ? data[data.length - 1] : undefined;
  const hasLatestValue =
    latestPoint?.[dataKey] !== undefined &&
    latestPoint?.[dataKey] !== null &&
    (!latestPoint.observedSignals || latestPoint.observedSignals.includes(dataKey));
  const latestValue = hasLatestValue ? latestPoint?.[dataKey] : '—';

  return (
    <div className="p-4 bg-[#232427] border border-[#33353A] rounded font-sans">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: hasLatestValue ? lineColor : '#9CA3AF' }}
          />
          <h4 className="text-sm font-medium text-[#E5E7EB] truncate">{title}</h4>
        </div>
        <div className="font-mono text-base font-semibold text-[#E5E7EB] shrink-0">
          {latestValue}
          {hasLatestValue && unit && (
            <span className="font-sans text-[13px] text-[#9CA3AF] font-normal ml-1">{unit}</span>
          )}
        </div>
      </div>

      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 12, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#33353A" vertical={false} />
            <XAxis
              dataKey="timestamp"
              stroke="#9CA3AF"
              fontSize={11}
              tickLine={false}
              axisLine={false}
              minTickGap={36}
              interval="preserveStartEnd"
              fontFamily="noto sans"
            />
            <YAxis
              stroke="#9CA3AF"
              fontSize={11}
              tickLine={false}
              axisLine={false}
              fontFamily="noto sans"
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#1D1D1F',
                borderColor: '#33353A',
                borderRadius: '4px',
                fontSize: '11px',
                fontFamily: 'noto sans',
                color: '#E5E7EB',
                boxShadow: 'none',
              }}
              itemStyle={{ color: lineColor }}
              formatter={(val: any) => [`${val}${unit ? ` ${unit}` : ''}`, title]}
            />
            <Line
              type="monotone"
              dataKey={dataKey}
              stroke={lineColor}
              strokeWidth={1.75}
              dot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
