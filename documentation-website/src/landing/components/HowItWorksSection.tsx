import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface StepDef {
  id: string;
  label: string;
  title: string;
  summary: string;
  detail: string;
  badge: string;
  imageSrc: string;
  imageAlt: string;
}

const STEPS: StepDef[] = [
  {
    id: 'detect',
    label: '01 · Ingest & Detect',
    title: 'Sustained breach gate filters transient noise',
    summary:
      'Telemetry windows are scored against static thresholds and rolling median or IQR baselines. An incident opens only after consecutive breaches with fresh telemetry.',
    detail: 'AEGIS_INCIDENT_MIN_PROB=50.0 · MIN_WINDOWS=2 · fresh ≤ 4s',
    badge: 'Incident Gate',
    imageSrc: '/images/console-topology.png',
    imageAlt:
      'Full Aegis Topology console showing Healthy 1, Warning 1, Critical 2, Unknown 6, service health list, and live dependency graph',
  },
  {
    id: 'diagnose',
    label: '02 · Diagnose & Rank',
    title: 'Root cause ranking and BFS blast radius',
    summary:
      'As callers degrade, Aegis ranks root cause candidates by anomaly onset, deviation magnitude, and span or log evidence with explicit uncertainty. BFS reports potential caller impact.',
    detail: 'python-ml/decision_engine · BFS reachability',
    badge: 'Evidence RCA',
    imageSrc: '/images/console-incidents.png',
    imageAlt:
      'Full Aegis Incidents console showing 1 critical incident with root cause service search, blast radius 2, ETA 0s, and connected telemetry',
  },
  {
    id: 'recover',
    label: '03 · Approve & Verify',
    title: 'Dependency ordered plan and 30s verification',
    summary:
      'Tarjan SCC detects cycles (halting as blocked_topology if found) and Kahn sorts the condensed DAG. Medium and high risk plans wait for approval before a 30s verification window.',
    detail: 'recommended → approved → attempted → verified',
    badge: 'Verified State',
    imageSrc: '/images/console-recovery.png',
    imageAlt:
      'Full Aegis Recovery console showing the approval gate, incident remediation candidates, and execution history',
  },
];

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export const HowItWorksSection: React.FC = () => {
  const prefersReduced = useReducedMotion();

  return (
    <section
      id="how-it-works"
      className="border-b border-[#272727] bg-[#000000]"
    >
      <div className="max-w-[1160px] mx-auto px-4 sm:px-8 section-pad">
        <motion.div
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.5, ease: EASE_OUT }}
          className="max-w-[680px] mb-14"
        >
          <p className="caption-3 font-mono uppercase tracking-[0.16em] text-white mb-2">
            How It Works
          </p>
          <h2 className="heading-3 text-white">
            Three steps from anomaly gate to verified recovery.
          </h2>
          <p className="mt-3 body-3 text-[#A1A1AA]">
            Every stage is deterministic and auditable, separating anomaly
            detection from root cause ranking, dependency ordering, and policy
            gated execution.
          </p>
        </motion.div>

        <div className="space-y-16 lg:space-y-20">
          {STEPS.map((step, idx) => {
            const imageLeft = idx % 2 === 1;
            return (
              <div
                key={step.id}
                className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center"
              >
                <motion.div
                  initial={
                    prefersReduced
                      ? { opacity: 1 }
                      : { opacity: 0, x: imageLeft ? 24 : -24, y: 12 }
                  }
                  whileInView={{ opacity: 1, x: 0, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.55, ease: EASE_OUT }}
                  className={`lg:col-span-5 rounded-2xl border border-[#272727] bg-[#181818] p-6 card-hover ${
                    imageLeft ? 'lg:order-2' : 'lg:order-1'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="caption-3 font-mono text-white">
                      {step.label}
                    </span>
                    <span className="caption-5 font-mono px-2 py-0.5 rounded-md bg-[#000000] border border-[#272727] text-[#A1A1AA]">
                      {step.badge}
                    </span>
                  </div>
                  <h3 className="title-3 text-white mb-2">{step.title}</h3>
                  <p className="body-6 text-[#A1A1AA] mb-4">{step.summary}</p>
                  <div className="caption-5 font-mono text-white/85 bg-[#000000] border border-[#272727] rounded-lg px-3 py-2">
                    {step.detail}
                  </div>
                </motion.div>

                <motion.div
                  initial={
                    prefersReduced
                      ? { opacity: 1 }
                      : { opacity: 0, x: imageLeft ? -24 : 24, y: 12 }
                  }
                  whileInView={{ opacity: 1, x: 0, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.55, delay: 0.08, ease: EASE_OUT }}
                  className={`lg:col-span-7 rounded-2xl border border-[#272727] bg-[#181818] p-2 sm:p-3 card-hover ${
                    imageLeft ? 'lg:order-1' : 'lg:order-2'
                  }`}
                >
                  <div className="rounded-xl border border-[#272727] bg-[#000000] overflow-hidden">
                    <img
                      src={step.imageSrc}
                      alt={step.imageAlt}
                      className="w-full h-auto block"
                    />
                  </div>
                </motion.div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
