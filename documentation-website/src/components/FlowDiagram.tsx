import React from 'react';
import { ArrowRight } from 'lucide-react';

interface StepNode {
  title: string;
  subtitle: string;
  accent?: 'blue' | 'emerald' | 'amber' | 'violet';
}

const ACCENT_MAP = {
  blue: 'border-blue-500/40 bg-blue-500/10 text-blue-400',
  emerald: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400',
  amber: 'border-amber-500/40 bg-amber-500/10 text-amber-400',
  violet: 'border-white/25 bg-white/5 text-zinc-200',
};

export const PipelineDiagram: React.FC<{ steps: StepNode[]; caption?: string }> = ({
  steps,
  caption,
}) => {
  return (
    <div className="my-6 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-5">
      <div className="flex flex-wrap items-center gap-2.5">
        {steps.map((step, idx) => (
          <React.Fragment key={step.title}>
            <div
              className={`rounded-lg border px-3.5 py-2.5 min-w-[140px] flex-1 ${
                ACCENT_MAP[step.accent ?? 'blue']
              }`}
            >
              <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                {step.title}
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 font-mono">
                {step.subtitle}
              </div>
            </div>
            {idx < steps.length - 1 && (
              <ArrowRight className="w-4 h-4 text-zinc-400 dark:text-zinc-600 shrink-0 hidden sm:block" />
            )}
          </React.Fragment>
        ))}
      </div>
      {caption && (
        <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400 text-center">
          {caption}
        </p>
      )}
    </div>
  );
};
