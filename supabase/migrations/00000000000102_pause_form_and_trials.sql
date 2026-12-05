-- 102: the last three pieces of the staff portal handoff (5 Dec 2026):
--
-- 1. Pause form. Staff can pause one form (abuse, phishing, a customer's
--    request) without suspending the whole workspace. The form takes no
--    responses, whatever path tries, until staff resume it; its owners
--    see that Haikuform paused it and why. One person with a reason and
--    a fresh code, like the feature switches: it's quick containment and
--    undone just as quickly (DECISIONS.md).
-- 2. Trials. A trial is a plan change with an end date, asked for and
--    approved like any plan change. When it ends the workspace goes back
--    to the plan it was on, unless it started paying.
-- 3. A preview of a form's live version for staff, so looking at a form
--    from the portal never counts as a view, a start or a response.
--
-- Nothing here changes who may do what: every admin_* function asks
-- private.check_staff first.

-- ---------------------------------------------------------------------------
-- 1. Pause form
-- ---------------------------------------------------------------------------

alter table public.forms
  add column staff_paused_at timestamptz,
  add column staff_pause_message text
    check (staff_pause_message is null or char_length(staff_pause_message) <= 500),
  add column staff_paused_by uuid;

comment on column public.forms.staff_paused_at is
  'Paused by Haikuform staff (admin_pause_form): no responses until resumed.';

/** Only staff change a form's pause, through admin_pause_form (which sets
 * formcraft.admin_apply for its own transaction). Members' writes keep
 * the old values, and a new or copied form is never paused. */
create function private.protect_form_staff_pause()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon')
     and coalesce(current_setting('formcraft.admin_apply', true), '') <> 'on' then
    if tg_op = 'INSERT' then
      new.staff_paused_at := null;
      new.staff_pause_message := null;
      new.staff_paused_by := null;
    else
      new.staff_paused_at := old.staff_paused_at;
      new.staff_pause_message := old.staff_pause_message;
      new.staff_paused_by := old.staff_paused_by;
    end if;
  end if;
  return new;
end;
$$;
create trigger forms_protect_staff_pause
  before insert or update on public.forms
  for each row execute function private.protect_form_staff_pause();
revoke all on function private.protect_form_staff_pause() from public, anon, authenticated, service_role;

/** A paused form takes no responses: not a new one, and not a finished
 * one either (the same rule as a suspended workspace). */
create function private.refuse_paused_form_responses()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' or (new.status = 'completed' and old.status <> 'completed'))
     and exists (select 1 from public.forms f
                  where f.id = new.form_id and f.staff_paused_at is not null) then
    raise exception 'form_paused' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger responses_not_while_form_paused
  before insert or update of status on public.responses
  for each row execute function private.refuse_paused_form_responses();
revoke all on function private.refuse_paused_form_responses() from public, anon, authenticated, service_role;

/**
 * Pauses or resumes one form. A reason (saved to the audit trail) and a
 * code from the last 10 minutes; an optional note the form's owners see.
 */
create function public.admin_pause_form(
  p_form_id uuid,
  p_pause boolean,
  p_reason text,
  p_message text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_staff uuid := private.check_staff('customers.status', true);
  v_form public.forms;
  v_message text := nullif(left(btrim(coalesce(p_message, '')), 500), '');
begin
  if v_staff is null then return private.denial(); end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 5 and 500 then
    return jsonb_build_object('ok', false, 'code', 'reason_required');
  end if;
  select * into v_form from public.forms
   where id = p_form_id and deleted_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if p_pause and v_form.staff_paused_at is not null then
    return jsonb_build_object('ok', false, 'code', 'already_paused');
  end if;
  if not p_pause and v_form.staff_paused_at is null then
    return jsonb_build_object('ok', false, 'code', 'not_paused');
  end if;
  perform pg_catalog.set_config('formcraft.admin_apply', 'on', true);
  update public.forms
     set staff_paused_at = case when p_pause then now() end,
         staff_pause_message = case when p_pause then v_message end,
         staff_paused_by = case when p_pause then v_staff end
   where id = p_form_id;
  perform private.log_admin_action(
    v_staff, case when p_pause then 'form.paused' else 'form.resumed' end, 'succeeded',
    btrim(p_reason), 'form', p_form_id::text, v_form.workspace_id, null,
    jsonb_strip_nulls(jsonb_build_object('title', v_form.title, 'message', v_message)));
  -- The customer sees what Haikuform staff did to their form.
  insert into public.audit_logs (workspace_id, actor_id, action, target_type, target_id,
                                 metadata, reason, outcome)
  values (v_form.workspace_id, null,
          case when p_pause then 'support.form_paused' else 'support.form_resumed' end,
          'form', p_form_id::text,
          jsonb_strip_nulls(jsonb_build_object('by', 'Haikuform support',
            'title', v_form.title, 'message', v_message)),
          null, 'succeeded');
  return jsonb_build_object('ok', true);
end;
$$;

-- The form list and side panel know about a pause (state "paused" comes
-- first: a paused form takes nothing, whatever else is true).
create or replace function public.admin_list_forms(
  p_query text default null,
  p_state text default null,
  p_hide_test boolean default true,
  p_sort text default 'responses',
  p_desc boolean default true,
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '10s'
as $$
declare
  v_staff uuid := private.check_staff('customers.read');
  v_q text := lower(btrim(coalesce(p_query, '')));
  v_rows jsonb;
  v_counts jsonb;
  v_total bigint;
begin
  if v_staff is null then return private.denial(); end if;
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  with base as (
    select f.id, f.title, f.slug, f.created_at, f.updated_at, w.id as workspace_id,
      w.name as workspace_name, w.status as workspace_status,
      case
        when f.staff_paused_at is not null then 'paused'
        when not exists (select 1 from public.form_versions v
                         where v.form_id = f.id and v.status = 'published') then 'draft'
        when f.closes_at is not null and f.closes_at <= now() then 'closed'
        else 'live'
      end as state,
      (select count(*) from public.responses r
        where r.form_id = f.id and r.status = 'completed' and not r.is_preview) as responses,
      (select max(r.completed_at) from public.responses r
        where r.form_id = f.id and r.status = 'completed' and not r.is_preview)
        as last_response_at,
      private.is_test_form(f.title, f.slug, w.name) as is_test
      from public.forms f join public.workspaces w on w.id = f.workspace_id
     where f.deleted_at is null
       and (v_q = '' or lower(f.title) like '%' || v_q || '%' or f.slug like '%' || v_q || '%'
            or lower(w.name) like '%' || v_q || '%')
  ), kept as (
    select * from base where not (p_hide_test and is_test)
  ), shown as (
    select * from kept where nullif(p_state, '') is null or state = p_state
  )
  select
    (select jsonb_build_object(
       'all', (select count(*) from kept),
       'live', (select count(*) from kept where state = 'live'),
       'draft', (select count(*) from kept where state = 'draft'),
       'closed', (select count(*) from kept where state = 'closed'),
       'paused', (select count(*) from kept where state = 'paused'),
       'test', (select count(*) from base where is_test))),
    (select count(*) from shown),
    (select coalesce(jsonb_agg(to_jsonb(x) - 'ord' order by x.ord), '[]'::jsonb)
       from (
         select r.*, row_number() over (order by
                  case when p_sort = 'title' and p_desc then lower(r.title) end desc,
                  case when p_sort = 'title' and not p_desc then lower(r.title) end asc,
                  case when p_sort = 'workspace' and p_desc then lower(r.workspace_name) end desc,
                  case when p_sort = 'workspace' and not p_desc then lower(r.workspace_name) end asc,
                  case when p_sort = 'state' and p_desc then r.state end desc,
                  case when p_sort = 'state' and not p_desc then r.state end asc,
                  case when p_sort = 'last_response' and p_desc then r.last_response_at end desc nulls last,
                  case when p_sort = 'last_response' and not p_desc then r.last_response_at end asc nulls last,
                  case when p_sort = 'responses' and not p_desc then r.responses end asc,
                  r.responses desc, r.updated_at desc) as ord
           from shown r
          order by ord
          limit least(greatest(coalesce(p_limit, 25), 1), 100)
         offset greatest(coalesce(p_offset, 0), 0)) x)
    into v_counts, v_total, v_rows;
  perform private.log_admin_action(v_staff, 'reports.forms_listed', 'succeeded', null, null,
    null, null, null, jsonb_strip_nulls(jsonb_build_object(
      'query', left(btrim(coalesce(p_query, '')), 120), 'state', p_state,
      'hide_test', p_hide_test, 'sort', p_sort)));
  return jsonb_build_object('ok', true, 'forms', v_rows, 'total', v_total, 'counts', v_counts);
end;
$$;

/** One form at a glance, for the side panel. No answers. */
create or replace function public.admin_form_detail(p_form_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '8s'
as $$
declare
  v_staff uuid := private.check_staff('customers.read');
  v_form public.forms;
  v_ws public.workspaces;
  v_schema jsonb;
begin
  if v_staff is null then return private.denial(); end if;
  select * into v_form from public.forms where id = p_form_id and deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  select * into v_ws from public.workspaces where id = v_form.workspace_id;
  select v.schema into v_schema from public.form_versions v
   where v.form_id = p_form_id and v.status = 'published'
   order by v.version_number desc limit 1;
  perform private.log_admin_action(v_staff, 'form.viewed', 'succeeded', null, 'form',
    p_form_id::text, v_form.workspace_id, null, '{}'::jsonb);
  return jsonb_build_object(
    'ok', true,
    'form', jsonb_build_object(
      'id', v_form.id, 'title', v_form.title, 'slug', v_form.slug,
      'created_at', v_form.created_at, 'closes_at', v_form.closes_at,
      'state', case when v_form.staff_paused_at is not null then 'paused'
                    when v_schema is null then 'draft'
                    when v_form.closes_at is not null and v_form.closes_at <= now() then 'closed'
                    else 'live' end,
      'published', v_schema is not null,
      'paused_at', v_form.staff_paused_at,
      'pause_message', v_form.staff_pause_message,
      'questions', case when v_schema is null then null
                        else jsonb_array_length(coalesce(v_schema -> 'questions', '[]'::jsonb)) end,
      'file_questions', case when v_schema is null then null else (
          select count(*) from jsonb_array_elements(coalesce(v_schema -> 'questions', '[]'::jsonb)) q
           where q ->> 'type' in ('file_upload', 'signature', 'audio_recording', 'video_recording')) end),
    'workspace', jsonb_build_object('id', v_ws.id, 'name', v_ws.name, 'status', v_ws.status),
    'responses', (select count(*) from public.responses r
                   where r.form_id = p_form_id and r.status = 'completed' and not r.is_preview),
    'responses_7d', (select count(*) from public.responses r
                      where r.form_id = p_form_id and r.status = 'completed' and not r.is_preview
                        and r.completed_at > now() - interval '7 days'),
    'spam_7d', (select count(*) from public.responses r
                 where r.form_id = p_form_id and r.spam_suspected and not r.is_preview
                   and r.created_at > now() - interval '7 days'),
    'destinations', jsonb_build_object(
      'webhooks', coalesce((select jsonb_object_agg(k.kind, k.n) from (
                    select we.kind, count(*) as n from public.webhook_endpoints we
                     where we.form_id = p_form_id group by we.kind) k), '{}'::jsonb),
      'sheets', exists (select 1 from public.sheets_connections s
                         where s.form_id = p_form_id and s.enabled),
      'confirmation_email', exists (select 1 from public.confirmation_emails c
                                     where c.form_id = p_form_id and c.enabled)));
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Staff preview of a form's live version
-- ---------------------------------------------------------------------------

/**
 * The published version of a form, for the portal to show with nothing
 * saved or sent: looking at a form from the portal is never a view, a
 * start or a response for the customer. Recorded as a staff view.
 */
create function public.admin_form_preview(p_form_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_staff uuid := private.check_staff('customers.read');
  v_form public.forms;
  v_version public.form_versions;
begin
  if v_staff is null then return private.denial(); end if;
  select * into v_form from public.forms where id = p_form_id and deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  select * into v_version from public.form_versions v
   where v.form_id = p_form_id and v.status = 'published'
   order by v.version_number desc limit 1;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_published'); end if;
  perform private.log_admin_action(v_staff, 'form.previewed', 'succeeded', null, 'form',
    p_form_id::text, v_form.workspace_id, null,
    jsonb_build_object('version', v_version.version_number));
  return jsonb_build_object(
    'ok', true,
    'form', jsonb_build_object('id', v_form.id, 'title', v_form.title, 'slug', v_form.slug,
                               'workspace_id', v_form.workspace_id,
                               'paused', v_form.staff_paused_at is not null),
    'version', v_version.version_number,
    'schema', v_version.schema);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Trials
-- ---------------------------------------------------------------------------

alter table public.workspaces
  add column trial_ends_at timestamptz,
  add column trial_return_plan text references public.plans (id),
  add column trial_return_overrides jsonb;

comment on column public.workspaces.trial_ends_at is
  'On a trial of plan_id until then; ops_end_trials moves it back to trial_return_plan.';

/** Members' own writes keep the plan, the status and the trial as they
 * were; only an approved change or the service role moves them. */
create or replace function public.protect_workspace_plan()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon')
     and coalesce(current_setting('formcraft.admin_apply', true), '') <> 'on' then
    if tg_op = 'INSERT' then
      new.plan_id := 'free';
      new.entitlement_overrides := '{}';
      new.status := 'active';
      new.status_message := null;
      new.status_changed_at := null;
      new.trial_ends_at := null;
      new.trial_return_plan := null;
      new.trial_return_overrides := null;
    else
      new.plan_id := old.plan_id;
      new.entitlement_overrides := old.entitlement_overrides;
      new.status := old.status;
      new.status_message := old.status_message;
      new.status_changed_at := old.status_changed_at;
      new.trial_ends_at := old.trial_ends_at;
      new.trial_return_plan := old.trial_return_plan;
      new.trial_return_overrides := old.trial_return_overrides;
    end if;
  end if;
  return new;
end;
$$;

/** Any other move to a different plan (paying, a plain plan change, the
 * trial ending) ends the trial: there's nothing to go back to. */
create function private.end_trial_on_plan_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.plan_id is distinct from old.plan_id
     and coalesce(current_setting('formcraft.trial_start', true), '') <> 'on' then
    new.trial_ends_at := null;
    new.trial_return_plan := null;
    new.trial_return_overrides := null;
  end if;
  return new;
end;
$$;
create trigger workspaces_end_trial_on_plan_change
  before update of plan_id on public.workspaces
  for each row execute function private.end_trial_on_plan_change();
revoke all on function private.end_trial_on_plan_change() from public, anon, authenticated, service_role;

/** Whether a workspace has a subscription that's paying (or retrying). */
create function private.workspace_pays(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.billing_subscriptions b
                  where b.workspace_id = p_workspace_id and b.status in ('active', 'past_due'));
$$;
revoke all on function private.workspace_pays(uuid) from public, anon, authenticated, service_role;

/** What's wrong with a change request, or null. As in migration 96, plus
 * a plan change may carry `trial_days` (1 to 30): a trial of a paid plan
 * for a workspace that isn't paying. */
create or replace function private.change_problem(
  p_action text,
  p_target_type text,
  p_target_id text,
  p_payload jsonb,
  p_staff uuid
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_member private.staff_members;
  v_target uuid;
  v_ws public.workspaces;
  v_role text := p_payload ->> 'role';
  v_owners integer;
  v_days text := p_payload ->> 'trial_days';
begin
  -- One open request per change (per staff account, for staff changes).
  if exists (
    select 1 from private.change_requests r
     where r.target_id = p_target_id
       and r.status in ('pending', 'approved') and r.expires_at > now()
       and (r.action = p_action
            or (p_target_type = 'staff' and r.target_type = 'staff'))
  ) then
    return 'request_open';
  end if;

  if p_target_type = 'staff' then
    if p_target_id !~ '^[0-9a-f-]{36}$' then return 'not_found'; end if;
    v_target := p_target_id::uuid;
    if v_target = p_staff then return 'self'; end if;
    select * into v_member from private.staff_members where user_id = v_target;
    select count(*) into v_owners from private.staff_members
     where role = 'owner' and status = 'active' and user_id <> v_target;
    if p_action = 'staff.add' then
      if v_member.user_id is not null then
        return case when v_member.status = 'disabled' then 'staff_disabled' else 'already_staff' end;
      end if;
      if not exists (select 1 from auth.users where id = v_target) then return 'not_found'; end if;
      if exists (select 1 from public.workspace_members where user_id = v_target) then
        return 'customer_account';
      end if;
      if v_role is null or v_role not in ('owner', 'admin', 'support', 'billing', 'privacy', 'read_only') then
        return 'bad_role';
      end if;
    else
      if v_member.user_id is null then return 'not_staff'; end if;
      if p_action = 'staff.set_role' then
        if v_member.status = 'disabled' then return 'staff_disabled'; end if;
        if v_role is null or v_role not in ('owner', 'admin', 'support', 'billing', 'privacy', 'read_only') then
          return 'bad_role';
        end if;
        if v_role = v_member.role then return 'no_change'; end if;
        if v_member.role = 'owner' and v_owners = 0 then return 'last_owner'; end if;
      elsif p_action = 'staff.disable' then
        if v_member.status = 'disabled' then return 'already_disabled'; end if;
        if v_member.role = 'owner' and v_owners = 0 then return 'last_owner'; end if;
      elsif p_action = 'staff.enable' then
        if v_member.status = 'active' then return 'already_active'; end if;
      end if;
    end if;
  elsif p_target_type = 'workspace' then
    if p_target_id !~ '^[0-9a-f-]{36}$' then return 'not_found'; end if;
    select * into v_ws from public.workspaces where id = p_target_id::uuid;
    if not found then return 'not_found'; end if;
    if p_action = 'workspace.status' then
      if coalesce(p_payload ->> 'status', '') not in ('active', 'restricted', 'suspended') then
        return 'bad_status';
      end if;
      if p_payload ->> 'status' = v_ws.status
         and nullif(btrim(coalesce(p_payload ->> 'message', '')), '')
             is not distinct from v_ws.status_message then
        return 'no_change';
      end if;
    elsif p_action = 'workspace.plan' then
      if not exists (select 1 from public.plans where id = p_payload ->> 'plan_id') then
        return 'bad_plan';
      end if;
      if not private.sensible_entitlements(coalesce(p_payload -> 'overrides', '{}'::jsonb)) then
        return 'bad_overrides';
      end if;
      if p_payload ? 'trial_days' then
        if coalesce(v_days, '') !~ '^[0-9]{1,2}$' or v_days::integer not between 1 and 30 then
          return 'bad_trial_days';
        end if;
        if p_payload ->> 'plan_id' = 'free' then return 'trial_of_free'; end if;
        if private.workspace_pays(v_ws.id) then return 'already_paying'; end if;
        -- A trial of the plan it's already on only makes sense to extend one.
        if p_payload ->> 'plan_id' = v_ws.plan_id and v_ws.trial_ends_at is null then
          return 'no_change';
        end if;
      elsif p_payload ->> 'plan_id' = v_ws.plan_id
         and coalesce(p_payload -> 'overrides', '{}'::jsonb) = v_ws.entitlement_overrides then
        return 'no_change';
      end if;
    end if;
  elsif p_action = 'plan.update' then
    if not exists (select 1 from public.plans where id = p_target_id) then return 'bad_plan'; end if;
    if not private.sensible_entitlements(p_payload -> 'entitlements') then
      return 'bad_overrides';
    end if;
  end if;
  return null;
end;
$$;

/** Carries out an approved change. As in migration 100, plus a plan
 * change with `trial_days` starts (or extends) a trial. */
create or replace function public.admin_apply_change(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_req private.change_requests;
  v_rule record;
  v_staff uuid;
  v_ws public.workspaces;
  v_p jsonb;
  v_days integer;
begin
  -- Staff at all before anything is read; then the action's own permission.
  v_staff := private.check_staff('portal.access');
  if v_staff is null then return private.denial(); end if;
  select * into v_req from private.change_requests where id = p_request_id;
  if not found or v_req.action not in ('workspace.status', 'workspace.plan', 'plan.update') then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  select * into v_rule from private.change_rules(v_req.action);
  -- Whoever may ask for it may carry out the approved change.
  v_staff := private.check_staff(v_rule.request_permission, true);
  if v_staff is null then return private.denial(); end if;
  if private.consume_approval(p_request_id, v_req.action, v_req.target_id, v_req.payload) is null then
    perform private.log_admin_action(
      v_staff, v_req.action, 'denied', 'no approved request', v_req.target_type,
      v_req.target_id, null, p_request_id, '{}'::jsonb);
    return jsonb_build_object('ok', false, 'code', 'approval_required');
  end if;
  v_p := v_req.payload;
  perform pg_catalog.set_config('formcraft.admin_apply', 'on', true);

  if v_req.action = 'plan.update' then
    if not private.valid_entitlements(v_p -> 'entitlements')
       or not exists (select 1 from public.plans where id = v_req.target_id) then
      raise exception 'invalid_entitlements' using errcode = 'P0001';
    end if;
    update public.plans set entitlements = v_p -> 'entitlements' where id = v_req.target_id;
  else
    select * into v_ws from public.workspaces where id = v_req.target_id::uuid for update;
    if not found then raise exception 'workspace_not_found' using errcode = 'P0001'; end if;
    if v_req.action = 'workspace.status' then
      if coalesce(v_p ->> 'status', '') not in ('active', 'restricted', 'suspended') then
        raise exception 'invalid_status' using errcode = 'P0001';
      end if;
      update public.workspaces
         set status = v_p ->> 'status',
             status_message = nullif(left(btrim(coalesce(v_p ->> 'message', '')), 500), ''),
             status_changed_at = now()
       where id = v_ws.id;
    else
      if not exists (select 1 from public.plans where id = v_p ->> 'plan_id')
         or not private.valid_entitlements(coalesce(v_p -> 'overrides', '{}'::jsonb)) then
        raise exception 'invalid_plan' using errcode = 'P0001';
      end if;
      if v_p ? 'trial_days' then
        v_days := (v_p ->> 'trial_days')::integer;
        if v_days not between 1 and 30 or v_p ->> 'plan_id' = 'free'
           or private.workspace_pays(v_ws.id) then
          raise exception 'invalid_trial' using errcode = 'P0001';
        end if;
        -- Starting a trial keeps where to go back to; extending one keeps
        -- the plan from before the first.
        perform pg_catalog.set_config('formcraft.trial_start', 'on', true);
        update public.workspaces
           set plan_id = v_p ->> 'plan_id',
               entitlement_overrides = coalesce(v_p -> 'overrides', '{}'::jsonb),
               trial_ends_at = now() + make_interval(days => v_days),
               trial_return_plan = case when v_ws.trial_ends_at is not null
                                        then v_ws.trial_return_plan else v_ws.plan_id end,
               trial_return_overrides = case when v_ws.trial_ends_at is not null
                                             then v_ws.trial_return_overrides
                                             else v_ws.entitlement_overrides end
         where id = v_ws.id;
        perform pg_catalog.set_config('formcraft.trial_start', 'off', true);
      else
        update public.workspaces
           set plan_id = v_p ->> 'plan_id',
               entitlement_overrides = coalesce(v_p -> 'overrides', '{}'::jsonb)
         where id = v_ws.id;
      end if;
    end if;
    -- The customer sees what Haikuform staff did to their account.
    insert into public.audit_logs (workspace_id, actor_id, action, target_type, target_id,
                                   metadata, reason, outcome)
    values (v_ws.id, null,
            case when v_req.action = 'workspace.status' then 'support.status_changed'
                 when v_p ? 'trial_days' then 'support.trial_started'
                 else 'support.plan_changed' end,
            'workspace', v_ws.id::text,
            jsonb_build_object('by', 'Haikuform support') ||
              case when v_req.action = 'workspace.status'
                then jsonb_build_object('from', v_ws.status, 'to', v_p ->> 'status')
                when v_p ? 'trial_days'
                then jsonb_build_object('from', v_ws.plan_id, 'to', v_p ->> 'plan_id',
                                        'days', v_days)
                else jsonb_build_object('from', v_ws.plan_id, 'to', v_p ->> 'plan_id') end,
            null, 'succeeded');
  end if;

  perform private.log_admin_action(
    v_staff, v_req.action, 'succeeded', v_req.reason, v_req.target_type, v_req.target_id,
    case when v_req.target_type = 'workspace' then v_req.target_id::uuid end,
    p_request_id, v_p);
  return jsonb_build_object('ok', true);
end;
$$;

/**
 * Ends trials (the 5-minute operations job, service role). A workspace
 * that started paying keeps its plan and just stops being on trial; any
 * other goes back to the plan (and overrides) it had before. Each is in
 * the audit trail and the customer's own history. Returns how many.
 */
create function public.ops_end_trials()
returns integer
language plpgsql
security definer
set search_path = ''
set statement_timeout = '20s'
as $$
declare
  r public.workspaces;
  v_pays boolean;
  v_count integer := 0;
begin
  perform pg_catalog.set_config('formcraft.admin_apply', 'on', true);
  for r in
    select * from public.workspaces w
     where w.trial_ends_at is not null
       and (w.trial_ends_at <= now() or private.workspace_pays(w.id))
     order by w.trial_ends_at
     limit 500
     for update skip locked
  loop
    v_pays := private.workspace_pays(r.id);
    if v_pays then
      update public.workspaces
         set trial_ends_at = null, trial_return_plan = null, trial_return_overrides = null
       where id = r.id;
    else
      update public.workspaces
         set plan_id = coalesce(r.trial_return_plan, 'free'),
             entitlement_overrides = coalesce(r.trial_return_overrides, '{}'::jsonb),
             trial_ends_at = null, trial_return_plan = null, trial_return_overrides = null
       where id = r.id;
    end if;
    perform private.log_admin_action(
      null, case when v_pays then 'workspace.trial_converted' else 'workspace.trial_ended' end,
      'succeeded', null, 'workspace', r.id::text, r.id, null,
      jsonb_build_object('from', r.plan_id,
                         'to', case when v_pays then r.plan_id
                                    else coalesce(r.trial_return_plan, 'free') end));
    insert into public.audit_logs (workspace_id, actor_id, action, target_type, target_id,
                                   metadata, reason, outcome)
    values (r.id, null,
            case when v_pays then 'support.trial_converted' else 'support.trial_ended' end,
            'workspace', r.id::text,
            jsonb_build_object('by', 'Haikuform support', 'from', r.plan_id,
                               'to', case when v_pays then r.plan_id
                                          else coalesce(r.trial_return_plan, 'free') end),
            null, 'succeeded');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

/** A customer's trial, for the customer page (whose profile read is
 * already recorded as a view). */
create function public.admin_workspace_trial(p_workspace_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid := private.check_staff('customers.read');
  v_ws public.workspaces;
begin
  if v_staff is null then return private.denial(); end if;
  select * into v_ws from public.workspaces where id = p_workspace_id;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  -- Paying customers can't be put on a trial, so the plan form needs it too.
  return jsonb_build_object('ok', true,
    'paying', private.workspace_pays(v_ws.id),
    'trial',
    case when v_ws.trial_ends_at is null then null
         else jsonb_build_object(
           'ends_at', v_ws.trial_ends_at,
           'return_plan_id', coalesce(v_ws.trial_return_plan, 'free'),
           'return_plan_name', (select p.name from public.plans p
                                 where p.id = coalesce(v_ws.trial_return_plan, 'free')))
    end);
end;
$$;

-- The customer list knows who is on a trial: the row says until when,
-- "On trial" is a saved view, and a trial isn't counted as paying.
drop function private.staff_customer_rows(text, text, text);
create function private.staff_customer_rows(
  p_query text, p_plan text, p_since text
)
returns table (
  id uuid, name text, slug text, plan_id text, plan_name text, status text,
  created_at timestamptz, owner_email text, monthly_usd numeric, billing_status text,
  forms bigint, members bigint, responses_30d bigint, trial_ends_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := lower(btrim(coalesce(p_query, '')));
  v_since timestamptz := case p_since
    when '7d' then now() - interval '7 days'
    when '30d' then now() - interval '30 days'
    when '90d' then now() - interval '90 days'
    when '365d' then now() - interval '365 days'
    else null end;
begin
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  return query
  select w.id, w.name, w.slug, w.plan_id, p.name, w.status, w.created_at,
         (select u.email::text from auth.users u where u.id = w.owner_id),
         p.monthly_usd::numeric,
         -- "trial" while on one, so the saved views can tell.
         case when w.trial_ends_at is not null then 'trial'
              else (select b.status from public.billing_subscriptions b
                     where b.workspace_id = w.id order by b.updated_at desc limit 1) end,
         (select count(*) from public.forms f where f.workspace_id = w.id and f.deleted_at is null),
         (select count(*) from public.workspace_members m where m.workspace_id = w.id),
         (select count(*) from public.responses r join public.forms f on f.id = r.form_id
           where f.workspace_id = w.id and r.status = 'completed' and not r.is_preview
             and r.completed_at > now() - interval '30 days'),
         w.trial_ends_at
    from public.workspaces w
    left join public.plans p on p.id = w.plan_id
   where (v_q = '' or lower(w.name) like '%' || v_q || '%' or w.slug like '%' || v_q || '%'
          or w.id::text = v_q
          or exists (select 1 from public.workspace_members m join auth.users u on u.id = m.user_id
                      where m.workspace_id = w.id and lower(u.email) like '%' || v_q || '%')
          or exists (select 1 from public.custom_domains d
                      where d.workspace_id = w.id and lower(d.hostname) like '%' || v_q || '%'))
     and (nullif(p_plan, '') is null or w.plan_id = p_plan)
     and (v_since is null or w.created_at >= v_since);
end;
$$;

create or replace function private.staff_customer_in_view(p_view text, p_plan text, p_status text,
                                                          p_billing text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case coalesce(p_view, 'all')
    when 'paying' then p_plan <> 'free' and p_billing is distinct from 'trial'
    when 'trial' then p_billing = 'trial'
    when 'payment_failed' then p_billing = 'past_due'
    when 'held' then p_status in ('suspended', 'restricted')
    else true end;
$$;

create or replace function public.admin_list_customers(
  p_query text default null,
  p_view text default 'all',
  p_plan text default null,
  p_since text default null,
  p_sort text default 'newest',
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '10s'
as $$
declare
  v_staff uuid := private.check_staff('customers.read');
  v_rows jsonb;
  v_counts jsonb;
  v_total bigint;
begin
  if v_staff is null then return private.denial(); end if;
  with base as (
    select * from private.staff_customer_rows(p_query, p_plan, p_since)
  ), shown as (
    select * from base c
     where private.staff_customer_in_view(p_view, c.plan_id, c.status, c.billing_status)
  )
  select
    (select jsonb_build_object(
       'all', count(*),
       'paying', count(*) filter (where private.staff_customer_in_view('paying', plan_id, status, billing_status)),
       'trial', count(*) filter (where private.staff_customer_in_view('trial', plan_id, status, billing_status)),
       'payment_failed', count(*) filter (where private.staff_customer_in_view('payment_failed', plan_id, status, billing_status)),
       'held', count(*) filter (where private.staff_customer_in_view('held', plan_id, status, billing_status)))
       from base),
    (select count(*) from shown),
    (select coalesce(jsonb_agg(to_jsonb(x) - 'ord' order by x.ord), '[]'::jsonb)
       from (
         select c.*, row_number() over (order by
                  case when p_sort = 'responses' then c.responses_30d end desc nulls last,
                  case when p_sort = 'value' then c.monthly_usd end desc nulls last,
                  c.created_at desc) as ord
           from shown c
          order by ord
          limit least(greatest(coalesce(p_limit, 25), 1), 100)
         offset greatest(coalesce(p_offset, 0), 0)) x)
    into v_counts, v_total, v_rows;
  perform private.log_admin_action(
    v_staff, 'customers.listed', 'succeeded', null, null, null, null, null,
    jsonb_strip_nulls(jsonb_build_object('query', left(btrim(coalesce(p_query, '')), 120),
      'view', p_view, 'plan', p_plan, 'since', p_since, 'sort', p_sort)));
  return jsonb_build_object('ok', true, 'customers', v_rows, 'total', v_total,
                            'counts', v_counts);
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function private.staff_customer_rows(text, text, text) from public, anon, authenticated, service_role;
revoke all on function private.staff_customer_in_view(text, text, text, text) from public, anon, authenticated, service_role;

revoke all on function public.admin_pause_form(uuid, boolean, text, text) from public, anon;
revoke all on function public.admin_form_preview(uuid) from public, anon;
revoke all on function public.admin_workspace_trial(uuid) from public, anon;
grant execute on function public.admin_pause_form(uuid, boolean, text, text) to authenticated;
grant execute on function public.admin_form_preview(uuid) to authenticated;
grant execute on function public.admin_workspace_trial(uuid) to authenticated;

-- Service role only: the operations job.
revoke all on function public.ops_end_trials() from public, anon, authenticated;
grant execute on function public.ops_end_trials() to service_role;
