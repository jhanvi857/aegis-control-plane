import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';

type ConsoleTab =
  | 'overview'
  | 'topology'
  | 'incidents'
  | 'recovery'
  | 'services'
  | 'connections'
  | 'settings';

const VIEW_TABS: {
  id: ConsoleTab;
  label: string;
  src: string;
  alt: string;
}[] = [
  {
    id: 'overview',
    label: 'Overview',
    src: '/images/console-overview.png',
    alt: 'Aegis Overview console displaying healthy services count, open incidents, pending approvals, live cluster mode, and p95 latency, CPU, memory, and RPS charts',
  },
  {
    id: 'topology',
    label: 'Topology',
    src: '/images/console-topology.png',
    alt: 'Full Aegis Topology console showing Healthy 1, Warning 1, Critical 2, Unknown 6, service health list, and live dependency graph',
  },
  {
    id: 'incidents',
    label: 'Incidents',
    src: '/images/console-incidents.png',
    alt: 'Full Aegis Incidents console showing 1 critical incident with root cause service search, blast radius 2, ETA 0s, and connected telemetry',
  },
  {
    id: 'recovery',
    label: 'Recovery',
    src: '/images/console-recovery.png',
    alt: 'Full Aegis Recovery console showing the approval gate (0 pending), incident remediation candidates section, and execution history',
  },
  {
    id: 'services',
    label: 'Services',
    src: '/images/console-services.png',
    alt: 'Aegis Services registry showing Cart Service and Product Catalog in Auto-Remediate mode with Docker adapter and declared capabilities, Edge Gateway in Recommend mode, and Checkout Service in Observe mode',
  },
  {
    id: 'connections',
    label: 'Connections',
    src: '/images/console-connections.png',
    alt: 'Full Aegis Connections and Onboarding page showing OpenTelemetry environment variables, Prometheus scrape target configuration, and Docker Compose integration snippet',
  },
  {
    id: 'settings',
    label: 'Settings',
    src: '/images/console-settings.png',
    alt: 'Full Aegis Settings console showing REST API base endpoint, WebSocket telemetry gateway URL, Demo Mode toggle, and Human Approval Gate enforced for high-risk actions',
  },
];

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export const ProductSection: React.FC = () => {
  const prefersReduced = useReducedMotion();
  const [tab, setTab] = useState<ConsoleTab>('topology');
  const activeView = VIEW_TABS.find((v) => v.id === tab) ?? VIEW_TABS[0];

  return (
    <section id="product" className="border-b border-[#272727] bg-[#000000]">
      <div className="max-w-[1160px] mx-auto px-4 sm:px-8 section-pad">
        <motion.div
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 32 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.6, ease: EASE_OUT }}
          className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10"
        >
          <div className="max-w-[680px]">
            <p className="caption-3 font-mono uppercase tracking-[0.16em] text-white mb-2">
              Benefits &amp; Operator Console
            </p>
            <h2 className="heading-3 text-white">
              Evidence first diagnosis and controlled recovery.
            </h2>
            <p className="mt-3 body-3 text-[#A1A1AA]">
              Inspect live service topology, metric trends, ranked incident
              evidence, and policy gated recovery approvals in one console.
            </p>
          </div>

          <div className="inline-flex flex-wrap rounded-xl border border-[#272727] bg-[#181818] p-1 self-start">
            {VIEW_TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3 py-1.5 rounded-lg button-sm transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  tab === item.id
                    ? 'bg-white text-[#000000]'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </motion.div>

        {/* Real Aegis Operator Console Screenshot */}
        <motion.div
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 32 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.6, ease: EASE_OUT }}
          className="rounded-2xl border border-[#272727] bg-[#181818] p-2 sm:p-3 card-hover"
        >
          <div className="rounded-xl border border-[#272727] bg-[#000000] overflow-hidden">
            <img
              src={activeView.src}
              alt={activeView.alt}
              className="w-full h-auto block"
            />
          </div>
        </motion.div>
      </div>
    </section>
  );
};
