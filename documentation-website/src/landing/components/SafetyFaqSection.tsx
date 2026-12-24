import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { PhCaretDown } from './Icons';

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'Does Aegis automatically restart or mutate production containers?',
    answer:
      'No. Aegis starts in dry-run mode and does not mount the Docker socket by default. Medium- and high-risk recovery plans require explicit operator approval and policy validation before any action is dispatched.',
  },
  {
    question: 'How does Aegis handle missing or stale telemetry?',
    answer:
      'Absent measurements are never converted to zero and configured services are never marked healthy without fresh evidence. Services with stale or missing telemetry remain in an unknown state and are excluded from false anomaly or recovery claims.',
  },
  {
    question: 'What happens when the dependency graph contains a cycle?',
    answer:
      'Aegis runs Tarjan strongly connected components (SCC) on the directed caller -> dependency graph. If a cycle is detected, recovery ordering halts safely with a blocked_topology state instead of guessing an execution order.',
  },
  {
    question: 'How does Aegis verify that a recovery action actually worked?',
    answer:
      'Execution attempts are recorded separately from verified recovery. After an action is dispatched, Aegis monitors fresh telemetry over a 30-second verification window before transitioning the plan to verified.',
  },
  {
    question: 'Is Aegis tied to a specific demo app or language runtime?',
    answer:
      'No. Aegis is application-agnostic and identifies services via the OpenTelemetry service.name attribute over OTLP/HTTP (:4318) or Prometheus /metrics scraping. Example fixtures are completely optional.',
  },
];

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export const SafetyFaqSection: React.FC = () => {
  const prefersReduced = useReducedMotion();
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  const toggle = (idx: number) => {
    setOpenIdx((prev) => (prev === idx ? null : idx));
  };

  return (
    <section id="safety-faq" className="border-b border-[#272727] bg-[#000000]">
      <div className="max-w-[1160px] mx-auto px-4 sm:px-8 section-pad">
        <div className="max-w-[780px] mx-auto">
          <motion.div
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 32 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.6, ease: EASE_OUT }}
            className="text-center mb-10"
          >
            <p className="caption-3 font-mono uppercase tracking-[0.16em] text-white mb-2">
              FAQ
            </p>
            <h2 className="heading-3 text-white">
              Frequently asked questions.
            </h2>
            <p className="mt-3 body-3 text-[#A1A1AA]">
              How Aegis handles telemetry freshness, dependency cycles, and
              policy-gated recovery.
            </p>
          </motion.div>

          <div className="space-y-3">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openIdx === idx;
              const panelId = `faq-panel-${idx}`;
              const buttonId = `faq-button-${idx}`;

              return (
                <div
                  key={item.question}
                  className="rounded-2xl border border-[#272727] bg-[#181818] overflow-hidden card-hover"
                >
                  <button
                    id={buttonId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggle(idx)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left cursor-pointer hover:bg-[#1F1F1F] transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    <span className="title-4 text-white">{item.question}</span>
                    <PhCaretDown
                      className={`w-4 h-4 text-[#A1A1AA] shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isOpen ? 'rotate-180 text-white' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div
                      id={panelId}
                      role="region"
                      aria-labelledby={buttonId}
                      className="px-5 pb-4 pt-1 border-t border-[#272727] body-6 text-[#A1A1AA]"
                    >
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
