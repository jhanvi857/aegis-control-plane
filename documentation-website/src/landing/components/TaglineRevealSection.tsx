import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { PhGitBranch, PhMagnifyingGlass, PhShieldCheck } from './Icons';

const BENEFITS = [
  {
    icon: PhMagnifyingGlass,
    title: 'Isolate root causes earlier',
    description:
      'Ranks candidate services by anomaly onset timestamp, canonical metric deviation, and direct span or log error references with explicit uncertainty.',
    meta: 'python-ml/decision_engine',
  },
  {
    icon: PhGitBranch,
    title: 'Bound blast radius before acting',
    description:
      'Traverses the directed caller to dependency graph with Breadth First Search to report potential downstream impact without assuming causality from topology alone.',
    meta: 'BFS · Tarjan SCC · Kahn DAG',
  },
  {
    icon: PhShieldCheck,
    title: 'Gate risky recovery by policy',
    description:
      'Enforces dry run by default, halts cyclic graphs as blocked_topology, requires operator or admin approval for medium and high risk actions, and verifies over 30s.',
    meta: 'go-services/recovery-engine',
  },
];

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export const TaglineRevealSection: React.FC = () => {
  const prefersReduced = useReducedMotion();

  return (
    <section
      aria-label="Core control plane capabilities"
      className="border-b border-[#272727] bg-[#000000]"
    >
      <div className="max-w-[1160px] mx-auto px-4 sm:px-8 section-pad">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {BENEFITS.map((cap, idx) => {
            const Icon = cap.icon;
            return (
              <motion.div
                key={cap.title}
                initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 32 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{
                  duration: 0.6,
                  delay: idx * 0.06,
                  ease: EASE_OUT,
                }}
                className="rounded-2xl border border-[#272727] bg-[#181818] p-6 flex flex-col justify-between card-hover"
              >
                <div>
                  <div className="w-8 h-8 rounded-lg bg-[#000000] border border-[#313131] flex items-center justify-center mb-4">
                    <Icon className="w-4 h-4 text-white" />
                  </div>
                  <h3 className="title-3 text-white mb-2">{cap.title}</h3>
                  <p className="body-6 text-[#A1A1AA]">{cap.description}</p>
                </div>
                <div className="mt-4 pt-3 border-t border-[#272727] caption-5 font-mono text-[#8E8E98]">
                  {cap.meta}
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
