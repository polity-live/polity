BEGIN;

LOCK TABLE public.blog_support_vote IN SHARE MODE;

WITH current_votes AS (
  SELECT DISTINCT ON (blog_id, user_id) blog_id, vote
  FROM public.blog_support_vote
  ORDER BY blog_id, user_id, created_at DESC, id DESC
), totals AS (
  SELECT candidate.id,
         count(*) FILTER (WHERE current_votes.vote > 0)::integer AS upvotes,
         count(*) FILTER (WHERE current_votes.vote < 0)::integer AS downvotes
  FROM public.blog AS candidate
  LEFT JOIN current_votes ON current_votes.blog_id = candidate.id
  GROUP BY candidate.id
)
UPDATE public.blog
SET upvotes = totals.upvotes,
    downvotes = totals.downvotes,
    supporter_count = totals.upvotes,
    like_count = totals.upvotes
FROM totals
WHERE blog.id = totals.id
  AND (blog.upvotes, blog.downvotes, blog.supporter_count, blog.like_count)
      IS DISTINCT FROM (totals.upvotes, totals.downvotes, totals.upvotes, totals.upvotes);

COMMIT;
