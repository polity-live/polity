import { defineMutator } from '@rocicorp/zero';
import { zql } from '../schema';
import { can } from '../rbac/can';
import { canReadVisibility, requireAuthenticated, requireOwner } from '../rbac/authorize';
import { PermissionError } from '../rbac/errors';
import {
  createStatementSchema,
  createStatementFullMutatorSchema,
  updateStatementSchema,
  deleteStatementSchema,
  createStatementSurveySchema,
  deleteStatementSurveySchema,
  createStatementSurveyOptionSchema,
  deleteStatementSurveyOptionSchema,
  createStatementSurveyVoteSchema,
  deleteStatementSurveyVoteSchema,
  type StatementSurveyEdit,
} from './schema';
import {
  createStatementSupportVoteSchema,
  updateStatementSupportVoteSchema,
  deleteStatementSupportVoteSchema,
  setStatementSupportVoteSchema,
} from '../votes/schema';
import { latestSupportVotesByUser } from '../votes/support-votes';
import {
  STATEMENT_STORY_DURATION_MS,
  canViewExpiredStatement,
  cleanStatementString,
  deriveStatementMediaType,
  hasStatementContent,
} from './content';

/** Shared mutators — run on both client and server. Server mutators may override these. */
async function loadStatementForSurvey(tx: Parameters<typeof can>[0], surveyId: string) {
  const survey = await tx.run(zql.statement_survey.where('id', surveyId).one());
  if (!survey) return null;
  return tx.run(zql.statement.where('id', survey.statement_id).one());
}

async function loadStatementForSurveyOption(tx: Parameters<typeof can>[0], optionId: string) {
  const option = await tx.run(zql.statement_survey_option.where('id', optionId).one());
  if (!option) return null;
  return loadStatementForSurvey(tx, option.survey_id);
}

// PostgreSQL updates the committed count. Apply the same change to the optimistic client snapshot.
async function adjustLocalSurveyVoteCount(
  tx: Parameters<typeof can>[0],
  optionId: string,
  delta: number
) {
  const option = await tx.run(zql.statement_survey_option.where('id', optionId).one());
  if (option) {
    await tx.mutate.statement_survey_option.update({
      id: optionId,
      vote_count: Math.max(0, option.vote_count + delta),
    });
  }
}

async function recomputeStatementSupportCounts(tx: Parameters<typeof can>[0], statementId: string) {
  const votes = await tx.run(zql.statement_support_vote.where('statement_id', statementId));
  const current = [...latestSupportVotesByUser(votes).values()];
  await tx.mutate.statement.update({
    id: statementId,
    upvotes: current.filter(({ vote }) => vote === 1).length,
    downvotes: current.filter(({ vote }) => vote === -1).length,
  });
}

export async function assertCanViewStatement(
  tx: Parameters<typeof can>[0],
  ctx: Parameters<typeof can>[1],
  statementId: string
) {
  if (tx.location === 'client') return;

  const statement = await tx.run(zql.statement.where('id', statementId).one());
  if (!statement) {
    throw new Error('Statement not found');
  }

  if (statement.user_id === ctx.userID) return;

  if (!canViewExpiredStatement(statement, ctx.userID)) {
    throw new PermissionError('view', 'statements', `statement:${statementId}`);
  }

  if (statement.group_id) {
    const [group, membership, guestAccess] = await Promise.all([
      tx.run(zql.group.where('id', statement.group_id).where('owner_id', ctx.userID).one()),
      tx.run(
        zql.group_membership
          .where('group_id', statement.group_id)
          .where('user_id', ctx.userID)
          .where('status', 'IN', ['active', 'member', 'admin'])
          .one()
      ),
      tx.run(
        zql.group_guest_access
          .where('group_id', statement.group_id)
          .where('user_id', ctx.userID)
          .where('status', 'active')
          .one()
      ),
    ]);
    if (group || membership || guestAccess) {
      return;
    }
  }

  if (canReadVisibility(statement.visibility, ctx, false)) return;

  throw new PermissionError('view', 'statements', `statement:${statementId}`);
}

async function assertStatementOwner(
  tx: Parameters<typeof can>[0],
  ctx: Parameters<typeof can>[1],
  statementId: string,
  action: 'update' | 'delete'
) {
  if (tx.location === 'client') return null;

  const statement = await tx.run(zql.statement.where('id', statementId).one());
  requireOwner(tx, ctx, statement?.user_id, { action, resource: 'statements' });
  return statement;
}

function normalizeStatementForCreate<
  T extends {
    expires_at?: number | null;
    image_url?: string | null;
    is_story?: boolean | null;
    media_type?: string;
    text?: string | null;
    title?: string | null;
    video_url?: string | null;
  },
>(args: T, now: number) {
  const title = cleanStatementString(args.title);
  const text = cleanStatementString(args.text);
  const imageUrl = cleanStatementString(args.image_url);
  const videoUrl = cleanStatementString(args.video_url);

  if (imageUrl && videoUrl) {
    throw new Error('Statements can include either an image or a video, not both.');
  }

  if (!hasStatementContent({ title, text, image_url: imageUrl, video_url: videoUrl })) {
    throw new Error('Statements require text, title, image, or video content.');
  }

  const isStory = Boolean(args.is_story);

  return {
    ...args,
    title,
    text,
    image_url: imageUrl,
    video_url: videoUrl,
    media_type: deriveStatementMediaType(imageUrl, videoUrl),
    is_story: isStory,
    expires_at: isStory ? (args.expires_at ?? now + STATEMENT_STORY_DURATION_MS) : null,
  };
}

function normalizeStatementForUpdate<
  T extends {
    expires_at?: number | null;
    image_url?: string | null;
    is_story?: boolean | null;
    media_type?: string;
    text?: string | null;
    title?: string | null;
    video_url?: string | null;
  },
>(
  args: T,
  now: number,
  previous?: {
    expires_at?: number | null;
    image_url?: string | null;
    is_story?: boolean | null;
    text?: string | null;
    title?: string | null;
    video_url?: string | null;
  } | null
) {
  const nextTitle =
    args.title !== undefined
      ? cleanStatementString(args.title)
      : cleanStatementString(previous?.title);
  const nextText =
    args.text !== undefined
      ? cleanStatementString(args.text)
      : cleanStatementString(previous?.text);
  const imageUrl =
    args.image_url !== undefined
      ? cleanStatementString(args.image_url)
      : cleanStatementString(previous?.image_url);
  const videoUrl =
    args.video_url !== undefined
      ? cleanStatementString(args.video_url)
      : cleanStatementString(previous?.video_url);
  const isStory =
    args.is_story !== undefined ? Boolean(args.is_story) : Boolean(previous?.is_story);

  if (imageUrl && videoUrl) {
    throw new Error('Statements can include either an image or a video, not both.');
  }

  if (
    previous &&
    !hasStatementContent({
      title: nextTitle,
      text: nextText,
      image_url: imageUrl,
      video_url: videoUrl,
    })
  ) {
    throw new Error('Statements require text, title, image, or video content.');
  }

  return {
    ...args,
    ...(args.title !== undefined && { title: cleanStatementString(args.title) }),
    ...(args.text !== undefined && { text: cleanStatementString(args.text) }),
    ...(args.image_url !== undefined && { image_url: imageUrl }),
    ...(args.video_url !== undefined && { video_url: videoUrl }),
    ...((args.image_url !== undefined || args.video_url !== undefined) && {
      media_type: deriveStatementMediaType(imageUrl, videoUrl),
    }),
    ...(args.is_story !== undefined && {
      is_story: isStory,
      expires_at: isStory
        ? (args.expires_at ?? previous?.expires_at ?? now + STATEMENT_STORY_DURATION_MS)
        : null,
    }),
  };
}

async function applySurveyEdit(
  tx: Parameters<typeof can>[0],
  statementId: string,
  edit: StatementSurveyEdit,
  now: number
) {
  const survey = await tx.run(zql.statement_survey.where('statement_id', statementId).one());
  const alreadyReplaced = edit.kind === 'replace' && survey?.id === edit.id;
  if (alreadyReplaced || (edit.kind === 'remove' && !survey)) return;
  if ((survey?.id ?? null) !== edit.previousId) {
    throw new Error(
      'The survey changed during editing. Reopen the statement editor and try again.'
    );
  }

  if (edit.kind === 'deadline') {
    await tx.mutate.statement_survey.update({ id: edit.previousId, ends_at: edit.endsAt });
    return;
  }

  if (survey) await tx.mutate.statement_survey.delete({ id: survey.id });
  if (edit.kind === 'replace') {
    await tx.mutate.statement_survey.insert({
      id: edit.id,
      statement_id: statementId,
      question: edit.question,
      ends_at: edit.endsAt,
      created_at: now,
    });
    for (const [position, option] of edit.options.entries()) {
      await tx.mutate.statement_survey_option.insert({
        ...option,
        survey_id: edit.id,
        position,
        vote_count: 0,
        created_at: now,
      });
    }
  }
}

export const statementSharedMutators = {
  // Create a statement
  create: defineMutator(createStatementSchema, async ({ tx, ctx, args }) => {
    const { userID } = ctx;
    requireAuthenticated(tx, ctx, { action: 'create', resource: 'statements' });
    if (args.group_id) {
      await can(tx, ctx, { action: 'view', resource: 'groups', groupId: args.group_id });
    }

    const now = Date.now();
    const normalizedArgs = normalizeStatementForCreate(args, now);
    await tx.mutate.statement.insert({
      ...normalizedArgs,
      user_id: userID,
      upvotes: 0,
      downvotes: 0,
      comment_count: 0,
      updated_at: now,
      created_at: now,
    });
  }),

  createFull: defineMutator(createStatementFullMutatorSchema, async ({ tx, ctx, args }) => {
    await statementSharedMutators.create.fn({ tx, ctx, args: args.statement });
  }),

  // Update a statement
  update: defineMutator(updateStatementSchema, async ({ tx, ctx, args }) => {
    const { survey, ...statement } = args;
    const previousStatement = await assertStatementOwner(tx, ctx, statement.id, 'update');
    if (args.group_id) {
      await can(tx, ctx, { action: 'view', resource: 'groups', groupId: args.group_id });
    }

    const now = Date.now();
    const normalizedArgs = normalizeStatementForUpdate(statement, now, previousStatement);
    await tx.mutate.statement.update({
      ...normalizedArgs,
      updated_at: now,
    });
    if (survey) await applySurveyEdit(tx, statement.id, survey, now);
  }),

  // Delete a statement
  delete: defineMutator(deleteStatementSchema, async ({ tx, ctx, args }) => {
    await assertStatementOwner(tx, ctx, args.id, 'delete');
    await tx.mutate.statement.delete({ id: args.id });
  }),

  // Survey mutators
  createSurvey: defineMutator(createStatementSurveySchema, async ({ tx, ctx, args }) => {
    await assertStatementOwner(tx, ctx, args.statement_id, 'update');
    const now = Date.now();
    await tx.mutate.statement_survey.insert({
      ...args,
      created_at: now,
    });
  }),

  deleteSurvey: defineMutator(deleteStatementSurveySchema, async ({ tx, ctx, args }) => {
    if (tx.location !== 'client') {
      const statement = await loadStatementForSurvey(tx, args.id);
      requireOwner(tx, ctx, statement?.user_id, { action: 'delete', resource: 'statementSurveys' });
    }

    await tx.mutate.statement_survey.delete({ id: args.id });
  }),

  // Survey option mutators
  createSurveyOption: defineMutator(
    createStatementSurveyOptionSchema,
    async ({ tx, ctx, args }) => {
      if (tx.location !== 'client') {
        const statement = await loadStatementForSurvey(tx, args.survey_id);
        requireOwner(tx, ctx, statement?.user_id, {
          action: 'update',
          resource: 'statementSurveys',
        });
      }

      const now = Date.now();
      await tx.mutate.statement_survey_option.insert({
        ...args,
        vote_count: 0,
        created_at: now,
      });
    }
  ),

  deleteSurveyOption: defineMutator(
    deleteStatementSurveyOptionSchema,
    async ({ tx, ctx, args }) => {
      if (tx.location !== 'client') {
        const statement = await loadStatementForSurveyOption(tx, args.id);
        requireOwner(tx, ctx, statement?.user_id, {
          action: 'delete',
          resource: 'statementSurveys',
        });
      }

      await tx.mutate.statement_survey_option.delete({ id: args.id });
    }
  ),

  // Survey vote mutators
  createSurveyVote: defineMutator(createStatementSurveyVoteSchema, async ({ tx, ctx, args }) => {
    const { userID } = ctx;
    const { replace_vote_id: replacementId, ...ballot } = args;
    requireAuthenticated(tx, ctx, { action: 'vote', resource: 'statementSurveyVotes' });
    const target =
      tx.location === 'server' || replacementId
        ? await tx.run(zql.statement_survey_option.where('id', ballot.option_id).one())
        : undefined;
    if (tx.location !== 'client') {
      const statement = target && (await loadStatementForSurvey(tx, target.survey_id));
      if (!statement) throw new Error('Statement survey option not found');
      await assertCanViewStatement(tx, ctx, statement.id);
    }

    if (replacementId) {
      const previous = await tx.run(zql.statement_survey_vote.where('id', replacementId).one());
      if (tx.location !== 'client') {
        requireOwner(tx, ctx, previous?.user_id, {
          action: 'update',
          resource: 'statementSurveyVotes',
        });
      }
      if (!previous || previous.option_id === ballot.option_id) return;
      const previousOption = await tx.run(
        zql.statement_survey_option.where('id', previous.option_id).one()
      );
      if (!target || previousOption?.survey_id !== target.survey_id) {
        if (tx.location === 'client') return;
        throw new Error('Replacement must belong to the same statement survey');
      }
      await tx.mutate.statement_survey_vote.update({
        id: previous.id,
        option_id: ballot.option_id,
      });
      if (tx.location === 'client') {
        await adjustLocalSurveyVoteCount(tx, previous.option_id, -1);
        await adjustLocalSurveyVoteCount(tx, ballot.option_id, 1);
      }
      return;
    }

    await tx.mutate.statement_survey_vote.insert({
      ...ballot,
      user_id: userID,
      created_at: Date.now(),
    });
    if (tx.location === 'client') await adjustLocalSurveyVoteCount(tx, ballot.option_id, 1);
  }),

  deleteSurveyVote: defineMutator(deleteStatementSurveyVoteSchema, async ({ tx, ctx, args }) => {
    const vote = await tx.run(zql.statement_survey_vote.where('id', args.id).one());
    if (tx.location !== 'client') {
      requireOwner(tx, ctx, vote?.user_id, {
        action: 'delete',
        resource: 'statementSurveyVotes',
      });
    }

    await tx.mutate.statement_survey_vote.delete({ id: args.id });
    if (tx.location === 'client' && vote) await adjustLocalSurveyVoteCount(tx, vote.option_id, -1);
  }),

  // Support vote mutators
  setSupportVote: defineMutator(setStatementSupportVoteSchema, async ({ tx, ctx, args }) => {
    requireAuthenticated(tx, ctx, { action: 'vote', resource: 'statements' });
    await assertCanViewStatement(tx, ctx, args.statement_id);
    const votes = await tx.run(
      zql.statement_support_vote
        .where('statement_id', args.statement_id)
        .where('user_id', ctx.userID)
    );
    const latest = latestSupportVotesByUser(votes).get(ctx.userID);
    for (const vote of votes) {
      if (args.vote === 0 || vote.id !== latest?.id) {
        await tx.mutate.statement_support_vote.delete({ id: vote.id });
      }
    }
    if (args.vote !== 0) {
      if (!latest) {
        await tx.mutate.statement_support_vote.insert({
          ...args,
          user_id: ctx.userID,
          created_at: Date.now(),
        });
      } else if (latest.vote !== args.vote) {
        await tx.mutate.statement_support_vote.update({ id: latest.id, vote: args.vote });
      }
    }
    if (tx.location === 'server') {
      await recomputeStatementSupportCounts(tx, args.statement_id);
    } else {
      const statement = await tx.run(zql.statement.where('id', args.statement_id).one());
      if (statement) {
        const previous = latest?.vote;
        await tx.mutate.statement.update({
          id: statement.id,
          upvotes: Math.max(
            0,
            (statement.upvotes ?? 0) + Number(args.vote === 1) - Number(previous === 1)
          ),
          downvotes: Math.max(
            0,
            (statement.downvotes ?? 0) + Number(args.vote === -1) - Number(previous === -1)
          ),
        });
      }
    }
  }),

  createSupportVote: defineMutator(createStatementSupportVoteSchema, async ({ tx, ctx, args }) => {
    const { userID } = ctx;
    requireAuthenticated(tx, ctx, { action: 'vote', resource: 'statements' });
    await assertCanViewStatement(tx, ctx, args.statement_id);
    const now = Date.now();
    await tx.mutate.statement_support_vote.insert({
      ...args,
      user_id: userID,
      created_at: now,
    });
    if (tx.location === 'server') await recomputeStatementSupportCounts(tx, args.statement_id);
  }),

  updateSupportVote: defineMutator(updateStatementSupportVoteSchema, async ({ tx, ctx, args }) => {
    const vote =
      tx.location === 'server'
        ? await tx.run(zql.statement_support_vote.where('id', args.id).one())
        : undefined;
    if (tx.location === 'server') {
      requireOwner(tx, ctx, vote?.user_id, { action: 'update', resource: 'statements' });
    }

    await tx.mutate.statement_support_vote.update(args);
    if (vote) await recomputeStatementSupportCounts(tx, vote.statement_id);
  }),

  deleteSupportVote: defineMutator(deleteStatementSupportVoteSchema, async ({ tx, ctx, args }) => {
    const vote =
      tx.location === 'server'
        ? await tx.run(zql.statement_support_vote.where('id', args.id).one())
        : undefined;
    if (tx.location === 'server') {
      requireOwner(tx, ctx, vote?.user_id, { action: 'delete', resource: 'statements' });
    }

    await tx.mutate.statement_support_vote.delete({ id: args.id });
    if (vote) await recomputeStatementSupportCounts(tx, vote.statement_id);
  }),
};
