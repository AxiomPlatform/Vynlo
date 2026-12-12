import { useEffect, useState } from 'react';
import { BetaFeedbackModal } from '../components/BetaFeedbackModal';
import { CommunitiesSection } from '../components/CommunitiesSection';
import { EventsSection } from '../components/EventsSection';
import { FeaturesSection } from '../components/FeaturesSection';
import { FinalCtaAndFooter } from '../components/FinalCtaAndFooter';
import { HeroSection } from '../components/HeroSection';
import { HowItWorksSection } from '../components/HowItWorksSection';
import { Navbar } from '../components/Navbar';
import { PreviewModal } from '../components/PreviewModal';
import { StudyGroupsSection } from '../components/StudyGroupsSection';
import type { ModalContext } from '../data/mockData';

export function HomePage() {
  const [modalContext, setModalContext] = useState<ModalContext | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] dark:bg-[#090D16] dark:text-slate-100">
      <Navbar />

      <main>
        <HeroSection elapsedSeconds={elapsedSeconds} onOpenModal={setModalContext} />
        <CommunitiesSection onOpenModal={setModalContext} />
        <HowItWorksSection onOpenModal={setModalContext} />
        <StudyGroupsSection elapsedSeconds={elapsedSeconds} onOpenModal={setModalContext} />
        <FeaturesSection />
        <EventsSection onOpenModal={setModalContext} />
      </main>

      <FinalCtaAndFooter
        onOpenModal={setModalContext}
        onOpenFeedback={() => setFeedbackOpen(true)}
      />

      <PreviewModal context={modalContext} onClose={() => setModalContext(null)} />
      <BetaFeedbackModal
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        pagePath="/"
      />
    </div>
  );
}
