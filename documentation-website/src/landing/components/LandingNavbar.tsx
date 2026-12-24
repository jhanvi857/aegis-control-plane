import React, { useEffect, useState } from 'react';
import { PhBookOpen } from './Icons';

interface LandingNavbarProps {
  onOpenDocs: (slug?: string) => void;
}

const NAV_LINKS = [
  { label: 'Problem', target: 'problem' },
  { label: 'Product', target: 'product' },
  { label: 'Workflow', target: 'how-it-works' },
  { label: 'Quickstart', target: 'quickstart' },
  { label: 'FAQ', target: 'safety-faq' },
];

export const LandingNavbar: React.FC<LandingNavbarProps> = ({ onOpenDocs }) => {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const scrollTo = (id: string) => {
    setMenuOpen(false);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <>
      <div className="sticky top-4 z-40 px-4 pointer-events-none">
        <header className="pointer-events-auto mx-auto w-fit max-w-full rounded-2xl border border-[#313131] bg-[#181818]/80 backdrop-blur-md px-3 py-2 flex items-center gap-4 sm:gap-6 shadow-lg shadow-black/40">
          <a
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              setMenuOpen(false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-lg px-1 py-0.5"
          >
            <span className="w-5 h-5 rounded border border-[#313131] bg-[#000000] flex items-center justify-center">
              <span className="w-2 h-2 rounded-xs bg-white" />
            </span>
            <span className="title-4 font-mono tracking-[0.1em] text-white uppercase">
              Aegis
            </span>
          </a>

          <nav
            aria-label="Home sections"
            className="hidden md:flex items-center gap-4 text-[#A1A1AA]"
          >
            {NAV_LINKS.map((item) => (
              <button
                key={item.target}
                type="button"
                onClick={() => scrollTo(item.target)}
                className="title-4 hover:text-white transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-md px-1.5 py-1"
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenDocs('docs')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white hover:bg-[#211C25] active:scale-[0.98] text-[#000000] button-sm px-3 py-2 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <PhBookOpen className="w-3.5 h-3.5" />
              <span>Read the docs</span>
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="md:hidden relative w-9 h-9 rounded-lg border border-[#313131] bg-[#1F1F1F] flex items-center justify-center text-white cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <span className="sr-only">Toggle menu</span>
              <span
                className={`absolute h-0.5 w-4 bg-white transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${menuOpen ? 'translate-y-0 rotate-45' : '-translate-y-1.5'
                  }`}
              />
              <span
                className={`absolute h-0.5 w-4 bg-white transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${menuOpen ? 'opacity-0' : 'opacity-100'
                  }`}
              />
              <span
                className={`absolute h-0.5 w-4 bg-white transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${menuOpen ? 'translate-y-0 -rotate-45' : 'translate-y-1.5'
                  }`}
              />
            </button>
          </div>
        </header>
      </div>

      {/* Full-height mobile menu panel */}
      <div
        aria-hidden={!menuOpen}
        className={`md:hidden fixed inset-0 z-30 bg-[#000000]/95 backdrop-blur-xl transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${menuOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
      >
        <div className="h-full flex flex-col justify-center px-6 pt-20 pb-8 gap-6">
          {NAV_LINKS.map((item, idx) => {
            const delayMs = Math.min(idx * 60, 400);
            return (
              <button
                key={item.target}
                type="button"
                onClick={() => scrollTo(item.target)}
                style={{ transitionDelay: menuOpen ? `${delayMs}ms` : '0ms' }}
                className={`text-left heading-5 text-white transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-md py-1 ${menuOpen ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'
                  }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
};
