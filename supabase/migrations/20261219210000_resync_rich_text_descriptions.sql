BEGIN;

-- The text-to-jsonb table rewrites in 20261214030000 did not emit row updates
-- to logical replication. Zero updated its replica schema but kept old values.
-- Re-encode the JSON so large, TOASTed descriptions are also sent in the WAL.
UPDATE public.agenda_item SET description = description::text::jsonb WHERE description IS NOT NULL;
UPDATE public.appearance_theme SET description = description::text::jsonb WHERE description IS NOT NULL;
UPDATE public.election SET description = description::text::jsonb WHERE description IS NOT NULL;
UPDATE public.election_candidate SET description = description::text::jsonb WHERE description IS NOT NULL;
UPDATE public.group_workflow SET description = description::text::jsonb WHERE description IS NOT NULL;
UPDATE public.role SET description = description::text::jsonb WHERE description IS NOT NULL;
UPDATE public.todo SET description = description::text::jsonb WHERE description IS NOT NULL;
UPDATE public.vote SET description = description::text::jsonb WHERE description IS NOT NULL;

COMMIT;
