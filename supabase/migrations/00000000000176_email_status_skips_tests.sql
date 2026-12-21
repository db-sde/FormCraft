-- Round-two retest: an email for a test response (P3 spec 55) moved the
-- form's "Last email sent" and could mark its emails as failing. The
-- form's email status follows live responses only. Safe to run twice.

create or replace function private.track_form_email_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind <> 'response' or new.status is not distinct from old.status then
    return new;
  end if;
  if new.response_id is not null and exists (
    select 1 from public.responses r where r.id = new.response_id and r.is_test
  ) then
    return new;
  end if;
  if new.status = 'sent' then
    insert into public.form_email_status as s
      (form_id, workspace_id, last_attempt_at, last_success_at, last_error, consecutive_failures)
    values (new.form_id, new.workspace_id, now(), now(), null, 0)
    on conflict (form_id) do update
      set last_attempt_at = now(), last_success_at = now(), last_error = null,
          consecutive_failures = 0, updated_at = now();
  elsif new.status in ('retrying', 'failed', 'bounced', 'suppressed') then
    insert into public.form_email_status as s
      (form_id, workspace_id, last_attempt_at, last_error, consecutive_failures)
    values (new.form_id, new.workspace_id, now(), new.last_error, 1)
    on conflict (form_id) do update
      set last_attempt_at = now(), last_error = excluded.last_error,
          consecutive_failures = s.consecutive_failures + 1, updated_at = now();
  end if;
  return new;
end;
$$;

revoke all on function private.track_form_email_status() from public, anon, authenticated;
