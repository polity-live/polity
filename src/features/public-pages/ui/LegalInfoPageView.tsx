import type { ReactNode } from 'react';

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

export interface LegalInfoSectionViewModel {
  key: string;
  title: string;
  paragraphs: string[];
  items: string[];
}

export interface LegalInfoRelatedLink {
  to: '/terms-and-conditions' | '/privacy-policy' | '/imprint' | '/support' | '/auth';
  title: string;
  description: string;
}

interface LegalInfoPageViewProps {
  title: string;
  subtitle: string;
  lastUpdated: string;
  sections: LegalInfoSectionViewModel[];
  relatedTitle: string;
  relatedDescription: string;
  relatedLinks: LegalInfoRelatedLink[];
  relatedActionLabel?: ReactNode;
}

export function LegalInfoPageView({
  title,
  subtitle,
  lastUpdated,
  sections,
  relatedTitle,
  relatedDescription,
  relatedLinks,
  relatedActionLabel,
}: LegalInfoPageViewProps) {
  return (
    <PageShell
      className="public-info-page public-legal-page"
      contentClassName="max-w-[52rem] space-y-9 px-5 py-8 sm:py-12"
    >
      <PageHeader
        eyebrow={lastUpdated}
        title={title}
        description={subtitle}
        className="items-start text-left"
      />

      <PanelGrid className="gap-8 md:grid-cols-1 xl:grid-cols-1">
        {sections.map((section: any) => (
          <Panel surface="canvas" key={section.key} className="h-full">
            <PanelHeader>
              <PanelTitle className="text-2xl tracking-tight">{section.title}</PanelTitle>
            </PanelHeader>
            <PanelContent className="space-y-3 pb-0 sm:pb-0">
              {section.paragraphs.map((paragraph: any) => (
                <p key={paragraph} className="text-foreground/90 text-base leading-7">
                  {paragraph}
                </p>
              ))}
              {section.items.length > 0 ? (
                <ul className="text-foreground/90 space-y-2 text-base leading-7">
                  {section.items.map((item: any) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="text-primary mt-0.5">{'\u2022'}</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </PanelContent>
          </Panel>
        ))}
      </PanelGrid>

      <Section className="border-t pt-8 text-left">
        <div className="flex flex-col items-start gap-3">
          <h2 className="text-2xl font-bold">{relatedTitle}</h2>
          <p className="text-muted-foreground max-w-2xl">{relatedDescription}</p>
          <div className="grid w-full gap-5 md:grid-cols-3">
            {relatedLinks.map((link: any) => (
              <Panel surface="canvas" key={link.to} className="text-left">
                <PanelContent className="flex h-full flex-col items-start gap-4 py-1 sm:py-2">
                  <div className="grow">
                    <p className="font-semibold">{link.title}</p>
                    <p className="text-muted-foreground mt-2 text-sm">{link.description}</p>
                  </div>
                  <Button asChild variant="outline" size="sm">
                    <SmartLink data-action-id="public-pages.legal.related.open" href={link.to}>
                      {relatedActionLabel ?? link.title}
                    </SmartLink>
                  </Button>
                </PanelContent>
              </Panel>
            ))}
          </div>
        </div>
      </Section>
    </PageShell>
  );
}
