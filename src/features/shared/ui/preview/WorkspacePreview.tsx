import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { useNavigate, useRouter, useRouterState } from '@tanstack/react-router';
import { useQuery } from '@/zero/observed-query';
import { Eye } from 'lucide-react';
import { queries } from '@/zero/queries';
import { usePreviewPull } from './usePreviewPull';
import { useIsTouchDevice } from '@/features/shared/hooks/use-is-touch-device';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog';
import { Button } from '../ui/button';
import { SmartLink } from '../navigation/SmartLink';
import { FavoriteButton } from '../navigation/FavoriteButton';
import { PreviewSearchDetails } from './PreviewSearchDetails';
import {
  previewHref,
  previewTargetFromHash,
  previewTargetFromHref,
  type PreviewTarget,
} from './preview-target';

interface PreviewContextValue {
  openPreview: (target: PreviewTarget) => void;
}
const PreviewContext = createContext<PreviewContextValue | null>(null);
export const workspacePreviewClassName =
  'flex flex-col gap-0 overflow-hidden p-0 sm:top-0 sm:left-auto sm:right-0 sm:h-dvh sm:max-h-dvh sm:w-[min(36rem,90vw)] sm:max-w-none sm:translate-x-0 sm:translate-y-0';

export function useWorkspacePreview() {
  return useContext(PreviewContext);
}

function textContent(value: unknown): string {
  if (typeof value === 'string') {
    if (value.trim().startsWith('[') || value.trim().startsWith('{')) {
      try {
        return textContent(JSON.parse(value));
      } catch {
        /* Plain text may begin with a bracket. */
      }
    }
    return value;
  }
  if (Array.isArray(value)) return value.map(textContent).join('\n');
  if (value && typeof value === 'object') {
    const node = value as { text?: unknown; children?: unknown };
    return textContent(node.text ?? node.children);
  }
  return '';
}

function PreviewBody({
  target,
  title,
  description,
  loading,
  available,
  metadata,
}: {
  target: PreviewTarget;
  title?: string | null;
  description?: unknown;
  loading: boolean;
  available: boolean;
  metadata?: ReactNode;
}) {
  const { t } = useTranslation();
  const displayTitle = title || t(`common.entities.${target.kind}`);
  const copy = textContent(description);
  return (
    <>
      <DialogTitle className="max-h-[30dvh] shrink-0 overflow-y-auto overscroll-contain px-5 pt-5 pb-4 sm:px-7 sm:pt-7">
        {displayTitle}
      </DialogTitle>
      <DialogDescription className="sr-only">{t('common.workspace.preview')}</DialogDescription>
      {loading ? (
        <p className="px-5 pb-5 sm:px-7" role="status">
          {t('common.workspace.loading')}
        </p>
      ) : !available ? (
        <p className="px-5 pb-5 sm:px-7" role="status">
          {t('common.workspace.unavailable')}
        </p>
      ) : (
        <>
          <div
            data-slot="preview-body"
            tabIndex={0}
            role="region"
            aria-label={displayTitle}
            className="focus-visible:outline-ring min-h-0 flex-auto space-y-4 overflow-y-auto overscroll-contain px-5 pb-5 text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 sm:px-7"
          >
            <PreviewSearchDetails target={target}>
              {metadata}
              {copy.trim() && <p className="leading-relaxed whitespace-pre-wrap">{copy}</p>}
            </PreviewSearchDetails>
          </div>
          <div
            data-slot="preview-actions"
            className="flex shrink-0 items-center gap-2 border-t px-5 pt-3 sm:px-7 sm:pb-5"
          >
            <Button asChild size="sm" data-action-id="workspace.preview.open-page">
              <SmartLink href={previewHref(target)} data-action-id="workspace.preview.open-page">
                {t('common.workspace.openPage')}
              </SmartLink>
            </Button>
            {target.kind !== 'todo' ? (
              <FavoriteButton
                favorite={{ kind: target.kind, href: previewHref(target), title: displayTitle }}
              />
            ) : null}
          </div>
        </>
      )}
    </>
  );
}

function AmendmentPreview({ target }: { target: PreviewTarget }) {
  const [row, result] = useQuery(queries.amendments.byId({ id: target.id }));
  return (
    <PreviewBody
      target={target}
      title={row?.title}
      description={row?.preamble || row?.reason}
      loading={result.type === 'unknown'}
      available={Boolean(row)}
      metadata={
        row?.code ? (
          <div className="text-muted-foreground flex flex-wrap gap-3 text-xs">
            <span>{row.code}</span>
          </div>
        ) : null
      }
    />
  );
}

function EventPreview({ target }: { target: PreviewTarget }) {
  const [row, result] = useQuery(queries.events.byId({ id: target.id }));
  const { language } = useTranslation();
  const date = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' });
  const start = row?.start_date;
  const end = row?.end_date;
  const dateLabel =
    start != null && end != null && end >= start
      ? date.formatRange(start, end)
      : [start != null ? date.format(start) : '', end != null ? date.format(end) : null]
          .filter(value => value !== null)
          .join(' – ')
          .trim();
  const address = [
    row?.location_name,
    [row?.street, row?.house_number].filter(Boolean).join(' '),
    row?.city,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <PreviewBody
      target={target}
      title={row?.title}
      description={row?.description}
      loading={result.type === 'unknown'}
      available={Boolean(row)}
      metadata={
        dateLabel || address ? (
          <div className="space-y-1">
            {dateLabel && <p className="font-semibold tabular-nums">{dateLabel}</p>}
            {address && <p className="text-muted-foreground">{address}</p>}
          </div>
        ) : null
      }
    />
  );
}

function TodoPreview({ target }: { target: PreviewTarget }) {
  const [row, result] = useQuery(queries.todos.byIdWithRelations({ id: target.id }));
  const { t, language } = useTranslation();
  return (
    <PreviewBody
      target={target}
      title={row?.title}
      description={row?.description}
      loading={result.type === 'unknown'}
      available={Boolean(row)}
      metadata={
        row ? (
          <dl className="grid grid-cols-[fit-content(45%)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm [&_dd]:font-medium">
            <dt className="text-muted-foreground">{t('features.todos.detail.status')}</dt>
            <dd>{t(`features.todos.status.${row.status}`)}</dd>
            <dt className="text-muted-foreground">{t('features.todos.assignee.title')}</dt>
            <dd>
              {row.assignments
                ?.map(assignment =>
                  [assignment.user?.first_name, assignment.user?.last_name]
                    .filter(Boolean)
                    .join(' ')
                )
                .filter(Boolean)
                .join(', ') || t('features.todos.assignee.unassigned')}
            </dd>
            {row.due_date ? (
              <>
                <dt className="text-muted-foreground">{t('features.todos.dueDate.title')}</dt>
                <dd>
                  {new Date(row.due_date).toLocaleString(language, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </dd>
              </>
            ) : null}
            {row.group?.name ? (
              <>
                <dt className="text-muted-foreground">{t('features.todos.group.title')}</dt>
                <dd>{row.group.name}</dd>
              </>
            ) : null}
          </dl>
        ) : null
      }
    />
  );
}

export function WorkspacePreviewProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const router = useRouter();
  const location = useRouterState({
    select: state => ({ pathname: state.location.pathname, hash: state.location.hash }),
    structuralSharing: true,
  });
  const triggerRef = useRef<HTMLElement | null>(null);
  const pushedFrom = useRef<string | null>(null);
  const target = previewTargetFromHash(location.hash);
  const openPreview = useCallback(
    (next: PreviewTarget) => {
      const currentLocation = router.state.location;
      const currentTarget = previewTargetFromHash(currentLocation.hash);
      triggerRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (!currentTarget) pushedFrom.current = currentLocation.pathname;
      void navigate({
        to: '.',
        search: true,
        hash: `preview=${next.kind}:${next.id}`,
        resetScroll: false,
        replace: Boolean(currentTarget),
      });
    },
    [navigate, router]
  );
  const previewContext = useMemo(() => ({ openPreview }), [openPreview]);
  const closePreview = useCallback(() => {
    if (pushedFrom.current === location.pathname) {
      pushedFrom.current = null;
      router.history.back();
    } else {
      void navigate({ to: '.', search: true, hash: '', replace: true, resetScroll: false });
    }
  }, [location.pathname, navigate, router]);

  const pull = usePreviewPull(closePreview);
  useEffect(() => {
    function dismissFocusedPreview(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || !(event.target instanceof Element)) {
        return;
      }
      const overlay = event.target.closest(
        '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]'
      );
      if (!overlay?.hasAttribute('data-workspace-preview')) return;
      event.preventDefault();
      closePreview();
    }

    window.addEventListener('keydown', dismissFocusedPreview, true);
    return () => window.removeEventListener('keydown', dismissFocusedPreview, true);
  }, [closePreview]);
  return (
    <PreviewContext.Provider value={previewContext}>
      {children}
      <Dialog
        open={Boolean(target)}
        onOpenChange={open => {
          if (!open) closePreview();
        }}
      >
        {target ? (
          <DialogContent
            data-workspace-preview
            data-swipe-lock
            {...pull}
            className={workspacePreviewClassName}
            onCloseAutoFocus={event => {
              event.preventDefault();
              if (triggerRef.current?.isConnected)
                triggerRef.current.focus({ preventScroll: true });
            }}
          >
            {target.kind === 'amendment' ? (
              <AmendmentPreview key={target.id} target={target} />
            ) : target.kind === 'event' ? (
              <EventPreview key={target.id} target={target} />
            ) : (
              <TodoPreview key={target.id} target={target} />
            )}
          </DialogContent>
        ) : null}
      </Dialog>
    </PreviewContext.Provider>
  );
}

export function PreviewButton({ href, className }: { href: string; className?: string }) {
  const preview = useWorkspacePreview();
  const target = previewTargetFromHref(href);
  const { t } = useTranslation();
  const isTouch = useIsTouchDevice();
  if (!preview || !target) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={className}
      aria-keyshortcuts="Space"
      data-workspace-preview-button
      data-action-id="workspace.preview.open"
      aria-label={t('common.workspace.preview')}
      title={
        isTouch
          ? undefined
          : `${t('common.workspace.preview')} · ${t('common.workspace.previewHint')}`
      }
      onClick={event => {
        event.preventDefault();
        event.stopPropagation();
        preview.openPreview(target);
      }}
    >
      <Eye className="size-4" />
    </Button>
  );
}
