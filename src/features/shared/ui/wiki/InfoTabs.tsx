'use client';

import React from 'react';
import { Tabs, TabsTrigger } from '@/features/shared/ui/ui/tabs.tsx';
import { ScrollableTabsList } from '@/features/shared/ui/navigation/ScrollableTabs';
import { Card, CardContent } from '@/features/shared/ui/ui/card.tsx';
import { Badge } from '@/features/shared/ui/ui/badge.tsx';
import { Button } from '@/features/shared/ui/ui/button';
import {
  Activity,
  Calendar,
  ExternalLink,
  Globe,
  Ghost,
  Mail,
  MapPin,
  MessageSquare,
  Music2,
  Radio,
  Video,
} from 'lucide-react';
import { useTranslation } from '@/features/shared/hooks/use-translation.ts';
import { hasGeoCoordinates } from '@/features/shared/logic/geoCoordinates';
import { formatLocation } from '@/features/shared/logic/locationHelpers';
import { buildContactLinkHref } from '@/features/shared/logic/contactLinkHelpers';
import { RichTextPreview } from '@/features/shared/ui/rich-text';
import { GeoAddressMap } from '@/features/shared/ui/form/GeoAddressMap';
import { geoLocationShapeFromFields } from '@/features/shared/logic/geoLocationShape';
import {
  FacebookIcon as Facebook,
  InstagramIcon as Instagram,
  LinkedinIcon as Linkedin,
  TwitterIcon as Twitter,
  YoutubeIcon as Youtube,
} from '@/features/shared/ui/icons';

interface ContactInfo {
  email?: string;
  website?: string;
  youtube?: string;
  linkedin?: string;
  whatsapp?: string;
  instagram?: string;
  twitter?: string;
  facebook?: string;
  snapchat?: string;
  tiktok?: string;
  location?: string;
  region?: string;
  country?: string;
  post_code?: string;
  city?: string;
  street?: string;
  house_number?: string;
  latitude?: number | null;
  longitude?: number | null;
  location_kind?: string | null;
  location_place_id?: string | null;
  location_boundary_source?: string | null;
  location_geometry?: unknown | null;
  location_bounds?: unknown | null;
}

interface EventDetails {
  startDate?: string | number;
  endDate?: string | number;
  location?: string;
  tags?: string[];
  meetingHref?: string | null;
  livestreamHref?: string | null;
}

interface InfoTabsProps {
  about?: unknown;
  contact?: ContactInfo;
  eventDetails?: EventDetails;
  className?: string;
  activity?: React.ReactNode;
}

interface ContactCardItem {
  key: string;
  label: string;
  value?: string;
  href?: string | null;
  icon: React.ReactNode;
  accentClass: string;
}

/** These panels have no exit animation, so hiding them needs no style inspection. */
function InfoTabPanel({
  value,
  selected,
  prefix,
  animate,
  children,
}: React.PropsWithChildren<{
  value: string;
  selected: string;
  prefix: string;
  animate: boolean;
}>) {
  const active = value === selected;
  return (
    <div
      role="tabpanel"
      id={`${prefix}-panel-${value}`}
      aria-labelledby={`${prefix}-tab-${value}`}
      tabIndex={0}
      hidden={!active}
      data-state={active ? 'active' : 'inactive'}
      data-orientation="horizontal"
      className="ring-offset-background focus-visible:ring-ring data-[state=active]:animate-civic-fade-up mt-4 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
      style={{ animationDuration: animate ? undefined : '0s' }}
    >
      {active ? children : null}
    </div>
  );
}

const InfoTabsContent: React.FC<InfoTabsProps> = ({
  about,
  contact,
  eventDetails,
  className,
  activity,
}) => {
  const { t, language } = useTranslation();
  const onlineActions = [
    {
      href: eventDetails?.meetingHref ?? '',
      label: 'components.infoTabs.joinMeeting',
      Icon: Video,
    },
    {
      href: eventDetails?.livestreamHref ?? '',
      label: 'components.infoTabs.watchLivestream',
      Icon: Radio,
    },
  ].filter(action => action.href);
  const primaryContactItems: ContactCardItem[] = [
    {
      key: 'email',
      label: t('components.infoTabs.labels.email'),
      value: contact?.email,
      href: contact?.email ? `mailto:${contact.email}` : null,
      icon: <Mail className="h-4 w-4" />,
      accentClass: 'bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300',
    },
    {
      key: 'website',
      label: t('components.infoTabs.labels.website'),
      value: contact?.website,
      href: buildContactLinkHref('website', contact?.website),
      icon: <Globe className="h-4 w-4" />,
      accentClass: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300',
    },
  ].filter(item => item.value);
  const locationItems: ContactCardItem[] = [
    {
      key: 'country',
      label: t('components.infoTabs.labels.country'),
      value: contact?.country,
      icon: <MapPin className="h-4 w-4" />,
      accentClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
    },
    {
      key: 'region',
      label: t('components.infoTabs.labels.region'),
      value: contact?.region,
      icon: <MapPin className="h-4 w-4" />,
      accentClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
    },
    {
      key: 'post_code',
      label: t('components.infoTabs.labels.postCode'),
      value: contact?.post_code,
      icon: <MapPin className="h-4 w-4" />,
      accentClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
    },
    {
      key: 'city',
      label: t('components.infoTabs.labels.city'),
      value: contact?.city,
      icon: <MapPin className="h-4 w-4" />,
      accentClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
    },
    {
      key: 'street',
      label: t('components.infoTabs.labels.street'),
      value: [contact?.street, contact?.house_number].filter(Boolean).join(' ') || undefined,
      icon: <MapPin className="h-4 w-4" />,
      accentClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
    },
  ].filter(item => item.value);

  const contactCoordinates = {
    latitude: contact?.latitude ?? undefined,
    longitude: contact?.longitude ?? undefined,
  };
  const locationCoordinates = hasGeoCoordinates(contactCoordinates) ? contactCoordinates : null;
  const locationShape = geoLocationShapeFromFields(contact);

  const hasLocationTab = Boolean(
    eventDetails || locationItems.length > 0 || locationCoordinates || locationShape
  );
  const defaultTab = about ? 'about' : hasLocationTab ? 'location' : 'contact';
  const [selectedTab, setSelectedTab] = React.useState(defaultTab);
  const [hasSwitchedTab, setHasSwitchedTab] = React.useState(false);
  const tabPrefix = React.useId();
  const triggerIdentity = (value: string) => ({
    id: `${tabPrefix}-tab-${value}`,
    'aria-controls': `${tabPrefix}-panel-${value}`,
  });
  const panelState = { selected: selectedTab, prefix: tabPrefix, animate: hasSwitchedTab };

  if (locationItems.length === 0) {
    const fallbackLocation = contact?.location || formatLocation(contact);

    if (fallbackLocation) {
      locationItems.push({
        key: 'location',
        label: t('components.infoTabs.labels.location'),
        value: fallbackLocation,
        icon: <MapPin className="h-4 w-4" />,
        accentClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
      });
    }
  }

  const socialItems: ContactCardItem[] = [
    {
      key: 'whatsapp',
      label: t('components.infoTabs.labels.whatsapp'),
      value: contact?.whatsapp,
      href: buildContactLinkHref('whatsapp', contact?.whatsapp),
      icon: <MessageSquare className="h-4 w-4" />,
      accentClass: 'bg-green-50 text-green-600 dark:bg-green-950/50 dark:text-green-300',
    },
    {
      key: 'instagram',
      label: t('components.infoTabs.labels.instagram'),
      value: contact?.instagram,
      href: buildContactLinkHref('instagram', contact?.instagram),
      icon: <Instagram className="h-4 w-4" />,
      accentClass: 'bg-pink-50 text-pink-600 dark:bg-pink-950/50 dark:text-pink-300',
    },
    {
      key: 'twitter',
      label: t('components.infoTabs.labels.twitter'),
      value: contact?.twitter,
      href: buildContactLinkHref('twitter', contact?.twitter),
      icon: <Twitter className="h-4 w-4" />,
      accentClass: 'bg-slate-100 text-slate-700 dark:bg-slate-900/70 dark:text-slate-200',
    },
    {
      key: 'facebook',
      label: t('components.infoTabs.labels.facebook'),
      value: contact?.facebook,
      href: buildContactLinkHref('facebook', contact?.facebook),
      icon: <Facebook className="h-4 w-4" />,
      accentClass: 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
    },
    {
      key: 'snapchat',
      label: t('components.infoTabs.labels.snapchat'),
      value: contact?.snapchat,
      href: buildContactLinkHref('snapchat', contact?.snapchat),
      icon: <Ghost className="h-4 w-4" />,
      accentClass: 'bg-yellow-50 text-yellow-700 dark:bg-yellow-950/50 dark:text-yellow-300',
    },
    {
      key: 'tiktok',
      label: t('components.infoTabs.labels.tiktok'),
      value: contact?.tiktok,
      href: buildContactLinkHref('tiktok', contact?.tiktok),
      icon: <Music2 className="h-4 w-4" />,
      accentClass: 'bg-zinc-100 text-zinc-900 dark:bg-zinc-900/70 dark:text-zinc-100',
    },
    {
      key: 'youtube',
      label: t('components.infoTabs.labels.youtube'),
      value: contact?.youtube,
      href: buildContactLinkHref('youtube', contact?.youtube),
      icon: <Youtube className="h-4 w-4" />,
      accentClass: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300',
    },
    {
      key: 'linkedin',
      label: t('components.infoTabs.labels.linkedin'),
      value: contact?.linkedin,
      href: buildContactLinkHref('linkedin', contact?.linkedin),
      icon: <Linkedin className="h-4 w-4" />,
      accentClass: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
    },
  ].filter(item => item.value);

  const renderContactCard = (item: ContactCardItem) => {
    const cardContent = (
      <>
        <div className={`shrink-0 rounded-lg p-2 ${item.accentClass}`}>{item.icon}</div>
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.16em] uppercase">
            {item.label}
          </p>
          <p className="mt-1 text-sm font-medium [overflow-wrap:anywhere]">{item.value}</p>
        </div>
      </>
    );

    if (item.href) {
      return (
        <a
          key={item.key}
          href={item.href}
          target="_blank"
          rel="noopener noreferrer"
          className="bg-background/70 hover:bg-muted/30 flex w-full min-w-0 items-start gap-3 rounded-xl border p-4 transition-colors"
        >
          {cardContent}
        </a>
      );
    }

    return (
      <div
        key={item.key}
        className="bg-background/70 flex w-full min-w-0 items-start gap-3 rounded-xl border p-4"
      >
        {cardContent}
      </div>
    );
  };

  // Helper functions for event details
  const formatDate = (date: string | number) => {
    return new Date(date).toLocaleDateString(language === 'de' ? 'de-DE' : 'en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const formatTime = (date: string | number) => {
    return new Date(date).toLocaleTimeString(language === 'de' ? 'de-DE' : 'en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  return (
    <Tabs
      value={selectedTab}
      onValueChange={value => {
        setSelectedTab(value);
        setHasSwitchedTab(true);
      }}
      className={className}
    >
      <ScrollableTabsList>
        <TabsTrigger value="about" {...triggerIdentity('about')}>
          {t('components.infoTabs.about')}
        </TabsTrigger>
        {hasLocationTab && (
          <TabsTrigger value="location" {...triggerIdentity('location')}>
            {eventDetails
              ? t('components.infoTabs.locationAndDate')
              : t('components.infoTabs.labels.location')}
          </TabsTrigger>
        )}
        <TabsTrigger value="contact" {...triggerIdentity('contact')}>
          {t('components.infoTabs.contact')}
        </TabsTrigger>
        {activity ? (
          <TabsTrigger value="activity" {...triggerIdentity('activity')}>
            <Activity className="mr-2 h-4 w-4" />
            {t('components.activityLog.title')}
          </TabsTrigger>
        ) : null}
      </ScrollableTabsList>

      <InfoTabPanel value="about" {...panelState}>
        <Card>
          <CardContent className="pt-6">
            <RichTextPreview content={about} emptyText={t('components.infoTabs.noInformation')} />
          </CardContent>
        </Card>
      </InfoTabPanel>

      {hasLocationTab && (
        <InfoTabPanel value="location" {...panelState}>
          <Card>
            <CardContent className="space-y-4 pt-6">
              {locationCoordinates ? (
                <GeoAddressMap
                  coordinates={locationCoordinates}
                  shape={locationShape}
                  onCoordinatesChange={() => undefined}
                  loadingLabel={t('common.locationPicker.loading')}
                  unavailableLabel={t('common.locationPicker.unavailable')}
                  busyLabel=""
                  emptyMessage={t('components.infoTabs.noLocation')}
                  moveHint={t('components.infoTabs.mapDescription')}
                  interactive={false}
                />
              ) : null}

              {(eventDetails?.startDate || locationItems.length > 0) && (
                <div className="grid gap-4 md:grid-cols-2">
                  {eventDetails?.startDate && (
                    <div className="flex items-start gap-3">
                      <Calendar className="text-muted-foreground mt-1 h-5 w-5" />
                      <div>
                        <p className="font-medium">{t('components.infoTabs.dateTime')}</p>
                        <p className="mt-1 text-sm font-medium">
                          {formatDate(eventDetails.startDate)}
                        </p>
                        <p className="text-muted-foreground text-sm">
                          {formatTime(eventDetails.startDate)}
                          {eventDetails.endDate && ` - ${formatTime(eventDetails.endDate)}`}
                        </p>
                      </div>
                    </div>
                  )}

                  {locationItems.length > 0 && (
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <p className="text-sm font-medium">
                          {t('components.infoTabs.labels.location')}
                        </p>
                      </div>
                      <div className="grid gap-3 md:grid-cols-2">
                        {locationItems.map(item => renderContactCard(item))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {onlineActions.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-medium">{t('components.infoTabs.joinOnline')}</h3>
                  <div className="grid gap-2 md:flex md:flex-wrap">
                    {onlineActions.map(({ href, label, Icon }) => (
                      <Button
                        key={label}
                        asChild
                        variant="outline"
                        className="justify-start"
                        data-action-id="shared.info-tabs.online.open-link"
                      >
                        <a
                          data-action-id="shared.info-tabs.online.open-link"
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Icon aria-hidden="true" />
                          {t(label)}
                          <ExternalLink
                            aria-hidden="true"
                            className="text-muted-foreground ml-auto"
                          />
                        </a>
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              {!eventDetails?.startDate &&
                locationItems.length === 0 &&
                !locationCoordinates &&
                onlineActions.length === 0 && (
                  <p className="text-muted-foreground">{t('components.infoTabs.noLocation')}</p>
                )}

              {eventDetails?.tags &&
                Array.isArray(eventDetails.tags) &&
                eventDetails.tags.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {eventDetails.tags.map((tag: string, index: number) => (
                      <Badge key={index} variant="outline">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                )}
            </CardContent>
          </Card>
        </InfoTabPanel>
      )}

      <InfoTabPanel value="contact" {...panelState}>
        <Card>
          <CardContent className="space-y-6 pt-6">
            {primaryContactItems.length > 0 && (
              <div className="grid gap-3 md:grid-cols-2">
                {primaryContactItems.map(item => renderContactCard(item))}
              </div>
            )}

            {socialItems.length > 0 && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <p className="text-sm font-medium">{t('components.infoTabs.socialTitle')}</p>
                  <p className="text-muted-foreground text-sm">
                    {t('components.infoTabs.socialDescription')}
                  </p>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {socialItems.map(item => renderContactCard(item))}
                </div>
              </div>
            )}

            {primaryContactItems.length === 0 && socialItems.length === 0 && (
              <p className="text-muted-foreground">{t('components.infoTabs.noContact')}</p>
            )}
          </CardContent>
        </Card>
      </InfoTabPanel>
      {activity ? (
        <InfoTabPanel value="activity" {...panelState}>
          <Card>
            <CardContent className="pt-6">{activity}</CardContent>
          </Card>
        </InfoTabPanel>
      ) : null}
    </Tabs>
  );
};

export const InfoTabs: React.FC<InfoTabsProps> = props => {
  if (!props.about && !props.contact && !props.eventDetails && !props.activity) return null;
  return <InfoTabsContent {...props} />;
};
