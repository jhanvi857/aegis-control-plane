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
      title: 'Connect telemetry',
      detail: 'Push OpenTelemetry (OTLP/HTTP :4318) or configure Prometheus scrape targets on Connections.',
      icon: PlugZap,
    },
    {
      num: '2',
      title: 'Check topology',
      detail: 'Verify discovered services and directed caller-to-dependency edges on Topology.',
      icon: Terminal,
    },
    {
      num: '3',
      title: 'Enable actions (optional)',
      detail: 'Declare allowed recovery capabilities and bindings when ready for policy-gated remediation.',
      icon: ShieldCheck,
    },
  ];

  return (
    <div className="bg-[#232427] border border-[#33353A] rounded p-4 space-y-4 font-sans">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#33353A] pb-3">
        <div className="flex items-start gap-2.5">
          <span className="w-2 h-2 rounded-full bg-[#9CA3AF] mt-2.5 shrink-0" />
          <div>
            <h2 className="text-lg font-medium text-[#E5E7EB]">{title}</h2>
            <p className="text-sm text-[#9CA3AF] mt-0.5">{description}</p>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <a
            href={DOCS_ACTION_CONTRACT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded text-lg font-medium bg-[#1D1D1F] border border-[#33353A] text-[#3C8BCE] hover:bg-[#2A2B2F] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
          >
            <BookOpen className="w-4 h-4" />
            <span>Action Contract Docs</span>
          </a>
          <a
            href="#/connections"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded text-sm font-semibold bg-[#3C8BCE] hover:bg-[#4E99D9] text-[#1D1D1F] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
          >
            <PlugZap className="w-4 h-4" />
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
                <span className="w-5 h-5 rounded bg-[#232427] border border-[#33353A] text-[#3C8BCE] font-mono text-sm font-medium flex items-center justify-center">
                  {step.num}
                </span>
                <Icon className="w-3.5 h-3.5 text-[#9CA3AF]" />
              </div>
              <h3 className="text-lg font-medium text-[#E5E7EB]">{step.title}</h3>
              <p className="text-lg text-[#9CA3AF] leading-relaxed">{step.detail}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
};
