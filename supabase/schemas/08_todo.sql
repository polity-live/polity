-- 08_todo.sql: canonical current definitions; historical upgrades are not replayed.

CREATE TABLE public.todo (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text,
    description jsonb,
    status text,
    priority text,
    due_date timestamp with time zone,
    completed_at timestamp with time zone,
    archived_at timestamp with time zone,
    tags jsonb,
    visibility text DEFAULT 'public'::text NOT NULL,
    creator_id uuid NOT NULL,
    group_id uuid,
    event_id uuid,
    amendment_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    tutorial_run_id uuid,
    CONSTRAINT todo_pkey PRIMARY KEY (id)
);

CREATE TABLE public.todo_activity (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    todo_id uuid NOT NULL,
    actor_id uuid,
    subject_user_id uuid,
    action text NOT NULL,
    severity text NOT NULL,
    changes jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT todo_activity_action_check CHECK ((action = ANY (ARRAY['created'::text, 'updated'::text, 'assigned'::text, 'unassigned'::text, 'archived'::text, 'unarchived'::text]))),
    CONSTRAINT todo_activity_changes_check CHECK ((jsonb_typeof(changes) = 'array'::text)),
    CONSTRAINT todo_activity_severity_check CHECK ((severity = ANY (ARRAY['normal'::text, 'high'::text]))),
    CONSTRAINT todo_activity_pkey PRIMARY KEY (id)
);

CREATE TABLE public.todo_assignment (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    todo_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role text,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT todo_assignment_pkey PRIMARY KEY (id)
);

ALTER TABLE public.todo ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.todo_activity ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.todo_assignment ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_todo_active_status ON public.todo USING btree (status) WHERE (archived_at IS NULL);

CREATE INDEX idx_todo_activity_todo_severity_created ON public.todo_activity USING btree (todo_id, severity, created_at DESC);

CREATE INDEX idx_todo_archived_at ON public.todo USING btree (archived_at DESC) WHERE (archived_at IS NOT NULL);

CREATE INDEX idx_todo_amendment ON public.todo USING btree (amendment_id) WHERE (amendment_id IS NOT NULL);

CREATE INDEX idx_todo_assignment_todo ON public.todo_assignment USING btree (todo_id);

CREATE INDEX idx_todo_assignment_user ON public.todo_assignment USING btree (user_id);

CREATE INDEX idx_todo_creator ON public.todo USING btree (creator_id);

CREATE INDEX idx_todo_event ON public.todo USING btree (event_id) WHERE (event_id IS NOT NULL);

CREATE INDEX idx_todo_group ON public.todo USING btree (group_id);

CREATE INDEX idx_todo_status ON public.todo USING btree (status);

CREATE INDEX todo_tutorial_run_id_idx ON public.todo USING btree (tutorial_run_id);

CREATE POLICY service_role_all ON public.todo TO service_role USING (true);

CREATE POLICY service_role_all ON public.todo_activity TO service_role USING (true);

CREATE POLICY service_role_all ON public.todo_assignment TO service_role USING (true);


-- The scheduler only starts processing due dates from the first deployment.
CREATE TABLE public.todo_reminder_schedule (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    active_from timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.todo_reminder_schedule (singleton) VALUES (true) ON CONFLICT DO NOTHING;

CREATE TABLE public.todo_reminder_delivery (
    todo_id uuid NOT NULL REFERENCES public.todo(id) ON DELETE CASCADE,
    due_at timestamptz NOT NULL,
    recipient_id uuid NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('todo_due_soon', 'todo_overdue')),
    notification_id uuid NOT NULL UNIQUE,
    PRIMARY KEY (todo_id, due_at, recipient_id, kind)
);

ALTER TABLE public.todo_reminder_schedule ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.todo_reminder_delivery ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.todo_reminder_schedule, public.todo_reminder_delivery FROM PUBLIC, anon, authenticated;

CREATE INDEX idx_todo_reminder_due ON public.todo (due_date, id)
    WHERE archived_at IS NULL AND completed_at IS NULL AND tutorial_run_id IS NULL
      AND due_date IS NOT NULL AND COALESCE(status, 'pending') NOT IN ('completed', 'cancelled');

CREATE FUNCTION public.is_todo_reminder_current(target_notification_id uuid, target_recipient_id uuid)
RETURNS boolean
LANGUAGE sql STABLE
SET search_path TO ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.todo_reminder_delivery delivery
        JOIN public.todo todo ON todo.id = delivery.todo_id
        WHERE delivery.notification_id = target_notification_id
          AND delivery.recipient_id = target_recipient_id
          AND todo.due_date = delivery.due_at
          AND todo.completed_at IS NULL
          AND todo.archived_at IS NULL
          AND todo.tutorial_run_id IS NULL
          AND COALESCE(todo.status, 'pending') NOT IN ('completed', 'cancelled')
          AND (delivery.kind = 'todo_overdue' OR todo.due_date > now())
          AND (
              EXISTS (
                  SELECT 1 FROM public.todo_assignment assignment
                  WHERE assignment.todo_id = todo.id AND assignment.user_id = target_recipient_id
              )
              OR (todo.creator_id = target_recipient_id AND NOT EXISTS (
                  SELECT 1 FROM public.todo_assignment assignment WHERE assignment.todo_id = todo.id
              ))
          )
    );
$$;

REVOKE ALL ON FUNCTION public.is_todo_reminder_current(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_todo_reminder_current(uuid, uuid) TO service_role;
GRANT SELECT ON TABLE public.todo_reminder_delivery TO service_role;
