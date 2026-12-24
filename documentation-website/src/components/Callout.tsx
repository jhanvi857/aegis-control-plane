import React from 'react';
import { AlertTriangle, Info, Lightbulb, ShieldAlert } from 'lucide-react';

type CalloutVariant = 'note' | 'tip' | 'warning' | 'danger';

interface CalloutProps {
  variant?: CalloutVariant;
  title?: string;
  children: React.ReactNode;
}

const STYLES: Record<
  CalloutVariant,
  {
    wrapper: string;
    icon: React.ComponentType<{ className?: string }>;
    iconColor: string;
    defaultTitle: string;
  }
> = {
  note: {
    wrapper:
      'border-blue-500/30 bg-blue-500/5 dark:bg-blue-950/25 text-zinc-700 dark:text-zinc-300',
    icon: Info,
    iconColor: 'text-blue-500 dark:text-blue-400',
    defaultTitle: 'Note',
  },
  tip: {
    wrapper:
      'border-emerald-500/30 bg-emerald-500/5 dark:bg-emerald-950/25 text-zinc-700 dark:text-zinc-300',
    icon: Lightbulb,
    iconColor: 'text-emerald-500 dark:text-emerald-400',
    defaultTitle: 'Tip',
  },
  warning: {
    wrapper:
      'border-amber-500/30 bg-amber-500/5 dark:bg-amber-950/25 text-zinc-700 dark:text-zinc-300',
    icon: AlertTriangle,
    iconColor: 'text-amber-500 dark:text-amber-400',
    defaultTitle: 'Warning',
  },
  danger: {
    wrapper:
      'border-red-500/35 bg-red-500/5 dark:bg-red-950/25 text-zinc-700 dark:text-zinc-300',
    icon: ShieldAlert,
    iconColor: 'text-red-500 dark:text-red-400',
    defaultTitle: 'Security & Risk',
  },
};

export const Callout: React.FC<CalloutProps> = ({
  variant = 'note',
  title,
  children,
}) => {
  const cfg = STYLES[variant];
  const Icon = cfg.icon;

  return (
    <div className={`my-5 rounded-xl border px-4 py-3.5 text-[15px] leading-6 ${cfg.wrapper}`}>
      <div className="flex items-start gap-3">
        <Icon className={`w-4 h-4 mt-1 shrink-0 ${cfg.iconColor}`} />
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-zinc-900 dark:text-zinc-100 mb-0.5">
            {title || cfg.defaultTitle}
          </div>
          <div className="space-y-1.5">{children}</div>
        </div>
      </div>
    </div>
  );
};
