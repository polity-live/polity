import { z } from 'zod';

export const studioProjectSearchSchema = z.object({
  conversationId: z.string().uuid().optional(),
  workspaceId: z.string().uuid().optional(),
  focusNodeId: z.string().min(1).max(200).optional(),
});

export function eventStudioProjectHref(eventId: string, projectId: string) {
  return `/event/${encodeURIComponent(eventId)}/studio/${encodeURIComponent(projectId)}`;
}
