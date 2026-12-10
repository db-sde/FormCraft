-- Meta Conversions API: which questions the email, phone and name come
-- from (QA NF26-04, Formflow spec 04 "Server side": the owner maps
-- them; the first email and phone questions are picked by default).
--
-- {"em": "<question id>", "ph": "<question id>", "name": "<question id>"}
-- An empty object means the defaults. Question ids, not answers: nothing
-- personal is stored here.

alter table public.meta_capi_settings
  add column question_map jsonb not null default '{}'::jsonb
    check (jsonb_typeof(question_map) = 'object');

comment on column public.meta_capi_settings.question_map is
  'Which questions give the email (em), phone (ph) and name for Meta matching; empty means the first that fit.';
