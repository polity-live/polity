// Entries describe the stored copy emitted by the notification producers.
// A known template is only valid for its own notification type and field.
export const NOTIFICATION_COPY_KEYS: Readonly<
  Record<
    string,
    {
      titleKeys: readonly string[];
      messageKeys: readonly string[];
    }
  >
> = {
  event_accreditation_decision: {
    titleKeys: ['features.notifications.generated.titles.accreditationDecision'],
    messageKeys: [
      'features.notifications.generated.messages.accreditationApproved',
      'features.notifications.generated.messages.accreditationRejected',
      'features.notifications.generated.messages.accreditationRevoked',
    ],
  },
  todo_unassigned: {
    titleKeys: ['features.notifications.generated.titles.todoUnassigned'],
    messageKeys: ['features.notifications.generated.messages.todoUnassigned'],
  },
  event_todo_created: {
    titleKeys: ['features.notifications.generated.titles.linkedTodoCreated'],
    messageKeys: ['features.notifications.generated.messages.linkedTodoCreated'],
  },
  group_todo_created: {
    titleKeys: ['features.notifications.generated.titles.linkedTodoCreated'],
    messageKeys: ['features.notifications.generated.messages.linkedTodoCreated'],
  },
  amendment_todo_created: {
    titleKeys: ['features.notifications.generated.titles.linkedTodoCreated'],
    messageKeys: ['features.notifications.generated.messages.linkedTodoCreated'],
  },
  event_agenda_item_updated: {
    titleKeys: ['features.notifications.generated.titles.agendaItemUpdated'],
    messageKeys: ['features.notifications.generated.messages.agendaItemUpdated'],
  },
  event_agenda_item_assigned: {
    titleKeys: ['features.notifications.generated.titles.agendaItemAssigned'],
    messageKeys: ['features.notifications.generated.messages.agendaItemAssigned'],
  },
  event_agenda_item_unassigned: {
    titleKeys: ['features.notifications.generated.titles.agendaItemUnassigned'],
    messageKeys: [
      'features.notifications.generated.messages.agendaItemUnassigned',
      'features.notifications.generated.messages.agendaItemUnassignedGeneric',
    ],
  },
  group_workflow_approval: {
    titleKeys: ['features.notifications.generated.titles.workflowApproval'],
    messageKeys: [
      'features.notifications.generated.messages.workflowApprovalRequested',
      'features.notifications.generated.messages.workflowApproved',
      'features.notifications.generated.messages.workflowRejected',
    ],
  },
  studio_collaboration_changed: {
    titleKeys: ['features.notifications.generated.titles.studioCollaborationChanged'],
    messageKeys: [
      'features.notifications.generated.messages.studioInvitationAccepted',
      'features.notifications.generated.messages.studioInvitationDeclined',
      'features.notifications.generated.messages.studioCollaborationRemoved',
    ],
  },
  event_protocol_published: {
    titleKeys: ['features.notifications.generated.titles.protocolPublished'],
    messageKeys: ['features.notifications.generated.messages.protocolPublished'],
  },
  group_event_cohost_invite: {
    titleKeys: ['features.notifications.generated.titles.cohostInvite'],
    messageKeys: ['features.notifications.generated.messages.cohostInvite'],
  },
  group_event_cohost_response: {
    titleKeys: ['features.notifications.generated.titles.cohostResponse'],
    messageKeys: [
      'features.notifications.generated.messages.cohostAccepted',
      'features.notifications.generated.messages.cohostDeclined',
      'features.notifications.generated.messages.cohostWithdrawn',
      'features.notifications.generated.messages.cohostEnded',
    ],
  },
  conversation_invite: {
    titleKeys: ['features.notifications.generated.titles.conversationInvite'],
    messageKeys: ['features.notifications.generated.messages.conversationInvite'],
  },
  statement_mention: {
    titleKeys: ['features.notifications.generated.titles.statementMention'],
    messageKeys: ['features.notifications.generated.messages.statementMention'],
  },
  agenda_item_activated: {
    titleKeys: ['generated.inline.0347_agenda_item_activated_bc71111a'],
    messageKeys: ['generated.inline.0348_agendaitemtitle_is_now_active_at_eventtitle_8da6468c'],
  },
  agenda_items_reassigned: {
    titleKeys: ['generated.inline.0362_agenda_items_reassigned_71934d73'],
    messageKeys: ['generated.inline.0363_itemcount_agenda_item_s_from_sourceeventtitle_cc411e44'],
  },
  amendment_cloned: {
    titleKeys: ['generated.inline.0376_amendment_cloned_a6235fba'],
    messageKeys: ['generated.inline.0377_sendername_has_cloned_originalamendmenttitle_9e586236'],
  },
  amendment_comment_added: {
    titleKeys: ['generated.inline.0380_new_comment_392e915c'],
    messageKeys: ['generated.inline.0381_sendername_commented_on_amendmenttitle_b366b64c'],
  },
  amendment_forwarded: {
    titleKeys: ['generated.inline.0355_amendment_forwarded_2dce165c'],
    messageKeys: ['generated.inline.0356_amendmenttitle_has_been_forwarded_from_source_cd3c0755'],
  },
  amendment_group_support: {
    titleKeys: ['generated.inline.0378_group_support_added_2e4869c8'],
    messageKeys: ['generated.inline.0379_groupname_has_added_support_for_amendmenttitl_8eaca2c3'],
  },
  amendment_new_subscriber: {
    titleKeys: ['generated.inline.0282_new_subscriber_325d57f5'],
    messageKeys: ['generated.inline.0397_sendername_has_subscribed_to_amendmenttitle_98ae38ec'],
  },
  amendment_owner_demoted: {
    titleKeys: [
      'generated.inline.0248_demoted_from_owner_2022375c',
      'generated.inline.0250_owner_demoted_cc125907',
    ],
    messageKeys: [
      'generated.inline.0249_you_have_been_demoted_from_owner_of_amendment_5e6a84b9',
      'generated.inline.0251_a_collaborator_has_been_demoted_from_owner_of_bc931d6c',
    ],
  },
  amendment_owner_promoted: {
    titleKeys: [
      'generated.inline.0244_promoted_to_owner_949212e9',
      'generated.inline.0246_owner_promoted_0b242b3c',
    ],
    messageKeys: [
      'generated.inline.0245_you_have_been_promoted_to_owner_of_amendmentt_7a34239d',
      'generated.inline.0247_a_collaborator_has_been_promoted_to_owner_of__783c97f0',
    ],
  },
  amendment_path_advanced: {
    titleKeys: ['generated.inline.0374_path_advanced_7628ccaf'],
    messageKeys: ['generated.inline.0375_amendmenttitle_has_advanced_to_segmentname_f9fba19c'],
  },
  amendment_path_recalculation_required: {
    titleKeys: ['generated.inline.0364_path_recalculation_required_b6c14117'],
    messageKeys: ['generated.inline.0365_the_path_for_amendmenttitle_needs_to_be_recal_e82e4050'],
  },
  amendment_profile_updated: {
    titleKeys: ['generated.inline.0453_amendment_updated_494ef8bc'],
    messageKeys: ['generated.inline.0454_amendmenttitle_has_been_updated_a54424c0'],
  },
  amendment_rejected: {
    titleKeys: ['generated.inline.0457_amendment_rejected_082d510c'],
    messageKeys: ['generated.inline.0458_amendmenttitle_has_been_rejected_value935e_79bef498'],
  },
  amendment_role_updated: {
    titleKeys: ['generated.inline.0418_role_updated_ede48dff'],
    messageKeys: ['features.notifications.generated.messages.amendmentRolePermissionsUpdated'],
  },
  amendment_target_set: {
    titleKeys: ['generated.inline.0455_target_set_c7101ece'],
    messageKeys: ['generated.inline.0456_amendmenttitle_has_been_targeted_at_target_c8b3c9d7'],
  },
  amendment_version_created: {
    titleKeys: ['generated.inline.0390_new_version_created_76d05ffb'],
    messageKeys: ['generated.inline.0391_version_version_of_amendmenttitle_has_been_cr_4705187d'],
  },
  amendment_vote_cast: {
    titleKeys: [
      'features.notifications.generated.titles.amendmentUpvoted',
      'features.notifications.generated.titles.amendmentDownvoted',
    ],
    messageKeys: ['generated.inline.0396_sendername_has_votetype_d_amendmenttitle_8190a4fe'],
  },
  amendment_workflow_changed: {
    titleKeys: ['generated.inline.0372_workflow_status_changed_4185bb6a'],
    messageKeys: ['generated.inline.0373_the_status_of_amendmenttitle_has_changed_to_n_fc1ed128'],
  },
  blog_comment_added: {
    titleKeys: ['generated.inline.0380_new_comment_392e915c'],
    messageKeys: ['generated.inline.0405_sendername_commented_on_blogtitle_eed590c0'],
  },
  blog_deleted: {
    titleKeys: ['generated.inline.0461_blog_deleted_3a34f700'],
    messageKeys: ['generated.inline.0462_blogtitle_has_been_deleted_23f060db'],
  },
  blog_invitation_accepted: {
    titleKeys: ['generated.inline.0436_invitation_accepted_d822e43c'],
    messageKeys: ['generated.inline.0448_sendername_has_accepted_the_invitation_to_wri_bd6ea7ef'],
  },
  blog_invitation_declined: {
    titleKeys: ['generated.inline.0438_invitation_declined_241a5042'],
    messageKeys: ['generated.inline.0449_sendername_has_declined_the_invitation_to_wri_40ee476f'],
  },
  blog_new_subscriber: {
    titleKeys: ['generated.inline.0282_new_subscriber_325d57f5'],
    messageKeys: ['generated.inline.0398_sendername_has_subscribed_to_blogtitle_259cb884'],
  },
  blog_published: {
    titleKeys: ['generated.inline.0463_blog_published_0101bd05'],
    messageKeys: ['generated.inline.0464_blogtitle_has_been_published_2731324a'],
  },
  blog_request_withdrawn: {
    titleKeys: ['generated.inline.0440_request_withdrawn_9f2d0e6d'],
    messageKeys: ['generated.inline.0450_sendername_has_withdrawn_their_request_to_wri_f8892c02'],
  },
  blog_role_changed: {
    titleKeys: [
      'generated.inline.0209_role_changed_08011f35',
      'generated.inline.0418_role_updated_ede48dff',
    ],
    messageKeys: [
      'generated.inline.0403_your_role_in_blogtitle_has_been_changed_to_ne_84c8ab92',
      'generated.inline.0404_a_writer_s_role_in_blogtitle_has_been_changed_a7f65972',
      'generated.inline.0419_the_role_rolename_has_been_updated_in_blogtit_e45a54a8',
    ],
  },
  blog_role_created: {
    titleKeys: ['generated.inline.0266_new_role_created_8d846bec'],
    messageKeys: ['generated.inline.0416_a_new_role_rolename_has_been_created_in_blogt_7fe34f7e'],
  },
  blog_role_deleted: {
    titleKeys: ['generated.inline.0268_role_deleted_ac20674d'],
    messageKeys: ['generated.inline.0417_the_role_rolename_has_been_deleted_from_blogt_1e1cb1e2'],
  },
  blog_updated: {
    titleKeys: ['generated.inline.0459_blog_updated_e86c655d'],
    messageKeys: ['generated.inline.0460_blogtitle_has_been_updated_ae7bafc8'],
  },
  blog_vote_cast: {
    titleKeys: [
      'features.notifications.generated.titles.blogUpvoted',
      'features.notifications.generated.titles.blogDownvoted',
    ],
    messageKeys: ['generated.inline.0399_sendername_has_votetype_d_blogtitle_ebc5ed35'],
  },
  blog_writer_invite: {
    titleKeys: [
      'generated.inline.0408_writer_invitation_99c91770',
      'generated.inline.0410_writer_invited_62b6f8a4',
    ],
    messageKeys: [
      'generated.inline.0409_you_ve_been_invited_to_write_for_blogtitle_9d57fc29',
      'generated.inline.0411_a_writer_invitation_has_been_sent_for_blogtit_5d25a285',
    ],
  },
  blog_writer_joined: {
    titleKeys: [
      'generated.inline.0400_writer_approved_fe632d72',
      'generated.inline.0402_writer_joined_5b6593ed',
    ],
    messageKeys: [
      'generated.inline.0401_you_are_now_a_writer_for_blogtitle_a9a89a7a',
      'features.notifications.generated.messages.writerJoinedNamed',
      'features.notifications.generated.messages.writerJoined',
    ],
  },
  blog_writer_left: {
    titleKeys: ['generated.inline.0451_writer_left_48f8f90a'],
    messageKeys: ['generated.inline.0452_sendername_has_left_blogtitle_c39c4bdf'],
  },
  blog_writer_removed: {
    titleKeys: [
      'generated.inline.0412_removed_from_blog_007ce38f',
      'generated.inline.0414_writer_removed_8255beaa',
    ],
    messageKeys: [
      'generated.inline.0413_you_have_been_removed_from_blogtitle_265a2498',
      'generated.inline.0415_a_writer_has_been_removed_from_blogtitle_331c7578',
    ],
  },
  blog_writer_request: {
    titleKeys: ['generated.inline.0406_writer_request_d8665c58'],
    messageKeys: ['generated.inline.0407_sendername_has_requested_to_write_for_blogtit_ae9447b5'],
  },
  change_request_accepted: {
    titleKeys: ['generated.inline.0384_change_request_accepted_83f8e051'],
    messageKeys: ['generated.inline.0385_your_change_request_for_amendmenttitle_has_be_5f1861a6'],
  },
  change_request_created: {
    titleKeys: ['generated.inline.0382_change_request_created_93edbe54'],
    messageKeys: ['generated.inline.0383_sendername_has_created_a_change_request_for_a_d95b5647'],
  },
  change_request_rejected: {
    titleKeys: ['generated.inline.0386_change_request_rejected_373339dd'],
    messageKeys: ['generated.inline.0387_your_change_request_for_amendmenttitle_has_be_e25d5e42'],
  },
  change_request_vote_cast: {
    titleKeys: ['generated.inline.0388_vote_cast_on_change_request_760f929a'],
    messageKeys: ['generated.inline.0389_sendername_voted_votetype_on_your_change_requ_40cf8f12'],
  },
  collaboration_approved: {
    titleKeys: ['generated.inline.0238_collaboration_approved_d0f11ac2'],
    messageKeys: [
      'generated.inline.0239_your_request_to_collaborate_on_amendmenttitle_f4979b73',
      'features.notifications.generated.messages.amendmentCollaborationApproved',
    ],
  },
  collaboration_invitation_accepted: {
    titleKeys: ['generated.inline.0436_invitation_accepted_d822e43c'],
    messageKeys: ['generated.inline.0445_sendername_has_accepted_the_invitation_to_col_6549ab0a'],
  },
  collaboration_invitation_declined: {
    titleKeys: ['generated.inline.0438_invitation_declined_241a5042'],
    messageKeys: ['generated.inline.0446_sendername_has_declined_the_invitation_to_col_315c818f'],
  },
  collaboration_invite: {
    titleKeys: ['generated.inline.0236_collaboration_invitation_de4beb09'],
    messageKeys: [
      'generated.inline.0237_you_ve_been_invited_to_collaborate_on_amendme_b9f7b5f9',
      'features.notifications.generated.messages.amendmentCollaboratorInvited',
    ],
  },
  collaboration_rejected: {
    titleKeys: ['generated.inline.0240_collaboration_request_rejected_82754325'],
    messageKeys: [
      'generated.inline.0241_your_request_to_collaborate_on_amendmenttitle_8d14ccc9',
      'features.notifications.generated.messages.amendmentCollaborationRejected',
    ],
  },
  collaboration_request: {
    titleKeys: ['generated.inline.0256_collaboration_request_7b6c6e6a'],
    messageKeys: ['generated.inline.0257_sendername_has_requested_to_collaborate_on_am_b7254455'],
  },
  collaboration_request_withdrawn: {
    titleKeys: ['generated.inline.0440_request_withdrawn_9f2d0e6d'],
    messageKeys: ['generated.inline.0447_sendername_has_withdrawn_their_request_to_col_2c7830b5'],
  },
  collaboration_role_changed: {
    titleKeys: ['generated.inline.0209_role_changed_08011f35'],
    messageKeys: [
      'generated.inline.0242_your_role_in_amendmenttitle_has_been_changed__e3006434',
      'generated.inline.0243_a_collaborator_s_role_in_amendmenttitle_has_b_2b1e9b8f',
    ],
  },
  collaboration_withdrawn: {
    titleKeys: ['generated.inline.0254_collaborator_withdrew_0fc0e219'],
    messageKeys: ['generated.inline.0255_sendername_has_withdrawn_from_amendmenttitle_e6cd3e0f'],
  },
  collaborator_removed: {
    titleKeys: ['generated.inline.0252_removed_from_amendment_7a038fd7'],
    messageKeys: [
      'generated.inline.0253_you_have_been_removed_from_amendmenttitle_fbb763d7',
      'features.notifications.generated.messages.amendmentCollaboratorRemoved',
    ],
  },
  conversation_accepted: {
    titleKeys: ['generated.inline.0434_conversation_accepted_77e0a743'],
    messageKeys: ['generated.inline.0435_sendername_accepted_your_conversation_request_fa9622dc'],
  },
  conversation_request: {
    titleKeys: ['generated.inline.0432_conversation_request_cc212486'],
    messageKeys: ['generated.inline.0433_sendername_wants_to_start_a_conversation_with_1cf59fd1'],
  },
  direct_message: {
    titleKeys: ['generated.inline.0430_new_message_1c3b20d3'],
    messageKeys: ['generated.inline.0431_sendername_sent_you_a_message_ad5147cb'],
  },
  document_collaborator_invited: {
    titleKeys: ['generated.inline.0280_document_collaboration_invite_221ebe23'],
    messageKeys: ['generated.inline.0281_you_ve_been_invited_to_collaborate_on_documen_6618794f'],
  },
  election_result: {
    titleKeys: ['generated.inline.0357_election_result_5743abde'],
    messageKeys: [
      'generated.inline.0358_winnername_has_been_elected_as_roletitle_7a95dc81',
      'features.notifications.generated.messages.electionWinners',
      'features.notifications.generated.messages.electionNoWinner',
      'features.notifications.generated.messages.electionRunoffRequired',
      'features.notifications.generated.messages.electionResultRestricted',
    ],
  },
  group_election_results: {
    titleKeys: ['generated.inline.0357_election_result_5743abde'],
    messageKeys: [
      'features.notifications.generated.messages.electionWinners',
      'features.notifications.generated.messages.electionNoWinner',
      'features.notifications.generated.messages.electionRunoffRequired',
      'features.notifications.generated.messages.electionResultRestricted',
    ],
  },
  group_candidate_added: {
    titleKeys: ['features.notifications.generated.titles.candidateNominated'],
    messageKeys: ['features.notifications.generated.messages.candidateNominated'],
  },
  event_agenda_item_created: {
    titleKeys: ['generated.inline.0316_agenda_item_added_712c8f7b'],
    messageKeys: [
      'generated.inline.0317_agendaitemtitle_has_been_added_to_eventtitle_71702300',
      'features.notifications.generated.messages.agendaItemCreated',
    ],
  },
  event_agenda_item_deleted: {
    titleKeys: ['generated.inline.0318_agenda_item_removed_4458fcac'],
    messageKeys: ['generated.inline.0319_agendaitemtitle_has_been_removed_from_eventti_11c4de4d'],
  },
  event_agenda_item_transferred: {
    titleKeys: [
      'generated.inline.0320_agenda_item_moved_a7ce17c2',
      'generated.inline.0316_agenda_item_added_712c8f7b',
    ],
    messageKeys: [
      'features.notifications.generated.messages.agendaItemMovedOut',
      'features.notifications.generated.messages.agendaItemMovedIn',
      'generated.inline.0321_agendaitemtitle_has_been_moved_to_targetevent_96ec27c3',
      'generated.inline.0322_agendaitemtitle_has_been_moved_from_sourceeve_fe2e151c',
    ],
  },
  event_cancelled: {
    titleKeys: ['generated.inline.0361_event_cancelled_b66d2550'],
    messageKeys: [
      'generated.inline.0130_eventtitle_has_been_cancelled_agenda_items_ha_c60a9af6',
      'generated.inline.0131_eventtitle_has_been_cancelled_value2029_a58bcd67',
    ],
  },
  event_candidate_added: {
    titleKeys: [
      'generated.inline.0325_candidate_added_95b4caba',
      'features.notifications.generated.titles.candidateNominated',
    ],
    messageKeys: [
      'generated.inline.0326_candidatename_has_been_added_as_a_candidate_i_73d1d5e0',
      'features.notifications.generated.messages.candidateNominated',
    ],
  },
  event_change_request_created: {
    titleKeys: ['generated.inline.0382_change_request_created_93edbe54'],
    messageKeys: ['generated.inline.0383_sendername_has_created_a_change_request_for_a_d95b5647'],
  },
  event_delegate_nominated: {
    titleKeys: ['generated.inline.0336_delegate_nominated_22807be9'],
    messageKeys: ['generated.inline.0337_you_have_been_nominated_as_a_delegate_for_eve_879cbe4b'],
  },
  event_delegates_finalized: {
    titleKeys: ['generated.inline.0334_delegates_finalized_938f8195'],
    messageKeys: ['generated.inline.0335_delegates_have_been_finalized_for_eventtitle_6f6905a5'],
  },
  event_election_ended: {
    titleKeys: ['generated.inline.0329_election_ended_25c3a9a2'],
    messageKeys: ['generated.inline.0330_voting_has_ended_for_electiontitle_in_eventti_af6cdd32'],
  },
  event_election_started: {
    titleKeys: ['generated.inline.0327_election_started_14c92cd2'],
    messageKeys: ['generated.inline.0328_voting_has_started_for_electiontitle_in_event_dcb2f3c8'],
  },
  event_invitation_accepted: {
    titleKeys: ['generated.inline.0436_invitation_accepted_d822e43c'],
    messageKeys: ['generated.inline.0442_sendername_has_accepted_the_invitation_to_eve_72fe46e9'],
  },
  event_invitation_declined: {
    titleKeys: ['generated.inline.0438_invitation_declined_241a5042'],
    messageKeys: ['generated.inline.0443_sendername_has_declined_the_invitation_to_eve_62c07ce2'],
  },
  event_meeting_booked: {
    titleKeys: ['generated.inline.0338_meeting_booked_4fcb2217'],
    messageKeys: ['generated.inline.0339_sendername_has_booked_a_meeting_with_you_valu_365a4da6'],
  },
  event_meeting_cancelled: {
    titleKeys: ['generated.inline.0340_meeting_cancelled_a5e050bf'],
    messageKeys: ['generated.inline.0341_sendername_has_cancelled_the_meeting_valuec6f_c2ffbabf'],
  },
  event_new_subscriber: {
    titleKeys: ['generated.inline.0282_new_subscriber_325d57f5'],
    messageKeys: ['generated.inline.0346_sendername_has_subscribed_to_eventtitle_3dc01439'],
  },
  event_organizer_demoted: {
    titleKeys: [
      'generated.inline.0312_demoted_from_organizer_0dd7233d',
      'generated.inline.0314_organizer_demoted_a9eca1ad',
    ],
    messageKeys: [
      'generated.inline.0313_you_have_been_demoted_from_organizer_in_event_967565ae',
      'generated.inline.0315_an_organizer_has_been_demoted_in_eventtitle_ae372619',
    ],
  },
  event_organizer_promoted: {
    titleKeys: [
      'generated.inline.0308_promoted_to_organizer_e3da9ef6',
      'generated.inline.0310_organizer_promoted_7fd41cd1',
    ],
    messageKeys: [
      'generated.inline.0309_you_have_been_promoted_to_organizer_in_eventt_ef413b4a',
      'generated.inline.0311_a_participant_has_been_promoted_to_organizer__cff7ef52',
    ],
  },
  event_profile_updated: {
    titleKeys: ['generated.inline.0467_event_updated_55a0d58e'],
    messageKeys: ['generated.inline.0468_eventtitle_has_been_updated_aea70752'],
  },
  event_request_withdrawn: {
    titleKeys: ['generated.inline.0440_request_withdrawn_9f2d0e6d'],
    messageKeys: ['generated.inline.0444_sendername_has_withdrawn_their_request_to_par_96ae53ff'],
  },
  event_role_created: {
    titleKeys: ['generated.inline.0331_role_created_a7153118'],
    messageKeys: ['generated.inline.0332_a_new_role_roletitle_has_been_created_in_even_a725e0ae'],
  },
  event_role_deleted: {
    titleKeys: ['generated.inline.0268_role_deleted_ac20674d'],
    messageKeys: ['generated.inline.0333_the_role_roletitle_has_been_deleted_from_even_aeaf5d1a'],
  },
  event_role_updated: {
    titleKeys: ['generated.inline.0418_role_updated_ede48dff'],
    messageKeys: ['features.notifications.generated.messages.eventRolePermissionsUpdated'],
  },
  event_schedule_changed: {
    titleKeys: ['generated.inline.0323_schedule_changed_592f7245'],
    messageKeys: ['generated.inline.0324_the_schedule_for_eventtitle_has_been_updated_1751533e'],
  },
  event_speaker_added: {
    titleKeys: [
      'generated.inline.0342_added_to_speaker_list_3ddeaeb0',
      'generated.inline.0344_speaker_joined_3dafa9d3',
    ],
    messageKeys: [
      'features.notifications.generated.messages.speakerAssigned',
      'generated.inline.0343_you_have_been_added_to_the_speaker_list_for_e_7fc2d58e',
      'generated.inline.0345_sendername_has_joined_the_speaker_list_for_ev_98195520',
    ],
  },
  group_access_role_created: {
    titleKeys: ['generated.inline.0266_new_role_created_8d846bec'],
    messageKeys: ['generated.inline.0267_a_new_role_rolename_has_been_created_in_group_a1a89e76'],
  },
  group_access_role_deleted: {
    titleKeys: ['generated.inline.0268_role_deleted_ac20674d'],
    messageKeys: ['generated.inline.0269_the_role_rolename_has_been_deleted_from_group_62c600a1'],
  },
  group_access_role_updated: {
    titleKeys: ['generated.inline.0270_role_permissions_updated_36c903a7'],
    messageKeys: ['generated.inline.0271_the_permissions_for_rolename_have_been_update_2c7e86ae'],
  },
  group_admin_demoted: {
    titleKeys: [
      'generated.inline.0262_demoted_to_member_e321df4a',
      'generated.inline.0264_admin_demoted_a12ec36e',
    ],
    messageKeys: [
      'generated.inline.0263_you_have_been_demoted_to_member_in_groupname_93ac4bb5',
      'generated.inline.0265_an_admin_has_been_demoted_to_member_in_groupn_91d6a811',
    ],
  },
  group_admin_promoted: {
    titleKeys: [
      'generated.inline.0258_promoted_to_admin_764d40eb',
      'generated.inline.0260_admin_promoted_8f9557c7',
    ],
    messageKeys: [
      'generated.inline.0259_you_have_been_promoted_to_admin_in_groupname_08dd9e1d',
      'generated.inline.0261_a_member_has_been_promoted_to_admin_in_groupn_1d9a2cef',
    ],
  },
  group_amendment_support_confirmed: {
    titleKeys: ['features.notifications.generated.titles.amendmentSupportConfirmed'],
    messageKeys: [
      'features.notifications.generated.messages.amendmentSupportConfirmedByEvent',
      'features.notifications.generated.messages.amendmentSupportConfirmed',
    ],
  },
  group_connection_approved: {
    titleKeys: ['generated.inline.0294_relationship_approved_6481e419'],
    messageKeys: ['generated.inline.0295_targetgroupname_has_approved_the_relationship_34ae443b'],
  },
  group_connection_rejected: {
    titleKeys: ['generated.inline.0296_relationship_rejected_d79d00f5'],
    messageKeys: ['generated.inline.0297_targetgroupname_has_rejected_the_relationship_7e2ac392'],
  },
  group_connection_request: {
    titleKeys: ['generated.inline.0292_relationship_request_bf705eeb'],
    messageKeys: ['generated.inline.0293_sourcegroupname_has_requested_a_relationshipt_3f6eebc2'],
  },
  group_document_added: {
    titleKeys: ['generated.inline.0276_new_document_added_8dbc99d9'],
    messageKeys: ['generated.inline.0277_a_new_document_documenttitle_has_been_added_t_ad348321'],
  },
  group_document_removed: {
    titleKeys: ['generated.inline.0278_document_removed_e41e9077'],
    messageKeys: ['generated.inline.0279_the_document_documenttitle_has_been_removed_f_66e48723'],
  },
  group_election_created: {
    titleKeys: ['generated.inline.0290_election_created_b057dfe7'],
    messageKeys: ['generated.inline.0291_an_election_has_been_created_for_roletitle_in_8480a7fe'],
  },
  group_event_assigned: {
    titleKeys: ['features.notifications.generated.titles.eventAssignedToGroup'],
    messageKeys: ['features.notifications.generated.messages.eventAssignedToGroup'],
  },
  group_invitation_accepted: {
    titleKeys: ['generated.inline.0436_invitation_accepted_d822e43c'],
    messageKeys: ['generated.inline.0437_sendername_has_accepted_the_invitation_to_joi_b52afbf5'],
  },
  group_invitation_declined: {
    titleKeys: ['generated.inline.0438_invitation_declined_241a5042'],
    messageKeys: ['generated.inline.0439_sendername_has_declined_the_invitation_to_joi_7a23112f'],
  },
  group_invitation_withdrawn: {
    titleKeys: ['features.notifications.generated.titles.groupInvitationWithdrawn'],
    messageKeys: [
      'features.notifications.generated.messages.yourGroupInvitationWithdrawn',
      'features.notifications.generated.messages.groupInvitationWithdrawn',
    ],
  },
  group_link_added: {
    titleKeys: ['generated.inline.0272_new_link_added_e6a39ac7'],
    messageKeys: ['generated.inline.0273_a_new_link_linktitle_has_been_added_to_groupn_6ab72143'],
  },
  group_link_removed: {
    titleKeys: ['generated.inline.0274_link_removed_aa34aee2'],
    messageKeys: ['generated.inline.0275_the_link_linktitle_has_been_removed_from_grou_46c055ec'],
  },
  group_new_amendment: {
    titleKeys: ['generated.inline.0469_new_amendment_8b469d78'],
    messageKeys: [
      'generated.inline.0470_a_new_amendment_amendmenttitle_has_been_linke_cc88882c',
      'features.notifications.generated.messages.groupAmendmentLinked',
    ],
  },
  group_new_event: {
    titleKeys: ['generated.inline.0234_new_event_6396b65c'],
    messageKeys: ['generated.inline.0235_groupname_has_created_a_new_event_eventtitle_152b5c3d'],
  },
  group_new_subscriber: {
    titleKeys: ['generated.inline.0282_new_subscriber_325d57f5'],
    messageKeys: ['generated.inline.0283_sendername_has_subscribed_to_groupname_04d8a8ee'],
  },
  group_payment_created: {
    titleKeys: ['generated.inline.0304_payment_created_3909340c'],
    messageKeys: ['generated.inline.0305_a_new_payment_paymentdescription_has_been_cre_41676a81'],
  },
  group_payment_deleted: {
    titleKeys: ['generated.inline.0306_payment_deleted_3434c3ab'],
    messageKeys: ['generated.inline.0307_the_payment_paymentdescription_has_been_delet_f66608dd'],
  },
  group_process_task_created: {
    titleKeys: ['generated.inline.9001_neuer_auftrag_5f7c1b2a'],
    messageKeys: ['generated.inline.9002_in_groupname_wartet_ein_neuer_auftrag_tasktitle_63c4f1b8'],
  },
  group_profile_updated: {
    titleKeys: ['generated.inline.0465_group_updated_da5298de'],
    messageKeys: ['generated.inline.0466_groupname_has_been_updated_de126c73'],
  },
  group_request_withdrawn: {
    titleKeys: ['generated.inline.0440_request_withdrawn_9f2d0e6d'],
    messageKeys: ['generated.inline.0441_sendername_has_withdrawn_their_request_to_joi_2b63ef1c'],
  },
  group_role_assigned: {
    titleKeys: ['generated.inline.0286_role_assigned_57742acc'],
    messageKeys: ['generated.inline.0287_you_have_been_assigned_to_the_role_roletitle__1fe02da1'],
  },
  group_role_created: {
    titleKeys: ['generated.inline.0266_new_role_created_8d846bec'],
    messageKeys: ['generated.inline.0284_a_new_role_roletitle_has_been_created_in_grou_9e2be697'],
  },
  group_role_deleted: {
    titleKeys: ['generated.inline.0268_role_deleted_ac20674d'],
    messageKeys: ['generated.inline.0285_the_role_roletitle_has_been_deleted_from_grou_4e86ccb0'],
  },
  group_role_vacated: {
    titleKeys: ['generated.inline.0288_role_vacated_4cb5da04'],
    messageKeys: ['generated.inline.0289_you_have_been_removed_from_the_role_roletitle_b27d4056'],
  },
  group_todo_assigned: {
    titleKeys: ['generated.inline.0298_task_assigned_e55fb748'],
    messageKeys: ['generated.inline.0299_you_have_been_assigned_todotitle_in_groupname_11bf8f9d'],
  },
  group_todo_deleted: {
    titleKeys: ['generated.inline.0302_task_deleted_5909bb84'],
    messageKeys: ['generated.inline.0303_the_task_todotitle_in_groupname_has_been_dele_0bfe20e9'],
  },
  group_todo_updated: {
    titleKeys: ['generated.inline.0300_task_updated_1da9a8df'],
    messageKeys: ['generated.inline.0301_the_task_todotitle_in_groupname_has_been_upda_e4cfbf98'],
  },
  member_removed: {
    titleKeys: [
      'generated.inline.0212_removed_from_group_b1e83b77',
      'generated.inline.0214_member_removed_f9078b1f',
    ],
    messageKeys: [
      'generated.inline.0213_you_have_been_removed_from_groupname_e50d8fca',
      'generated.inline.0215_a_member_has_been_removed_from_groupname_7badeb49',
      'features.notifications.generated.messages.guestRemoved',
    ],
  },
  membership_approved: {
    titleKeys: ['generated.inline.0203_membership_approved_a127fbbf'],
    messageKeys: [
      'generated.inline.0204_your_request_to_join_groupname_has_been_appro_8014ede6',
      'generated.inline.0205_a_membership_request_in_groupname_has_been_ap_b9fe8010',
      'features.notifications.generated.messages.guestAccessApproved',
    ],
  },
  membership_invite: {
    titleKeys: ['generated.inline.0201_group_invitation_3afe15fe'],
    messageKeys: [
      'generated.inline.0202_you_ve_been_invited_to_join_groupname_c44a7ef2',
      'features.notifications.generated.messages.guestInvited',
    ],
  },
  membership_rejected: {
    titleKeys: ['generated.inline.0206_membership_request_rejected_9fd79626'],
    messageKeys: [
      'generated.inline.0207_your_request_to_join_groupname_has_been_rejec_27291915',
      'generated.inline.0208_a_membership_request_in_groupname_has_been_re_a1c26341',
    ],
  },
  membership_request: {
    titleKeys: ['generated.inline.0218_membership_request_bbfcdecb'],
    messageKeys: [
      'generated.inline.0219_sendername_has_requested_to_join_groupname_547b42e2',
      'features.notifications.generated.messages.guestAccessRequested',
    ],
  },
  membership_role_changed: {
    titleKeys: ['generated.inline.0209_role_changed_08011f35'],
    messageKeys: [
      'generated.inline.0210_your_role_in_groupname_has_been_changed_to_ne_ba73b7a5',
      'generated.inline.0211_a_member_s_role_in_groupname_has_been_changed_b027577f',
      'features.notifications.generated.messages.guestRoleChanged',
    ],
  },
  membership_withdrawn: {
    titleKeys: ['generated.inline.0216_member_left_group_1978def2'],
    messageKeys: [
      'generated.inline.0217_sendername_has_left_groupname_c75fe974',
      'features.notifications.generated.messages.guestLeft',
    ],
  },
  new_follower: {
    titleKeys: ['generated.inline.0428_new_follower_8b9e650c'],
    messageKeys: ['generated.inline.0429_sendername_started_following_you_0ccde702'],
  },
  participant_removed: {
    titleKeys: ['generated.inline.0228_removed_from_event_3aa364a1'],
    messageKeys: [
      'generated.inline.0229_you_have_been_removed_from_eventtitle_5e3d926a',
      'features.notifications.generated.messages.participantRemoved',
    ],
  },
  participation_approved: {
    titleKeys: ['generated.inline.0222_participation_approved_a6a048de'],
    messageKeys: [
      'generated.inline.0223_your_request_to_participate_in_eventtitle_has_d76fd204',
      'features.notifications.generated.messages.participationApproved',
    ],
  },
  participation_invite: {
    titleKeys: ['generated.inline.0220_event_invitation_1bdc1b8f'],
    messageKeys: ['generated.inline.0221_you_ve_been_invited_to_eventtitle_ab9cba01'],
  },
  participation_rejected: {
    titleKeys: ['generated.inline.0224_participation_request_rejected_7db189bc'],
    messageKeys: [
      'generated.inline.0225_your_request_to_participate_in_eventtitle_has_8b2be205',
      'features.notifications.generated.messages.participationRejected',
    ],
  },
  participation_request: {
    titleKeys: ['generated.inline.0232_participation_request_3e078420'],
    messageKeys: ['generated.inline.0233_sendername_has_requested_to_participate_in_ev_79bdde4c'],
  },
  participation_role_changed: {
    titleKeys: ['generated.inline.0209_role_changed_08011f35'],
    messageKeys: [
      'generated.inline.0226_your_role_in_eventtitle_has_been_changed_to_n_606aa63c',
      'generated.inline.0227_a_participant_s_role_in_eventtitle_has_been_c_c6fa953c',
    ],
  },
  participation_withdrawn: {
    titleKeys: ['generated.inline.0230_participant_withdrew_623502d5'],
    messageKeys: ['generated.inline.0231_sendername_has_withdrawn_from_eventtitle_559e642a'],
  },
  revote_scheduled: {
    titleKeys: ['generated.inline.0359_revote_scheduled_48676dfd'],
    messageKeys: ['generated.inline.0360_a_revote_for_roletitle_has_been_scheduled_for_4e61e14b'],
  },
  support_confirmation_required: {
    titleKeys: ['generated.inline.0366_support_confirmation_required_cb700d6f'],
    messageKeys: ['generated.inline.0367_a_change_was_accepted_on_amendmenttitle_group_f89d78b2'],
  },
  studio_collaboration_invite: {
    titleKeys: ['features.studio.invitationNotificationTitle'],
    messageKeys: ['features.studio.invitationNotificationMessage'],
  },
  support_confirmed: {
    titleKeys: ['generated.inline.0368_support_confirmed_a88de2c8'],
    messageKeys: ['generated.inline.0369_groupname_has_confirmed_their_support_for_ame_2c1855a7'],
  },
  support_declined: {
    titleKeys: ['generated.inline.0370_support_declined_2a207a91'],
    messageKeys: ['generated.inline.0371_groupname_has_withdrawn_their_support_for_ame_b5e2a884'],
  },
  todo_assigned: {
    titleKeys: ['generated.inline.0298_task_assigned_e55fb748'],
    messageKeys: ['generated.inline.0420_you_have_been_assigned_todotitle_dbaf4438'],
  },
  todo_comment_added: {
    titleKeys: ['features.notifications.generated.titles.todoCommentAdded'],
    messageKeys: ['features.notifications.generated.messages.todoCommentAdded'],
  },
  todo_completed: {
    titleKeys: ['generated.inline.0421_task_completed_3ce609d4'],
    messageKeys: ['generated.inline.0422_sendername_has_completed_todotitle_9e80794c'],
  },
  todo_deleted: {
    titleKeys: ['generated.inline.0302_task_deleted_5909bb84'],
    messageKeys: ['generated.inline.0423_sendername_has_deleted_todotitle_d02cf6fe'],
  },
  todo_due_soon: {
    titleKeys: ['generated.inline.0424_task_due_soon_dd4ed377'],
    messageKeys: [
      'generated.inline.0425_todotitle_is_due_in_duein_1da1e709',
      'features.notifications.generated.messages.todoDueWithinDay',
    ],
  },
  todo_overdue: {
    titleKeys: ['generated.inline.0426_task_overdue_a20686e7'],
    messageKeys: ['generated.inline.0427_todotitle_is_overdue_000e6737'],
  },
  todo_updated: {
    titleKeys: [
      'features.notifications.generated.titles.todoClaimed',
      'generated.inline.0300_task_updated_1da9a8df',
    ],
    messageKeys: [
      'features.notifications.generated.messages.todoClaimed',
      'features.notifications.generated.messages.todoUpdated',
    ],
  },
  voting_completed: {
    titleKeys: ['generated.inline.0353_voting_completed_bd48f8ed'],
    messageKeys: ['generated.inline.0354_agendaitemtitle_was_resulttext_acceptvotes_fo_72aa7991'],
  },
  voting_phase_ending_soon: {
    titleKeys: ['generated.inline.0351_voting_ending_soon_dc220907'],
    messageKeys: ['generated.inline.0352_voting_for_agendaitemtitle_ends_in_minutesrem_311fa06c'],
  },
  voting_phase_started: {
    titleKeys: ['generated.inline.0349_voting_has_begun_4b41f90b'],
    messageKeys: ['generated.inline.0350_voting_for_agendaitemtitle_has_started_value5_7499d1f8'],
  },
  voting_session_completed: {
    titleKeys: ['generated.inline.0394_voting_session_completed_e1475ca2'],
    messageKeys: ['generated.inline.0395_voting_has_completed_for_amendmenttitle_b4a46b3a'],
  },
  voting_session_started: {
    titleKeys: ['generated.inline.0392_voting_session_started_91408a23'],
    messageKeys: ['generated.inline.0393_voting_has_started_for_amendmenttitle_fe529a68'],
  },
};
