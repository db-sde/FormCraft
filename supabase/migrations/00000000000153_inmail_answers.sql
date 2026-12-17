-- P3 spec 41: the first question inside a survey email.
--
-- Spec 40 already added survey_sends.first_question_in_email and
-- survey_send_recipients.inmail_answer. This marks responses that
-- started with an answer tapped in the email, so Responses can tag an
-- unfinished one "Answered in email".

alter table public.responses
  add column started_in_email boolean not null default false;

comment on column public.responses.started_in_email is
  'Started from an answer tapped in a survey email (P3 spec 41).';
