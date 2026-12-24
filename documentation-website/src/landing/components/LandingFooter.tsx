import React from 'react';
import { PhArrowRight, PhBookOpen, PhShieldCheck } from './Icons';

interface LandingFooterProps {
  onOpenDocs: (slug?: string) => void;
}

const GITHUB_URL = 'https://github.com/jhanvi857/aegis-control-plane';

export const LandingFooter: React.FC<LandingFooterProps> = ({ onOpenDocs }) => {
  return (
    <footer className="bg-[#000000] border-t border-[#272727]">
      <div className="max-w-[1160px] mx-auto px-4 sm:px-8 py-16 lg:py-20">
        {/* Risk Reversal + Final CTA (identical to Hero primary CTA) */}
        <div className="rounded-2xl border border-[#272727] bg-[#181818] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 mb-12">
          <div className="max-w-[680px]">
            <h2 className="heading-5 text-white">
              Run Aegis on your own infrastructure.
            </h2>
            <p className="mt-2 body-6 text-[#A1A1AA]">
              Starts in dry run mode (X-Dry-Run: true), requires no Docker socket
              by default, and keeps all telemetry and audit logs inside your
              deployment.
            </p>
          </div>
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onOpenDocs('docs')}
              className="inline-flex items-center gap-2 rounded-lg bg-white hover:bg-[#211C25] active:scale-[0.98] text-[#000000] button-md px-3 py-2 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#181818]"
            >
              <PhBookOpen className="w-4 h-4" />
              <span>Read the docs</span>
              <PhArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 caption-1 text-[#A1A1AA]">
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded-md bg-[#181818] border border-[#313131] flex items-center justify-center">
              <PhShieldCheck className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="title-4 text-white">Aegis</span>
            <span className="text-[#313131]">·</span>
            <span>Application agnostic resilience control plane</span>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => onOpenDocs('docs')}
              className="hover:text-white transition-colors duration-300 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded px-1"
            >
              Documentation
            </button>
            <button
              type="button"
              onClick={() => onOpenDocs('api-reference')}
              className="hover:text-white transition-colors duration-300 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded px-1"
            >
              API Reference
            </button>
            <button
              type="button"
              onClick={() => onOpenDocs('security')}
              className="hover:text-white transition-colors duration-300 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded px-1"
            >
              Security &amp; Privacy
            </button>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="hover:text-white transition-colors duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded px-1"
            >
              GitHub
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
};
