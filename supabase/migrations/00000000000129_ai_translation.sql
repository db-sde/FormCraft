-- P2 spec 10: AI auto-translation.
--
-- A form's translations stay in its draft schema (schema.translations) and
-- go live when the owner publishes, like every other change: published
-- versions never change (owner's call, 15 Dec 2026). This table keeps what
-- the draft can't: where each line came from and whether it's still good.
--
-- source_text is the main-language text a line was made from. A line is
-- stale when it differs from the text now (worked out, never stored); the
-- spec's sha256 hash is replaced by the text itself so the review table can
-- show "Was: …".
--
-- Confirmation email lines (keys email.*) are the exception: that email
-- isn't versioned, so its translations are used straight from here.

create table public.form_translations (
  form_id uuid not null references public.forms (id) on delete cascade,
  lang text not null check (lang ~ '^[a-z]{2}$'),
  key text not null check (key ~ '^[A-Za-z0-9_.:-]{1,200}$'),
  text text not null check (length(text) <= 20000),
  source_text text not null check (length(source_text) <= 20000),
  origin text not null check (origin in ('human', 'machine')),
  -- Edited by hand: a later AI run never changes it.
  locked boolean not null default false,
  needs_look boolean not null default false,
  look_reason text check (length(look_reason) <= 200),
  updated_at timestamptz not null default now(),
  primary key (form_id, lang, key)
);

alter table public.form_translations enable row level security;
create policy "form_translations: members read via form" on public.form_translations
  for select using (exists (
    select 1 from public.forms f
    where f.id = form_id and public.is_workspace_member(f.workspace_id)
  ));
create policy "form_translations: editors manage via form" on public.form_translations
  for all using (exists (
    select 1 from public.forms f
    where f.id = form_id and public.can_edit_workspace(f.workspace_id)
  )) with check (exists (
    select 1 from public.forms f
    where f.id = form_id and public.can_edit_workspace(f.workspace_id)
  ));
create policy "mfa: second factor when enrolled" on public.form_translations as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
grant select, insert, update, delete on public.form_translations to authenticated;
grant all on public.form_translations to service_role;

-- One "Translate with AI" run. It goes batch by batch while the builder is
-- open; leaving pauses it, and coming back carries on (lease_until stops
-- two tabs running the same batch).
create table public.translation_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  langs text[] not null check (cardinality(langs) between 1 and 25),
  -- Tone, glossary and what to fill, as chosen in the dialog.
  options jsonb not null default '{}' check (jsonb_typeof(options) = 'object'),
  -- The lines to do, in order: [{ "lang": "mr", "key": "meta.title" }, …].
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array'),
  -- How many of items are done (translated, skipped or given up on).
  done integer not null default 0 check (done >= 0),
  -- Per language: { "mr": { "chars": 9840, "credits": 10 } }, so credits
  -- are rounded per language, as the estimate is.
  progress jsonb not null default '{}' check (jsonb_typeof(progress) = 'object'),
  credits_estimated integer not null check (credits_estimated >= 0),
  credits_used integer not null default 0 check (credits_used >= 0),
  status text not null check (status in ('queued', 'running', 'done', 'failed', 'cancelled')),
  -- Why it stopped: 'credits' (ran out), 'ai' (AI paused or failing).
  stop_reason text check (stop_reason in ('credits', 'ai')),
  lease_until timestamptz,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index translation_jobs_form_idx on public.translation_jobs (form_id, created_at desc);

alter table public.translation_jobs enable row level security;
create policy "translation_jobs: members read via form" on public.translation_jobs
  for select using (exists (
    select 1 from public.forms f
    where f.id = form_id and public.is_workspace_member(f.workspace_id)
  ));
create policy "mfa: second factor when enrolled" on public.translation_jobs as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
-- Written by the server only (it checks the editor and charges credits).
revoke all on public.translation_jobs from anon, authenticated;
grant select on public.translation_jobs to authenticated;
grant all on public.translation_jobs to service_role;

-- The dialog's tone and glossary, kept for next time.
alter table public.forms
  add column translation_options jsonb not null default '{}'
    check (jsonb_typeof(translation_options) = 'object');

-- The AI feature, so it can be switched off and given its own model.
insert into private.ai_settings (feature) values
  ('form_translate');

-- ai_begin with a cost of the caller's choosing: translation charges per
-- 1,000 characters, not per call. A cost of 0 still checks that AI is on
-- and under the daily ceiling; it spends nothing.
drop function public.ai_begin(uuid, text, bigint);
create function public.ai_begin(
  p_workspace_id uuid,
  p_feature text,
  p_credit_limit bigint,
  p_cost bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_global private.ai_settings;
  v_feature private.ai_settings;
  v_model text;
  v_cost bigint;
  v_spent_micros bigint;
  v_credits bigint;
begin
  if p_cost is not null and p_cost < 0 then
    raise exception 'cost must not be negative';
  end if;
  select * into v_global from private.ai_settings where feature = '*';
  if not found or not v_global.enabled then
    return jsonb_build_object('ok', false, 'code', 'off');
  end if;
  select * into v_feature from private.ai_settings where feature = p_feature and feature <> '*';
  if not found then
    return jsonb_build_object('ok', false, 'code', 'unknown_feature');
  end if;
  if not v_feature.enabled then
    return jsonb_build_object('ok', false, 'code', 'feature_off');
  end if;

  select cost_micros into v_spent_micros
    from private.ai_daily_cost where day = (now() at time zone 'UTC')::date;
  if v_spent_micros >= v_global.daily_ceiling_usd * 1000000 then
    perform private.raise_alert(
      'ai_ceiling_reached', 'critical',
      format('AI spend today ($%s) reached the daily ceiling of $%s. AI is paused for '
             'every customer until midnight UTC, or until the ceiling is raised.',
             round(v_spent_micros / 1000000.0, 2), v_global.daily_ceiling_usd),
      jsonb_build_object('spent_micros', v_spent_micros,
                         'ceiling_usd', v_global.daily_ceiling_usd));
    return jsonb_build_object('ok', false, 'code', 'ceiling');
  end if;
  if exists (select 1 from private.ops_alerts
              where kind = 'ai_ceiling_reached' and resolved_at is null) then
    perform private.resolve_alert('ai_ceiling_reached');
  end if;

  v_model := coalesce(v_feature.model, v_global.model);
  v_cost := coalesce(p_cost, (private.ai_price(v_model, now())).credits_per_call, 5);
  if v_cost > 0 then
    v_credits := public.spend_usage(p_workspace_id, 'ai_credits', p_credit_limit, v_cost);
    if v_credits is null then
      return jsonb_build_object('ok', false, 'code', 'credits');
    end if;
  else
    v_credits := public.pooled_usage(p_workspace_id, 'ai_credits');
  end if;
  return jsonb_build_object(
    'ok', true,
    'model', v_model,
    'max_tokens', v_feature.max_tokens,
    'credits_used', v_credits,
    'credits_cost', v_cost);
end;
$$;
revoke all on function public.ai_begin(uuid, text, bigint, bigint) from public, anon, authenticated;
grant execute on function public.ai_begin(uuid, text, bigint, bigint) to service_role;

-- Gives back credits taken for work that then failed (a translation batch
-- the model couldn't do). Never below zero.
create function public.ai_refund(p_workspace_id uuid, p_credits bigint)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.usage_counters
     set value = greatest(value - greatest(p_credits, 0), 0)
   where workspace_id = p_workspace_id
     and metric = 'ai_credits'
     and period_start = date_trunc('month', now() at time zone 'utc')::date;
$$;
revoke all on function public.ai_refund(uuid, bigint) from public, anon, authenticated;
grant execute on function public.ai_refund(uuid, bigint) to service_role;
