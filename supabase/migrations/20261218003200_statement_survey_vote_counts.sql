BEGIN;

LOCK TABLE public.statement_survey_vote IN SHARE ROW EXCLUSIVE MODE;

CREATE FUNCTION public.sync_statement_survey_vote_count() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.option_id = NEW.option_id THEN
      RETURN NULL;
    END IF;

    PERFORM id FROM public.statement_survey_option
    WHERE id IN (OLD.option_id, NEW.option_id)
    ORDER BY id
    FOR NO KEY UPDATE;
  END IF;

  IF TG_OP <> 'INSERT' THEN
    UPDATE public.statement_survey_option
    SET vote_count = vote_count - 1
    WHERE id = OLD.option_id;
  END IF;

  IF TG_OP <> 'DELETE' THEN
    UPDATE public.statement_survey_option
    SET vote_count = vote_count + 1
    WHERE id = NEW.option_id;
  END IF;

  RETURN NULL;
END;
$$;

CREATE TRIGGER sync_statement_survey_vote_count
  AFTER INSERT OR UPDATE OF option_id OR DELETE ON public.statement_survey_vote
  FOR EACH ROW EXECUTE FUNCTION public.sync_statement_survey_vote_count();

UPDATE public.statement_survey_option AS survey_option
SET vote_count = counts.total
FROM (
  SELECT candidate.id, count(vote.id)::integer AS total
  FROM public.statement_survey_option AS candidate
  LEFT JOIN public.statement_survey_vote AS vote ON vote.option_id = candidate.id
  GROUP BY candidate.id
) AS counts
WHERE counts.id = survey_option.id
  AND survey_option.vote_count IS DISTINCT FROM counts.total;

REVOKE EXECUTE ON FUNCTION public.sync_statement_survey_vote_count()
  FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
