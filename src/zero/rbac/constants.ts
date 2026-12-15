/**
 * RBAC Constants
 *
 * Permission inheritance mappings and default role templates.
 * Ported from db/rbac/constants.ts — no InstantDB dependencies.
 */

import type { ActionType, ResourceType } from './types';
import { DEFAULT_ROLE_DESCRIPTION_KEYS } from './default-role-copy';
import {
  translate as translateText,
  translateWithLanguage,
} from '@/features/shared/hooks/use-translation';

/**
 * Permission inheritance: defines which actions imply other actions.
 * E.g., 'manage' implies 'view', 'create', 'update', 'delete'.
 */
export const PERMISSION_IMPLIES: Partial<Record<ActionType, ActionType[]>> = {
  manage: ['view', 'create', 'update', 'delete'],
  moderate: ['view'],
  manage_members: ['view', 'invite_members'],
  manage_roles: ['view'],
  manage_participants: ['view'],
  manage_speakers: ['view'],
  manage_votes: ['view'],
  speak: ['view'],
  manageNotifications: ['viewNotifications'],
};

/** Actions that satisfy an entity's canonical `view` permission. */
export const VIEW_IMPLYING_ACTIONS = [
  'view',
  ...Object.entries(PERMISSION_IMPLIES)
    .filter(([, impliedActions]) => impliedActions?.includes('view'))
    .map(([action]) => action),
] as readonly ActionType[];

/**
 * Default role templates for new groups.
 * These can be used to auto-generate roles when a group is created.
 */
export const DEFAULT_GROUP_ROLES = [
  {
    name: 'Admin',
    get description() {
      return translateWithLanguage('en', DEFAULT_ROLE_DESCRIPTION_KEYS.group.Admin);
    },
    default_request_role: false,
    default_invite_role: false,
    permissions: [
      { resource: 'agendaItems' as ResourceType, action: 'manage' as ActionType },
      { resource: 'amendments' as ResourceType, action: 'manage' as ActionType },
      { resource: 'blogs' as ResourceType, action: 'manage' as ActionType },
      { resource: 'blogs' as ResourceType, action: 'view' as ActionType },
      { resource: 'elections' as ResourceType, action: 'manage' as ActionType },
      { resource: 'events' as ResourceType, action: 'manage' as ActionType },
      { resource: 'groupDatasets' as ResourceType, action: 'manage' as ActionType },
      { resource: 'groupDatasets' as ResourceType, action: 'view' as ActionType },
      { resource: 'groupDocuments' as ResourceType, action: 'manage' as ActionType },
      { resource: 'groupDocuments' as ResourceType, action: 'view' as ActionType },
      { resource: 'groupLinks' as ResourceType, action: 'manage' as ActionType },
      { resource: 'groupLinks' as ResourceType, action: 'view' as ActionType },
      { resource: 'groupMemberships' as ResourceType, action: 'manage' as ActionType },
      {
        resource: 'groupNotifications' as ResourceType,
        action: 'manageNotifications' as ActionType,
      },
      {
        resource: 'groupNotifications' as ResourceType,
        action: 'viewNotifications' as ActionType,
      },
      { resource: 'groupPayments' as ResourceType, action: 'manage' as ActionType },
      { resource: 'groupPayments' as ResourceType, action: 'view' as ActionType },
      { resource: 'projects' as ResourceType, action: 'manage' as ActionType },
      { resource: 'groupRoles' as ResourceType, action: 'manage' as ActionType },
      { resource: 'groupThemes' as ResourceType, action: 'manage' as ActionType },
      { resource: 'groupThemes' as ResourceType, action: 'view' as ActionType },
      { resource: 'groupRelationships' as ResourceType, action: 'manage' as ActionType },
      { resource: 'groupRelationships' as ResourceType, action: 'view' as ActionType },
      { resource: 'groupAccessRoles' as ResourceType, action: 'manage' as ActionType },
      { resource: 'groups' as ResourceType, action: 'manage' as ActionType },
      { resource: 'groups' as ResourceType, action: 'view' as ActionType },
      { resource: 'groupTodos' as ResourceType, action: 'manage' as ActionType },
      { resource: 'groupTodos' as ResourceType, action: 'view' as ActionType },
      { resource: 'messages' as ResourceType, action: 'manage' as ActionType },
    ],
  },
  {
    name: 'Moderator',
    get description() {
      return translateWithLanguage('en', DEFAULT_ROLE_DESCRIPTION_KEYS.group.Moderator);
    },
    default_request_role: false,
    default_invite_role: false,
    permissions: [
      { resource: 'events' as ResourceType, action: 'manage' as ActionType },
      {
        resource: 'groupNotifications' as ResourceType,
        action: 'viewNotifications' as ActionType,
      },
    ],
  },
  {
    name: 'Member',
    get description() {
      return translateWithLanguage('en', DEFAULT_ROLE_DESCRIPTION_KEYS.group.Member);
    },
    default_request_role: true,
    default_invite_role: true,
    permissions: [
      { resource: 'groups' as ResourceType, action: 'view' as ActionType },
      { resource: 'amendments' as ResourceType, action: 'create' as ActionType },
      {
        resource: 'groupNotifications' as ResourceType,
        action: 'viewNotifications' as ActionType,
      },
      { resource: 'messages' as ResourceType, action: 'manage' as ActionType },
    ],
  },
];

/**
 * Default role templates for blogs.
 */
export const DEFAULT_BLOG_ROLES = [
  {
    name: 'Owner',
    get description() {
      return translateWithLanguage('en', DEFAULT_ROLE_DESCRIPTION_KEYS.blog.Owner);
    },
    permissions: [
      { resource: 'blogs' as ResourceType, action: 'manage' as ActionType },
      { resource: 'blogBloggers' as ResourceType, action: 'manage' as ActionType },
      { resource: 'notifications' as ResourceType, action: 'manageNotifications' as ActionType },
      { resource: 'notifications' as ResourceType, action: 'viewNotifications' as ActionType },
    ],
  },
  {
    name: 'Writer',
    get description() {
      return translateWithLanguage('en', DEFAULT_ROLE_DESCRIPTION_KEYS.blog.Writer);
    },
    permissions: [
      { resource: 'blogs' as ResourceType, action: 'view' as ActionType },
      { resource: 'blogs' as ResourceType, action: 'update' as ActionType },
      { resource: 'notifications' as ResourceType, action: 'viewNotifications' as ActionType },
    ],
  },
];

/**
 * Available action rights for amendment-scoped roles.
 * This is the single source of truth for amendment collaborator permissions.
 */
export const AMENDMENT_ACTION_RIGHTS = [
  {
    resource: 'amendments' as ResourceType,
    action: 'manage' as ActionType,
    get label() {
      return translateText('generated.inline.0690_manage_amendment_7d54584e');
    },
  },
  {
    resource: 'amendments' as ResourceType,
    action: 'view' as ActionType,
    get label() {
      return translateText('generated.inline.0691_view_amendment_42f008b5');
    },
  },
  {
    resource: 'amendments' as ResourceType,
    action: 'update' as ActionType,
    get label() {
      return translateText('generated.inline.0693_update_amendment_9b8d4830');
    },
  },
  {
    resource: 'amendments' as ResourceType,
    action: 'delete' as ActionType,
    get label() {
      return translateText('generated.inline.0694_delete_amendment_82c674a0');
    },
  },
  {
    resource: 'amendments' as ResourceType,
    action: 'vote' as ActionType,
    get label() {
      return translateText('generated.inline.0695_vote_on_amendment_fb12d164');
    },
  },
  {
    resource: 'documents' as ResourceType,
    action: 'update' as ActionType,
    get label() {
      return translateText('generated.inline.0698_edit_document_d56ae084');
    },
  },
  {
    resource: 'threads' as ResourceType,
    action: 'create' as ActionType,
    get label() {
      return translateText('generated.inline.0699_create_threads_e706fc17');
    },
  },
  {
    resource: 'threads' as ResourceType,
    action: 'update' as ActionType,
    get label() {
      return translateText('generated.inline.0700_update_threads_aa8b062c');
    },
  },
  {
    resource: 'threads' as ResourceType,
    action: 'delete' as ActionType,
    get label() {
      return translateText('generated.inline.0701_delete_threads_dd7b0100');
    },
  },
  {
    resource: 'notifications' as ResourceType,
    action: 'manageNotifications' as ActionType,
    get label() {
      return translateText('generated.inline.0040_manage_notifications_32133a0a');
    },
  },
  {
    resource: 'notifications' as ResourceType,
    action: 'viewNotifications' as ActionType,
    get label() {
      return translateText('generated.inline.0039_view_notifications_26280ee0');
    },
  },
] as const;

/**
 * Default role templates for amendments.
 */
export const DEFAULT_AMENDMENT_ROLES = [
  {
    name: 'Author',
    get description() {
      return translateWithLanguage('en', DEFAULT_ROLE_DESCRIPTION_KEYS.amendment.Author);
    },
    permissions: AMENDMENT_ACTION_RIGHTS.map(({ resource, action }) => ({ resource, action })),
  },
  {
    name: 'Collaborator',
    get description() {
      return translateWithLanguage('en', DEFAULT_ROLE_DESCRIPTION_KEYS.amendment.Collaborator);
    },
    permissions: [
      { resource: 'amendments' as ResourceType, action: 'view' as ActionType },
      { resource: 'amendments' as ResourceType, action: 'update' as ActionType },
      { resource: 'notifications' as ResourceType, action: 'viewNotifications' as ActionType },
    ],
  },
];

/**
 * Default role templates for events.
 */
export const DEFAULT_EVENT_ROLES = [
  {
    name: 'Organizer',
    get description() {
      return translateWithLanguage('en', DEFAULT_ROLE_DESCRIPTION_KEYS.event.Organizer);
    },
    default_request_role: false,
    default_invite_role: false,
    assignee_kind: 'member' as const,
    permissions: [
      { resource: 'events' as ResourceType, action: 'view' as ActionType },
      { resource: 'events' as ResourceType, action: 'update' as ActionType },
      { resource: 'events' as ResourceType, action: 'delete' as ActionType },
      { resource: 'events' as ResourceType, action: 'manage' as ActionType },
      { resource: 'events' as ResourceType, action: 'manage_participants' as ActionType },
      { resource: 'events' as ResourceType, action: 'manage_speakers' as ActionType },
      { resource: 'events' as ResourceType, action: 'manage_votes' as ActionType },
      { resource: 'events' as ResourceType, action: 'speak' as ActionType },
      { resource: 'events' as ResourceType, action: 'active_voting' as ActionType },
      { resource: 'events' as ResourceType, action: 'passive_voting' as ActionType },
      { resource: 'agendaItems' as ResourceType, action: 'create' as ActionType },
      { resource: 'agendaItems' as ResourceType, action: 'update' as ActionType },
      { resource: 'agendaItems' as ResourceType, action: 'delete' as ActionType },
      { resource: 'agendaItems' as ResourceType, action: 'manage' as ActionType },
      {
        resource: 'notifications' as ResourceType,
        action: 'manageNotifications' as ActionType,
      },
      {
        resource: 'notifications' as ResourceType,
        action: 'viewNotifications' as ActionType,
      },
    ],
  },
  {
    name: 'Voter',
    get description() {
      return translateWithLanguage('en', DEFAULT_ROLE_DESCRIPTION_KEYS.event.Voter);
    },
    default_request_role: false,
    default_invite_role: false,
    assignee_kind: 'member' as const,
    permissions: [
      { resource: 'events' as ResourceType, action: 'view' as ActionType },
      { resource: 'events' as ResourceType, action: 'active_voting' as ActionType },
      { resource: 'events' as ResourceType, action: 'speak' as ActionType },
      {
        resource: 'notifications' as ResourceType,
        action: 'viewNotifications' as ActionType,
      },
    ],
  },
  {
    name: 'Participant',
    get description() {
      return translateWithLanguage('en', DEFAULT_ROLE_DESCRIPTION_KEYS.event.Participant);
    },
    default_request_role: true,
    default_invite_role: true,
    assignee_kind: 'member' as const,
    permissions: [
      { resource: 'events' as ResourceType, action: 'view' as ActionType },
      { resource: 'events' as ResourceType, action: 'active_voting' as ActionType },
      { resource: 'events' as ResourceType, action: 'passive_voting' as ActionType },
      { resource: 'events' as ResourceType, action: 'speak' as ActionType },
      {
        resource: 'notifications' as ResourceType,
        action: 'viewNotifications' as ActionType,
      },
    ],
  },
];

export const DEFAULT_ASSEMBLY_EVENT_GUEST_ROLE = {
  name: 'Gast',
  get description() {
    return translateWithLanguage('en', DEFAULT_ROLE_DESCRIPTION_KEYS.event.Gast);
  },
  default_request_role: true,
  default_invite_role: true,
  assignee_kind: 'guest' as const,
  permissions: [
    { resource: 'events' as ResourceType, action: 'view' as ActionType },
    {
      resource: 'notifications' as ResourceType,
      action: 'viewNotifications' as ActionType,
    },
  ],
} as const;

/**
 * Available action rights for group membership management UI.
 * Used to display permission options when creating or editing roles.
 * Sorted alphabetically by resource, then by action (manage before view).
 */
export const GROUP_ACTION_RIGHTS = [
  // agendaItems
  {
    resource: 'agendaItems',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0711_manage_agenda_items_3fd07330');
    },
  },
  // amendments
  {
    resource: 'amendments',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0712_manage_amendments_cba10b00');
    },
  },
  {
    resource: 'amendments',
    action: 'create',
    get label() {
      return translateText('generated.inline.0692_create_amendment_69f55168');
    },
  },
  // blogs
  {
    resource: 'blogs',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0714_manage_blogs_037c6223');
    },
  },
  {
    resource: 'blogs',
    action: 'view',
    get label() {
      return translateText('generated.inline.0715_view_blogs_66e2af49');
    },
  },
  // elections
  {
    resource: 'elections',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0717_manage_elections_5a389c45');
    },
  },
  // events
  {
    resource: 'events',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0718_manage_events_90a2cf72');
    },
  },
  // groupDocuments
  {
    resource: 'groupDatasets',
    action: 'manage',
    get label() {
      return translateText('features.groups.datasets.manageDatasets', 'Manage datasets');
    },
  },
  {
    resource: 'groupDatasets',
    action: 'view',
    get label() {
      return translateText('features.groups.datasets.viewDatasets', 'View datasets');
    },
  },
  // groupDocuments
  {
    resource: 'groupDocuments',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0721_manage_documents_6a3b8033');
    },
  },
  {
    resource: 'groupDocuments',
    action: 'view',
    get label() {
      return translateText('generated.inline.0722_view_documents_f5f5d899');
    },
  },
  // groupLinks
  {
    resource: 'groupLinks',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0723_manage_links_2f0a05cf');
    },
  },
  {
    resource: 'groupLinks',
    action: 'view',
    get label() {
      return translateText('generated.inline.0724_view_links_104adf3c');
    },
  },
  // groupMemberships
  {
    resource: 'groupMemberships',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0725_manage_members_0fa9d904');
    },
  },
  // groupNotifications
  {
    resource: 'groupNotifications',
    action: 'manageNotifications',
    get label() {
      return translateText('generated.inline.0040_manage_notifications_32133a0a');
    },
  },
  {
    resource: 'groupNotifications',
    action: 'viewNotifications',
    get label() {
      return translateText('generated.inline.0039_view_notifications_26280ee0');
    },
  },
  // groupPayments
  {
    resource: 'groupPayments',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0727_manage_payments_0ed16f23');
    },
  },
  {
    resource: 'groupPayments',
    action: 'view',
    get label() {
      return translateText('generated.inline.0728_view_payments_5b9306d2');
    },
  },
  // groupRoles
  {
    resource: 'groupRoles',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0729_manage_incumbents_c3778a3e');
    },
  },
  // groupRelationships
  {
    resource: 'groupRelationships',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0731_manage_group_relationships_5ad9c80c');
    },
  },
  {
    resource: 'groupRelationships',
    action: 'view',
    get label() {
      return translateText('generated.inline.0732_view_group_relationships_45ef1eb8');
    },
  },
  // groupAccessRoles
  {
    resource: 'groupAccessRoles',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0012_manage_roles_5f9b8531');
    },
  },
  // groups
  {
    resource: 'groups',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0734_manage_group_settings_baaa58bf');
    },
  },
  {
    resource: 'groups',
    action: 'view',
    get label() {
      return translateText('generated.inline.0735_view_group_715a7e9b');
    },
  },
  // groupThemes
  {
    resource: 'projects',
    action: 'manage',
    get label() {
      return translateText('features.studio.manageProjects', 'Manage group studio projects');
    },
  },
  {
    resource: 'projects',
    action: 'view',
    get label() {
      return translateText('features.studio.viewProjects', 'View group studio projects');
    },
  },
  {
    resource: 'groupThemes',
    action: 'manage',
    get label() {
      return translateText('features.groups.themes.manageThemes', 'Manage group themes');
    },
  },
  {
    resource: 'groupThemes',
    action: 'view',
    get label() {
      return translateText('features.groups.themes.viewThemes', 'View group themes');
    },
  },
  // groupTodos
  {
    resource: 'groupTodos',
    action: 'manage',
    get label() {
      return translateText('features.groups.actionRights.manageTodos');
    },
  },
  {
    resource: 'groupTodos',
    action: 'view',
    get label() {
      return translateText('features.groups.actionRights.viewTodos');
    },
  },
  // messages
  {
    resource: 'messages',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0738_manage_messages_df85be10');
    },
  },
] as const;

export const BLOG_ACTION_RIGHTS = [
  {
    resource: 'blogs',
    action: 'view',
    get label() {
      return translateText('generated.inline.0715_view_blogs_66e2af49');
    },
  },
  {
    resource: 'blogs',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0714_manage_blogs_037c6223');
    },
  },
  {
    resource: 'blogs',
    action: 'update',
    get label() {
      return translateText('generated.inline.0036_update_blog_09ea894c');
    },
  },
  {
    resource: 'blogs',
    action: 'delete',
    get label() {
      return translateText('generated.inline.0037_delete_blog_9c6feb0f');
    },
  },
  {
    resource: 'blogBloggers',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0038_manage_bloggers_58827569');
    },
  },
  {
    resource: 'notifications',
    action: 'viewNotifications',
    get label() {
      return translateText('generated.inline.0039_view_notifications_26280ee0');
    },
  },
  {
    resource: 'notifications',
    action: 'manageNotifications',
    get label() {
      return translateText('generated.inline.0040_manage_notifications_32133a0a');
    },
  },
] as const;

export const EVENT_ACTION_RIGHTS = [
  {
    resource: 'events',
    action: 'view',
    get label() {
      return translateText('generated.inline.0720_view_events_a77e6dec');
    },
  },
  {
    resource: 'agendaItems',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0711_manage_agenda_items_3fd07330');
    },
  },
  {
    resource: 'elections',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0717_manage_elections_5a389c45');
    },
  },
  {
    resource: 'events',
    action: 'manage',
    get label() {
      return translateText('generated.inline.0718_manage_events_90a2cf72');
    },
  },
  {
    resource: 'events',
    action: 'manage_participants',
    get label() {
      return translateText('generated.inline.0719_manage_event_participants_46fc1417');
    },
  },
  {
    resource: 'events',
    action: 'manage_speakers',
    get label() {
      return translateText('generated.inline.0099_manage_speakers_7c299ed7');
    },
  },
  {
    resource: 'events',
    action: 'manage_votes',
    get label() {
      return translateText('generated.inline.0100_manage_votes_48682559');
    },
  },
  {
    resource: 'events',
    action: 'minutes',
    get label() {
      return translateText('features.events.protocol.permission');
    },
  },
  {
    resource: 'events',
    action: 'speak',
    get label() {
      return translateText('generated.inline.0101_speak_in_events_47b45d28');
    },
  },
  {
    resource: 'events',
    action: 'active_voting',
    get label() {
      return translateText('generated.inline.0102_active_voting_rights_c85cd127');
    },
  },
  {
    resource: 'events',
    action: 'passive_voting',
    get label() {
      return translateText('generated.inline.0103_passive_voting_rights_can_be_candidate_c6e8a741');
    },
  },
] as const;
