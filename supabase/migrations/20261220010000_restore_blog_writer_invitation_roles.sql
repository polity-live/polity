-- Older editor invitations and their acceptances could be saved without a role.
WITH writer_roles AS (
  SELECT r.blog_id, (array_agg(r.id))[1] AS role_id
  FROM public.role AS r
  WHERE r.scope = 'blog'
    AND r.name = 'Writer'
    AND r.assignment_mode = 'assigned'
    AND EXISTS (
      SELECT 1
      FROM public.action_right AS ar
      WHERE ar.role_id = r.id
        AND ar.blog_id = r.blog_id
        AND ar.resource = 'blogs'
        AND ar.action = 'update'
    )
  GROUP BY r.blog_id
  HAVING count(*) = 1
)
UPDATE public.blog_blogger AS entry
SET role_id = writer_roles.role_id
FROM writer_roles
WHERE entry.blog_id = writer_roles.blog_id
  AND entry.status IN ('invited', 'writer')
  AND entry.role_id IS NULL;
