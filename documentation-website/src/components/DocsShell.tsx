import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  List,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Shield,
  X,
} from 'lucide-react';
import type { DocPage, DocSection } from '../types/docs';
import { SearchModal } from './SearchModal';

interface DocsShellProps {
  sections: DocSection[];
  activePage: DocPage;
  activeSection: DocSection;
  prevPage: DocPage | null;
  nextPage: DocPage | null;
  onNavigate: (slug: string) => void;
}

export const DocsShell: React.FC<DocsShellProps> = ({
  sections,
  activePage,
  activeSection,
  prevPage,
  nextPage,
  onNavigate,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeHeadingId, setActiveHeadingId] = useState<string>('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    setActiveHeadingId(activePage.headings[0]?.id ?? '');
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveHeadingId(entry.target.id);
            break;
          }
        }
      },
      { rootMargin: '-80px 0px -65% 0px', threshold: 0.1 }
    );

    activePage.headings.forEach((h) => {
      const el = document.getElementById(h.id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [activePage]);

  const handleNavClick = (slug: string) => {
    onNavigate(slug);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div
      className={`min-h-screen bg-[#0B0B0D] text-[#F4F4F5] flex flex-col ${
        activePage.slug === 'docs' ? 'docs-themed' : ''
      }`}
    >
      {/* Top Navbar (DevZero Docs style) */}
      <header className="sticky top-0 z-40 h-16 border-b border-[#26262C] bg-[#0B0B0D]/95 backdrop-blur-md">
        <div className="w-full h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          {/* Left: Brand + Top Links */}
          <div className="flex items-center gap-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(!mobileOpen)}
                className="lg:hidden p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-[#17171B] cursor-pointer"
                aria-label="Toggle navigation"
              >
                {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>

              <button
                type="button"
                onClick={() => handleNavClick('')}
                className="flex items-center gap-2.5 cursor-pointer"
              >
                <span className="w-5 h-5 border border-[#52525B] bg-[#17171B] flex items-center justify-center">
                  <span className="w-2 h-2 bg-[#F3F3F1]" />
                </span>
                <span className="font-mono font-semibold tracking-[0.12em] text-sm text-[#F3F3F1] uppercase">
                  Aegis
                </span>
              </button>
            </div>

            <nav className="hidden md:flex items-center gap-6 text-[14.5px] font-medium text-[#A1A1AA]">
              <button
                type="button"
                onClick={() => handleNavClick('architecture')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Architecture
              </button>
              <button
                type="button"
                onClick={() => handleNavClick('topology-configuration')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Configuration
              </button>
              <button
                type="button"
                onClick={() => handleNavClick('detection-and-diagnosis')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                How It Works
              </button>
              <button
                type="button"
                onClick={() => handleNavClick('dashboard-guide')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Dashboard
              </button>
              <button
                type="button"
                onClick={() => handleNavClick('api-reference')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                API Reference
              </button>
            </nav>
          </div>

          {/* Right: Monochrome CTAs */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleNavClick('connect-your-app')}
              className="hidden sm:inline-flex items-center px-3.5 py-1.5 border border-[#26262C] bg-[#121215] hover:border-[#3A3A44] text-[#F3F3F1] text-xs font-mono font-medium transition-colors cursor-pointer"
            >
              Connect App
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('quickstart')}
              className="inline-flex items-center px-3.5 py-1.5 bg-[#F3F3F1] hover:bg-white text-[#0B0B0D] text-xs font-mono font-semibold transition-colors cursor-pointer"
            >
              Get started
            </button>
            <a
              href="https://github.com/jhanvi857/aegis-control-plane"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex items-center px-3 py-1.5 text-xs font-mono text-[#A1A1AA] hover:text-white transition-colors"
            >
              GitHub
            </a>
          </div>
        </div>
      </header>

      {/* Main 3-Column Layout (full width, centered middle content with generous margins) */}
      <div className="w-full flex-1 flex">
        {/* Left Sidebar (DevZero-style with Search + Documentation pill + Purple Section Headers) */}
        {!sidebarCollapsed ? (
          <aside
            className={`${mobileOpen
                ? 'fixed inset-y-0 left-0 top-16 z-30 w-64 bg-[#0B0B0D] border-r border-[#26262C] block'
                : 'hidden lg:block w-64 shrink-0 bg-[#0B0B0D] border-r border-[#26262C]'
              }`}
          >
            <div className="sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto px-3.5 py-4 space-y-5">
              {/* Collapse + Search Row */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed(true)}
                  className="hidden lg:flex p-2 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-[#17171B] border border-[#26262C] transition-colors cursor-pointer"
                  title="Collapse sidebar"
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className="flex-1 flex items-center justify-between px-3 py-1.5 rounded-lg bg-[#121215] border border-[#26262C] hover:border-[#3A3A44] text-[13px] text-[#A1A1AA] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Search className="w-3.5 h-3.5 text-[#71717A]" />
                    <span>Search</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <kbd className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-[#17171B] text-[#A1A1AA] border border-[#26262C]">
                      Ctrl
                    </kbd>
                    <kbd className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-[#17171B] text-[#A1A1AA] border border-[#26262C]">
                      K
                    </kbd>
                  </span>
                </button>
              </div>

              {/* Active Documentation Pill */}
              <button
                type="button"
                onClick={() => handleNavClick('docs')}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg bg-[#17171B] border border-[#26262C] text-[14.5px] font-medium text-white cursor-pointer"
              >
                <BookOpen className="w-4 h-4 text-[#A1A1AA]" />
                <span>Documentation</span>
              </button>

              {/* Numbered Purple Section Groups */}
              <div className="space-y-5 pt-1">
                {sections.map((section) => (
                  <div key={section.id}>
                    <div className="px-2.5 mb-2 text-[12px] font-mono font-semibold uppercase tracking-wider text-[#F3F3F1]">
                      · {section.label}
                    </div>
                    <ul className="space-y-0.5">
                      {section.pages.map((page) => {
                        const isActive = page.id === activePage.id;
                        return (
                          <li key={page.id}>
                            <button
                              type="button"
                              onClick={() => handleNavClick(page.slug || 'docs')}
                              className={`w-full text-left flex items-center justify-between px-2.5 py-1.5 rounded-md text-[14.5px] transition-colors cursor-pointer ${isActive
                                  ? 'text-white bg-[#17171B] font-medium'
                                  : 'text-[#A1A1AA] hover:text-white hover:bg-[#17171B]'
                                }`}
                            >
                              <span>{page.title}</span>
                              {page.badge && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-zinc-200 border border-white/20">
                                  {page.badge}
                                </span>
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        ) : (
          <div className="hidden lg:block p-3 border-r border-[#26262C] bg-[#0B0B0D]">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              className="p-2 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-[#17171B] border border-[#26262C] cursor-pointer"
              title="Expand sidebar"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Center Article Content (centered with generous horizontal margins like DevZero) */}
        <div className="flex-1 min-w-0 flex justify-center">
          <main
            className={`w-full px-6 sm:px-12 lg:px-16 py-12 ${activePage.slug === '' ? 'max-w-[1040px]' : 'max-w-[820px]'
              }`}
          >
            {/* Breadcrumb */}
            {activePage.slug !== '' && (
              <div className="flex items-center gap-2 text-xs font-mono text-[#71717A] mb-3">
                <span>
                  · {activeSection.label}
                </span>
                <span>/</span>
                <span className="text-[#F3F3F1]">{activePage.title}</span>
              </div>
            )}

            {/* Page Header (clean, no heavy divider like DevZero) */}
            <div className="mb-9">
              <h1 className="text-4xl sm:text-[40px] font-semibold tracking-[-0.025em] leading-[1.2] text-white">
                {activePage.slug === '' ? 'Aegis Documentation' : activePage.title}
              </h1>
              <p className="mt-3 text-[17px] text-[#9E9CA8] leading-[1.65]">
                {activePage.description}
              </p>
            </div>

            {/* Body */}
            <article className="space-y-5 text-[16.5px] leading-[1.75] text-[#D4D4D8]">
              {activePage.render(handleNavClick)}
            </article>

            {/* Prev / Next Footer (shown on content pages) */}
            {activePage.slug !== '' && (
              <div className="mt-14 pt-6 border-t border-[#26262C] grid grid-cols-1 sm:grid-cols-2 gap-4">
                {prevPage ? (
                  <button
                    type="button"
                    onClick={() => handleNavClick(prevPage.slug)}
                    className="group text-left p-4 rounded-xl border border-[#26262C] hover:border-white/25 bg-[#121215] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-1 text-xs font-mono text-[#71717A] mb-1">
                      <ChevronLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
                      <span>Previous</span>
                    </div>
                    <div className="text-sm font-semibold text-white">
                      {prevPage.title}
                    </div>
                  </button>
                ) : (
                  <div />
                )}

                {nextPage ? (
                  <button
                    type="button"
                    onClick={() => handleNavClick(nextPage.slug)}
                    className="group text-right p-4 rounded-xl border border-[#26262C] hover:border-white/25 bg-[#121215] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-end gap-1 text-xs font-mono text-[#71717A] mb-1">
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                    <div className="text-sm font-semibold text-white">
                      {nextPage.title}
                    </div>
                  </button>
                ) : (
                  <div />
                )}
              </div>
            )}
          </main>
        </div>

        {/* Right Sidebar: On This Page (hidden on 4-card landing page) */}
        {activePage.headings.length > 0 && (
          <aside className="hidden xl:block w-60 shrink-0 pr-8 py-12">
            <div className="sticky top-24">
              <div className="flex items-center gap-2 text-[13px] font-medium text-[#A1A1AA] mb-3.5">
                <List className="w-4 h-4 text-[#71717A]" />
                <span>On this page</span>
              </div>
              <ul className="space-y-1.5 border-l border-[#26262C]">
                {activePage.headings.map((h) => {
                  const isActive = activeHeadingId === h.id;
                  return (
                    <li key={h.id}>
                      <a
                        href={`#${h.id}`}
                        onClick={(e) => {
                          e.preventDefault();
                          document.getElementById(h.id)?.scrollIntoView({ behavior: 'smooth' });
                          setActiveHeadingId(h.id);
                        }}
                        className={`block py-1 text-[13.5px] transition-colors border-l-2 -ml-px ${h.level === 3 ? 'pl-5' : 'pl-3.5'
                          } ${isActive
                            ? 'border-white text-white font-medium'
                            : 'border-transparent text-[#71717A] hover:text-[#D4D4D8]'
                          }`}
                      >
                        {h.title}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          </aside>
        )}
      </div>

      <SearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        sections={sections}
        onNavigate={handleNavClick}
      />
    </div>
  );
};
