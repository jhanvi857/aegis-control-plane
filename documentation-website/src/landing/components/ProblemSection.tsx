import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export const ProblemSection: React.FC = () => {
  const prefersReduced = useReducedMotion();

  return (
    <section id="problem" className="border-b border-[#272727] bg-[#000000]">
      <div className="max-w-[1160px] mx-auto px-4 sm:px-8 section-pad grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        {/* Left: Problem Framing */}
        <motion.div
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 32 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.6, ease: EASE_OUT }}
          className="lg:col-span-5 flex flex-col gap-5"
        >
          <div className="caption-3 font-mono uppercase tracking-[0.16em] text-[#B83234]">
            Problem &amp; Solution
          </div>
          <h2 className="heading-3 text-white">
            Threshold alerts fire on every downstream symptom.
          </h2>
          <p className="body-3 text-[#A1A1AA]">
            In a dependency mesh, one saturated service breaks every upstream
            caller. Reactive alerting pages engineers on edge latency and 5xx
            spikes while burying the earliest anomaly, and naive collectors turn
            failed scrapes into zeros.
          </p>
          <div className="pt-4 border-t border-[#272727] flex flex-col gap-3 caption-5 font-mono text-[#8E8E98]">
            <div className="flex items-center justify-between gap-4">
              <span>Single sample jitter</span>
              <span className="text-white">Filtered by two window gate</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span>Failed or stale scrape</span>
              <span className="text-white">Marked unknown, never 0</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span>Blind restart order</span>
              <span className="text-white">Replaced by Kahn DAG</span>
            </div>
          </div>
        </motion.div>

        {/* Right: Real Topology Screenshot under Cascading Load */}
        <motion.div
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 32 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.6, delay: 0.08, ease: EASE_OUT }}
          className="lg:col-span-7 rounded-2xl border border-[#272727] bg-[#181818] p-2 sm:p-3 card-hover"
        >
          <div className="rounded-xl border border-[#272727] bg-[#000000] overflow-hidden">
            <img
              src="/images/problem-topology.png"
              alt="Aegis Topology graph during cascading latency showing edge-gateway at 887.5 ms (Critical), cart (Critical), checkout at 308.8 ms (Warning), reviews at 43.4 ms (Healthy), and 6 services explicitly marked Unknown"
              className="w-full h-auto block"
            />
          </div>
        </motion.div>
      </div>
    </section>
  );
};
