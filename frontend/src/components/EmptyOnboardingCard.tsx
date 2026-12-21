import React from 'react';
import { BookOpen, PlugZap, ShieldCheck, Terminal } from 'lucide-react';
import { DOCS_ACTION_CONTRACT_URL } from '../constants/docs';

interface EmptyOnboardingCardProps {
  title?: string;
  description?: string;
}

export const EmptyOnboardingCard: React.FC<EmptyOnboardingCardProps> = ({
  title = 'No services registered',
  description = 'Connect your infrastructure to start ingesting OpenTelemetry signals and enabling policy-gated recovery.',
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
    <div className="bg-[#121722] border border-[#1E2635] rounded p-6 space-y-5 font-sans">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1E2635] pb-4">
        <div>
          <h2 className="text-base font-semibold text-[#E6EDF7]">{title}</h2>
          <p className="text-xs text-[#8B97AB] mt-1">{description}</p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={DOCS_ACTION_CONTRACT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-[#0B0E14] border border-[#1E2635] text-[#38BDF8] hover:bg-[#181F2E] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Action Contract Docs</span>
          </a>
          <a
            href="#/connections"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#0B0E14] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            <PlugZap className="w-3.5 h-3.5" />
            <span>Connect Service</span>
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {steps.map((step) => {
          const Icon = step.icon;
          return (
            <div
              key={step.num}
              className="p-4 rounded bg-[#0B0E14] border border-[#1E2635] space-y-2"
            >
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[#38BDF8] font-mono text-[11px] font-semibold flex items-center justify-center">
                  {step.num}
                </span>
                <Icon className="w-4 h-4 text-[#8B97AB]" />
              </div>
              <h3 className="text-xs font-semibold text-[#E6EDF7]">{step.title}</h3>
              <p className="text-[11px] text-[#8B97AB] leading-relaxed">{step.detail}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
};
