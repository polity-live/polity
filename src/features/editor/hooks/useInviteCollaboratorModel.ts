'use client';

import { useState, type ReactNode } from 'react';
import { toast } from '@/features/shared/ui/ui/sonner';

import { useBlogActions } from '@/zero/blogs/useBlogActions';
import { useDocumentActions } from '@/zero/documents/useDocumentActions';
import { serverConfirmed, waitForClientApply } from '@/zero/mutate-with-server-check';
import { useUserState } from '@/zero/users/useUserState';
import { useTranslation } from '@/features/shared/hooks/use-translation';

import type { EditorEntityType } from '../types';

export interface InviteCollaboratorDialogProps {
  trigger?: ReactNode;
  entityType: EditorEntityType;
  entityId: string;
  currentUserId: string;
  entityTitle?: string;
  existingCollaboratorIds?: string[];
}

export function useInviteCollaboratorModel({
  entityType,
  entityId,
  currentUserId,
  entityTitle,
  existingCollaboratorIds = [],
}: InviteCollaboratorDialogProps) {
  void entityTitle;
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isInviting, setIsInviting] = useState(false);
  const { createEntry } = useBlogActions();
  const { addCollaborator } = useDocumentActions();

  // Query all users via facade
  const { allUsers: users, isLoading } = useUserState({ includeAllUsers: true });

  // Filter users based on search and exclude existing collaborators
  const filteredUsers = users?.filter(user => {
    if (!user?.id) return false;
    if (user.id === currentUserId) return false;
    if (existingCollaboratorIds.includes(user.id)) return false;

    const query = searchQuery.toLowerCase();
    return (
      user.first_name?.toLowerCase().includes(query) ||
      user.last_name?.toLowerCase().includes(query) ||
      user.handle?.toLowerCase().includes(query) ||
      user.email?.toLowerCase().includes(query)
    );
  });

  const toggleUserSelection = (userId: string) => {
    if (isInviting) return;
    setSelectedUsers(prev =>
      prev.includes(userId) ? prev.filter(id => id !== userId) : [...prev, userId]
    );
  };

  const handleInvite = async () => {
    if (isInviting || selectedUsers.length === 0) return;

    setIsInviting(true);
    const failedUserIds: string[] = [];
    const options = { notificationMode: 'silent' } as const;
    try {
      for (const userId of selectedUsers) {
        try {
          const entry = {
            id: crypto.randomUUID(),
            user_id: userId,
            role_id: null,
            visibility: '',
          };
          const result =
            entityType === 'blog'
              ? createEntry({ ...entry, blog_id: entityId, status: 'invited' }, options)
              : addCollaborator(
                  { ...entry, document_id: entityId, status: 'collaborator' },
                  options
                );
          await Promise.all([waitForClientApply(result), serverConfirmed(result)]);
        } catch (error) {
          failedUserIds.push(userId);
          console.error('Failed to invite collaborator:', error);
        }
      }

      setSelectedUsers(failedUserIds);
      if (failedUserIds.length > 0) {
        toast.error(t('features.editor.inviteDialog.inviteFailed'));
        return;
      }

      const message =
        selectedUsers.length === 1
          ? t('features.editor.inviteDialog.invitedOne')
          : t('features.editor.inviteDialog.invitedMultiple').replace(
              '{{count}}',
              String(selectedUsers.length)
            );

      toast.success(message);

      setSearchQuery('');
      setOpen(false);
    } finally {
      setIsInviting(false);
    }
  };

  return {
    filteredUsers,
    handleInvite,
    isInviting,
    isLoading,
    open,
    searchQuery,
    selectedUsers,
    setOpen,
    setSearchQuery,
    toggleUserSelection,
    users,
  };
}

export type InviteCollaboratorModel = ReturnType<typeof useInviteCollaboratorModel>;
