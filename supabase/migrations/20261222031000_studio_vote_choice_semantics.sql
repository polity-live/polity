CREATE OR REPLACE FUNCTION public.studio_vote_payload(vid uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'id', v.id,
    'title', v.title,
    'status', v.status,
    'majority_type', v.majority_type,
    'eligible', (
      SELECT count(*) FROM voter
      WHERE vote_id = vid AND participation_channel = 'online'
    ) + v.offline_electorate_size,
    'options', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'label', c.label,
          'semantic_key', c.semantic_key,
          'indicative', (
            SELECT count(*) FROM indicative_choice_decision
            WHERE vote_id = vid AND choice_id = c.id
          ) + coalesce((
            SELECT sum(count) FROM vote_offline_tally
            WHERE vote_id = vid AND choice_id = c.id AND phase = 'indicative'
          ), 0),
          'final', (
            SELECT count(*) FROM final_choice_decision
            WHERE vote_id = vid AND choice_id = c.id
          ) + coalesce((
            SELECT sum(count) FROM vote_offline_tally
            WHERE vote_id = vid AND choice_id = c.id AND phase = 'final'
          ), 0)
        )
        ORDER BY c.order_index, c.id
      )
      FROM vote_choice c
      WHERE c.vote_id = vid
    ), '[]'::jsonb)
  )
  FROM vote v
  WHERE v.id = vid;
$function$;

-- Update existing outcome payloads without replaying vote workflow triggers.
UPDATE public.studio_live_source AS source
SET payload = jsonb_set(source.payload, '{results}', public.studio_vote_payload(source.vote_id)),
    updated_at = (extract(epoch FROM statement_timestamp()) * 1000)::bigint
WHERE source.source_type = 'vote'
  AND source.payload ? 'results'
  AND EXISTS (
    SELECT 1
    FROM public.vote_choice AS choice
    WHERE choice.vote_id = source.vote_id
      AND choice.semantic_key IS NOT NULL
  );
