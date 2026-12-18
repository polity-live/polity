import { afterCommit } from '@/server/after-commit';
import { studioId } from './context';
import { createNotification } from '@/features/notifications/utils/notification-helpers';
import { translate } from '@/features/shared/hooks/use-translation';
import type postgres from 'postgres';
import { studioTransaction, StudioError } from './db';
import { assertProjectAiSourceSharing } from './ai-sources';
import { fireNotification } from '@/zero/server-notify';

interface ProjectRow {
  id: string;
  title: string;
  owner_id: string;
  group_id: string | null;
  kind: string;
}

async function ownerProject(sql: postgres.TransactionSql, actor: string, projectId: string) {
  const [project] = await sql<ProjectRow[]>`
    select id,title,owner_id,group_id,kind from studio_project
    where id=${projectId} and document_schema_version=6 for update`;
  if (!project || project.owner_id !== actor || project.group_id)
    throw new StudioError(
      'Only the owner of a personal Studio project can manage collaborators',
      403
    );
  return project;
}

export async function inviteStudioCollaborators(
  actor: string,
  projectId: string,
  userIds: string[]
) {
  const uniqueIds = [...new Set(userIds)];
  const { project, invitedIds } = await studioTransaction(async sql => {
    const project = await ownerProject(sql, actor, projectId);
    if (uniqueIds.includes(actor)) throw new StudioError('You cannot invite yourself');
    await assertProjectAiSourceSharing(projectId, uniqueIds, 'private', sql);
    const invitedIds: string[] = [];
    for (const userId of uniqueIds) {
      const [user] = await sql`select id from "user" where id=${userId}`;
      if (!user) throw new StudioError('Selected user does not exist', 404);
      const [current] = await sql`
        select id,status from studio_project_collaborator
        where project_id=${projectId} and user_id=${userId} for update`;
      if (current?.status === 'active') continue;
      const now = Date.now();
      if (current) {
        await sql`update studio_project_collaborator
          set status='invited',invited_by_id=${actor},updated_at=${now}
          where id=${current.id}`;
      } else {
        await sql`insert into studio_project_collaborator
          (id,project_id,user_id,invited_by_id,status,created_at,updated_at)
          values(${studioId()},${projectId},${userId},${actor},'invited',${now},${now})`;
      }
      invitedIds.push(userId);
    }
    return { project, invitedIds };
  });
  for (const userId of invitedIds) {
    const notificationId = studioId(`invitation:${projectId}:${userId}`);
    await afterCommit(notificationId, () =>
      createNotification({
        id: notificationId,
        senderId: actor,
        recipientUserId: userId,
        type: 'studio_collaboration_invite',
        title: translate('features.studio.invitationNotificationTitle'),
        message: translate('features.studio.invitationNotificationMessage', {
          projectTitle: project.title,
        }),
        actionUrl: '/studio',
        relatedEntityType: 'studio_project',
      })
    );
  }
  return { invited: invitedIds.length };
}

export async function respondStudioInvitation(
  actor: string,
  invitationId: string,
  accept: boolean
) {
  const invitation = await studioTransaction(async sql => {
    const [invitation] = await sql<
      (ProjectRow & {
        status: string;
        user_id: string;
        project_id: string;
        invited_by_id: string;
      })[]
    >`
      select c.id,c.status,c.user_id,c.project_id,c.invited_by_id,p.group_id,p.kind,p.title,p.owner_id
      from studio_project_collaborator c join studio_project p on p.id=c.project_id
      where c.id=${invitationId} for update`;
    if (
      !invitation ||
      invitation.user_id !== actor ||
      invitation.status !== 'invited' ||
      invitation.group_id
    )
      throw new StudioError('Studio invitation is no longer available', 403);
    if (accept) await assertProjectAiSourceSharing(invitation.project_id, [actor], 'private', sql);
    await sql`update studio_project_collaborator
      set status=${accept ? 'active' : 'declined'},updated_at=${Date.now()}
      where id=${invitationId}`;
    return invitation;
  });
  if (invitation.invited_by_id !== actor) {
    await fireNotification('notifyStudioInvitationChange', {
      senderId: actor,
      recipientUserId: invitation.invited_by_id,
      projectId: invitation.project_id,
      projectTitle: invitation.title,
      decision: accept ? 'accept' : 'decline',
    });
  }
  return { status: accept ? 'active' : 'declined' };
}

export async function removeStudioCollaborator(actor: string, projectId: string, userId: string) {
  const removed = await studioTransaction(async sql => {
    const project = await ownerProject(sql, actor, projectId);
    const [record] = await sql`delete from studio_project_collaborator
      where project_id=${projectId} and user_id=${userId}
      returning status`;
    return record?.status === 'active' || record?.status === 'invited' ? project : null;
  });
  if (removed && actor !== userId) {
    await fireNotification('notifyStudioInvitationChange', {
      senderId: actor,
      recipientUserId: userId,
      projectId,
      projectTitle: removed.title,
      decision: 'remove',
    });
  }
  return { ok: true };
}
