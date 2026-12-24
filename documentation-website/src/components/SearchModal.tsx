import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Search, X } from 'lucide-react';
import type { DocSection } from '../types/docs';

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  sections: DocSection[];
  onNavigate: (slug: string) => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({
  isOpen,
  onClose,
  sections,
  onNavigate,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [isOpen]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const allPages = sections.flatMap((sec) =>
      sec.pages.map((p) => ({
        ...p,
        sectionLabel: `${sec.number} · ${sec.label}`,
      }))
    );

    if (!q) return allPages.slice(0, 8);

    return allPages.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.searchText.toLowerCase().includes(q) ||
        p.headings.some((h) => h.title.toLowerCase().includes(q))
    );
  }, [query, sections]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-[#2B2836] bg-[#141318] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#26262C]">
          <Search className="w-4 h-4 text-[#F3F3F1] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Aegis docs (e.g. OTLP, Tarjan, docker.sock, /api/recovery)..."
            className="w-full bg-transparent text-sm text-white placeholder:text-[#71717A] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[#71717A] hover:text-white hover:bg-[#23202B] cursor-pointer"
            aria-label="Close search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#71717A]">
              No documentation matches &quot;{query}&quot;.
            </div>
          ) : (
            <div className="space-y-1">
              {results.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onNavigate(item.slug);
                    onClose();
                  }}
                  className="w-full text-left flex items-start gap-3 px-3.5 py-2.5 rounded-xl hover:bg-[#17171B] transition-colors cursor-pointer"
                >
                  <FileText className="w-4 h-4 text-[#F3F3F1] mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[#F3F3F1]">
                      {item.sectionLabel}
                    </div>
                    <div className="text-sm font-medium text-white">
                      {item.title}
                    </div>
                    <div className="text-xs text-[#A1A1AA] truncate">
                      {item.description}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-[#26262C] bg-[#111014] flex items-center justify-between text-[11px] text-[#71717A]">
          <span>Select a page to jump directly</span>
          <span className="font-mono">ESC to close</span>
        </div>
      </div>
    </div>
  );
};
