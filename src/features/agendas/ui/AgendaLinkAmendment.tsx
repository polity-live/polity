import { useState } from 'react';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { localizeAppError } from '@/features/shared/errors';
import { TypeaheadSearch } from '@/features/shared/ui/typeahead';
import { toTypeaheadItems } from '@/features/shared/ui/typeahead/toTypeaheadItems';
import { Button } from '@/features/shared/ui/ui/button';
import { toast } from '@/features/shared/ui/ui/sonner';
import { useAgendaActions } from '@/zero/agendas/useAgendaActions';
import { useAllAmendments } from '@/zero/events/useEventState';
import { serverConfirmed } from '@/zero/mutate-with-server-check';

export function AgendaLinkAmendment({ agendaItemId }: { agendaItemId: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const { amendments } = useAllAmendments(open);
  const { linkAgendaAmendment } = useAgendaActions();

  const save = async () => {
    if (!selectedId || saving) return;
    setSaving(true);
    setError(undefined);
    try {
      await serverConfirmed(
        linkAgendaAmendment({ agenda_item_id: agendaItemId, amendment_id: selectedId })
      );
      setOpen(false);
      toast.success(t('features.events.agendaBatch.amendmentLinked'));
    } catch (reason) {
      setError(localizeAppError(reason));
    } finally {
      setSaving(false);
    }
  };

  if (!open)
    return (
      <Button
        type="button"
        variant="outline"
        data-action-id="agendas.link-amendment.open.picker"
        onClick={() => setOpen(true)}
      >
        {t('features.events.agendaBatch.linkAmendment')}
      </Button>
    );

  return (
    <div className="space-y-2">
      <TypeaheadSearch
        label={t('features.events.agendaBatch.chooseAmendment')}
        placeholder={t('pages.create.agendaItem.amendmentPlaceholder')}
        items={toTypeaheadItems(
          amendments,
          'amendment',
          amendment => amendment.title || t('pages.create.agendaItem.amendmentLabel')
        )}
        value={selectedId}
        onChange={item => setSelectedId(item?.id)}
        disabled={saving}
      />
      {error && (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button
          type="button"
          data-action-id="agendas.link-amendment.submit.selection"
          disabled={!selectedId || saving}
          onClick={save}
        >
          {t(
            saving ? 'features.events.editPage.saving' : 'features.events.agendaBatch.linkAmendment'
          )}
        </Button>
        <Button
          type="button"
          variant="outline"
          data-action-id="agendas.link-amendment.cancel.picker"
          data-action-kind="interaction"
          disabled={saving}
          onClick={() => setOpen(false)}
        >
          {t('features.events.cancelLabel')}
        </Button>
      </div>
    </div>
  );
}
