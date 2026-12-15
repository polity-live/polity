-- Preserve the winner previously written into the description by the election UI.
ALTER TABLE public.election ADD COLUMN winner_candidate_id uuid;
ALTER TABLE public.thread ADD COLUMN description_content jsonb;
ALTER TABLE public.dataset ADD COLUMN description_content jsonb;

ALTER TABLE ONLY public.election
    ADD CONSTRAINT election_winner_candidate_id_fkey FOREIGN KEY (winner_candidate_id) REFERENCES public.election_candidate(id) ON DELETE SET NULL;

CREATE FUNCTION public.plain_description_to_rich_text(value text) RETURNS jsonb
    LANGUAGE sql IMMUTABLE STRICT SET search_path TO 'pg_catalog'
    AS $description$
  SELECT jsonb_build_array(jsonb_build_object('type', 'p', 'children',
    jsonb_build_array(jsonb_build_object('text', replace(replace(value, E'\r\n', E'\n'), E'\r', E'\n')))));
$description$;

ALTER TABLE public.todo ALTER COLUMN description TYPE jsonb
    USING public.plain_description_to_rich_text(description);

ALTER TABLE public.agenda_item ALTER COLUMN description TYPE jsonb
    USING public.plain_description_to_rich_text(description);

ALTER TABLE public.election ALTER COLUMN description TYPE jsonb
    USING public.plain_description_to_rich_text(description);

ALTER TABLE public.vote ALTER COLUMN description TYPE jsonb
    USING public.plain_description_to_rich_text(description);

ALTER TABLE public.election_candidate ALTER COLUMN description TYPE jsonb
    USING public.plain_description_to_rich_text(description);

ALTER TABLE public.role ALTER COLUMN description TYPE jsonb
    USING public.plain_description_to_rich_text(description);

ALTER TABLE public.group_workflow ALTER COLUMN description TYPE jsonb
    USING public.plain_description_to_rich_text(description);

ALTER TABLE public.appearance_theme ALTER COLUMN description TYPE jsonb
    USING public.plain_description_to_rich_text(description);

CREATE OR REPLACE FUNCTION public.upsert_election_search_document() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  related_group_id UUID;
  related_event_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.search_document
    WHERE id = public.search_document_id('election', OLD.id);
    RETURN OLD;
  END IF;

  SELECT group_id
  INTO related_group_id
  FROM public.role
  WHERE id = NEW.role_id;

  SELECT event_id
  INTO related_event_id
  FROM public.agenda_item
  WHERE id = NEW.agenda_item_id;

  INSERT INTO public.search_document (
    id,
    entity_type,
    entity_id,
    title,
    subtitle,
    summary,
    search_text,
    visibility,
    group_id,
    card_payload,
    created_at,
    updated_at,
    engagement_score,
    trending_score
  )
  VALUES (
    public.search_document_id('election', NEW.id),
    'election',
    NEW.id,
    coalesce(nullif(NEW.title, ''), 'Election'),
    NEW.status,
    nullif(public.search_document_json_text(NEW.description), ''),
    concat_ws(' ', NEW.title, nullif(public.search_document_json_text(NEW.description), ''), NEW.status, NEW.majority_type, NEW.election_mode),
    coalesce(NEW.visibility, 'public'),
    related_group_id,
    jsonb_build_object(
      'type', 'election',
      'status', NEW.status,
      'agenda_event_id', related_event_id,
      'agenda_item_id', NEW.agenda_item_id,
      'metadata', jsonb_build_object(
        'role_id', NEW.role_id,
        'event_id', related_event_id,
        'agenda_event_id', related_event_id,
        'agenda_item_id', NEW.agenda_item_id,
        'election_mode', NEW.election_mode
      )
    ),
    NEW.created_at,
    NEW.updated_at,
    coalesce(NEW.seat_count, 0) + coalesce(NEW.max_votes, 0),
    CASE WHEN NEW.status IN ('open', 'active') THEN 1 ELSE 0 END
  )
  ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    subtitle = EXCLUDED.subtitle,
    summary = EXCLUDED.summary,
    search_text = EXCLUDED.search_text,
    visibility = EXCLUDED.visibility,
    group_id = EXCLUDED.group_id,
    card_payload = EXCLUDED.card_payload,
    created_at = EXCLUDED.created_at,
    updated_at = EXCLUDED.updated_at,
    engagement_score = EXCLUDED.engagement_score,
    trending_score = EXCLUDED.trending_score;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.upsert_todo_search_document() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.search_document
    WHERE id = public.search_document_id('todo', OLD.id);
    RETURN OLD;
  END IF;

  INSERT INTO public.search_document (
    id,
    entity_type,
    entity_id,
    title,
    subtitle,
    summary,
    search_text,
    visibility,
    owner_user_id,
    group_id,
    card_payload,
    created_at,
    updated_at,
    engagement_score,
    trending_score
  )
  VALUES (
    public.search_document_id('todo', NEW.id),
    'todo',
    NEW.id,
    coalesce(nullif(NEW.title, ''), 'Todo'),
    NEW.status,
    nullif(public.search_document_json_text(NEW.description), ''),
    concat_ws(' ', NEW.title, nullif(public.search_document_json_text(NEW.description), ''), NEW.status, NEW.priority),
    coalesce(NEW.visibility, 'public'),
    NEW.creator_id,
    NEW.group_id,
    jsonb_build_object(
      'type', 'todo',
      'priority', NEW.priority,
      'status', NEW.status,
      'due_at', public.search_document_epoch_ms(NEW.due_date),
      'archived_at', public.search_document_epoch_ms(NEW.archived_at),
      'metadata', jsonb_build_object('event_id', NEW.event_id, 'amendment_id', NEW.amendment_id)
    ),
    NEW.created_at,
    NEW.updated_at,
    CASE
      WHEN NEW.status = 'completed' THEN 0
      WHEN NEW.priority = 'high' THEN 3
      WHEN NEW.priority = 'medium' THEN 2
      ELSE 1
    END,
    CASE
      WHEN NEW.due_date IS NOT NULL AND NEW.completed_at IS NULL THEN 1
      ELSE 0
    END
  )
  ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    subtitle = EXCLUDED.subtitle,
    summary = EXCLUDED.summary,
    search_text = EXCLUDED.search_text,
    visibility = EXCLUDED.visibility,
    owner_user_id = EXCLUDED.owner_user_id,
    group_id = EXCLUDED.group_id,
    card_payload = EXCLUDED.card_payload,
    created_at = EXCLUDED.created_at,
    updated_at = EXCLUDED.updated_at,
    engagement_score = EXCLUDED.engagement_score,
    trending_score = EXCLUDED.trending_score;

  PERFORM public.sync_search_document_topics(
    public.search_document_id('todo', NEW.id),
    NEW.tags
  );
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.studio_refresh_source(kind_name text, sid uuid) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
 DECLARE p jsonb; eid uuid; aid uuid; vid uuid; elid uuid; amid uuid; uid uuid; gid uuid; row_data jsonb; selected_result jsonb;
 BEGIN
 IF sid IS NULL THEN RETURN; END IF;
 CASE kind_name
 WHEN 'event' THEN
  SELECT jsonb_build_object('title',e.title,'status',e.status,'start_time',extract(epoch FROM e.start_date)*1000,'end_time',extract(epoch FROM e.end_date)*1000,'timezone',coalesce(e.timezone,'Europe/Berlin'),'location',concat_ws(' · ',e.location_name,e.city,e.location_type),'organizer',coalesce(g.name,concat_ws(' ',u.first_name,u.last_name)),'image_url',e.image_url,'current_agenda_item_id',e.current_agenda_item_id,'details',e.event_type) INTO p FROM event e LEFT JOIN "group" g ON g.id=e.group_id LEFT JOIN "user" u ON u.id=e.creator_id WHERE e.id=sid;
  eid:=sid;
 WHEN 'agenda_item' THEN
  aid:=sid;
  SELECT a.event_id,to_jsonb(a) INTO eid,row_data FROM agenda_item a WHERE a.id=sid;
  IF row_data IS NOT NULL THEN
   SELECT studio_vote_payload(v.id) INTO selected_result FROM vote v LEFT JOIN agenda_item_change_request cr ON cr.vote_id=v.id AND cr.agenda_item_id=sid WHERE v.agenda_item_id=sid OR cr.agenda_item_id=sid
   ORDER BY CASE WHEN v.status IN ('indicative','final') THEN 0 WHEN cr.status IN ('in-progress','active') THEN 1 WHEN v.purpose='closing' THEN 2 ELSE 3 END,cr.order_index,v.created_at DESC LIMIT 1;
   IF selected_result IS NULL THEN SELECT studio_election_payload(id) INTO selected_result FROM election WHERE agenda_item_id=sid ORDER BY created_at DESC LIMIT 1; END IF;
   SELECT jsonb_build_object('title',row_data->>'title','status',row_data->>'status','type',row_data->>'type','order_index',row_data->'order_index','duration',row_data->'duration',
   'start_time',coalesce(extract(epoch FROM (row_data->>'activated_at')::timestamptz)*1000,extract(epoch FROM (row_data->>'start_time')::timestamptz)*1000,extract(epoch FROM e.start_date)*1000+coalesce((SELECT sum(coalesce(duration,30))*60000 FROM agenda_item a WHERE a.event_id=eid AND a.order_index<(row_data->>'order_index')::int AND coalesce(a.status,'') NOT IN ('withdrawn','cancelled')),0)),
   'end_time',coalesce(extract(epoch FROM (row_data->>'completed_at')::timestamptz)*1000,extract(epoch FROM (row_data->>'end_time')::timestamptz)*1000),
   'timezone',coalesce(e.timezone,'Europe/Berlin'),'result_source_id',selected_result->>'id','result_source_type',CASE WHEN selected_result ? 'election_mode' THEN 'election' WHEN selected_result IS NOT NULL THEN 'vote' ELSE NULL END,'details',coalesce(public.search_document_json_text(row_data->'description'),''),
   'speakers',coalesce((SELECT jsonb_agg(jsonb_build_object('name',concat_ws(' ',u.first_name,u.last_name),'completed',s.completed,'time',s.time,'start_time',extract(epoch FROM s.start_time)*1000,'end_time',extract(epoch FROM s.end_time)*1000) ORDER BY s.order_index,s.id) FROM speaker_list s JOIN "user" u ON u.id=s.user_id WHERE s.agenda_item_id=sid),'[]')) INTO p FROM event e WHERE e.id=eid;
   p:=jsonb_set(p,'{end_time}',coalesce(nullif(p->'end_time','null'),to_jsonb((p->>'start_time')::numeric+coalesce((row_data->>'duration')::numeric,30)*60000),'null'::jsonb));
  END IF;
 WHEN 'vote' THEN
  vid:=sid; SELECT agenda_item_id INTO aid FROM vote WHERE id=sid; SELECT event_id INTO eid FROM agenda_item WHERE id=aid;
  p:=jsonb_build_object('results',studio_vote_payload(sid)); SELECT p||jsonb_build_object('title',title,'status',status,'description',nullif(public.search_document_json_text(description), '')) INTO p FROM vote WHERE id=sid;
 WHEN 'election' THEN
  elid:=sid; SELECT agenda_item_id INTO aid FROM election WHERE id=sid; SELECT event_id INTO eid FROM agenda_item WHERE id=aid;
  p:=jsonb_build_object('results',studio_election_payload(sid)); SELECT p||jsonb_build_object('title',title,'status',status,'description',nullif(public.search_document_json_text(description), '')) INTO p FROM election WHERE id=sid;
 WHEN 'amendment' THEN amid:=sid; SELECT jsonb_build_object('title',a.title,'status',d.editing_mode,'description',a.reason) INTO p FROM amendment a LEFT JOIN document d ON d.id=a.document_id WHERE a.id=sid;
 WHEN 'user' THEN uid:=sid; SELECT jsonb_build_object('title',concat_ws(' ',first_name,last_name),'image_url',avatar,'description',handle) INTO p FROM "user" WHERE id=sid;
 WHEN 'group' THEN gid:=sid; SELECT jsonb_build_object('title',name,'description',description,'image_url',image_url) INTO p FROM "group" WHERE id=sid;
 END CASE;
 IF p IS NULL THEN DELETE FROM studio_live_source WHERE source_type=kind_name AND source_id=sid; RETURN; END IF;
 -- Legacy votes and elections may carry an agenda identifier without a parent row.
 -- Keep their source payload available while linking only existing agenda items.
 IF aid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM agenda_item WHERE id=aid) THEN aid:=NULL; END IF;
 IF eid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM event WHERE id=eid) THEN eid:=NULL; END IF;
 INSERT INTO studio_live_source(source_type,source_id,event_id,agenda_item_id,vote_id,election_id,amendment_id,user_id,group_id,payload,updated_at)
 VALUES(kind_name,sid,eid,aid,vid,elid,amid,uid,gid,p,(extract(epoch FROM clock_timestamp())*1000)::bigint)
 ON CONFLICT(source_type,source_id) DO UPDATE SET event_id=excluded.event_id,agenda_item_id=excluded.agenda_item_id,vote_id=excluded.vote_id,election_id=excluded.election_id,amendment_id=excluded.amendment_id,user_id=excluded.user_id,group_id=excluded.group_id,payload=excluded.payload,updated_at=excluded.updated_at;
 END;
$$;

-- Clear only markers that identify a candidate in their own election.
UPDATE public.election AS e
SET winner_candidate_id = c.id, description = NULL
FROM public.election_candidate AS c
WHERE c.election_id = e.id
  AND e.description #>> '{0,children,0,text}' = 'winner:' || c.id::text;

-- Rebuild the text projection without touching the entity rows.
UPDATE public.search_document AS s
SET summary = nullif(public.search_document_json_text(e.description), ''),
    search_text = concat_ws(' ', e.title, nullif(public.search_document_json_text(e.description), ''), e.status, e.majority_type, e.election_mode)
FROM public.election AS e
WHERE s.id = public.search_document_id('election', e.id);

UPDATE public.search_document AS s
SET summary = nullif(public.search_document_json_text(t.description), ''),
    search_text = concat_ws(' ', t.title, nullif(public.search_document_json_text(t.description), ''), t.status, t.priority)
FROM public.todo AS t
WHERE s.id = public.search_document_id('todo', t.id);
