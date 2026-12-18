BEGIN;

LOCK TABLE public.subscriber IN SHARE ROW EXCLUSIVE MODE;

CREATE FUNCTION public.sync_user_subscriber_count() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  previous_user uuid;
  next_user uuid;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    previous_user := OLD.user_id;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    next_user := NEW.user_id;
  END IF;
  IF previous_user IS NOT DISTINCT FROM next_user THEN
    RETURN NULL;
  END IF;

  PERFORM id FROM public."user"
  WHERE id IN (previous_user, next_user)
  ORDER BY id
  FOR NO KEY UPDATE;

  UPDATE public."user"
  SET subscriber_count = subscriber_count + CASE WHEN id = next_user THEN 1 ELSE -1 END
  WHERE id IN (previous_user, next_user);

  RETURN NULL;
END;
$$;

CREATE TRIGGER sync_user_subscriber_count
  AFTER INSERT OR UPDATE OF user_id OR DELETE ON public.subscriber
  FOR EACH ROW EXECUTE FUNCTION public.sync_user_subscriber_count();

UPDATE public."user" AS profile
SET subscriber_count = counts.total
FROM (
  SELECT candidate.id, count(subscription.id)::integer AS total
  FROM public."user" AS candidate
  LEFT JOIN public.subscriber AS subscription ON subscription.user_id = candidate.id
  GROUP BY candidate.id
) AS counts
WHERE counts.id = profile.id
  AND profile.subscriber_count IS DISTINCT FROM counts.total;

REVOKE EXECUTE ON FUNCTION public.sync_user_subscriber_count()
  FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
