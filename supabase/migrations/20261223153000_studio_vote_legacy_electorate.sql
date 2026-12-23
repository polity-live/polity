CREATE OR REPLACE FUNCTION public.studio_vote_payload(vid uuid) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
 SELECT jsonb_build_object('id',v.id,'title',v.title,'status',v.status,'majority_type',v.majority_type,
 'eligible', CASE
   WHEN v.electorate_snapshotted_at IS NOT NULL OR v.offline_electorate_size > 0 THEN
     (SELECT count(*) FROM voter WHERE vote_id=vid AND participation_channel IS DISTINCT FROM 'offline') + v.offline_electorate_size
   ELSE greatest(
     (SELECT count(*) FROM voter WHERE vote_id=vid),
     (SELECT count(*) FROM final_choice_decision WHERE vote_id=vid)
       + coalesce((SELECT sum(count) FROM vote_offline_tally WHERE vote_id=vid AND phase='final'), 0)
   )
 END,
 'options',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'label',c.label,'semantic_key',c.semantic_key,
 'indicative',(SELECT count(*) FROM indicative_choice_decision WHERE vote_id=vid AND choice_id=c.id)+coalesce((SELECT sum(count) FROM vote_offline_tally WHERE vote_id=vid AND choice_id=c.id AND phase='indicative'),0),
 'final',(SELECT count(*) FROM final_choice_decision WHERE vote_id=vid AND choice_id=c.id)+coalesce((SELECT sum(count) FROM vote_offline_tally WHERE vote_id=vid AND choice_id=c.id AND phase='final'),0)) ORDER BY c.order_index,c.id) FROM vote_choice c WHERE c.vote_id=vid),'[]')) FROM vote v WHERE v.id=vid;
$$;

-- Refresh the eligible count stored for votes that predate electorate snapshots.
WITH legacy_sources AS (
  SELECT source.source_id, public.studio_vote_payload(source.vote_id)->'eligible' AS eligible
  FROM public.studio_live_source AS source
  JOIN public.vote AS vote ON vote.id = source.vote_id
  WHERE source.source_type = 'vote'
    AND source.payload ? 'results'
    AND vote.electorate_snapshotted_at IS NULL
    AND vote.offline_electorate_size = 0
)
UPDATE public.studio_live_source AS source
SET payload = jsonb_set(source.payload, '{results,eligible}', legacy_sources.eligible),
    updated_at = (extract(epoch FROM statement_timestamp()) * 1000)::bigint
FROM legacy_sources
WHERE source.source_type = 'vote'
  AND source.source_id = legacy_sources.source_id
  AND source.payload #> '{results,eligible}' IS DISTINCT FROM legacy_sources.eligible;
