import { focusCreateSection } from '../logic/createFormFocus';
import { useContext, type ReactNode, type RefObject } from 'react';

import { CreateValidationContext } from './CreateValidationContext';
import { BadgeControl } from '@/features/shared/ui/status';
import { Button } from '@/features/shared/ui/ui/button';

import type { CreateFormStep } from '../types/create-form.types';
import { CreateProgressIndicator } from './CreateProgressIndicator';
import { CreateSubmitInvalidNotice } from './CreateSubmitInvalidNotice';
import { CreateStepRenderer } from './CreateStepRenderer';

interface OnePageFormLayoutViewProps {
  steps: CreateFormStep[];
  activeSection: number;
  allStepsValid: boolean;
  invalidReason?: ReactNode;
  sectionRefs: RefObject<(HTMLDivElement | null)[]>;
  stepLabels: string[];
  onStepClick: (step: number) => void;
  onSubmit: () => Promise<void>;
  isSubmitting: boolean;
  creatingLabel: string;
  createButtonLabel: string;
}

export function OnePageFormLayoutView({
  steps,
  activeSection,
  allStepsValid,
  invalidReason,
  sectionRefs,
  stepLabels,
  onStepClick,
  onSubmit,
  isSubmitting,
  creatingLabel,
  createButtonLabel,
}: OnePageFormLayoutViewProps) {
  const attempted = useContext(CreateValidationContext);
  const invalidIndex = invalidReason ? steps.findIndex(step => !step.isValid()) : -1;
  const showError = attempted || !steps[invalidIndex]?.fields?.length;
  return (
    <div data-create-layout-root className="flex flex-col gap-5">
      <CreateProgressIndicator
        sticky
        className="min-w-0 rounded-[var(--ui-card-radius)]"
        currentStep={activeSection}
        totalSteps={steps.length}
        stepLabels={stepLabels}
        onStepClick={onStepClick}
        validSteps={steps.map(() => true)}
      />

      <div className="space-y-10">
        {steps.map((step: any, index: number) => (
          <div
            key={index}
            ref={el => {
              sectionRefs.current[index] = el;
            }}
            className="scroll-mt-24"
            data-testid="one-page-create-section"
            data-create-section
          >
            <div className="mb-4 flex items-center gap-2">
              <BadgeControl variant="outline" size="xs">
                {index + 1}
              </BadgeControl>
              <h3 className="text-foreground text-xl leading-tight font-semibold">{step.label}</h3>
            </div>

            <div className="min-w-0">
              {invalidReason && index === invalidIndex ? (
                <CreateSubmitInvalidNotice
                  reason={invalidReason}
                  className={showError ? 'mb-3' : 'sr-only'}
                />
              ) : null}
              <CreateStepRenderer step={step} compactOptional />
            </div>
          </div>
        ))}
      </div>

      {invalidReason && invalidIndex < 0 ? (
        <CreateSubmitInvalidNotice reason={invalidReason} />
      ) : null}
      <div data-create-action-bar className="border-t pt-5">
        <Button
          data-action-id="create.one-page.submit"
          onClick={event => {
            if (!allStepsValid) {
              const index = Math.max(
                0,
                steps.findIndex(step => !step.isValid())
              );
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
          aria-describedby={invalidReason ? 'create-invalid-notice' : undefined}
          data-create-action="submit"
          className="w-full"
          size="lg"
        >
          {isSubmitting ? creatingLabel : createButtonLabel}
        </Button>
      </div>
    </div>
  );
}
