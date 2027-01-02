import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/features/shared/ui/ui/button';

import type { CreateFormStep } from '../types/create-form.types';
import { CreateProgressIndicator } from './CreateProgressIndicator';
import { useContext, useLayoutEffect, useRef } from 'react';
import { CreateValidationContext } from './CreateValidationContext';
import { CreateSubmitInvalidNotice } from './CreateSubmitInvalidNotice';
import { CreateStepRenderer } from './CreateStepRenderer';
import { focusCreateSection } from '../logic/createFormFocus';

interface CarouselFormLayoutViewProps {
  steps: CreateFormStep[];
  currentStep: number;
  onSubmit: () => Promise<void>;
  isSubmitting: boolean;
  canScrollNext: boolean;
  canScrollPrev: boolean;
  currentStepValid: boolean;
  currentStepInvalidReason?: ReactNode;
  emblaRef: (node: HTMLDivElement | null) => void;
  isLastStep: boolean;
  labels: {
    creating: string;
    createButton: string;
    next: string;
    previous: string;
  };
  stepLabels: string[];
  validSteps: boolean[];
  onScrollNext: () => void;
  onScrollPrev: () => void;
  onStepClick: (step: number) => void;
}

export function CarouselFormLayoutView({
  steps,
  currentStep,
  onSubmit,
  isSubmitting,
  canScrollNext,
  canScrollPrev,
  currentStepValid,
  currentStepInvalidReason,
  emblaRef,
  isLastStep,
  labels,
  stepLabels,
  validSteps,
  onScrollNext,
  onScrollPrev,
  onStepClick,
}: CarouselFormLayoutViewProps) {
  const attempted = useContext(CreateValidationContext);
  const progressRef = useRef<HTMLDivElement>(null);
  const previousStep = useRef(currentStep);
  useLayoutEffect(() => {
    if (previousStep.current === currentStep) return;
    previousStep.current = currentStep;
    // In short windows the page scrolls instead of the individual slides.
    const progress = progressRef.current;
    if (progress && progress.getBoundingClientRect().top < 0) {
      progress.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
    }
  }, [currentStep]);
  return (
    <div data-create-layout-root className="flex min-h-0 flex-1 flex-col gap-4">
      <div ref={progressRef} className="shrink-0">
        <CreateProgressIndicator
          className="min-w-0 rounded-[var(--ui-card-radius)]"
          currentStep={currentStep}
          totalSteps={steps.length}
          stepLabels={stepLabels}
          onStepClick={onStepClick}
          validSteps={validSteps}
        />
      </div>

      <div ref={emblaRef} data-slot="create-slides" className="min-h-0 flex-1 overflow-hidden py-4">
        <div className="flex h-full">
          {steps.map((step: any, index: number) => (
            <div
              key={index}
              inert={index !== currentStep}
              aria-hidden={index !== currentStep || undefined}
              data-create-section
              className="min-h-0 min-w-0 flex-[0_0_100%] px-1"
            >
              <div className="h-full overflow-y-auto pr-1">
                {index === currentStep && currentStepInvalidReason ? (
                  <CreateSubmitInvalidNotice
                    reason={currentStepInvalidReason}
                    className={attempted || !step.fields?.length ? 'mb-3' : 'sr-only'}
                  />
                ) : null}
                <CreateStepRenderer step={step} />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div
        data-create-action-bar
        className="bg-background/95 flex shrink-0 items-center justify-between border-t pt-4"
      >
        <Button
          data-action-id="create.carousel.previous"
          type="button"
          variant="outline"
          size="sm"
          onClick={onScrollPrev}
          disabled={!canScrollPrev}
          data-create-action="previous-step"
        >
          <ArrowLeft className="mr-1 h-4 w-4" />
          {labels.previous}
        </Button>

        <div className="flex flex-col items-end gap-2">
          {isLastStep ? (
            <Button
              data-action-id="create.carousel.submit"
              type="button"
              size="sm"
              onClick={event => {
                const invalidIndex = steps.findIndex(step => !step.isValid());
                if (!currentStepValid || invalidIndex >= 0) {
                  const index = invalidIndex >= 0 ? invalidIndex : currentStep;
                  onStepClick(index);
                  focusCreateSection(
                    event.currentTarget.closest('[data-create-flow]') ??
                      event.currentTarget.closest('[data-create-layout-root]'),
                    index
                  );
                  return;
                }
                void onSubmit();
              }}
              disabled={isSubmitting}
              data-create-action="submit"
            >
              {isSubmitting ? labels.creating : labels.createButton}
            </Button>
          ) : (
            <Button
              data-action-id="create.carousel.next"
              type="button"
              size="sm"
              onClick={event => {
                if (!currentStepValid) {
                  focusCreateSection(
                    event.currentTarget.closest<HTMLElement>('[data-create-flow]'),
                    currentStep
                  );
                  return;
                }
                onScrollNext();
              }}
              disabled={isSubmitting || (!canScrollNext && currentStepValid)}
              data-create-action="next-step"
            >
              {labels.next}
              <ArrowRight className="ml-1 h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
