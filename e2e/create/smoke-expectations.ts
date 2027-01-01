import { expect } from '@playwright/test';
import type {
  CreateSubmitTargetMetadata,
  CreateFlowPage,
  SubmitWaitForSavedAndNavigateOptions,
} from '../fixtures/create-flow-page';
import { db } from '../fixtures/db';
import type { SeedData } from '../fixtures/seed';
import { richTextToPlainText } from '../../src/features/shared/logic/richText';

export type CreateSmokeKind =
  | 'agendaItem'
  | 'amendment'
  | 'blogEntry'
  | 'electionCandidate'
  | 'event'
  | 'group'
  | 'payment'
  | 'statement'
  | 'todo';

interface SubmitSmokeOptions {
  kind: CreateSmokeKind;
  prefix: string;
  seed?: SeedData;
}

type SmokeExpectation = SubmitWaitForSavedAndNavigateOptions;

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function uuidPattern() {
  return '[0-9a-f-]+';
}

async function expectPageText(create: CreateFlowPage, text: string) {
  const targetText = create.page.getByText(text).filter({ visible: true });

  try {
    await expect.poll(() => targetText.count(), { timeout: 60_000 }).toBeGreaterThan(0);
    return;
  } catch (error) {
    const loadingContent = create.page
      .getByText(/Loading (content|section)\.\.\./)
      .filter({ visible: true });
    const stillLoading = (await loadingContent.count()) > 0;

    if (!stillLoading) throw error;

    await create.page.reload({ waitUntil: 'domcontentloaded' });
    await expect.poll(() => targetText.count(), { timeout: 60_000 }).toBeGreaterThan(0);
  }
}

async function expectRow(fetchCount: () => Promise<number>) {
  await expect.poll(fetchCount, { timeout: 60_000 }).toBeGreaterThan(0);
}

function requireTargetId(kind: CreateSmokeKind, target: CreateSubmitTargetMetadata) {
  if (!target.id) {
    throw new Error(
      `Smoke expectation for ${kind} requires a concrete created target id. Rendered target: kind=${target.kind ?? 'missing'}, to=${target.to ?? 'missing'}, params=${target.paramsRaw ?? 'missing'}, href=${target.href ?? 'missing'}.`
    );
  }

  return target.id;
}

function requireSeed(kind: CreateSmokeKind, seed: SeedData | undefined): SeedData {
  if (!seed) {
    throw new Error(`Smoke expectation for ${kind} requires seeded prerequisite data.`);
  }
  return seed;
}

function buildSmokeExpectation(
  create: CreateFlowPage,
  { kind, prefix, seed }: SubmitSmokeOptions
): SmokeExpectation {
  const sql = db();

  switch (kind) {
    case 'group': {
      const name = `${prefix} Created Group`;
      return {
        expectedUrl: new RegExp(`/group/${uuidPattern()}/?$`),
        expectTargetVisible: () => expectPageText(create, name),
        verifyCreatedRecord: target => {
          const targetId = requireTargetId(kind, target);
          return expectRow(async () => {
            const rows = await sql`
              select id
              from public."group"
              where id = ${targetId}::uuid
                and name = ${name}
              limit 1
            `;
            return rows.length;
          });
        },
      };
    }

    case 'event': {
      const title = `${prefix} Created Event`;
      return {
        expectedUrl: new RegExp(`/event/${uuidPattern()}/?$`),
        expectTargetVisible: () => expectPageText(create, title),
        verifyCreatedRecord: () =>
          expectRow(async () => {
            const rows = await sql`select id from public.event where title = ${title} limit 1`;
            return rows.length;
          }),
      };
    }

    case 'amendment': {
      const title = `${prefix} Created Amendment`;
      return {
        expectedUrl: new RegExp(`/amendment/${uuidPattern()}/?$`),
        expectTargetVisible: () => expectPageText(create, title),
        verifyCreatedRecord: () =>
          expectRow(async () => {
            const rows = await sql`select id from public.amendment where title = ${title} limit 1`;
            return rows.length;
          }),
      };
    }

    case 'agendaItem': {
      const seeded = requireSeed(kind, seed);
      const title = `${prefix} Created Agenda Item`;
      return {
        expectedUrl: new RegExp(
          `/event/${escapeRegExp(seeded.eventId)}/agenda/${uuidPattern()}/?$`
        ),
        expectTargetVisible: () => expectPageText(create, title),
        verifyCreatedRecord: () =>
          expectRow(async () => {
            const rows =
              await sql`select id from public.agenda_item where title = ${title} limit 1`;
            return rows.length;
          }),
      };
    }

    case 'todo': {
      const title = `${prefix} Created Todo`;
      return {
        expectedUrl: new RegExp(`/todos/${uuidPattern()}/?$`),
        expectTargetVisible: () => expectPageText(create, title),
        verifyCreatedRecord: () =>
          expectRow(async () => {
            const rows = await sql`select id from public.todo where title = ${title} limit 1`;
            return rows.length;
          }),
      };
    }

    case 'statement': {
      const text = `${prefix} Created statement text`;
      return {
        expectedUrl: new RegExp(`/statement/${uuidPattern()}/?$`),
        expectTargetVisible: () => expectPageText(create, text),
        verifyCreatedRecord: () =>
          expectRow(async () => {
            const rows = await sql`select id from public.statement where text = ${text} limit 1`;
            return rows.length;
          }),
      };
    }

    case 'payment': {
      const seeded = requireSeed(kind, seed);
      const label = `${prefix} Created Payment`;
      return {
        expectedUrl: new RegExp(`/group/${escapeRegExp(seeded.groupId)}/operation/?#payments$`),
        expectTargetVisible: () => expectPageText(create, label),
        verifyCreatedRecord: () =>
          expectRow(async () => {
            const rows = await sql`select id from public.payment where label = ${label} limit 1`;
            return rows.length;
          }),
      };
    }

    case 'electionCandidate': {
      const seeded = requireSeed(kind, seed);
      const statement = `${prefix} Candidate statement`;
      return {
        expectedUrl: new RegExp(
          `/event/${escapeRegExp(seeded.eventId)}/agenda/${escapeRegExp(seeded.agendaItemId)}/?$`
        ),
        expectTargetVisible: async () => {
          await expectPageText(create, seeded.electionTitle);
          await expect(create.page.getByLabel(statement, { exact: true })).toBeVisible({
            timeout: 30_000,
          });
        },
        verifyCreatedRecord: () =>
          expectRow(async () => {
            const rows = await sql`
              select description
              from public.election_candidate
              where election_id = ${seeded.electionId}::uuid
                and user_id = ${seeded.userId}::uuid
            `;
            return rows.filter(row => richTextToPlainText(row.description) === statement).length;
          }),
      };
    }

    case 'blogEntry': {
      const title = `${prefix} Created Blog Entry`;
      return {
        expectedUrl: new RegExp(`/user/${uuidPattern()}/blog/${uuidPattern()}/?$`),
        expectTargetVisible: () => expectPageText(create, title),
        verifyCreatedRecord: () =>
          expectRow(async () => {
            const rows = await sql`select id from public.blog where title = ${title} limit 1`;
            return rows.length;
          }),
      };
    }
  }
}

export async function submitSmokeAndExpectCreated(
  create: CreateFlowPage,
  options: SubmitSmokeOptions
) {
  await create.submitWaitForSavedAndNavigate(buildSmokeExpectation(create, options));
}
