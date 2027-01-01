import * as React from 'react';
import { useQuery } from '@rocicorp/zero/react';

import type { TComboboxInputElement, TMentionElement } from 'platejs';
import type { PlateElementProps } from 'platejs/react';

import { getMentionOnSelectItem } from '@platejs/mention';
import { IS_APPLE, KEYS } from 'platejs';
import { PlateElement, useFocused, useReadOnly, useSelected } from 'platejs/react';

import { cn } from '@/features/shared/utils/utils.ts';
import { useMounted } from '@/features/shared/hooks/use-mounted.ts';
import { useDebounce } from '@/features/shared/hooks/use-debounce';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { getUserDisplayName } from '@/features/search/utils/searchUtils';
import { queries } from '@/zero/queries';

import {
  InlineCombobox,
  InlineComboboxContent,
  InlineComboboxEmpty,
  InlineComboboxGroup,
  InlineComboboxInput,
  InlineComboboxItem,
} from '@/features/shared/ui/rich-text';

export function MentionElement(
  props: PlateElementProps<TMentionElement> & {
    prefix?: string;
  }
) {
  const element = props.element;

  const selected = useSelected();
  const focused = useFocused();
  const mounted = useMounted();
  const readOnly = useReadOnly();

  return (
    <PlateElement
      {...props}
      className={cn(
        'bg-muted inline-block rounded-md px-1.5 py-0.5 align-baseline text-sm font-medium',
        !readOnly && 'cursor-pointer',
        selected && focused && 'ring-ring ring-2',
        element.children[0][KEYS.bold] === true && 'font-bold',
        element.children[0][KEYS.italic] === true && 'italic',
        element.children[0][KEYS.underline] === true && 'underline'
      )}
      attributes={{
        ...props.attributes,
        contentEditable: false,
        'data-slate-value': element.value,
        draggable: true,
      }}
    >
      {mounted && IS_APPLE ? (
        // Mac OS IME https://github.com/ianstormtaylor/slate/issues/3490
        <React.Fragment>
          {props.children}
          {props.prefix}
          {element.value}
        </React.Fragment>
      ) : (
        // Others like Android https://github.com/ianstormtaylor/slate/pull/5360
        <React.Fragment>
          {props.prefix}
          {element.value}
          {props.children}
        </React.Fragment>
      )}
    </PlateElement>
  );
}

const onSelectItem = getMentionOnSelectItem();

export function MentionInputElement(props: PlateElementProps<TComboboxInputElement>) {
  const { editor, element } = props;
  const { t } = useTranslation();
  const [search, setSearch] = React.useState('');
  const searchText = search.trim();
  const query = useDebounce(searchText, 150);
  const [users, result] = useQuery(query ? queries.users.mentionSuggestions({ query }) : undefined);
  const isSearching = searchText !== query || result.type === 'unknown';

  return (
    <PlateElement {...props} as="span">
      <InlineCombobox
        value={search}
        element={element}
        setValue={setSearch}
        showTrigger={false}
        trigger="@"
        hideWhenNoValue
        filter={false}
      >
        <span className="bg-muted ring-ring inline-block rounded-md px-1.5 py-0.5 align-baseline text-sm focus-within:ring-2">
          <InlineComboboxInput aria-label={t('plateJs.mention.searchPeople')} />
        </span>{' '}
        <InlineComboboxContent className="my-1.5">
          <InlineComboboxEmpty>
            {t(isSearching ? 'plateJs.mention.searching' : 'commandDialog.noResults')}
          </InlineComboboxEmpty>

          <InlineComboboxGroup>
            {!isSearching &&
              users?.map(user => {
                const name = getUserDisplayName(user);
                const handle = user.handle && name !== user.handle ? `@${user.handle}` : null;
                return (
                  <InlineComboboxItem
                    key={user.id}
                    value={user.id}
                    aria-label={handle ? `${name} ${handle}` : name}
                    onClick={() => onSelectItem(editor, { key: user.id, text: name }, searchText)}
                  >
                    {name}
                    {handle ? (
                      <span className="text-muted-foreground ml-2 text-xs">{handle}</span>
                    ) : null}
                  </InlineComboboxItem>
                );
              })}
          </InlineComboboxGroup>
        </InlineComboboxContent>
      </InlineCombobox>

      {props.children}
    </PlateElement>
  );
}
