import { RichTextPreview } from '@/features/shared/ui/rich-text/RichTextPreview';
import { richTextToPlainText } from '@/features/shared/logic/richText';
import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import {
  Building2,
  Calendar,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  UserCheck,
} from 'lucide-react';

import type { ElectionMode } from '@/features/elections/logic/electionMode';

import { BadgeControl } from '@/features/shared/ui/status';
import { Collapsible, CollapsibleTrigger } from '@/features/shared/ui/ui/collapsible';

import { AgendaElectionModeBadge } from './AgendaBadges';

interface ElectionDetailsSectionViewProps {
  election: {
    election_mode?: ElectionMode | null;
    seat_count?: number | null;
    role?: {
      id: string;
      title?: string | null;
      description?: unknown;
      term?: string | null;
      group_id?: string | null;
      group?: { id: string; name?: string | null } | null;
    } | null;
  };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  labels: {
    roleDetails: string;
    viewGroup: string;
    role: string;
    description: string;
    term: string;
  };
}

export function ElectionDetailsSectionView({
  election,
  open,
  onOpenChange,
  labels,
}: ElectionDetailsSectionViewProps) {
  const panelId = useId();
  const role = election.role;
  const group = role?.group;

  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <div className="rounded-2xl bg-[var(--ui-field)]">
        <div className="flex items-center">
          <CollapsibleTrigger
            aria-controls={panelId}
            data-action-id="agendas.election.role-details.toggle"
            data-action-kind="selection"
            className="hover:bg-muted/50 flex min-w-0 flex-1 items-center gap-2 px-4 py-3 text-left text-sm font-medium transition-colors"
          >
            {open ? (
              <ChevronDown className="h-4 w-4 shrink-0" />
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0" />
            )}
            <UserCheck className="text-muted-foreground h-4 w-4 shrink-0" />
            <span>{labels.roleDetails}</span>
          </CollapsibleTrigger>
          {group && (
            <Link
              to="/group/$id"
              params={{ id: group.id }}
              className="text-primary flex max-w-[55%] items-center gap-1 px-3 py-3 text-xs hover:underline"
            >
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {group.name ?? labels.viewGroup}
              </span>
              <ExternalLink className="h-3 w-3 shrink-0" />
            </Link>
          )}
        </div>

        <div id={panelId} hidden={!open}>
          {open && (
            <div className="space-y-3 border-t px-4 py-3">
              {role?.title && (
                <div>
                  <p className="text-muted-foreground text-xs font-medium">{labels.role}</p>
                  <p className="text-sm">{role.title}</p>
                </div>
              )}

              {richTextToPlainText(role?.description) && (
                <div>
                  <p className="text-muted-foreground text-xs font-medium">{labels.description}</p>
                  <RichTextPreview className="whitespace-pre-wrap" content={role?.description} />
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {election.election_mode ? (
                  <AgendaElectionModeBadge
                    electionMode={election.election_mode}
                    seatCount={election.seat_count}
                  />
                ) : null}
                {role?.term && (
                  <BadgeControl variant="secondary" size="xs">
                    <Calendar className="mr-1 h-3 w-3" />
                    {labels.term}: {role.term}
                  </BadgeControl>
                )}
                {group?.name && (
                  <BadgeControl variant="outline" size="xs">
                    <Building2 className="mr-1 h-3 w-3" />
                    {group.name}
                  </BadgeControl>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </Collapsible>
  );
}
