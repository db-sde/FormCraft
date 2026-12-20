-- A respondent's document that wasn't ready when their confirmation email
-- went is emailed to them once it is (bug list HF-101): the ending page
-- says "We'll email it to you when it's ready". This records which
-- documents a respondent has had by email, so each goes once.
--
-- Safe to run twice: the column and its backfill happen together, once.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'generated_documents'
      and column_name = 'respondent_emailed_at'
  ) then
    alter table public.generated_documents
      add column respondent_emailed_at timestamptz;
    -- Documents already made went with their confirmation, or never will:
    -- no follow-up email for any of them.
    update public.generated_documents
      set respondent_emailed_at = coalesce(ready_at, created_at)
      where status = 'ready';
  end if;
end;
$$;

comment on column public.generated_documents.respondent_emailed_at is
  'When the respondent was emailed this document (with the confirmation, or on its own once it was ready). Null: not yet.';
