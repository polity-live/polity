import { Check } from 'lucide-react';

import { FormFieldShell, FormControlInput } from '@/features/shared/ui/form';
import { PageHeader, PageShell, Section } from '@/features/shared/ui/layout';
import { Button } from '@/features/shared/ui/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/features/shared/ui/ui/card';
import { ContactDialog } from '@/features/shared/ui/contact';
import { cn } from '@/features/shared/utils/utils';
import { SmartLink } from '@/features/shared/ui/navigation/SmartLink';
import { ConvertedCurrencyAmount } from '@/features/shared/ui/currency';
import { useTranslation } from '@/features/shared/hooks/use-translation';

const fixedTierAmounts: Record<string, number> = {
  free: 0,
  runningCosts: 2,
  development: 10,
};

export interface PricingTierViewModel {
  key: string;
  name: string;
  price: string;
  period: string;
  description: string;
  features: string[];
  cta: string;
  highlighted?: boolean;
  acceptsCustomAmount?: boolean;
}

interface PricingPageViewProps {
  title: string;
  subtitle: string;
  tiers: PricingTierViewModel[];
  customAmount: string;
  onCustomAmountChange: (value: string) => void;
  customAmountLabel: string;
  philosophyTitle: string;
  philosophyIntro: string;
  philosophyBold: string;
  philosophyAfterBold: string;
  enterpriseTitle: string;
  enterpriseDescription: string;
  enterpriseCta: string;
}

export function PricingPageView({
  title,
  subtitle,
  tiers,
  customAmount,
  onCustomAmountChange,
  customAmountLabel,
  philosophyTitle,
  philosophyIntro,
  philosophyBold,
  philosophyAfterBold,
  enterpriseTitle,
  enterpriseDescription,
  enterpriseCta,
}: PricingPageViewProps) {
  const { language } = useTranslation();
  const parsedCustomAmount = Number(customAmount);
  return (
    <PageShell
      className="public-info-page"
      contentClassName="max-w-7xl space-y-9 px-5 py-8 sm:py-12"
    >
      <PageHeader title={title} description={subtitle} className="items-start text-left" />

      <Section>
        <div className="grid gap-5 tabular-nums md:grid-cols-2 xl:grid-cols-4">
          {tiers.map((tier: any) => (
            <Card
              key={tier.key}
              data-price-tier={tier.key}
              data-featured={tier.highlighted || undefined}
              className={cn(
                'flex h-full min-w-0 flex-col',
                tier.highlighted && 'border-primary shadow-md'
              )}
            >
              <CardHeader className="gap-2 space-y-0 p-5">
                <CardTitle className="text-xl">{tier.name}</CardTitle>
                <div className="flex min-h-12 flex-wrap items-baseline gap-x-1.5">
                  {tier.acceptsCustomAmount ? (
                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-1 gap-y-1">
                      <span className="shrink-0 text-sm font-semibold">EUR</span>
                      <FormFieldShell className="w-24 shrink-0">
                        {({ id }) => (
                          <FormControlInput
                            id={id}
                            aria-label={customAmountLabel}
                            type="number"
                            min="0"
                            placeholder="0"
                            value={customAmount}
                            onChange={event => onCustomAmountChange(event.target.value)}
                            className="h-12 w-full px-2 py-0 text-2xl font-bold md:text-2xl"
                          />
                        )}
                      </FormFieldShell>
                      {tier.period ? (
                        <span className="text-muted-foreground shrink-0">{tier.period}</span>
                      ) : null}
                      {Number.isFinite(parsedCustomAmount) && parsedCustomAmount > 0 ? (
                        <ConvertedCurrencyAmount
                          amount={parsedCustomAmount}
                          currency="EUR"
                          className="min-w-0 basis-full pt-1 text-sm [overflow-wrap:anywhere]"
                        />
                      ) : null}
                    </div>
                  ) : (
                    <>
                      <span className="text-4xl font-bold">
                        <ConvertedCurrencyAmount
                          amount={fixedTierAmounts[tier.key] ?? 0}
                          currency="EUR"
                        />
                      </span>
                      {tier.period ? (
                        <span className="text-muted-foreground">{tier.period}</span>
                      ) : null}
                    </>
                  )}
                </div>
                <CardDescription className="leading-6">{tier.description}</CardDescription>
              </CardHeader>
              <CardContent className="grow px-5 pb-6">
                <ul className="space-y-2">
                  {tier.features.map((feature: any) => (
                    <li key={feature} className="flex items-start gap-2 text-sm">
                      <Check className="text-primary mt-0.5 size-4 shrink-0" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
              <CardFooter className="px-5 pb-5">
                <Button
                  asChild
                  className="w-full"
                  variant={tier.highlighted ? 'default' : 'outline'}
                >
                  <SmartLink href="/auth">{tier.cta}</SmartLink>
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
        <p className="text-muted-foreground mt-4 text-center text-xs">
          {language === 'de'
            ? 'Der verbindliche Preis und ein späterer Checkout bleiben in EUR; Umrechnungen sind Näherungswerte mit Kursen von '
            : 'The binding price and checkout remain in EUR; conversions are estimates using rates from '}
          <a href="https://frankfurter.dev/" target="_blank" rel="noreferrer" className="underline">
            Frankfurter
          </a>
          .
        </p>
      </Section>

      <Section className="border-t pt-8 text-left">
        <div className="max-w-3xl space-y-4">
          <h2 className="text-2xl font-bold">{philosophyTitle}</h2>
          <p className="text-muted-foreground">
            {philosophyIntro} <strong>{philosophyBold}</strong>
            {philosophyAfterBold}
          </p>
        </div>
      </Section>

      <Section className="text-left">
        <div className="flex max-w-3xl flex-col items-start gap-4">
          <h2 className="text-2xl font-bold">{enterpriseTitle}</h2>
          <p className="text-muted-foreground">{enterpriseDescription}</p>
          <ContactDialog>
            <Button
              data-action-id="payments.pricing.enterprise-contact.open"
              variant="outline"
              size="lg"
            >
              {enterpriseCta}
            </Button>
          </ContactDialog>
        </div>
      </Section>
    </PageShell>
  );
}
