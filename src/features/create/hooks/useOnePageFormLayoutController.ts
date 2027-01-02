import { useEffect, useRef, useState } from 'react';

import { useTranslation } from '@/features/shared/hooks/use-translation';

import type { CreateFormStep } from '../types/create-form.types';

interface UseOnePageFormLayoutControllerProps {
  steps: CreateFormStep[];
  onStepChange: (step: number) => void;
}

export function useOnePageFormLayoutController({
  steps,
  onStepChange,
}: UseOnePageFormLayoutControllerProps) {
  const { t } = useTranslation();
  const sectionRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [activeSection, setActiveSection] = useState(0);
  const previous = useRef<number | null>(null);
  const scrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (scrollTimer.current !== null) clearTimeout(scrollTimer.current);
    },
    []
  );
  const isScrollingRef = useRef(false);

  useEffect(() => {
    // A tall section can never reach a 50% intersection ratio. Track its leading edge
    // below the sticky progress bar, including when several short sections are visible.
    let frame = 0;
    const measure = (firstVisible = 0) => {
      if (isScrollingRef.current) return;
      const sections = sectionRefs.current.slice(0, steps.length);
      const bar = sections[0]
        ?.closest('[data-create-layout-root]')
        ?.querySelector('[data-slot="section-progress-topbar"]');
      const edge = bar ? bar.getBoundingClientRect().bottom + 24 : 0;
      let current = firstVisible;
      sections.forEach((section, index) => {
        if (bar && section && section.getBoundingClientRect().top <= edge) current = index;
      });
      setActiveSection(current);
      if (previous.current !== current) {
        previous.current = current;
        onStepChange(current);
      }
    };
    const schedule = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          measure();
        });
    };
    const observer = new IntersectionObserver(entries => {
      const first = entries.find(
        entry =>
          entry.isIntersecting && sectionRefs.current.includes(entry.target as HTMLDivElement)
      );
      if (first) measure(sectionRefs.current.indexOf(first.target as HTMLDivElement));
    });
    sectionRefs.current.forEach(section => {
      if (section) observer.observe(section);
    });
    document.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
    };
  }, [steps.length, onStepChange]);

  const handleStepClick = (step: number) => {
    const el = sectionRefs.current[step];
    if (el) {
      isScrollingRef.current = true;
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      previous.current = step;
      setActiveSection(step);
      onStepChange(step);
      if (scrollTimer.current !== null) clearTimeout(scrollTimer.current);
      scrollTimer.current = setTimeout(() => {
        isScrollingRef.current = false;
      }, 500);
    }
  };

  return {
    activeSection,
    allStepsValid: steps.every(step => step.isValid()),
    invalidReason: steps.find(step => !step.isValid())?.getInvalidReason?.() ?? null,
    sectionRefs,
    stepLabels: steps.map(s => s.label),
    creatingLabel: t('pages.create.creating'),
    createButtonLabel: t('pages.create.summary.createButton'),
    onStepClick: handleStepClick,
  };
}
