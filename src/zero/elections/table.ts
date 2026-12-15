import type { MutableJSONValue } from '../shared/helpers';
import { json, table, string, number } from '@rocicorp/zero';

export const election = table('election')
  .columns({
    id: string(),
    agenda_item_id: string().optional(),
    role_id: string().optional(),
    winner_candidate_id: string().optional(),
    title: string().optional(),
    description: json<MutableJSONValue>().optional(),
    status: string().optional(),
    majority_type: string().optional(),
    closing_type: string().optional(),
    closing_duration_seconds: number().optional(),
    closing_end_time: number().optional(),
    visibility: string(),
    ballot_visibility: string(),
    election_mode: string().optional(),
    seat_count: number().optional(),
    max_votes: number(),
    electorate_snapshotted_at: number().optional(),
    offline_electorate_size: number().optional(),
    created_at: number(),
    updated_at: number(),
  })
  .primaryKey('id');

export const electionCandidate = table('election_candidate')
  .columns({
    id: string(),
    election_id: string(),
    user_id: string(),
    name: string().optional(),
    description: json<MutableJSONValue>().optional(),
    image_url: string().optional(),
    status: string(),
    order_index: number().optional(),
    created_at: number(),
  })
  .primaryKey('id');

export const elector = table('elector')
  .columns({
    id: string(),
    election_id: string(),
    user_id: string(),
    participation_channel: string().optional(),
    snapshotted_at: number().optional(),
    created_at: number(),
  })
  .primaryKey('id');

export const indicativeElectorParticipation = table('indicative_elector_participation')
  .columns({
    id: string(),
    election_id: string(),
    user_id: string(),
    elector_id: string().optional(),
    created_at: number(),
  })
  .primaryKey('id');

export const indicativeCandidateSelection = table('indicative_candidate_selection')
  .columns({
    id: string(),
    election_id: string(),
    candidate_id: string(),
    elector_participation_id: string().optional(),
    created_at: number(),
  })
  .primaryKey('id');

export const finalElectorParticipation = table('final_elector_participation')
  .columns({
    id: string(),
    election_id: string(),
    elector_id: string(),
    created_at: number(),
  })
  .primaryKey('id');

export const finalCandidateSelection = table('final_candidate_selection')
  .columns({
    id: string(),
    election_id: string(),
    candidate_id: string(),
    elector_participation_id: string().optional(),
    created_at: number(),
  })
  .primaryKey('id');

export const electionOfflineTally = table('election_offline_tally')
  .columns({
    id: string(),
    election_id: string(),
    phase: string(),
    candidate_id: string(),
    count: number(),
    updated_by_id: string().optional(),
    created_at: number(),
    updated_at: number(),
  })
  .primaryKey('id');
