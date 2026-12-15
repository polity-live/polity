import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import { throwAppError } from '@/features/shared/errors';
import { getSession } from '@/lib/supabase/server';
import { cohostGroupsManagedByGroup } from '@/zero/events/queries';
import { applyEventQueryAccess } from '@/zero/rbac/query-access';
import { zql } from '@/zero/schema';
import { executeZeroRead } from './zero-mutate';

const previewInput = z.object({ groupId: z.uuid() });

export const eventCohostInvitationPreviewsFn = createServerFn({ method: 'POST' })
  .validator(previewInput.parse)
  .handler(async ({ data }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const session = await getSession(getRequest());
    if (!session) throwAppError('permission_denied');

    return executeZeroRead(async tx => {
      const invitations = await tx.run(
        cohostGroupsManagedByGroup(data.groupId, session.user.id)
          .related('event')
          .related('inviting_group')
      );
      const eventIdsWithImages = invitations.flatMap(({ event, inviting_group }) =>
        event?.image_url && inviting_group ? [event.id] : []
      );
      // Invitation management grants a limited preview. Event images still require event access.
      const readableEvents = eventIdsWithImages.length
        ? await tx.run(
            applyEventQueryAccess(zql.event.where('id', 'IN', eventIdsWithImages), session.user.id)
          )
        : [];
      const readableImages = new Map(readableEvents.map(event => [event.id, event.image_url]));

      return invitations.flatMap(({ id, event, inviting_group: group }) =>
        event && group
          ? [
              {
                id,
                title: event.title,
                imageUrl: readableImages.get(event.id) ?? null,
                startDate: event.start_date ?? null,
                primaryGroupName: group.name,
              },
            ]
          : []
      );
    });
  });
