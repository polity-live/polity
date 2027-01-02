'use client';

import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import {
  BarChart3,
  Calendar,
  Calculator,
  CheckCircle2,
  Database,
  FileText,
  MapPinned,
  MessageSquare,
  Network,
  Route,
  Search,
  ShieldCheck,
  Users,
  Vote,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { featureThemeClassName } from '@/features/shared/theme';
import { Button } from '@/features/shared/ui/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/features/shared/ui/ui/card';
import { PublicSiteFooter } from '@/features/shared/ui/PublicSiteFooter';
import { SUPPORT_EMAIL, GITHUB_REPOSITORY_URL } from '@/features/shared/constants';
import {
  useTranslation,
  translate as translateText,
} from '@/features/shared/hooks/use-translation';
import { cn } from '@/features/shared/utils/utils';
import { MotionGroup, MotionItem } from '@/features/shared/motion';
import { SmartLink } from '@/features/shared/ui/navigation/SmartLink';
import { ProductStoryPoint } from './ProductStoryPoint';
import { DeferredLandingPreview } from './DeferredLandingPreview';
import { LandingRevealSection } from './LandingRevealSection';

const featureCards = [
  { key: 'groups', icon: Users },
  { key: 'events', icon: Calendar },
  { key: 'amendments', icon: FileText },
  { key: 'agendas', icon: Vote },
  { key: 'search', icon: Search },
  { key: 'messages', icon: MessageSquare },
] as const;
const solutionKeys = ['humans', 'parties', 'ngos', 'corporations', 'government'] as const;
const imprintSectionKeys = ['overview', 'operator', 'responsibility'] as const;
const decisionIcons = [FileText, Workflow, Vote] as const;
const decisionFallbackSteps = ['Proposal', 'Amendment', 'Vote'] as const;

const loadNetworkPreview = () =>
  import('./LandingNetworkFlowPreview').then(module => ({
    default: module.LandingNetworkFlowPreview,
  }));
const loadAmendmentPreview = () =>
  import('./LandingAmendmentSectionContent').then(module => ({
    default: module.LandingAmendmentSectionContentContainer,
  }));
const loadAgendaPreview = () =>
  import('./LandingAgendaTimelinePreview').then(module => ({
    default: module.LandingAgendaTimelinePreview,
  }));
const loadVotePreview = () =>
  import('./LandingVoteElectionPreview').then(module => ({
    default: module.LandingVoteElectionPreview,
  }));
const loadStreetPreview = () =>
  import('./LandingCityDesignPreview').then(module => ({
    default: module.LandingCityDesignPreview,
  }));
const loadSocialPreview = () =>
  import('./LandingSocialAiPreview').then(module => ({
    default: module.LandingSocialAiPreview,
  }));
const loadActivityPreview = () =>
  import('./LandingActivityStripPreview').then(module => ({
    default: module.LandingActivityStripPreview,
  }));
const loadSearchPreview = () =>
  import('./LandingSearchPreview').then(module => ({
    default: module.LandingSearchPreview,
  }));
const loadOfficialDataPreview = () =>
  import('./LandingOfficialDataPreview').then(module => ({
    default: module.LandingOfficialDataPreview,
  }));

export function PublicLandingPage() {
  const { t, tArray } = useTranslation();

  return (
    <div className="public-landing-page bg-background text-foreground min-h-screen overflow-x-clip">
      <section id="home" className="scroll-mt-[var(--app-shell-mobile-top-offset,0rem)] border-b">
        <div className="mx-auto flex max-w-7xl flex-col justify-center px-5 py-8 sm:px-6 sm:py-12 lg:min-h-[60svh] lg:px-8 lg:py-16">
          <MotionGroup className="grid items-center gap-y-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-x-8 lg:gap-y-6">
            <MotionItem className="inline-flex items-center gap-3">
              <span
                className={featureThemeClassName('publiclandingPublicLandingPageNeutralBackground')}
              >
                <img
                  src="/apple-touch-icon.png"
                  alt={translateText('generated.inline.1100_polity_logo_bd879dd4')}
                  width={36}
                  height={36}
                  className="h-9 w-9 rounded-md"
                />
              </span>
              <div>
                <p className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                  {translateText('generated.inline.1101_polity_f147ffe2')}
                </p>
                <p className="text-base font-semibold tracking-tight">
                  {t('pages.home.publicLanding.hero.productLine')}
                </p>
              </div>
            </MotionItem>

            <MotionItem className="space-y-3">
              <p className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                {t('pages.home.publicLanding.hero.eyebrow')}
              </p>
              <h1 className="max-w-3xl text-[clamp(2rem,8.5vw,3rem)] leading-[1.06] font-bold tracking-[-0.045em] text-balance [overflow-wrap:anywhere] lg:text-[clamp(2.5rem,4.2vw,3.8rem)]">
                {t('pages.home.publicLanding.hero.title')}
              </h1>
            </MotionItem>
            <LandingDecisionFlow steps={tArray('pages.home.publicLanding.hero.decisionFlow')} />
            <MotionItem>
              <p className="text-muted-foreground max-w-2xl text-base leading-7 text-pretty md:text-lg md:leading-8">
                {t('pages.home.publicLanding.hero.subtitle')}
              </p>
            </MotionItem>

            <MotionItem className="flex flex-wrap gap-3 [&_a]:h-auto [&_a]:min-h-12 [&_a]:py-3 [&_a]:text-center [&_a]:whitespace-normal max-sm:[&_a]:flex-1 max-sm:[&_a]:px-3">
              <Button asChild size="lg" className="landing-hero-primary-cta">
                <Link to="/auth">{t('pages.home.publicLanding.hero.primaryCta')}</Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <SmartLink href="/#features">
                  {t('pages.home.publicLanding.hero.secondaryCta')}
                </SmartLink>
              </Button>
            </MotionItem>
          </MotionGroup>
        </div>
      </section>

      <LandingRevealSection
        id="features"
        className="bg-muted/20 scroll-mt-[var(--app-shell-mobile-top-offset,0rem)] border-b"
      >
        <div className="mx-auto max-w-7xl px-5 py-9 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
          <SectionHeading
            eyebrow={t('pages.home.publicLanding.sections.features.eyebrow')}
            title={t('pages.home.publicLanding.sections.features.title')}
            description={t('pages.home.publicLanding.sections.features.description')}
          />
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featureCards.map(({ key, icon: Icon }) => (
              <div key={key}>
                <Card surface="canvas" className="landing-feature-card h-full">
                  <CardHeader className="space-y-3 p-5">
                    <div className="landing-feature-icon bg-brand/10 text-brand flex h-9 w-9 items-center justify-center rounded-md">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <CardTitle className="text-base">
                        {t(`pages.features.features.${key}.title`)}
                      </CardTitle>
                      <CardDescription leading="relaxed" className="mt-2">
                        {t(`pages.features.features.${key}.description`)}
                      </CardDescription>
                    </div>
                  </CardHeader>
                </Card>
              </div>
            ))}
          </div>
        </div>
      </LandingRevealSection>

      <StorySection
        eyebrow={t('pages.home.publicLanding.sections.network.eyebrow')}
        title={t('pages.home.publicLanding.sections.network.title')}
        description={t('pages.home.publicLanding.sections.network.description')}
      >
        <StoryPoints
          points={tArray('pages.home.publicLanding.sections.network.points')}
          icons={[Network, Workflow, Vote]}
        />
        <DeferredLandingPreview
          load={loadNetworkPreview}
          minHeight={620}
          label={t('pages.home.publicLanding.sections.network.title')}
        />
      </StorySection>

      <StorySection
        muted
        eyebrow={t('pages.home.publicLanding.sections.amendments.eyebrow')}
        title={t('pages.home.publicLanding.sections.amendments.title')}
        description={t('pages.home.publicLanding.sections.amendments.description')}
      >
        <DeferredLandingPreview
          load={loadAmendmentPreview}
          minHeight={640}
          label={t('pages.home.publicLanding.sections.amendments.title')}
        />
      </StorySection>

      <StorySection
        eyebrow={t('pages.home.publicLanding.sections.events.eyebrow')}
        title={t('pages.home.publicLanding.sections.events.title')}
        description={t('pages.home.publicLanding.sections.events.description')}
      >
        <div className="grid gap-6 lg:grid-cols-[0.7fr_1.3fr]">
          <StoryPoints
            points={tArray('pages.home.publicLanding.sections.events.points')}
            icons={[Calendar, Vote, Workflow]}
            stacked
          />
          <DeferredLandingPreview
            load={loadAgendaPreview}
            minHeight={560}
            label={t('pages.home.publicLanding.sections.events.title')}
          />
        </div>
      </StorySection>

      <StorySection
        muted
        eyebrow={t('pages.home.publicLanding.sections.votesElections.eyebrow')}
        title={t('pages.home.publicLanding.sections.votesElections.title')}
        description={t('pages.home.publicLanding.sections.votesElections.description')}
      >
        <StoryPoints
          points={tArray('pages.home.publicLanding.sections.votesElections.points')}
          icons={[Vote, Users, CheckCircle2]}
        />
        <DeferredLandingPreview
          load={loadVotePreview}
          minHeight={500}
          label={t('pages.home.publicLanding.sections.votesElections.title')}
        />
      </StorySection>

      <StorySection
        muted
        eyebrow={t('pages.home.publicLanding.sections.cityDesign.eyebrow')}
        title={t('pages.home.publicLanding.sections.cityDesign.title')}
        description={t('pages.home.publicLanding.sections.cityDesign.description')}
      >
        <StoryPoints
          points={tArray('pages.home.publicLanding.sections.cityDesign.points')}
          icons={[MapPinned, Route, Calculator]}
        />
        <DeferredLandingPreview
          load={loadStreetPreview}
          minHeight={760}
          label={t('pages.home.publicLanding.sections.cityDesign.title')}
        />
      </StorySection>

      <StorySection
        eyebrow={t('pages.home.publicLanding.sections.social.eyebrow')}
        title={t('pages.home.publicLanding.sections.social.title')}
        description={t('pages.home.publicLanding.sections.social.description')}
      >
        <DeferredLandingPreview
          load={loadSocialPreview}
          minHeight={620}
          label={t('pages.home.publicLanding.sections.social.title')}
        />
      </StorySection>

      <StorySection
        muted
        eyebrow={t('pages.home.publicLanding.sections.timeline.eyebrow')}
        title={t('pages.home.publicLanding.sections.timeline.title')}
        description={t('pages.home.publicLanding.sections.timeline.description')}
      >
        <DeferredLandingPreview
          load={loadActivityPreview}
          minHeight={500}
          label={t('pages.home.publicLanding.sections.timeline.title')}
        />
      </StorySection>

      <StorySection
        eyebrow={t('pages.home.publicLanding.sections.search.eyebrow')}
        title={t('pages.home.publicLanding.sections.search.title')}
        description={t('pages.home.publicLanding.sections.search.description')}
      >
        <DeferredLandingPreview
          load={loadSearchPreview}
          minHeight={480}
          label={t('pages.home.publicLanding.sections.search.title')}
        />
      </StorySection>

      <StorySection
        muted
        eyebrow={t('pages.home.publicLanding.sections.officialData.eyebrow')}
        title={t('pages.home.publicLanding.sections.officialData.title')}
        description={t('pages.home.publicLanding.sections.officialData.description')}
      >
        <div className="grid gap-6 lg:grid-cols-[0.72fr_1.28fr]">
          <StoryPoints
            points={tArray('pages.home.publicLanding.sections.officialData.points')}
            icons={[Database, ShieldCheck, BarChart3]}
            stacked
          />
          <DeferredLandingPreview
            load={loadOfficialDataPreview}
            minHeight={560}
            label={t('pages.home.publicLanding.sections.officialData.title')}
          />
        </div>
      </StorySection>

      <SolutionsSection t={t} tArray={tArray} />
      <ImprintSection t={t} tArray={tArray} />
      <PublicSiteFooter />
    </div>
  );
}

type LandingTranslator = ReturnType<typeof useTranslation>['t'];
type LandingArrayTranslator = ReturnType<typeof useTranslation>['tArray'];
type StoryIcon = LucideIcon;

function StorySection({
  eyebrow,
  title,
  description,
  children,
  muted,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
  muted?: boolean;
}) {
  return (
    <LandingRevealSection className={cn('border-b', muted && 'bg-muted/20')}>
      <div className="mx-auto max-w-7xl px-5 py-9 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
        <SectionHeading eyebrow={eyebrow} title={title} description={description} />
        <div className="mt-8 space-y-6">{children}</div>
      </div>
    </LandingRevealSection>
  );
}

function StoryPoints({
  points,
  icons,
  stacked = false,
}: {
  points: string[];
  icons: StoryIcon[];
  stacked?: boolean;
}) {
  return (
    <div className={stacked ? 'space-y-4' : 'grid gap-4 md:grid-cols-3'}>
      {points.map((point, index) => (
        <ProductStoryPoint key={point} icon={icons[index] ?? CheckCircle2} text={point} />
      ))}
    </div>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="max-w-3xl space-y-3 [overflow-wrap:anywhere]">
      <p className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
        {eyebrow}
      </p>
      <h2 className="text-[1.75rem] leading-tight font-bold tracking-tight text-balance sm:text-4xl">
        {title}
      </h2>
      <p className="text-muted-foreground text-base leading-7">{description}</p>
    </div>
  );
}

function LandingDecisionFlow({ steps }: { steps: string[] }) {
  const flowSteps =
    steps.length >= decisionIcons.length
      ? steps.slice(0, decisionIcons.length)
      : decisionFallbackSteps;
  return (
    <MotionItem
      aria-hidden="true"
      className="landing-flow w-full max-w-xl justify-self-center lg:col-start-2 lg:row-start-1 lg:row-end-5"
    >
      <div className="relative grid grid-cols-3 lg:-rotate-[22deg]">
        <div className="bg-foreground/20 absolute top-[var(--axis)] right-[16.666%] left-[16.666%] h-px" />
        <span className="landing-decision-flow-marker bg-foreground ring-foreground/10 absolute top-[var(--axis)] size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-4" />
        {flowSteps.map((step, index) => {
          // flowSteps is always normalized to exactly decisionIcons.length entries above.
          const Icon = decisionIcons[index] as StoryIcon;
          return (
            <div
              key={`${step}-${index}`}
              className="relative z-10 flex min-w-0 origin-[50%_var(--axis)] flex-col items-center gap-2 lg:rotate-[22deg] lg:gap-4"
            >
              <span
                className={cn(
                  'landing-step border-border/75 flex items-center justify-center border shadow-sm',
                  index === 0 && 'bg-card rounded-[18%]',
                  index === 1 && 'bg-card rounded-full',
                  index === flowSteps.length - 1 &&
                    'bg-primary text-primary-foreground rounded-[32%]'
                )}
              >
                <Icon className="size-[44%]" strokeWidth={1.7} />
              </span>
              <span className="px-1 text-center text-xs leading-snug font-semibold [overflow-wrap:anywhere] sm:text-sm lg:text-base">
                {step}
              </span>
            </div>
          );
        })}
      </div>
    </MotionItem>
  );
}

function SolutionsSection({ t, tArray }: { t: LandingTranslator; tArray: LandingArrayTranslator }) {
  return (
    <LandingRevealSection
      id="solutions"
      className="scroll-mt-[var(--app-shell-mobile-top-offset,0rem)] border-b"
    >
      <div className="mx-auto max-w-7xl px-5 py-9 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
        <SectionHeading
          eyebrow={t('pages.home.publicLanding.sections.solutions.eyebrow')}
          title={t('pages.home.publicLanding.sections.solutions.title')}
          description={t('pages.solutions.subtitle')}
        />
        <div className="mt-8 grid gap-8 md:grid-cols-2 lg:grid-cols-6">
          {solutionKeys.map(key => (
            <Card
              surface="canvas"
              key={key}
              className="flex h-full flex-col lg:col-span-2 lg:[&:nth-last-child(-n+2)]:col-span-3"
            >
              <CardHeader className="grow p-5">
                <CardTitle className="text-lg">
                  {t(`pages.solutions.solutions.${key}.title`)}
                </CardTitle>
                <p className="text-brand text-sm font-medium">
                  {t(`pages.solutions.solutions.${key}.tagline`)}
                </p>
                <CardDescription leading="relaxed">
                  {t(`pages.solutions.solutions.${key}.description`)}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 p-5 pt-0">
                {tArray(`pages.solutions.solutions.${key}.features`)
                  .slice(0, 3)
                  .map(feature => (
                    <div key={feature} className="text-muted-foreground flex gap-2 text-sm">
                      <CheckCircle2 className="text-success mt-0.5 h-4 w-4 flex-none" />
                      <span>{feature}</span>
                    </div>
                  ))}
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </LandingRevealSection>
  );
}

function ImprintSection({ t, tArray }: { t: LandingTranslator; tArray: LandingArrayTranslator }) {
  return (
    <LandingRevealSection
      id="imprint"
      className="bg-muted/20 scroll-mt-[var(--app-shell-mobile-top-offset,0rem)]"
    >
      <div className="mx-auto max-w-7xl px-5 py-9 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
        <SectionHeading
          eyebrow={t('pages.imprint.lastUpdated')}
          title={t('pages.imprint.title')}
          description={t('pages.imprint.subtitle')}
        />
        <div className="mt-8 grid gap-x-10 gap-y-6 md:grid-cols-2">
          {imprintSectionKeys.map(key => (
            <Card surface="canvas" key={key} className="h-full">
              <CardHeader className="p-5">
                <CardTitle className="text-lg">
                  {t(`pages.imprint.sections.${key}.title`)}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 p-5 pt-0">
                {tArray(`pages.imprint.sections.${key}.paragraphs`).map(paragraph => (
                  <p key={paragraph} className="text-foreground/90 text-base leading-7">
                    {paragraph}
                  </p>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          <ContactLink
            data-action-id="public-landing.contact.email.open"
            href={`mailto:${SUPPORT_EMAIL}`}
            title={t('pages.imprint.contact.email.title')}
            value={SUPPORT_EMAIL}
            description={t('pages.imprint.contact.email.description')}
          />
          <ContactLink
            data-action-id="public-landing.contact.repository.open"
            href={GITHUB_REPOSITORY_URL}
            title={t('pages.imprint.contact.repository.title')}
            value={GITHUB_REPOSITORY_URL}
            description={t('pages.imprint.contact.repository.description')}
            external
          />
          <ContactLink
            data-action-id="public-landing.contact.support.open"
            href="/support"
            title={t('pages.imprint.contact.support.title')}
            value="/support"
            description={t('pages.imprint.contact.support.description')}
          />
        </div>
      </div>
    </LandingRevealSection>
  );
}

export function ContactLink({
  'data-action-id': actionId,
  href,
  title,
  value,
  description,
  external,
}: {
  'data-action-id': string;
  href: string;
  title: string;
  value: string;
  description: string;
  external?: boolean;
}) {
  return (
    <SmartLink
      data-action-id={actionId}
      href={href}
      target={external ? '_blank' : undefined}
      rel={external ? 'noopener noreferrer' : undefined}
      className="min-w-0 rounded-lg px-2 py-4 [overflow-wrap:anywhere] transition-colors hover:bg-[var(--ui-field)]"
    >
      <p className="font-semibold">{title}</p>
      <p className="text-muted-foreground mt-2 text-sm break-words">{value}</p>
      <p className="text-muted-foreground mt-3 text-sm leading-6">{description}</p>
    </SmartLink>
  );
}
