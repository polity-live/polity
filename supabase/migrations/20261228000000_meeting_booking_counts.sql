BEGIN;

LOCK TABLE public.event_participant IN SHARE ROW EXCLUSIVE MODE;

ALTER TABLE public.event
  ADD COLUMN meeting_booking_counts jsonb DEFAULT '{}'::jsonb NOT NULL;

CREATE FUNCTION public.refresh_meeting_booking_counts(target_event_ids uuid[]) RETURNS void
LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
  -- Serialize refreshes for the same meeting while allowing participant FK checks.
  PERFORM id FROM public.event
  WHERE id = ANY(target_event_ids)
    AND (nullif(meeting_type, '') IS NOT NULL OR meeting_booking_counts <> '{}'::jsonb)
  ORDER BY id FOR NO KEY UPDATE;

  UPDATE public.event AS meeting
  SET meeting_booking_counts = counts.by_instance
  FROM (
    SELECT event.id, coalesce((
      SELECT jsonb_object_agg(per_instance.instance_key, per_instance.total)
      FROM (
        SELECT coalesce(trunc(extract(epoch FROM participant.instance_date) * 1000), 0)::bigint::text AS instance_key,
               count(*) AS total
        FROM public.event_participant AS participant
        WHERE participant.event_id = event.id
          AND participant.user_id <> event.creator_id
          AND nullif(event.meeting_type, '') IS NOT NULL
        GROUP BY 1
      ) AS per_instance
    ), '{}'::jsonb) AS by_instance
    FROM public.event AS event
    WHERE event.id = ANY(target_event_ids)
      AND (nullif(event.meeting_type, '') IS NOT NULL OR event.meeting_booking_counts <> '{}'::jsonb)
  ) AS counts
  WHERE meeting.id = counts.id
    AND meeting.meeting_booking_counts IS DISTINCT FROM counts.by_instance;
END;
$$;

CREATE FUNCTION public.sync_meeting_booking_counts() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF TG_TABLE_NAME = 'event' THEN
    PERFORM public.refresh_meeting_booking_counts(ARRAY[NEW.id]);
  ELSIF TG_OP = 'INSERT' THEN
    PERFORM public.refresh_meeting_booking_counts(ARRAY[NEW.event_id]);
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM public.refresh_meeting_booking_counts(ARRAY[OLD.event_id]);
  ELSIF ROW(OLD.event_id, OLD.user_id, OLD.instance_date)
    IS DISTINCT FROM ROW(NEW.event_id, NEW.user_id, NEW.instance_date) THEN
    PERFORM public.refresh_meeting_booking_counts(ARRAY[OLD.event_id, NEW.event_id]);
  END IF;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.refresh_meeting_booking_counts(uuid[])
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.sync_meeting_booking_counts()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER sync_meeting_booking_counts
  AFTER INSERT OR UPDATE OF event_id, user_id, instance_date OR DELETE ON public.event_participant
  FOR EACH ROW EXECUTE FUNCTION public.sync_meeting_booking_counts();

CREATE TRIGGER sync_meeting_booking_counts_on_event
  AFTER UPDATE OF creator_id, meeting_type ON public.event
  FOR EACH ROW WHEN (OLD.creator_id IS DISTINCT FROM NEW.creator_id OR OLD.meeting_type IS DISTINCT FROM NEW.meeting_type)
  EXECUTE FUNCTION public.sync_meeting_booking_counts();



SELECT public.refresh_meeting_booking_counts(ARRAY(
  SELECT id FROM public.event WHERE nullif(meeting_type, '') IS NOT NULL
));

COMMIT;
