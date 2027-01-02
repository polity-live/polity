import { Code2, Palette, WalletCards, type LucideIcon } from 'lucide-react';

import {
  PageHeader,
  PageShell,
  Panel,
  PanelContent,
  PanelGrid,
  PanelHeader,
  PanelTitle,
  Section,
} from '@/features/shared/ui/layout';
import { Button } from '@/features/shared/ui/ui/button';
import { SmartLink } from '@/features/shared/ui/navigation/SmartLink';

export interface SupportAreaViewModel {
  key: string;
  title: string;
  description: string;
  details: string[];
  cta: string;
  href: string;
  external?: boolean;
  icon: 'financial' | 'design' | 'development';
}

const supportIcons: Record<SupportAreaViewModel['icon'], LucideIcon> = {
  financial: WalletCards,
  design: Palette,
  development: Code2,
};

interface SupportPageViewProps {
  title: string;
  subtitle: string;
  howCanHelp: string;
  areas: SupportAreaViewModel[];
  communityTitle: string;
  communityDescription: string;
  getStartedLabel: string;
}

export function SupportPageView({
  title,
  subtitle,
  howCanHelp,
  areas,
  communityTitle,
  communityDescription,
  getStartedLabel,
}: SupportPageViewProps) {
  return (
    <PageShell
      className="public-info-page"
      contentClassName="max-w-6xl space-y-9 px-5 py-8 sm:py-12"
    >
      <PageHeader title={title} description={subtitle} className="items-start text-left" />

      <Section title={howCanHelp} headerClassName="justify-start text-left">
        <PanelGrid className="gap-8 lg:grid-cols-3">
          {areas.map((area: SupportAreaViewModel) => {
            const Icon = supportIcons[area.icon];

            return (
              <Panel surface="canvas" key={area.key} className="flex flex-col">
                <PanelHeader>
                  <div className="bg-muted text-muted-foreground flex size-10 items-center justify-center rounded-md">
                    <Icon className="size-5" />
                  </div>
                  <PanelTitle className="text-xl">{area.title}</PanelTitle>
                  <p className="text-muted-foreground text-sm">{area.description}</p>
                </PanelHeader>
                <PanelContent className="flex grow flex-col gap-5 pb-0 sm:pb-0">
                  <ul className="grow space-y-2">
                    {area.details.map((detail: any) => (
                      <li key={detail} className="flex items-start gap-2 text-sm">
                        <span className="text-primary mt-0.5">{'\u2022'}</span>
                        <span>{detail}</span>
                      </li>
                    ))}
                  </ul>
                  {area.external ? (
                    <Button asChild variant="outline" className="w-full">
                      <a
                        data-action-id="public-pages.support-area.external.open"
                        href={area.href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {area.cta}
                      </a>
                    </Button>
                  ) : (
                    <Button asChild variant="outline" className="w-full">
                      <SmartLink
                        data-action-id="public-pages.support-area.internal.open"
                        href={area.href}
                      >
                        {area.cta}
                      </SmartLink>
                    </Button>
                  )}
                </PanelContent>
              </Panel>
            );
          })}
        </PanelGrid>
      </Section>

      <Section className="border-t pt-8 text-left">
        <div className="flex max-w-2xl flex-col items-start gap-4">
          <h2 className="text-2xl font-bold">{communityTitle}</h2>
          <p className="text-muted-foreground">{communityDescription}</p>
          <Button asChild size="lg">
            <SmartLink data-action-id="public-pages.support.auth.open" href="/auth">
              {getStartedLabel}
            </SmartLink>
          </Button>
        </div>
      </Section>
    </PageShell>
  );
}
