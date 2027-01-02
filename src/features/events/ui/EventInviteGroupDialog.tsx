import { useId, useState } from 'react';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { EntityDialog } from '@/features/shared/ui/dialog';
import { Button } from '@/features/shared/ui/ui/button';
import { useEventActions } from '@/zero/events/useEventActions';
import { EventInviteGroupPicker, type EventInviteGroup } from './EventInviteGroupPicker';

export function EventInviteGroupDialog({ eventId }: { eventId: string }) {
  const { t } = useTranslation();
  const { inviteGroupMembers } = useEventActions();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<EventInviteGroup[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const title = t('features.events.participants.groupInvitation.title');

  function changeOpen(next: boolean) {
    if (submitting) return;
    setOpen(next);
    if (!next) setGroups([]);
  }

  async function submit() {
    if (groups.length === 0 || submitting) return;

    setSubmitting(true);
    try {
      if (
        await inviteGroupMembers({ event_id: eventId, group_ids: groups.map(group => group.id) })
      ) {
        setOpen(false);
        setGroups([]);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <EntityDialog
      size="xl"
      open={open}
      onOpenChange={changeOpen}
      title={title}
      description={t('features.events.participants.groupInvitation.description')}
      trigger={
        <Button variant="outline" data-action-id="events.group-invitation.dialog.open">
          {title}
        </Button>
      }
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            data-action-id="events.group-invitation.dialog.cancel"
            data-action-kind="interaction"
            onClick={() => changeOpen(false)}
          >
            {t('common.actions.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={groups.length === 0 || submitting}
            aria-busy={submitting}
            data-action-id="events.group-invitation.members.send"
          >
            {t('features.events.participants.groupInvitation.submit')}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={event => {
          event.preventDefault();
          void submit();
        }}
        data-action-id="events.group-invitation.members.send"
      >
        <EventInviteGroupPicker
          values={groups}
          onValuesChange={setGroups}
          disabled={submitting}
          data-action-id="events.group-invitation.group.select"
          data-action-kind="selection"
        />
      </form>
    </EntityDialog>
  );
}
