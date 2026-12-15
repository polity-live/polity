import { z } from 'zod';

export const agendaBatchItemTypeSchema = z.enum([
  'discussion',
  'speech',
  'vote',
  'election',
  'accreditation',
]);
export const agendaBatchDurationSchema = z.number().int().positive().max(2147483647);
export const agendaBatchItemSchema = z.object({
  id: z.uuid(),
  type: agendaBatchItemTypeSchema,
  title: z.string().trim().min(1),
  duration: agendaBatchDurationSchema,
  ballot_id: z.uuid(),
  choice_ids: z.tuple([z.uuid(), z.uuid(), z.uuid()]),
});
export const agendaBatchItemsSchema = z.array(agendaBatchItemSchema).refine(items => {
  const ids = items.flatMap(item => [item.id, item.ballot_id, ...item.choice_ids]);
  return new Set(ids).size === ids.length;
});

export const appendAgendaBatchSchema = z.object({
  event_id: z.uuid(),
  items: agendaBatchItemsSchema.refine(items => items.length > 0),
});

export const saveAgendaBatchSchema = z.object({
  event_id: z.uuid(),
  snapshot: z.array(z.object({ id: z.uuid(), updated_at: z.number() })),
  added: agendaBatchItemsSchema,
  updated: z.array(
    z
      .object({
        id: z.uuid(),
        title: z.string().trim().min(1).optional(),
        duration: agendaBatchDurationSchema.optional(),
      })
      .refine(row => row.title !== undefined || row.duration !== undefined)
  ),
  deleted: z.array(z.uuid()),
  order: z.array(z.uuid()).optional(),
});

export type AgendaBatchItem = z.infer<typeof agendaBatchItemSchema>;
export type SaveAgendaBatchInput = z.infer<typeof saveAgendaBatchSchema>;

export function compareAgendaBatchOrder(
  left: { id: string; order_index?: number | null },
  right: { id: string; order_index?: number | null }
) {
  return (left.order_index ?? 0) - (right.order_index ?? 0) || left.id.localeCompare(right.id);
}
