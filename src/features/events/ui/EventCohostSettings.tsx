import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { Button } from '@/features/shared/ui/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/features/shared/ui/ui/card';
import { TypeaheadSelectedCard } from '@/features/shared/ui/typeahead';
import { useEventCohostActions } from '@/zero/events/useEventCohostActions';
import { useEventCohostsForManagement } from '@/zero/events/useEventCohostState';
import { usePermissions } from '@/zero/rbac';
import { EventCohostGroupPicker } from './EventCohostGroupPicker';

export function EventCohostSettings({
  eventId,
  primaryGroupId,
  cancelled,
}: {
  eventId: string;
  primaryGroupId: string;
  cancelled: boolean;
}) {
  const { t } = useTranslation();
  const { cohosts, isLoading } = useEventCohostsForManagement(eventId);
  const { invite, remove } = useEventCohostActions();
  const { canCreate } = usePermissions({ groupId: primaryGroupId });
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const excludedGroupIds = useMemo(() => cohosts?.map(cohost => cohost.group_id) ?? [], [cohosts]);

  useEffect(() => {
    setSelectedGroupIds(current => {
      const availableIds = current.filter(
        id => id !== primaryGroupId && !excludedGroupIds.includes(id)
      );
      return availableIds.length === current.length ? current : availableIds;
    });
  }, [excludedGroupIds, primaryGroupId]);

  async function sendInvitation() {
    if (!selectedGroupIds.length) return;
    setSaving(true);
    try {
      if (await invite(eventId, selectedGroupIds)) setSelectedGroupIds([]);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('features.events.cohosts.title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading && <p role="status">{t('features.events.cohosts.loading')}</p>}
        {!cancelled && canCreate('events') && (
          <div
            className="space-y-2"
            onKeyDown={event => {
              if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
                event.preventDefault();
              }
            }}
          >
            <EventCohostGroupPicker
              data-action-id="events.cohosts.choose.groups"
              primaryGroupId={primaryGroupId}
              excludedGroupIds={excludedGroupIds}
              values={selectedGroupIds}
              onValuesChange={setSelectedGroupIds}
              disabled={isLoading || saving}
            />
            <Button
              type="button"
              data-action-id="events.cohosts.send.invitation"
              disabled={!selectedGroupIds.length || isLoading || saving}
              onClick={sendInvitation}
            >
              {t('features.events.cohosts.invite')}
            </Button>
          </div>
        )}
        {cohosts && cohosts.length > 0 && (
          <ul className="space-y-2">
            {cohosts.map(cohost => (
              <li key={cohost.id}>
                <TypeaheadSelectedCard
                  variant="stacked"
                  item={{
                    id: cohost.group_id,
                    entityType: 'group',
                    label: cohost.group?.name ?? t('features.events.cohosts.unavailableGroup'),
                    avatar: cohost.group?.image_url,
                    secondaryLabel: t(
                      cohost.status === 'accepted'
                        ? 'features.events.cohosts.accepted'
                        : 'features.events.cohosts.pending'
                    ),
                  }}
                  action={
                    <Button
                      type="button"
                      data-action-id="events.cohosts.remove.group"
                      size="sm"
                      variant="outline"
                      disabled={saving}
                      onClick={async () => {
                        setSaving(true);
                        try {
                          await remove(cohost.id, cohost.status);
                        } finally {
                          setSaving(false);
                        }
                      }}
                    >
                      {t(
                        cohost.status === 'pending'
                          ? 'features.events.cohosts.withdraw'
                          : 'features.events.cohosts.remove'
                      )}
                    </Button>
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
