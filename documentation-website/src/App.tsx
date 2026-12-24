import { useEffect, useState } from 'react';
import { DocsShell } from './components/DocsShell';
import { ALL_PAGES, DOC_SECTIONS } from './data/docsRegistry';
import { LandingPage } from './landing/LandingPage';

type ThemeId = 'slate' | 'ember' | 'teal';

const THEMES: { id: ThemeId; label: string; swatch: string }[] = [
  { id: 'slate', label: 'Slate', swatch: '#7AA2C8' },
  { id: 'ember', label: 'Ember', swatch: '#F08A4B' },
  { id: 'teal', label: 'Teal', swatch: '#4FD1C5' },
];

function getSlugFromHash(): string {
  const hash = window.location.hash.replace(/^#\/?/, '');
  return hash;
}

export function App() {
  const [slug, setSlug] = useState<string>(() => getSlugFromHash());
  const [theme, setTheme] = useState<ThemeId>(() => {
    const saved = window.localStorage.getItem('aegis-temp-theme');
    return saved === 'ember' || saved === 'teal' ? saved : 'slate';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    window.localStorage.setItem('aegis-temp-theme', theme);
  }, [theme]);

  useEffect(() => {
    const onHashChange = () => setSlug(getSlugFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = (nextSlug: string) => {
    window.location.hash = nextSlug ? `#/${nextSlug}` : '#/';
    setSlug(nextSlug);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const activeIndex = ALL_PAGES.findIndex((p) => p.slug === slug);
  const resolvedIndex = activeIndex >= 0 ? activeIndex : 0;
  const activePage = ALL_PAGES[resolvedIndex];
  const activeSection =
    DOC_SECTIONS.find((s) => s.id === activePage.sectionId) ?? DOC_SECTIONS[0];

  const prevPage = resolvedIndex > 0 ? ALL_PAGES[resolvedIndex - 1] : null;
  const nextPage =
    resolvedIndex < ALL_PAGES.length - 1 ? ALL_PAGES[resolvedIndex + 1] : null;

  return (
    <>
      {slug === '' ? (
        <LandingPage onOpenDocs={(target) => navigate(target || 'docs')} />
      ) : (
        <DocsShell
          sections={DOC_SECTIONS}
          activePage={activePage}
          activeSection={activeSection}
          prevPage={prevPage}
          nextPage={nextPage}
          onNavigate={navigate}
        />
      )}

      {/* Temporary Theme Switcher */}
      <div
        role="group"
        aria-label="Temporary theme switcher"
        className="fixed bottom-4 right-4 z-50 flex items-center gap-1 rounded-xl border p-1"
        style={{
          backgroundColor: 'var(--aegis-card)',
          borderColor: 'var(--aegis-border)',
          color: 'var(--aegis-text)',
        }}
      >
        <span
          className="px-2 text-[11px] font-mono uppercase tracking-wider"
          style={{ color: 'var(--aegis-muted)' }}
        >
          Theme
        </span>
        {THEMES.map((t) => {
          const active = theme === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTheme(t.id)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors"
              style={{
                backgroundColor: active ? 'var(--aegis-accent)' : 'transparent',
                color: active ? 'var(--aegis-accent-fg)' : 'var(--aegis-text)',
              }}
            >
              <span
                className="w-2 h-2 rounded-full"
                style={{
                  backgroundColor: active ? 'var(--aegis-accent-fg)' : t.swatch,
                }}
              />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

export default App;
