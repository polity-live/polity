import {
  createContext,
  type FormEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BookOpen, CornerDownLeft, Search, X } from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';

import { useTranslation } from '@/features/shared/hooks/use-translation';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@/features/shared/ui/ui/command';
import { Button } from '@/features/shared/ui/ui/button';
import { cn } from '@/features/shared/utils/utils';
import { searchDocs } from '../logic/docsSearch';
import type { DocsSearchMatch } from '../types/docs.types';

interface DocsSearchContextValue {
  openSearch: (query?: string, source?: Element | null) => void;
}

const DocsSearchContext = createContext<DocsSearchContextValue | null>(null);

function routeParts(route: string): { hash?: string; path: string } {
  const [path, hash] = route.split('#');
  return { path, ...(hash ? { hash } : {}) };
}

export function DocsSearchProvider({ children }: { children: ReactNode }) {
  const { t, language } = useTranslation();
  const navigate = useNavigate();
  const opener = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const matches = useMemo(
    () => (query.trim() ? searchDocs({ language, query, limit: 12 }) : []),
    [language, query]
  );

  const openSearch = useCallback((initialQuery = '', source = document.activeElement) => {
    opener.current = source instanceof HTMLElement && source !== document.body ? source : null;
    setQuery(initialQuery);
    setOpen(true);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable;
      if (
        event.key === '/' &&
        !isTyping &&
        !event.defaultPrevented &&
        !event.isComposing &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        event.preventDefault();
        openSearch();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [openSearch]);

  const selectMatch = (match: DocsSearchMatch) => {
    const { path, hash } = routeParts(match.route);
    opener.current = null;
    setOpen(false);
    void navigate({ to: path as never, ...(hash ? { hash } : {}) } as never);
  };

  const openAllResults = () => {
    opener.current = null;
    setOpen(false);
    void navigate({ to: '/docs/search', search: { q: query.trim() } } as never);
  };

  return (
    <DocsSearchContext.Provider value={{ openSearch }}>
      {children}
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        onCloseAutoFocus={event => {
          const target = opener.current;
          opener.current = null;
          if (!target?.isConnected) return;
          event.preventDefault();
          target.focus();
        }}
        title={t('pages.docs.hub.searchTitle')}
        description={t('pages.docs.hub.searchDescription')}
        className="max-w-2xl"
        shouldFilter={false}
      >
        <CommandInput
          value={query}
          onValueChange={setQuery}
          placeholder={t('pages.docs.hub.searchPlaceholder')}
          aria-label={t('pages.docs.hub.searchLabel')}
        />
        <CommandList className="max-h-[min(62dvh,34rem)]">
          {query.trim() ? (
            <CommandEmpty>
              <div className="space-y-1 px-5">
                <p className="font-medium">{t('pages.docs.hub.noResults')}</p>
                <p className="text-muted-foreground text-xs">{t('pages.docs.hub.noResultsHint')}</p>
              </div>
            </CommandEmpty>
          ) : (
            <div className="text-muted-foreground px-5 py-8 text-center text-sm">
              {t('pages.docs.hub.searchDescription')}
            </div>
          )}
          {matches.length > 0 && (
            <CommandGroup heading={t('pages.docs.hub.searchResults')}>
              {matches.map(match => (
                <CommandItem
                  data-action-id="docs.search.result.select"
                  key={`${match.page.slug}:${match.section?.id ?? 'page'}`}
                  value={match.route}
                  onSelect={() => selectMatch(match)}
                  className="items-start py-3"
                >
                  <BookOpen className="mt-0.5 size-4" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {match.section?.title ?? match.page.title}
                    </span>
                    <span className="text-muted-foreground block truncate text-xs">
                      {match.section ? match.page.title : match.page.description}
                    </span>
                  </span>
                  <CommandShortcut>
                    <CornerDownLeft className="size-3.5" />
                  </CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
        {query.trim() && (
          <div className="border-t p-2">
            <Button
              variant="ghost"
              className="w-full justify-between"
              data-action-id="docs.search.results.open-all"
              onClick={openAllResults}
              onKeyDown={event => {
                // Leave Enter to the button instead of cmdk's selected option.
                if (event.key === 'Enter') event.stopPropagation();
              }}
            >
              <span className="shrink-0">{t('pages.docs.hub.searchResults')}</span>
              <span className="text-muted-foreground min-w-0 truncate text-xs">{query.trim()}</span>
            </Button>
          </div>
        )}
      </CommandDialog>
    </DocsSearchContext.Provider>
  );
}

export function useDocsSearch() {
  const context = useContext(DocsSearchContext);
  if (!context) throw new Error('useDocsSearch must be used within DocsSearchProvider');
  return context;
}

export function DocsSearchTrigger({
  'data-action-id': actionId,
  className,
  prominent = false,
}: {
  'data-action-id'?: string;
  className?: string;
  prominent?: boolean;
}) {
  const { t } = useTranslation();
  const { openSearch } = useDocsSearch();
  return (
    <button
      type="button"
      data-action-id={actionId}
      data-slot="docs-search-trigger"
      onClick={event => openSearch('', event.currentTarget)}
      className={cn(
        'bg-card text-muted-foreground hover:border-ring hover:text-foreground focus-visible:ring-ring flex w-full min-w-0 items-center gap-3 rounded-lg border text-left shadow-sm transition focus-visible:ring-2 focus-visible:outline-none',
        prominent ? 'min-h-14 px-5 text-base' : 'h-11 px-3 text-sm',
        className
      )}
      aria-keyshortcuts="/"
    >
      <Search className={cn('shrink-0', prominent ? 'size-5' : 'size-4')} />
      <span className="min-w-0 flex-1 truncate">{t('pages.docs.hub.searchLabel')}</span>
      <kbd
        aria-hidden="true"
        className="bg-muted text-muted-foreground hidden rounded border px-2 py-1 font-mono text-[11px] sm:inline"
      >
        /
      </kbd>
    </button>
  );
}

export function DocsSearchField({
  initialQuery = '',
  onSearch,
}: {
  initialQuery?: string;
  onSearch?: (query: string) => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState(initialQuery);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setQuery(current => (current.trim() === initialQuery ? current : initialQuery));
  }, [initialQuery]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSearch?.(query.trim());
  };

  return (
    <form
      onSubmit={submit}
      role="search"
      className="relative"
      data-action-id="docs.search-field.submit"
    >
      <Search className="text-muted-foreground absolute top-1/2 left-4 size-5 -translate-y-1/2" />
      <input
        ref={inputRef}
        data-action-id="docs.search-field.query.change"
        data-ui-control="input"
        enterKeyHint="search"
        value={query}
        onChange={event => {
          setQuery(event.target.value);
          onSearch?.(event.target.value);
        }}
        placeholder={t('pages.docs.hub.searchPlaceholder')}
        aria-label={t('pages.docs.hub.searchLabel')}
        className={cn(
          'bg-card border-input focus:border-ring focus:ring-ring h-14 w-full rounded-lg border pl-12 text-base shadow-sm outline-none focus:ring-2',
          query ? 'pr-14' : 'pr-4'
        )}
      />
      {query && (
        <Button
          data-action-id="docs.search-field.clear"
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => {
            inputRef.current?.focus();
            setQuery('');
            onSearch?.('');
          }}
          className="absolute top-1/2 right-1.5 size-11 -translate-y-1/2"
          aria-label={t('pages.docs.hub.clearSearch')}
        >
          <X className="size-4" />
        </Button>
      )}
    </form>
  );
}
