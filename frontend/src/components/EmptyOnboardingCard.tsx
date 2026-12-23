import React from 'react';
import { BookOpen, PlugZap, ShieldCheck, Terminal } from 'lucide-react';
import { DOCS_ACTION_CONTRACT_URL } from '../constants/docs';

interface EmptyOnboardingCardProps {
  title?: string;
  description?: string;
}

export const EmptyOnboardingCard: React.FC<EmptyOnboardingCardProps> = ({
  title = 'Waiting for telemetry',
  description = 'No fresh OpenTelemetry or Prometheus telemetry has been received. Connect a service to populate metrics and topology.',
}) => {
  const steps = [
    {
      num: '1',
      title: 'Implement the Aegis action contract or run the agent',
      detail: 'Expose health and recovery endpoints or deploy the Aegis agent alongside your workloads.',
      icon: Terminal,
    },
    {
      num: '2',
      title: 'Declare capabilities',
      detail: 'Specify allowed recovery actions (e.g. RESTART, SCALE_UP, FLUSH_CACHE) for each service.',
      icon: ShieldCheck,
    },
    {
      num: '3',
      title: 'Register your service',
      detail: 'Push OTLP telemetry or register via topology YAML on the Connections page.',
      icon: PlugZap,
    },
  ];

  return (
    <div className="bg-[#232427] border border-[#33353A] rounded p-4 space-y-4 font-sans">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#33353A] pb-3">
        <div className="flex items-start gap-2.5">
          <span className="w-2 h-2 rounded-full bg-[#9CA3AF] mt-1.5 shrink-0" />
          <div>
            <h2 className="text-[13px] font-medium text-[#E5E7EB]">{title}</h2>
            <p className="text-xs text-[#9CA3AF] mt-0.5">{description}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={DOCS_ACTION_CONTRACT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-[#1D1D1F] border border-[#33353A] text-[#3C8BCE] hover:bg-[#2A2B2F] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Action Contract Docs</span>
          </a>
          <a
            href="#/connections"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-[#3C8BCE] hover:bg-[#4E99D9] text-[#1D1D1F] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
          >
            <PlugZap className="w-3.5 h-3.5" />
            <span>Go to Connections</span>
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {steps.map((step) => {
          const Icon = step.icon;
          return (
            <div
              key={step.num}
              className="p-3.5 rounded bg-[#1D1D1F] border border-[#33353A] space-y-1.5"
            >
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded bg-[#232427] border border-[#33353A] text-[#3C8BCE] font-mono text-[13px] font-medium flex items-center justify-center">
                  {step.num}
                </span>
                <Icon className="w-3.5 h-3.5 text-[#9CA3AF]" />
              </div>
              <h3 className="text-xs font-medium text-[#E5E7EB]">{step.title}</h3>
              <p className="text-[13px] text-[#9CA3AF] leading-relaxed">{step.detail}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
};
