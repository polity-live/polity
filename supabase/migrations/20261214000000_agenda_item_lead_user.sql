ALTER TABLE public.agenda_item ADD COLUMN lead_user_id uuid;

ALTER TABLE ONLY public.agenda_item
    ADD CONSTRAINT agenda_item_lead_user_id_fkey FOREIGN KEY (lead_user_id)
    REFERENCES public."user"(id) ON DELETE SET NULL;
