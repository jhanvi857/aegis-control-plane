import type { DocPage, DocSection } from '../types/docs';
import { gettingStartedPages } from './pages/gettingStarted';
import { configurationPages } from './pages/configuration';
import { howItWorksPages } from './pages/howItWorks';
import { usingAegisPages } from './pages/usingAegis';
import { referencePages } from './pages/reference';

export const DOC_SECTIONS: DocSection[] = [
  {
    id: 'getting-started',
    // number: '01',
    label: 'GETTING STARTED',
    pages: gettingStartedPages,
  },
  {
    id: 'configuration',
    // number: '02',
    label: 'CONFIGURATION',
    pages: configurationPages,
  },
  {
    id: 'how-it-works',
    // number: '03',
    label: 'HOW AEGIS WORKS',
    pages: howItWorksPages,
  },
  {
    id: 'using-aegis',
    // number: '04',
    label: 'USING AEGIS',
    pages: usingAegisPages,
  },
  {
    id: 'reference',
    // number: '05',
    label: 'REFERENCE',
    pages: referencePages,
  },
];

export const ALL_PAGES: DocPage[] = DOC_SECTIONS.flatMap((s) => s.pages);
