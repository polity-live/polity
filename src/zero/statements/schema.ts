import { z } from 'zod';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import { timestampSchema } from '../shared/helpers';
import {
  cleanStatementString,
  deriveStatementMediaType,
  hasStatementContent,
  type StatementMediaType,
} from './content';

// ============================================
// Statement Zod Schemas
// ============================================

const statementMediaTypeSchema = z.enum(['text', 'image', 'video']);

const statementContentFields = {
  title: z.string().max(120).nullable().optional(),
  text: z.string().max(280).nullable().optional(),
  image_url: z.string().nullable().optional(),
  video_url: z.string().nullable().optional(),
  media_type: statementMediaTypeSchema.optional(),
};

function validateStatementContent(value: {
  image_url?: string | null;
  media_type?: StatementMediaType;
  text?: string | null;
  title?: string | null;
  video_url?: string | null;
}) {
  const imageUrl = cleanStatementString(value.image_url);
  const videoUrl = cleanStatementString(value.video_url);
  const mediaType = value.media_type ?? deriveStatementMediaType(imageUrl, videoUrl);

  if (!hasStatementContent({ ...value, image_url: imageUrl, video_url: videoUrl })) {
    return false;
  }

  if (imageUrl && videoUrl) {
    return false;
  }

  return mediaType === deriveStatementMediaType(imageUrl, videoUrl);
}

const baseStatementSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  group_id: z.string().nullable(),
  title: z.string().nullable(),
  text: z.string().nullable(),
  image_url: z.string().nullable(),
  video_url: z.string().nullable(),
  media_type: statementMediaTypeSchema,
  is_story: z.boolean(),
  expires_at: timestampSchema.nullable(),
  visibility: z.string(),
  upvotes: z.number(),
  downvotes: z.number(),
  comment_count: z.number(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

export const selectStatementSchema = baseStatementSchema;

export const createStatementSchema = baseStatementSchema
  .omit({
    id: true,
    created_at: true,
    updated_at: true,
    user_id: true,
    upvotes: true,
    downvotes: true,
    comment_count: true,
  })
  .extend({
    id: z.string(),
    ...statementContentFields,
    is_story: z.boolean().optional(),
    expires_at: z.number().nullable().optional(),
  })
  .refine(validateStatementContent, {
    message:
      'Statement must include text, title, image, or video, and cannot include both image and video.',
  });

const statementSurveyEditSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('remove'), previousId: z.string() }),
  z.object({ kind: z.literal('deadline'), previousId: z.string(), endsAt: z.number() }),
  z.object({
    kind: z.literal('replace'),
    previousId: z.string().nullable(),
    id: z.string(),
    question: z.string().trim().min(1),
    endsAt: z.number(),
    options: z.array(z.object({ id: z.string(), label: z.string().trim().min(1) })).min(2),
  }),
]);

export const updateStatementSchema = z.object({
  id: z.string(),
  ...statementContentFields,
  is_story: z.boolean().optional(),
  expires_at: z.number().nullable().optional(),
  visibility: z.string().optional(),
  group_id: z.string().nullable().optional(),
  comment_count: z.number().optional(),
  survey: statementSurveyEditSchema.optional(),
});

export const deleteStatementSchema = z.object({ id: z.string() });

// ============================================
// Statement Survey Zod Schemas
// ============================================

const baseSurveySchema = z.object({
  id: z.string(),
  statement_id: z.string(),
  question: z.string(),
  ends_at: timestampSchema,
  created_at: timestampSchema,
});

export const selectStatementSurveySchema = baseSurveySchema;

export const createStatementSurveySchema = baseSurveySchema
  .omit({ created_at: true })
  .extend({ ends_at: z.number() });

export const deleteStatementSurveySchema = z.object({ id: z.string() });

const baseSurveyOptionSchema = z.object({
  id: z.string(),
  survey_id: z.string(),
  label: z.string(),
  vote_count: z.number(),
  position: z.number(),
  created_at: timestampSchema,
});

export const selectStatementSurveyOptionSchema = baseSurveyOptionSchema;

export const createStatementSurveyOptionSchema = baseSurveyOptionSchema.omit({
  created_at: true,
  vote_count: true,
});

export const deleteStatementSurveyOptionSchema = z.object({ id: z.string() });

export const createStatementFullSchema = z.object({
  statement: createStatementSchema,
  hashtags: z.array(z.string()).optional(),
  survey: z
    .object({
      record: createStatementSurveySchema,
      options: z.array(createStatementSurveyOptionSchema),
    })
    .nullable()
    .optional(),
});

const baseSurveyVoteSchema = z.object({
  id: z.string(),
  option_id: z.string(),
  user_id: z.string(),
  created_at: timestampSchema,
});

export const selectStatementSurveyVoteSchema = baseSurveyVoteSchema;

export const createStatementSurveyVoteSchema = baseSurveyVoteSchema
  .omit({ created_at: true, user_id: true })
  .extend({ replace_vote_id: z.string().optional() });

export const deleteStatementSurveyVoteSchema = z.object({ id: z.string() });

// ============================================
// Inferred Types
// ============================================

export type Statement = z.infer<typeof selectStatementSchema>;
export type StatementSurveyEdit = z.infer<typeof statementSurveyEditSchema>;
export type StatementFullCreateInput = z.infer<typeof createStatementFullSchema>;
export const createStatementFullMutatorSchema = createStatementFullSchema as StandardSchemaV1<
  StatementFullCreateInput,
  StatementFullCreateInput
>;
export type StatementSurvey = z.infer<typeof selectStatementSurveySchema>;
export type StatementSurveyOption = z.infer<typeof selectStatementSurveyOptionSchema>;
export type StatementSurveyVote = z.infer<typeof selectStatementSurveyVoteSchema>;
