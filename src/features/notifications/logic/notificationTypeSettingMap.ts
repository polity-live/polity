/**
 * Maps NotificationType → notification_setting category + key.
 * Used by shouldDispatchNotification() to gate personal notifications
 * against the recipient's preferences.
 */

import type { NotificationType } from '../types/notification.types';
import type { NotificationSettings } from '../types/notification-settings.types';

type SettingCategory =
  | 'groupNotifications'
  | 'eventNotifications'
  | 'amendmentNotifications'
  | 'blogNotifications'
  | 'todoNotifications'
  | 'socialNotifications';

interface SettingPath {
  category: SettingCategory;
  key: string;
}

/**
 * Map from NotificationType to the settings category and boolean key
 * that controls whether the notification should be dispatched.
 *
 * Types not listed here (e.g. system notifications) always dispatch.
 */
export const NOTIFICATION_TYPE_TO_SETTING: Partial<Record<NotificationType, SettingPath>> = {
  // ── Group Notifications ────────────────────────────────────────────
  // Membership
  membership_request: { category: 'groupNotifications', key: 'membershipRequests' },
  membership_approved: { category: 'groupNotifications', key: 'membershipRequests' },
  membership_rejected: { category: 'groupNotifications', key: 'membershipRequests' },
  membership_invite: { category: 'groupNotifications', key: 'membershipInvitations' },
  membership_role_changed: { category: 'groupNotifications', key: 'roleUpdates' },
  membership_withdrawn: { category: 'groupNotifications', key: 'membershipRequests' },
  member_removed: { category: 'groupNotifications', key: 'newMembers' },
  group_invitation_accepted: { category: 'groupNotifications', key: 'membershipInvitations' },
  group_invitation_declined: { category: 'groupNotifications', key: 'membershipInvitations' },
  group_invitation_withdrawn: { category: 'groupNotifications', key: 'membershipInvitations' },
  group_request_withdrawn: { category: 'groupNotifications', key: 'membershipRequests' },

  // Content
  group_new_event: { category: 'groupNotifications', key: 'newEvents' },
  group_event_cohost_invite: { category: 'groupNotifications', key: 'cohostInvitations' },
  group_event_cohost_response: { category: 'groupNotifications', key: 'cohostInvitations' },
  group_workflow_approval: { category: 'groupNotifications', key: 'newRelationships' },
  group_event_assigned: { category: 'groupNotifications', key: 'newEvents' },
  group_new_amendment: { category: 'groupNotifications', key: 'newAmendments' },
  group_amendment_support_confirmed: { category: 'groupNotifications', key: 'newAmendments' },
  group_profile_updated: { category: 'groupNotifications', key: 'profileUpdates' },
  group_new_subscriber: { category: 'groupNotifications', key: 'newSubscribers' },
  group_link_added: { category: 'groupNotifications', key: 'newDocuments' },
  group_link_removed: { category: 'groupNotifications', key: 'newDocuments' },
  group_document_added: { category: 'groupNotifications', key: 'newDocuments' },
  group_document_removed: { category: 'groupNotifications', key: 'newDocuments' },

  // Admin
  group_admin_promoted: { category: 'groupNotifications', key: 'roleUpdates' },
  group_admin_demoted: { category: 'groupNotifications', key: 'roleUpdates' },
  group_access_role_created: { category: 'groupNotifications', key: 'newRoles' },
  group_access_role_deleted: { category: 'groupNotifications', key: 'newRoles' },
  group_access_role_updated: { category: 'groupNotifications', key: 'newRoles' },

  // Todos
  group_todo_assigned: { category: 'groupNotifications', key: 'tasksAssigned' },
  group_todo_created: { category: 'groupNotifications', key: 'newTodos' },
  group_todo_updated: { category: 'groupNotifications', key: 'tasksAssigned' },
  group_process_task_created: { category: 'groupNotifications', key: 'tasksAssigned' },
  group_todo_deleted: { category: 'groupNotifications', key: 'tasksAssigned' },

  // Payments
  group_payment_created: { category: 'groupNotifications', key: 'paymentNotifications' },
  group_payment_deleted: { category: 'groupNotifications', key: 'paymentNotifications' },

  // Relationships
  group_connection_request: { category: 'groupNotifications', key: 'newRelationships' },
  group_connection_approved: { category: 'groupNotifications', key: 'newRelationships' },
  group_connection_rejected: { category: 'groupNotifications', key: 'newRelationships' },

  // Roles & Elections
  group_role_created: { category: 'groupNotifications', key: 'newRoles' },
  group_role_deleted: { category: 'groupNotifications', key: 'newRoles' },
  group_role_assigned: { category: 'groupNotifications', key: 'newRoles' },
  group_role_vacated: { category: 'groupNotifications', key: 'newRoles' },
  group_election_created: { category: 'groupNotifications', key: 'newRoles' },
  group_election_results: { category: 'groupNotifications', key: 'newRoles' },
  group_candidate_added: { category: 'groupNotifications', key: 'newRoles' },

  // ── Event Notifications ────────────────────────────────────────────
  // Participation
  participation_request: { category: 'eventNotifications', key: 'participationRequests' },
  participation_approved: { category: 'eventNotifications', key: 'participationRequests' },
  event_accreditation_decision: { category: 'eventNotifications', key: 'participationRequests' },
  participation_rejected: { category: 'eventNotifications', key: 'participationRequests' },
  participation_invite: { category: 'eventNotifications', key: 'participationInvitations' },
  participation_role_changed: { category: 'eventNotifications', key: 'roleUpdates' },
  participation_withdrawn: { category: 'eventNotifications', key: 'participationRequests' },
  participant_removed: { category: 'eventNotifications', key: 'newParticipants' },
  event_invitation_accepted: { category: 'eventNotifications', key: 'participationInvitations' },
  event_invitation_declined: { category: 'eventNotifications', key: 'participationInvitations' },
  event_request_withdrawn: { category: 'eventNotifications', key: 'participationRequests' },

  // Content
  event_profile_updated: { category: 'eventNotifications', key: 'profileUpdates' },
  event_new_subscriber: { category: 'eventNotifications', key: 'newSubscribers' },
  event_organizer_promoted: { category: 'eventNotifications', key: 'roleUpdates' },
  event_organizer_demoted: { category: 'eventNotifications', key: 'roleUpdates' },
  event_agenda_item_created: { category: 'eventNotifications', key: 'agendaItems' },
  event_agenda_item_updated: { category: 'eventNotifications', key: 'agendaItems' },
  event_agenda_item_assigned: { category: 'eventNotifications', key: 'agendaAssignments' },
  event_agenda_item_unassigned: { category: 'eventNotifications', key: 'agendaAssignments' },
  event_protocol_published: { category: 'eventNotifications', key: 'publishedProtocols' },
  event_todo_created: { category: 'eventNotifications', key: 'newTodos' },
  event_agenda_item_deleted: { category: 'eventNotifications', key: 'agendaItems' },
  event_agenda_item_transferred: { category: 'eventNotifications', key: 'agendaItems' },
  event_change_request_created: { category: 'eventNotifications', key: 'votes' },
  event_schedule_changed: { category: 'eventNotifications', key: 'scheduleChanges' },

  // Elections & Roles
  event_candidate_added: { category: 'eventNotifications', key: 'elections' },
  event_election_started: { category: 'eventNotifications', key: 'elections' },
  event_election_ended: { category: 'eventNotifications', key: 'elections' },
  event_role_created: { category: 'eventNotifications', key: 'roleChanges' },
  event_role_deleted: { category: 'eventNotifications', key: 'roleChanges' },
  event_role_updated: { category: 'eventNotifications', key: 'roleChanges' },
  event_delegates_finalized: { category: 'eventNotifications', key: 'delegateNominations' },
  event_delegate_nominated: { category: 'eventNotifications', key: 'delegateNominations' },

  // Meetings & Speakers
  event_meeting_booked: { category: 'eventNotifications', key: 'meetingBookings' },
  event_meeting_cancelled: { category: 'eventNotifications', key: 'meetingBookings' },
  event_speaker_added: { category: 'eventNotifications', key: 'speakerListAdditions' },
  agenda_item_activated: { category: 'eventNotifications', key: 'votes' },
  voting_phase_started: { category: 'eventNotifications', key: 'votes' },
  voting_phase_ending_soon: { category: 'eventNotifications', key: 'votes' },
  voting_completed: { category: 'eventNotifications', key: 'votes' },
  amendment_forwarded: { category: 'eventNotifications', key: 'votes' },
  election_result: { category: 'eventNotifications', key: 'votes' },
  revote_scheduled: { category: 'eventNotifications', key: 'votes' },
  event_cancelled: { category: 'eventNotifications', key: 'scheduleChanges' },
  agenda_items_reassigned: { category: 'eventNotifications', key: 'agendaItems' },
  amendment_path_recalculation_required: { category: 'eventNotifications', key: 'votes' },

  // ── Amendment Notifications ────────────────────────────────────────
  // Collaboration
  collaboration_request: { category: 'amendmentNotifications', key: 'collaborationRequests' },
  collaboration_approved: { category: 'amendmentNotifications', key: 'collaborationRequests' },
  collaboration_rejected: { category: 'amendmentNotifications', key: 'collaborationRequests' },
  collaboration_invite: { category: 'amendmentNotifications', key: 'collaborationInvitations' },
  collaboration_role_changed: { category: 'amendmentNotifications', key: 'roleUpdates' },
  collaboration_withdrawn: { category: 'amendmentNotifications', key: 'collaborationRequests' },
  collaborator_removed: { category: 'amendmentNotifications', key: 'newCollaborators' },
  collaboration_invitation_accepted: {
    category: 'amendmentNotifications',
    key: 'collaborationInvitations',
  },
  collaboration_invitation_declined: {
    category: 'amendmentNotifications',
    key: 'collaborationInvitations',
  },
  collaboration_request_withdrawn: {
    category: 'amendmentNotifications',
    key: 'collaborationRequests',
  },

  // Content
  amendment_profile_updated: { category: 'amendmentNotifications', key: 'profileUpdates' },
  amendment_new_subscriber: { category: 'amendmentNotifications', key: 'newSubscribers' },
  amendment_owner_promoted: { category: 'amendmentNotifications', key: 'roleUpdates' },
  amendment_owner_demoted: { category: 'amendmentNotifications', key: 'roleUpdates' },
  amendment_role_updated: { category: 'amendmentNotifications', key: 'roleUpdates' },
  amendment_workflow_changed: { category: 'amendmentNotifications', key: 'workflowChanges' },
  amendment_path_advanced: { category: 'amendmentNotifications', key: 'processProgress' },
  amendment_cloned: { category: 'amendmentNotifications', key: 'clones' },
  amendment_group_support: { category: 'amendmentNotifications', key: 'supportingGroups' },
  amendment_target_set: { category: 'amendmentNotifications', key: 'supportingGroups' },
  support_confirmation_required: {
    category: 'amendmentNotifications',
    key: 'supportingGroups',
  },
  support_confirmed: { category: 'amendmentNotifications', key: 'supportingGroups' },
  support_declined: { category: 'amendmentNotifications', key: 'supportingGroups' },
  amendment_comment_added: { category: 'amendmentNotifications', key: 'discussions' },
  amendment_todo_created: { category: 'amendmentNotifications', key: 'newTodos' },

  // Change Requests
  change_request_created: { category: 'amendmentNotifications', key: 'changeRequests' },
  change_request_accepted: { category: 'amendmentNotifications', key: 'changeRequestDecisions' },
  change_request_rejected: { category: 'amendmentNotifications', key: 'changeRequestDecisions' },
  change_request_vote_cast: { category: 'amendmentNotifications', key: 'changeRequests' },
  amendment_version_created: { category: 'amendmentNotifications', key: 'changeRequests' },

  // Voting
  voting_session_started: { category: 'amendmentNotifications', key: 'votingSessions' },
  voting_session_completed: { category: 'amendmentNotifications', key: 'votingSessions' },
  amendment_vote_cast: { category: 'amendmentNotifications', key: 'upvotesDownvotes' },
  amendment_rejected: { category: 'amendmentNotifications', key: 'votingSessions' },

  // ── Blog Notifications ─────────────────────────────────────────────
  blog_new_subscriber: { category: 'blogNotifications', key: 'newSubscribers' },
  blog_vote_cast: { category: 'blogNotifications', key: 'upvotesDownvotes' },
  blog_updated: { category: 'blogNotifications', key: 'profileUpdates' },
  blog_published: { category: 'blogNotifications', key: 'profileUpdates' },
  blog_deleted: { category: 'blogNotifications', key: 'profileUpdates' },
  blog_writer_joined: { category: 'blogNotifications', key: 'newWriters' },
  blog_role_changed: { category: 'blogNotifications', key: 'roleUpdates' },
  blog_comment_added: { category: 'blogNotifications', key: 'comments' },
  blog_writer_request: { category: 'blogNotifications', key: 'writerRequests' },
  blog_writer_invite: { category: 'blogNotifications', key: 'writerInvitations' },
  blog_writer_removed: { category: 'blogNotifications', key: 'newWriters' },
  blog_role_created: { category: 'blogNotifications', key: 'roleUpdates' },
  blog_role_deleted: { category: 'blogNotifications', key: 'roleUpdates' },
  blog_invitation_accepted: { category: 'blogNotifications', key: 'writerInvitations' },
  blog_invitation_declined: { category: 'blogNotifications', key: 'writerInvitations' },
  blog_request_withdrawn: { category: 'blogNotifications', key: 'writerRequests' },
  blog_writer_left: { category: 'blogNotifications', key: 'newWriters' },

  // ── Todo Notifications ─────────────────────────────────────────────
  todo_assigned: { category: 'todoNotifications', key: 'taskAssigned' },
  todo_unassigned: { category: 'todoNotifications', key: 'taskAssigned' },
  todo_updated: { category: 'todoNotifications', key: 'taskUpdated' },
  todo_completed: { category: 'todoNotifications', key: 'taskCompleted' },
  todo_due_soon: { category: 'todoNotifications', key: 'dueDateReminders' },
  todo_overdue: { category: 'todoNotifications', key: 'overdueAlerts' },
  todo_deleted: { category: 'todoNotifications', key: 'taskUpdated' },
  todo_comment_added: { category: 'todoNotifications', key: 'comments' },

  // ── Social Notifications ───────────────────────────────────────────
  new_follower: { category: 'socialNotifications', key: 'newFollowers' },
  profile_mention: { category: 'socialNotifications', key: 'mentions' },
  direct_message: { category: 'socialNotifications', key: 'directMessages' },
  conversation_request: { category: 'socialNotifications', key: 'conversationRequests' },
  conversation_invite: { category: 'socialNotifications', key: 'conversationInvitations' },
  conversation_accepted: { category: 'socialNotifications', key: 'conversationRequests' },
  document_collaborator_invited: {
    category: 'socialNotifications',
    key: 'documentInvitations',
  },
  studio_collaboration_invite: {
    category: 'socialNotifications',
    key: 'documentInvitations',
  },
  studio_collaboration_changed: { category: 'socialNotifications', key: 'documentInvitations' },

  // Statement types
  statement_response: { category: 'socialNotifications', key: 'mentions' },
  statement_mention: { category: 'socialNotifications', key: 'mentions' },
};

/**
 * Check whether a personal notification should be dispatched based on recipient settings.
 *
 * - Entity notifications are ALWAYS dispatched (shared entity log, not gated).
 * - If no mapping exists for the type, returns true (always send).
 * - If settings is null/undefined, returns true (NULL = all defaults = all true).
 * - Otherwise reads the boolean at settings[category][key].
 */
export function shouldDispatchNotification(
  type: NotificationType,
  recipientSettings: NotificationSettings | null | undefined,
  options?: { isEntityNotification?: boolean }
): boolean {
  // Entity notifications always dispatch
  if (options?.isEntityNotification) return true;

  const mapping = NOTIFICATION_TYPE_TO_SETTING[type];
  if (!mapping) return true; // unmapped types always dispatch
  if (!recipientSettings) return true; // NULL = all defaults = all true

  const categorySettings = recipientSettings[mapping.category];
  if (!categorySettings) return true; // NULL category = all true

  const value = (categorySettings as Record<string, boolean>)[mapping.key];
  return value !== false; // undefined or true = dispatch
}
