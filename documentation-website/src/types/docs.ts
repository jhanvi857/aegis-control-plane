import type { ReactNode } from 'react';

export interface DocHeading {
  id: string;
  title: string;
  level: 2 | 3;
}

export interface DocPage {
  id: string;
  slug: string;
  title: string;
  description: string;
  sectionId: string;
  badge?: string;
  headings: DocHeading[];
  searchText: string;
  render: (navigate: (slug: string) => void) => ReactNode;
}

export interface DocSection {
  id: string;
  // number: string;
  label: string;
  pages: DocPage[];
}
