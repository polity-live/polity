'use client';

import { useRef, useState } from 'react';
import { useGroupActiveMembers } from '@/zero/groups/useGroupState';
import { toast } from '@/features/shared/ui/ui/sonner';
import { translate as translateText } from '@/features/shared/hooks/use-translation';

interface RoleWithHistory {
  id: string;
  title?: string | null;
  assignment_mode?: string | null;
  holder_history?: readonly {
    end_date?: number | string | null;
    user?: {
      id: string;
      first_name?: string | null;
      handle?: string | null;
      avatar?: string | null;
    };
  }[];
}

interface AssignHolderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: RoleWithHistory;
  groupId: string;
  onAssign: (userId: string, reason: 'elected' | 'appointed') => Promise<boolean>;
}
export function useAssignHolderDialogController({
  open,
  onOpenChange,
  role,
  groupId,
  onAssign,
}: AssignHolderDialogProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [reason, setReason] = useState<'elected' | 'appointed'>('appointed');
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef(false);

  const { members } = useGroupActiveMembers(groupId);
  const currentHolder = role?.holder_history?.find(h => !h.end_date)?.user;
  const isElectedRole = role.assignment_mode === 'elected';

  // Filter members based on search query
  const filteredMembers = members.filter(membership => {
    const user = membership.user;
    if (!user?.id || user.id === currentHolder?.id) return false;
    const query = searchQuery.trim().toLowerCase();
    const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ') || undefined;
    return (
      fullName?.toLowerCase().includes(query) ||
      user.handle?.toLowerCase().includes(query) ||
      user.email?.toLowerCase().includes(query)
    );
  });

  const selectedMember = members.find(
    m => m.user?.id === selectedUserId && selectedUserId !== currentHolder?.id
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending.current) return;

    if (isElectedRole) {
      toast.error(
        translateText(
          'generated.inline.0644_elected_roles_must_be_filled_through_an_elect_e1448a79'
        )
      );
      return;
    }

    if (!selectedUserId || !selectedMember) {
      toast.error(translateText('generated.inline.0645_please_select_a_member_d3309803'));
      return;
    }

    pending.current = true;
    setSubmitting(true);
    try {
      if (!(await onAssign(selectedUserId, reason))) return;
      onOpenChange(false);
      setSelectedUserId(null);
      setSearchQuery('');
      setReason('appointed');
    } finally {
      pending.current = false;
      setSubmitting(false);
    }
  };
  return {
    open,
    onOpenChange: (next: boolean) => {
      if (!pending.current) onOpenChange(next);
    },
    role,
    groupId,
    onAssign,
    searchQuery,
    setSearchQuery,
    popoverOpen,
    setPopoverOpen,
    selectedUserId,
    setSelectedUserId,
    reason,
    setReason,
    submitting,
    members,
    currentHolder,
    isElectedRole,
    filteredMembers,
    selectedMember,
    handleSubmit,
  };
}
