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
