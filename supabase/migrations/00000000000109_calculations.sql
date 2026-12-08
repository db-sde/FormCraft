-- Formflow features, stage 2: calculations.
--
-- A form's calculations live in its schema (form_versions.schema,
-- `calculations`); option values on choice options. Nothing about them
-- needs a table. What's stored is each completed response's values for
-- the calculations marked "Store with each response", worked out on the
-- server from the stored form and the answers on the path taken, never
-- taken from the browser: {"subtotal": 21000, "gst": 3780, "total": 24780}.
-- Currency values are in major units (rupees); the payment works the
-- charge out again and converts to minor units itself.

alter table public.responses
  add column calculations jsonb not null default '{}'::jsonb;

alter table public.responses
  add constraint responses_calculations_object
  check (jsonb_typeof(calculations) = 'object');

comment on column public.responses.calculations is
  'Calculation values by name, set by the server at completion (Formflow features, stage 2).';
