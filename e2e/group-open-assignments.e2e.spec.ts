import {
  buildDelegateElectionDescription,
  parseDelegateElectionMetadata,
} from '@/features/elections/logic/electionAssignmentMetadata';

import { db } from './fixtures/db';
import { governanceEntityId } from './fixtures/domains/governance';
import { gotoReady } from './fixtures/domains/groups';
import { waitForAppReady } from './fixtures/readiness';
import { seedOrganizedEvent } from './fixtures/seed';
import { expect, test } from './fixtures/test';

test('schedules a role renewal from open assignments and keeps the selected event @pr @mobile', async ({
  createFlowPage,
  e2eRun,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  const sql = db();
  const roleId = governanceEntityId(e2eRun, 'renewal-role');
  const eventId = governanceEntityId(e2eRun, 'renewal-event');
  const roleName = 'Workshop Chair';
  const eventTitle = `${e2eRun.prefix} Renewal Assembly`;
  const electionTitle = `${e2eRun.prefix} Chair Renewal`;
  await seedOrganizedEvent(eventId, eventTitle, seed.groupId, seed.userId);
  await sql`
    insert into public.role (id, name, scope, group_id, assignment_mode, created_at)
    values (${roleId}::uuid, ${roleName}, 'group', ${seed.groupId}::uuid, 'elected', now())
  `;

  const groupAssignments = `/group/${seed.groupId}/memberships`;
  const assignmentsTab = page.getByRole('tab', { name: 'Open Assignments', exact: true });
  const assignment = page.getByTestId(`open-assignment-role:${roleId}`);
  await gotoReady(page, groupAssignments);
  await assignmentsTab.click();
  await expect(assignment.getByText('Open', { exact: true })).toBeVisible({ timeout: 30_000 });
  await assignment.locator('[data-action-id="groups.assignments.event-dialog.open"]').click();

  const dialog = page.getByRole('dialog', { name: 'Find election event for role assignment' });
  const search = dialog.getByRole('textbox', { name: 'Search upcoming or ongoing events' });
  await search.fill(eventTitle);
  await expect(dialog.getByText(seed.eventTitle, { exact: true })).toHaveCount(0);
  await dialog.getByText(eventTitle, { exact: true }).click();
  await dialog.getByRole('button', { name: 'Create election', exact: true }).click();

  await expect
    .poll(() => {
      const { pathname, searchParams } = new URL(page.url());
      return {
        pathname,
        eventId: searchParams.get('eventId'),
        type: searchParams.get('type'),
        assignment: searchParams.get('assignmentId'),
      };
    })
    .toEqual({
      pathname: '/create/agenda-item',
      eventId,
      type: 'election',
      assignment: `role:${roleId}`,
    });
  await expect(createFlowPage.form.field('role-renewal-assignment')).toContainText(roleName);
  await expect(createFlowPage.form.field('event')).toContainText(eventTitle);
  await createFlowPage.form.fillText('title', electionTitle);
  await expect(page.locator('#create-invalid-notice')).toBeHidden({ timeout: 30_000 });
  await createFlowPage.submitAndWaitReady();
  await expect
    .poll(
      async () => {
        const [row] = await sql`
        select election.role_id, agenda.event_id
        from public.election
        join public.agenda_item agenda on agenda.id = election.agenda_item_id
        where election.role_id = ${roleId}::uuid and agenda.title = ${electionTitle}
      `;
        return row;
      },
      { timeout: 45_000 }
    )
    .toEqual({ role_id: roleId, event_id: eventId });

  await gotoReady(page, groupAssignments);
  await assignmentsTab.click();
  await expect(assignment.getByText('Scheduled', { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    assignment.getByText('The next regular election is scheduled for', { exact: false })
  ).toBeVisible();
  const linkedEvent = assignment.getByRole('link', { name: `Linked: ${eventTitle}`, exact: true });
  await expect(linkedEvent).toHaveAttribute('href', `/event/${eventId}`);
  await linkedEvent.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/event/${eventId}/?$`));
  await waitForAppReady(page);
});

test('preserves both delegates when the earlier election closes last @nightly @mobile', async ({
  e2eRun,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  const sql = db();
  const targetEventId = governanceEntityId(e2eRun, 'reverse-close-target');
  const allocationId = governanceEntityId(e2eRun, 'reverse-close-allocation');
  const earlySeat = governanceEntityId(e2eRun, 'reverse-close-early-role');
  const lateSeat = governanceEntityId(e2eRun, 'reverse-close-late-role');
  const lateAgendaId = governanceEntityId(e2eRun, 'reverse-close-late-agenda');
  const lateElectionId = governanceEntityId(e2eRun, 'reverse-close-late-election');
  const lateHolderId = governanceEntityId(e2eRun, 'reverse-close-late-holder');
  const lateDelegateId = governanceEntityId(e2eRun, 'reverse-close-late-delegate');
  const candidateId = governanceEntityId(e2eRun, 'reverse-close-candidate');
  const tallyId = governanceEntityId(e2eRun, 'reverse-close-final-tally');
  const targetTitle = `${e2eRun.prefix} Assembly After Two Elections`;
  const candidateName = `${e2eRun.prefix} Fixture User`;
  const description = (seatRoleIds: string[], allSeatRoleIds: string[]) =>
    buildDelegateElectionDescription({
      meta: {
        kind: 'delegate_election',
        targetEventId,
        targetGroupId: seed.linkedGroupId,
        sourceGroupId: seed.groupId,
        seatRoleIds,
        allSeatRoleIds,
        mode: 'single',
      },
    });

  await seedOrganizedEvent(targetEventId, targetTitle, seed.linkedGroupId, seed.userId);
  await sql`
    update public.event set status = 'active', attendance_mode = 'hybrid'
    where id = ${seed.eventId}::uuid;
    update public.event set event_type = 'delegate_assembly',
      start_date = now() + interval '6 days', end_date = now() + interval '6 days 1 hour'
    where id = ${targetEventId}::uuid;
    insert into public.group_delegate_allocation (id, event_id, group_id, allocated_seats)
    values (${allocationId}::uuid, ${targetEventId}::uuid, ${seed.groupId}::uuid, 2);
    insert into public.role (id, name, scope, group_id, assignment_mode)
    values (${earlySeat}::uuid, 'First delegate seat', 'group', ${seed.groupId}::uuid, 'elected'),
      (${lateSeat}::uuid, 'Second delegate seat', 'group', ${seed.groupId}::uuid, 'elected');
    update public.agenda_item set status = 'in-progress', voting_phase = 'internal', activated_at = now()
    where id = ${seed.agendaItemId}::uuid;
    update public.election set role_id = ${earlySeat}::uuid, status = 'final', election_mode = 'single',
      seat_count = 1, max_votes = 1, majority_type = 'simple',
      description = to_jsonb(${description([earlySeat], [earlySeat])}::text)
    where id = ${seed.electionId}::uuid;
    insert into public.election_candidate (id, election_id, user_id, name, status, order_index)
    values (${candidateId}::uuid, ${seed.electionId}::uuid, ${seed.extraUserId}::uuid,
      ${candidateName}, 'nominated', 1);
    insert into public.election_offline_tally (id, election_id, phase, candidate_id, count, updated_by_id)
    values (${tallyId}::uuid, ${seed.electionId}::uuid, 'final', ${candidateId}::uuid, 1, ${seed.userId}::uuid);
    insert into public.agenda_item (id, event_id, creator_id, title, type, status, order_index)
    values (${lateAgendaId}::uuid, ${seed.eventId}::uuid, ${seed.userId}::uuid,
      'Second delegate seat', 'election', 'completed', 50);
    insert into public.election (id, agenda_item_id, role_id, title, description,
      status, visibility, election_mode, seat_count, max_votes)
    values (${lateElectionId}::uuid, ${lateAgendaId}::uuid, ${lateSeat}::uuid, 'Second delegate seat',
      to_jsonb(${description([lateSeat], [earlySeat, lateSeat])}::text), 'closed', 'public', 'single', 1, 1);
    insert into public.role_holder_history (id, role_id, user_id, start_date, reason)
    values (${lateHolderId}::uuid, ${lateSeat}::uuid, ${seed.userId}::uuid, now(), 'elected');
    insert into public.event_delegate (id, event_id, group_id, user_id, status, seat_count)
    values (${lateDelegateId}::uuid, ${targetEventId}::uuid, ${seed.groupId}::uuid,
      ${seed.userId}::uuid, 'confirmed', 1);
  `;

  await gotoReady(page, `/event/${seed.eventId}/agenda/${seed.agendaItemId}`);
  await page.locator('[data-action-id="agendas.toolbar.vote.close-final"]').click({
    timeout: 30_000,
  });
  await expect
    .poll(
      async () => {
        const [result] = await sql`
          select status from public.election where id = ${seed.electionId}::uuid
        `;
        const delegates = await sql`
          select delegate.user_id, delegate.seat_count, participant.status as participation
          from public.event_delegate delegate
          join public.event_participant participant
            on participant.event_id = delegate.event_id and participant.user_id = delegate.user_id
          where delegate.event_id = ${targetEventId}::uuid and delegate.group_id = ${seed.groupId}::uuid
            and delegate.status = 'confirmed'
        `;
        return { status: result?.status, delegates };
      },
      { timeout: 45_000 }
    )
    .toEqual({
      status: 'closed',
      delegates: expect.arrayContaining([
        { user_id: seed.extraUserId, seat_count: 1, participation: 'active' },
        { user_id: seed.userId, seat_count: 1, participation: 'active' },
      ]),
    });

  await gotoReady(page, `/group/${seed.groupId}/memberships`);
  await page.getByRole('tab', { name: 'Open Assignments', exact: true }).click();
  const assignment = page.getByTestId(`open-assignment-delegate:${allocationId}`);
  await expect(assignment.getByText('Completed', { exact: true })).toBeVisible({ timeout: 30_000 });
});

for (const mode of ['list', 'single'] as const) {
  test(`schedules two delegate seats as a ${mode} election @pr @mobile`, async ({
    createFlowPage,
    e2eRun,
    page,
    seed,
  }) => {
    test.setTimeout(300_000);
    const sql = db();
    const allocationId = governanceEntityId(e2eRun, 'delegate-allocation');
    const sourceEventId = governanceEntityId(e2eRun, 'delegate-source-event');
    const alternateEventId = governanceEntityId(e2eRun, 'delegate-alternate-event');
    const targetEventId = governanceEntityId(e2eRun, 'delegate-target-event');
    const lateEventId = governanceEntityId(e2eRun, 'delegate-ineligible-event');
    const confirmedRoleId = governanceEntityId(e2eRun, 'confirmed-delegate-role');
    const confirmedAgendaId = governanceEntityId(e2eRun, 'confirmed-delegate-agenda');
    const confirmedElectionId = governanceEntityId(e2eRun, 'confirmed-delegate-election');
    const confirmedDelegateId = governanceEntityId(e2eRun, 'confirmed-delegate');
    const sourceTitle = `${e2eRun.prefix} Early Selection Meeting`;
    const alternateTitle = `${e2eRun.prefix} Alternate Selection Meeting`;
    const targetTitle = `${e2eRun.prefix} Delegate Assembly`;
    const lateTitle = `${e2eRun.prefix} Late Selection Meeting`;
    const confirmedElection = buildDelegateElectionDescription({
      meta: {
        kind: 'delegate_election',
        targetEventId,
        targetGroupId: seed.linkedGroupId,
        sourceGroupId: seed.groupId,
        seatRoleIds: [confirmedRoleId],
        allSeatRoleIds: [confirmedRoleId],
        mode: 'single',
      },
    });
    await seedOrganizedEvent(sourceEventId, sourceTitle, seed.groupId, seed.userId);
    await seedOrganizedEvent(alternateEventId, alternateTitle, seed.groupId, seed.userId);
    await seedOrganizedEvent(targetEventId, targetTitle, seed.linkedGroupId, seed.userId);
    await seedOrganizedEvent(lateEventId, lateTitle, seed.groupId, seed.userId);
    await sql.begin(async transaction => {
      await transaction`
        update public.event set start_date = now() + interval '2 days',
          end_date = now() + interval '2 days 1 hour' where id = ${sourceEventId}::uuid
      `;
      await transaction`
        update public.event set start_date = now() + interval '3 days',
          end_date = now() + interval '3 days 1 hour' where id = ${alternateEventId}::uuid
      `;
      await transaction`
        update public.event set event_type = 'delegate_assembly', delegate_election_mode = ${mode},
          start_date = now() + interval '6 days', end_date = now() + interval '6 days 1 hour'
        where id = ${targetEventId}::uuid
      `;
      await transaction`
        update public.event set start_date = now() + interval '7 days',
          end_date = now() + interval '7 days 1 hour' where id = ${lateEventId}::uuid
      `;
      await transaction`
        update public.event set start_date = now() - interval '20 minutes',
          end_date = now() + interval '1 hour' where id = ${seed.eventId}::uuid
      `;
      await transaction`
        insert into public.group_delegate_allocation (id, event_id, group_id, allocated_seats)
        values (${allocationId}::uuid, ${targetEventId}::uuid, ${seed.groupId}::uuid, 3)
      `;
      await transaction`
        insert into public.role (id, name, scope, group_id, assignment_mode)
        values (${confirmedRoleId}::uuid, 'First delegate seat', 'group', ${seed.groupId}::uuid,
          'elected')
      `;
      await transaction`
        insert into public.agenda_item (id, event_id, creator_id, title, type, status, order_index)
        values (${confirmedAgendaId}::uuid, ${seed.eventId}::uuid, ${seed.userId}::uuid,
          'First delegate seat', 'election', 'completed', 50)
      `;
      await transaction`
        insert into public.election (id, agenda_item_id, role_id, title, description,
          status, visibility, ballot_visibility, election_mode, seat_count, max_votes)
        values (${confirmedElectionId}::uuid, ${confirmedAgendaId}::uuid, ${confirmedRoleId}::uuid,
          'First delegate seat', to_jsonb(${confirmedElection}::text), 'closed', 'public',
          'secret', 'single', 1, 1)
      `;
      await transaction`
        insert into public.event_delegate (id, event_id, group_id, user_id, status, seat_count)
        values (${confirmedDelegateId}::uuid, ${targetEventId}::uuid, ${seed.groupId}::uuid,
          ${seed.extraUserId}::uuid, 'confirmed', 1)
      `;
    });

    const groupAssignments = `/group/${seed.groupId}/memberships`;
    const assignmentsTab = page.getByRole('tab', { name: 'Open Assignments', exact: true });
    const assignment = page.getByTestId(`open-assignment-delegate:${allocationId}`);
    await gotoReady(page, groupAssignments);
    await assignmentsTab.click();
    await assignment.locator('[data-action-id="groups.assignments.event-dialog.open"]').click({
      timeout: 30_000,
    });

    const dialog = page.getByRole('dialog', {
      name: 'Find election event for delegate assignment',
    });
    const selectionStatus = dialog.getByRole('status');
    await expect(dialog.getByText('2 delegates to elect')).toBeVisible();
    await expect(
      dialog.getByText(mode === 'list' ? 'List election' : 'Single election')
    ).toBeVisible();
    const search = dialog.getByRole('textbox', { name: 'Search upcoming events' });
    for (const excludedTitle of [lateTitle, seed.eventTitle]) {
      await search.fill(excludedTitle);
      await expect(dialog.getByText('No upcoming events match the search.')).toBeVisible();
      await expect(dialog.getByText(excludedTitle, { exact: true })).toHaveCount(0);
    }
    await search.fill(alternateTitle);
    await dialog.getByRole('button', { name: alternateTitle, exact: true }).press('Enter');
    await expect(selectionStatus).toHaveText(`Selected event: ${alternateTitle}`);
    await search.fill(sourceTitle);
    await dialog.getByRole('button', { name: sourceTitle, exact: true }).press('Enter');
    await expect(selectionStatus).toHaveText(`Selected event: ${sourceTitle}`);
    await search.fill(lateTitle);
    await expect(dialog.getByRole('button', { name: sourceTitle, exact: true })).toHaveCount(0);
    await expect(selectionStatus).toHaveText(`Selected event: ${sourceTitle}`);
    await dialog.getByRole('button', { name: 'Create election', exact: true }).click();

    await expect(createFlowPage.form.field('event')).toContainText(sourceTitle);
    await expect(createFlowPage.form.field('delegate-assignment')).toContainText(targetTitle, {
      timeout: 30_000,
    });
    if (mode === 'single') {
      await expect(
        createFlowPage.form
          .field('delegate-seat-count')
          .getByText('2 elections will be created, one for each remaining delegate seat.')
      ).toBeVisible();
    }
    await expect(page.locator('#create-invalid-notice')).toBeHidden({ timeout: 30_000 });
    await createFlowPage.submitAndWaitReady();
    await expect
      .poll(
        async () => {
          const rows = await sql`
          select election.election_mode, election.seat_count, election.description
          from public.election
          join public.agenda_item agenda on agenda.id = election.agenda_item_id
          join public.role role on role.id = election.role_id
          where agenda.event_id = ${sourceEventId}::uuid and role.group_id = ${seed.groupId}::uuid
        `;
          const metadata = rows.map(row => parseDelegateElectionMetadata(row.description));
          return {
            modes: rows.map(row => row.election_mode),
            seatCounts: rows.map(row => row.seat_count),
            seatRoles: new Set(metadata.flatMap(assignment => assignment?.seatRoleIds ?? [])).size,
            targetEvents: metadata.map(assignment => assignment?.targetEventId),
            targets: metadata.map(assignment => assignment?.targetGroupId),
          };
        },
        { timeout: 45_000 }
      )
      .toEqual({
        modes: mode === 'list' ? ['list'] : ['single', 'single'],
        seatCounts: mode === 'list' ? [2] : [1, 1],
        seatRoles: 2,
        targetEvents: mode === 'list' ? [targetEventId] : [targetEventId, targetEventId],
        targets: mode === 'list' ? [seed.linkedGroupId] : [seed.linkedGroupId, seed.linkedGroupId],
      });

    await gotoReady(page, groupAssignments);
    await assignmentsTab.click();
    await expect(assignment.getByText('Fully scheduled or completed')).toBeVisible({
      timeout: 30_000,
    });
    const scheduledElection = assignment.getByRole('link', { name: 'To scheduled election' });
    await expect(scheduledElection).toHaveAttribute('href', `/event/${sourceEventId}`);
    await scheduledElection.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/event/${sourceEventId}/?$`));
    await waitForAppReady(page);
  });
}
