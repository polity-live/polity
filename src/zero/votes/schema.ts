import { richTextDescriptionSchema } from '../shared/richTextDescription';
import { z } from 'zod';
import {
  ballotVisibilitySchema,
  defaultVoteBallotVisibility,
  timestampSchema,
  nullableTimestampSchema,
} from '../shared';

// ============================================
// Vote
// ============================================

const baseVoteSchema = z.object({
  id: z.string(),
  agenda_item_id: z.string().nullable(),
  amendment_id: z.string().nullable(),
  title: z.string().nullable(),
  description: richTextDescriptionSchema.nullable(),
  status: z.enum(['pending', 'internal', 'indicative', 'final', 'closed']).nullable(),
  purpose: z.enum(['change_request', 'closing', 'merge_variant']),
  majority_type: z.string().nullable(),
  closing_type: z.string().nullable(),
  closing_duration_seconds: z.number().nullable(),
  closing_end_time: nullableTimestampSchema,
  closed_reason: z.string().nullable(),
  closed_at: nullableTimestampSchema,
  closed_by_id: z.string().nullable(),
  visibility: z.string(),
  ballot_visibility: ballotVisibilitySchema,
  electorate_snapshotted_at: nullableTimestampSchema,
  offline_electorate_size: z.number(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const defaultVoteStatusSchema = z
  .enum(['pending', 'internal', 'indicative', 'final', 'closed'])
  .nullable()
  .optional()
  .transform(value => value ?? 'pending');
const defaultVoteMajorityTypeSchema = z
  .string()
  .nullable()
  .optional()
  .transform(value => value ?? 'relative');
const defaultVoteClosingTypeSchema = z
  .string()
  .nullable()
  .optional()
  .transform(value => value ?? 'moderator');
const defaultVoteVisibilitySchema = z
  .string()
  .optional()
  .transform(value => value ?? 'public');
const defaultVoteBallotVisibilitySchema = ballotVisibilitySchema
  .optional()
  .transform(value => value ?? defaultVoteBallotVisibility);

export const selectVoteSchema = baseVoteSchema;
export const createVoteSchema = baseVoteSchema
  .omit({
    id: true,
    created_at: true,
    updated_at: true,
    status: true,
    majority_type: true,
    closing_type: true,
    closed_reason: true,
    closed_at: true,
    closed_by_id: true,
    visibility: true,
    ballot_visibility: true,
    electorate_snapshotted_at: true,
    offline_electorate_size: true,
  })
  .extend({
    id: z.string(),
    status: defaultVoteStatusSchema,
    majority_type: defaultVoteMajorityTypeSchema,
    closing_type: defaultVoteClosingTypeSchema,
    visibility: defaultVoteVisibilitySchema,
    ballot_visibility: defaultVoteBallotVisibilitySchema,
    offline_electorate_size: z
      .number()
      .optional()
      .transform(value => value ?? 0),
  });
export const updateVoteSchema = baseVoteSchema
  .pick({
    title: true,
    description: true,
    status: true,
    purpose: true,
    majority_type: true,
    closing_type: true,
    closing_duration_seconds: true,
    closing_end_time: true,
    closed_reason: true,
    closed_at: true,
    closed_by_id: true,
    visibility: true,
    ballot_visibility: true,
  })
  .partial()
  .extend({ id: z.string() });
export const deleteVoteSchema = z.object({ id: z.string() });
export const closeExpiredFinalVotesForEventSchema = z.object({ event_id: z.string() });

// ============================================
// Vote Choice
// ============================================

const baseVoteChoiceSchema = z.object({
  id: z.string(),
  vote_id: z.string(),
  label: z.string().nullable(),
  semantic_key: z.string().nullable().optional(),
  process_branch_id: z.string().nullable().optional(),
  order_index: z.number().nullable(),
  created_at: timestampSchema,
});

export const selectVoteChoiceSchema = baseVoteChoiceSchema;
export const createVoteChoiceSchema = baseVoteChoiceSchema
  .omit({ id: true, created_at: true })
  .extend({ id: z.string() });
export const updateVoteChoiceSchema = baseVoteChoiceSchema
  .pick({ label: true, semantic_key: true, process_branch_id: true, order_index: true })
  .partial()
  .extend({ id: z.string() });
export const deleteVoteChoiceSchema = z.object({ id: z.string() });

// ============================================
// Voter
// ============================================

const baseVoterSchema = z.object({
  id: z.string(),
  vote_id: z.string(),
  user_id: z.string(),
  participation_channel: z.enum(['online', 'offline']),
  snapshotted_at: timestampSchema,
  created_at: timestampSchema,
});

export const selectVoterSchema = baseVoterSchema;
export const createVoterSchema = baseVoterSchema
  .omit({ id: true, created_at: true, participation_channel: true, snapshotted_at: true })
  .extend({
    id: z.string(),
    participation_channel: z.enum(['online', 'offline']).optional(),
    snapshotted_at: timestampSchema.optional(),
  });
export const deleteVoterSchema = z.object({ id: z.string() });

// ============================================
// Indicative Voter Participation
// ============================================

const baseIndicativeVoterParticipationSchema = z.object({
  id: z.string(),
  vote_id: z.string(),
  user_id: z.string(),
  voter_id: z.string().nullable(),
  created_at: timestampSchema,
});

export const selectIndicativeVoterParticipationSchema = baseIndicativeVoterParticipationSchema;
export const createIndicativeVoterParticipationSchema = baseIndicativeVoterParticipationSchema
  .omit({ id: true, created_at: true })
  .extend({
    id: z.string(),
    user_id: z.string().optional(),
    voter_id: z.string().nullable().optional(),
  });

// ============================================
// Indicative Choice Decision
// ============================================

const baseIndicativeChoiceDecisionSchema = z.object({
  id: z.string(),
  vote_id: z.string(),
  choice_id: z.string(),
  voter_participation_id: z.string().nullable(),
  created_at: timestampSchema,
});

export const selectIndicativeChoiceDecisionSchema = baseIndicativeChoiceDecisionSchema;
export const createIndicativeChoiceDecisionSchema = baseIndicativeChoiceDecisionSchema
  .omit({ id: true, created_at: true })
  .extend({ id: z.string() });
export const replaceIndicativeVoteSchema = z.object({
  voter: createVoterSchema.optional(),
  participation: createIndicativeVoterParticipationSchema,
  decisions: z.array(createIndicativeChoiceDecisionSchema).min(1),
});
export const startVoteSchema = z.object({
  vote_id: z.string(),
  phase: z.enum(['indicative', 'final']),
  closing_end_time: nullableTimestampSchema.optional(),
});
export const submitVoteSchema = z.object({
  vote_id: z.string(),
  phase: z.enum(['indicative', 'final']),
  choice_ids: z.array(z.string()).min(1),
  idempotency_id: z.string().uuid(),
});

// ============================================
// Final Voter Participation
// ============================================

const baseFinalVoterParticipationSchema = z.object({
  id: z.string(),
  vote_id: z.string(),
  voter_id: z.string(),
  created_at: timestampSchema,
});

export const selectFinalVoterParticipationSchema = baseFinalVoterParticipationSchema;
export const createFinalVoterParticipationSchema = baseFinalVoterParticipationSchema
  .omit({ id: true, created_at: true })
  .extend({ id: z.string() });

// ============================================
// Final Choice Decision
// ============================================

const baseFinalChoiceDecisionSchema = z.object({
  id: z.string(),
  vote_id: z.string(),
  choice_id: z.string(),
  voter_participation_id: z.string().nullable(),
  created_at: timestampSchema,
});

export const selectFinalChoiceDecisionSchema = baseFinalChoiceDecisionSchema;
export const createFinalChoiceDecisionSchema = baseFinalChoiceDecisionSchema
  .omit({ id: true, created_at: true })
  .extend({ id: z.string() });
export const castFinalVoteFullSchema = z.object({
  voter: createVoterSchema.optional(),
  participation: createFinalVoterParticipationSchema,
  decisions: z.array(createFinalChoiceDecisionSchema).min(1),
});

// ============================================
// Vote Offline Tally
// ============================================

const baseVoteOfflineTallySchema = z.object({
  id: z.string(),
  vote_id: z.string(),
  phase: z.enum(['indicative', 'final']),
  choice_id: z.string(),
  count: z.number(),
  updated_by_id: z.string().nullable(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

export const selectVoteOfflineTallySchema = baseVoteOfflineTallySchema;
export const upsertVoteOfflineTallySchema = baseVoteOfflineTallySchema
  .omit({ created_at: true, updated_at: true, updated_by_id: true })
  .extend({ id: z.string().optional(), debug_correlation_id: z.string().optional() });
export const deleteVoteOfflineTallySchema = z.object({ id: z.string() });

// ============================================
// Amendment Support Vote Schemas
// ============================================

const baseAmendmentSupportVoteSchema = z.object({
  id: z.string(),
  amendment_id: z.string(),
  user_id: z.string(),
  vote: z.number().nullable(),
  created_at: timestampSchema,
});

export const selectAmendmentSupportVoteSchema = baseAmendmentSupportVoteSchema;

export const createAmendmentSupportVoteSchema = baseAmendmentSupportVoteSchema
  .omit({ id: true, created_at: true, user_id: true })
  .extend({ id: z.string() });

export const updateAmendmentSupportVoteSchema = baseAmendmentSupportVoteSchema
  .pick({ vote: true })
  .extend({ id: z.string() });

export const deleteAmendmentSupportVoteSchema = z.object({ id: z.string() });

export const setAmendmentSupportVoteSchema = z.object({
  id: z.string(),
  amendment_id: z.string(),
  vote: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
});

export type SetAmendmentSupportVote = z.infer<typeof setAmendmentSupportVoteSchema>;

// ============================================
// Change Request Vote Schemas
// ============================================

const baseChangeRequestVoteSchema = z.object({
  id: z.string(),
  change_request_id: z.string(),
  user_id: z.string(),
  vote: z.string().nullable(),
  created_at: timestampSchema,
});

export const selectChangeRequestVoteSchema = baseChangeRequestVoteSchema;

export const createChangeRequestVoteSchema = baseChangeRequestVoteSchema
  .omit({ id: true, created_at: true, user_id: true })
  .extend({ id: z.string() });

// ============================================
// Blog Support Vote Schemas
// ============================================

const baseBlogSupportVoteSchema = z.object({
  id: z.string(),
  blog_id: z.string(),
  user_id: z.string(),
  vote: z.number().nullable(),
  created_at: timestampSchema,
});

export const selectBlogSupportVoteSchema = baseBlogSupportVoteSchema;

export const createBlogSupportVoteSchema = baseBlogSupportVoteSchema
  .omit({ id: true, created_at: true, user_id: true })
  .extend({ id: z.string() });

export const updateBlogSupportVoteSchema = baseBlogSupportVoteSchema
  .pick({ vote: true })
  .extend({ id: z.string() });

export const deleteBlogSupportVoteSchema = z.object({ id: z.string() });

export const setBlogSupportVoteSchema = z.object({
  id: z.string(),
  blog_id: z.string(),
  vote: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
});

export type SetBlogSupportVote = z.infer<typeof setBlogSupportVoteSchema>;

// ============================================
// Statement Support Vote Schemas
// ============================================

const baseStatementSupportVoteSchema = z.object({
  id: z.string(),
  statement_id: z.string(),
  user_id: z.string(),
  vote: z.number().nullable(),
  created_at: timestampSchema,
});

export const selectStatementSupportVoteSchema = baseStatementSupportVoteSchema;

export const createStatementSupportVoteSchema = baseStatementSupportVoteSchema
  .omit({ id: true, created_at: true, user_id: true })
  .extend({ id: z.string() });

export const updateStatementSupportVoteSchema = baseStatementSupportVoteSchema
  .pick({ vote: true })
  .extend({ id: z.string() });

export const deleteStatementSupportVoteSchema = z.object({ id: z.string() });

export const setStatementSupportVoteSchema = z.object({
  id: z.string(),
  statement_id: z.string(),
  vote: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
});

// ============================================
// Thread Vote Schemas
// ============================================

const baseThreadVoteSchema = z.object({
  id: z.string(),
  thread_id: z.string(),
  user_id: z.string(),
  vote: z.number().nullable(),
  created_at: timestampSchema,
});

export const selectThreadVoteSchema = baseThreadVoteSchema;

export const createThreadVoteSchema = baseThreadVoteSchema
  .omit({ id: true, created_at: true })
  .extend({ id: z.string() });

export const updateThreadVoteSchema = baseThreadVoteSchema
  .pick({ vote: true })
  .extend({ id: z.string() });

export const deleteThreadVoteSchema = z.object({ id: z.string() });

// ============================================
// Comment Vote Schemas
// ============================================

const baseCommentVoteSchema = z.object({
  id: z.string(),
  comment_id: z.string(),
  user_id: z.string(),
  vote: z.number().nullable(),
  created_at: timestampSchema,
});

export const selectCommentVoteSchema = baseCommentVoteSchema;

export const createCommentVoteSchema = baseCommentVoteSchema
  .omit({ id: true, created_at: true })
  .extend({ id: z.string() });

export const updateCommentVoteSchema = baseCommentVoteSchema
  .pick({ vote: true })
  .extend({ id: z.string() });

export const deleteCommentVoteSchema = z.object({ id: z.string() });

// ============================================
// Inferred Types
// ============================================

export type Vote = z.infer<typeof selectVoteSchema>;
export type VoteChoice = z.infer<typeof selectVoteChoiceSchema>;
export type VoteOfflineTally = z.infer<typeof selectVoteOfflineTallySchema>;
export type Voter = z.infer<typeof selectVoterSchema>;
export type IndicativeVoterParticipation = z.infer<typeof selectIndicativeVoterParticipationSchema>;
export type IndicativeChoiceDecision = z.infer<typeof selectIndicativeChoiceDecisionSchema>;
export type FinalVoterParticipation = z.infer<typeof selectFinalVoterParticipationSchema>;
export type FinalChoiceDecision = z.infer<typeof selectFinalChoiceDecisionSchema>;
export type AmendmentSupportVote = z.infer<typeof selectAmendmentSupportVoteSchema>;
export type ChangeRequestVote = z.infer<typeof selectChangeRequestVoteSchema>;
export type BlogSupportVote = z.infer<typeof selectBlogSupportVoteSchema>;
export type StatementSupportVote = z.infer<typeof selectStatementSupportVoteSchema>;
export type ThreadVote = z.infer<typeof selectThreadVoteSchema>;
export type CommentVote = z.infer<typeof selectCommentVoteSchema>;
