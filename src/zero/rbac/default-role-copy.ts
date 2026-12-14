export const DEFAULT_ROLE_DESCRIPTION_KEYS = {
  group: {
    Admin: 'generated.inline.0685_full_group_control_d3256bf2',
    Moderator: 'generated.inline.0686_content_moderation_6f456137',
    Member: 'generated.inline.0687_standard_member_access_8f885847',
  },
  blog: {
    Owner: 'generated.inline.0688_full_blog_control_3d088c6f',
    Writer: 'generated.inline.0689_can_write_and_edit_posts_db54dea6',
  },
  amendment: {
    Author: 'generated.inline.0705_full_amendment_control_1c7c4f92',
    Collaborator: 'generated.inline.0706_can_edit_the_amendment_297b4425',
  },
  event: {
    Organizer: 'generated.inline.0707_event_organizer_with_full_permissions_36e8b4f3',
    Voter: 'generated.inline.0708_event_participant_with_voting_rights_94966362',
    Participant: 'generated.inline.0709_regular_event_participant_2b5345a2',
    Gast: 'generated.inline.0710_guest_participant_for_assembly_events_31390391',
  },
} as const;
