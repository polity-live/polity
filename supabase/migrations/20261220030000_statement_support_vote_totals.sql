BEGIN;

LOCK TABLE public.statement_support_vote IN SHARE MODE;

WITH current_votes AS (
  SELECT DISTINCT ON (statement_id, user_id) statement_id, vote
  FROM public.statement_support_vote
  ORDER BY statement_id, user_id, created_at DESC, id DESC
), totals AS (
  SELECT statement.id,
         count(*) FILTER (WHERE current_votes.vote = 1)::integer AS upvotes,
         count(*) FILTER (WHERE current_votes.vote = -1)::integer AS downvotes
  FROM public.statement
  LEFT JOIN current_votes ON current_votes.statement_id = statement.id
  GROUP BY statement.id
)
UPDATE public.statement
SET upvotes = totals.upvotes,
    downvotes = totals.downvotes
FROM totals
WHERE statement.id = totals.id
  AND (statement.upvotes, statement.downvotes) IS DISTINCT FROM (totals.upvotes, totals.downvotes);

COMMIT;
