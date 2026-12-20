BEGIN;

LOCK TABLE public.amendment_support_vote IN SHARE MODE;

WITH current_votes AS (
  SELECT DISTINCT ON (amendment_id, user_id) amendment_id, vote
  FROM public.amendment_support_vote
  ORDER BY amendment_id, user_id, created_at DESC, id DESC
), totals AS (
  SELECT amendment.id,
         count(*) FILTER (WHERE current_votes.amendment_id IS NOT NULL
                           AND coalesce(current_votes.vote, 1) > 0)::integer AS upvotes,
         count(*) FILTER (WHERE current_votes.vote < 0)::integer AS downvotes
  FROM public.amendment
  LEFT JOIN current_votes ON current_votes.amendment_id = amendment.id
  GROUP BY amendment.id
)
UPDATE public.amendment
SET upvotes = totals.upvotes,
    downvotes = totals.downvotes
FROM totals
WHERE amendment.id = totals.id
  AND (amendment.upvotes, amendment.downvotes) IS DISTINCT FROM (totals.upvotes, totals.downvotes);

COMMIT;
