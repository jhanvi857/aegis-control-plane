import React, { useRef } from 'react';
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import { PhArrowRight, PhBookOpen } from './Icons';

interface HeroSectionProps {
  onOpenDocs: (slug?: string) => void;
}

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export const HeroSection: React.FC<HeroSectionProps> = ({ onOpenDocs }) => {
  const prefersReduced = useReducedMotion();
  const frameRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll({
    target: frameRef,
    offset: ['start end', 'center center'],
  });

  const rotateX = useTransform(scrollYProgress, [0, 1], [8, 0]);

  return (
    <section className="relative overflow-hidden border-b border-[#272727] bg-[#000000] min-h-[calc(100vh-5rem)] flex flex-col justify-center">
      {/* Faint square grid behind hero, fading at the bottom */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hero-grid-bg"
      />

      <div className="relative z-10 max-w-[1160px] w-full mx-auto px-4 sm:px-8 section-pad flex flex-col items-center">
        {/* Staggered Heading, Subtext, and CTA (once) */}
        <div className="text-center w-full max-w-[760px] mx-auto flex flex-col items-center gap-6 mb-14">
          <motion.h1
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0, ease: EASE_OUT }}
            className="heading-1 hero-heading-gradient max-w-[760px]"
          >
            Catch service failures
            <br />
            before alerts cascade.
          </motion.h1>

          <motion.p
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1, ease: EASE_OUT }}
            className="hero-subtext text-[#A1A1AA] max-w-[680px]"
          >
            Aegis ingests OpenTelemetry and Prometheus telemetry, isolates root
            causes with trace evidence, and gates recovery behind operator
            approval.
          </motion.p>

          <motion.div
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2, ease: EASE_OUT }}
            className="flex flex-col items-center gap-4 pt-1"
          >
            <button
              type="button"
              onClick={() => onOpenDocs('docs')}
              className="inline-flex items-center gap-2 rounded-lg bg-white hover:opacity-90 active:scale-[0.98] text-[#000000] button-md px-4 py-2.5 transition-all duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <PhBookOpen className="w-4 h-4" />
              <span>Read the docs</span>
              <PhArrowRight className="w-4 h-4" />
            </button>

            <p className="caption-5 font-mono text-[#8E8E98]">
              OTLP/HTTP :4318 · Prometheus pull · Tarjan SCC &amp; Kahn DAG · 30s
              verification
            </p>
          </motion.div>
        </div>

        {/* Dashboard Frame: starts tilted back and flattens on scroll */}
        <div ref={frameRef} className="w-full max-w-[1000px]" style={{ perspective: 1200 }}>
          <motion.div
            style={prefersReduced ? undefined : { rotateX }}
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.28, ease: EASE_OUT }}
            className="rounded-2xl border border-[#272727] bg-[#181818] p-2 sm:p-3 card-hover"
          >
            <div className="rounded-xl border border-[#272727] bg-[#000000] overflow-hidden">
              <img
                src="/images/dashboard.png"
                alt="Aegis Overview dashboard running in live cluster mode showing 10 fresh ShopKart services, p95 latency trend at 305 ms, CPU utilization, memory footprint, and throughput panels"
                className="w-full h-auto block"
              />
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
};
