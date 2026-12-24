import React from 'react';
import { LandingNavbar } from './components/LandingNavbar';
import { HeroSection } from './components/HeroSection';
import { ProblemSection } from './components/ProblemSection';
import { ProductSection } from './components/ProductSection';
import { TaglineRevealSection } from './components/TaglineRevealSection';
import { HowItWorksSection } from './components/HowItWorksSection';
import { QuickstartSection } from './components/QuickstartSection';
import { SafetyFaqSection } from './components/SafetyFaqSection';
import { LandingFooter } from './components/LandingFooter';

interface LandingPageProps {
  onOpenDocs: (slug?: string) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onOpenDocs }) => {
  return (
    <div className="landing-root min-h-screen bg-[#000000] text-white flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:text-[#000000] button-sm"
      >
        Skip to content
      </a>
      <LandingNavbar onOpenDocs={onOpenDocs} />
      <main id="main-content" className="flex-1">
        <HeroSection onOpenDocs={onOpenDocs} />
        <ProblemSection />
        <ProductSection />
        <TaglineRevealSection />
        <HowItWorksSection />
        <QuickstartSection />
        <SafetyFaqSection />
      </main>
      <LandingFooter onOpenDocs={onOpenDocs} />
    </div>
  );
};
