import { KEYS } from 'platejs';
import { BoldIcon, ItalicIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { BasicBlocksKit } from '@/features/shared/ui/kit-platejs/basic-blocks-kit';
import { BasicMarksKit } from '@/features/shared/ui/kit-platejs/basic-marks-kit';
import { LinkKit } from '@/features/shared/ui/kit-platejs/link-kit';
import { ListKit } from '@/features/shared/ui/kit-platejs/list-kit';
import { LinkToolbarButton } from '@/features/shared/ui/ui-platejs/link-toolbar-button';
import {
  BulletedListToolbarButton,
  NumberedListToolbarButton,
} from '@/features/shared/ui/ui-platejs/list-toolbar-button';
import { MarkToolbarButton } from '@/features/shared/ui/ui-platejs/mark-toolbar-button';

export const compactRichTextPlugins = [...BasicBlocksKit, ...BasicMarksKit, ...LinkKit, ...ListKit];

export function CompactRichTextToolbar() {
  const { t } = useTranslation();
  return (
    <>
      <MarkToolbarButton
        data-action-id="forms.compact-rich-text.toggle.bold"
        nodeType={KEYS.bold}
        tooltip={t('plateJs.toolbar.bold')}
      >
        <BoldIcon />
      </MarkToolbarButton>
      <MarkToolbarButton
        data-action-id="forms.compact-rich-text.toggle.italic"
        nodeType={KEYS.italic}
        tooltip={t('plateJs.toolbar.italic')}
      >
        <ItalicIcon />
      </MarkToolbarButton>
      <LinkToolbarButton data-action-id="forms.compact-rich-text.open.link" />
      <BulletedListToolbarButton compact />
      <NumberedListToolbarButton compact />
    </>
  );
}
