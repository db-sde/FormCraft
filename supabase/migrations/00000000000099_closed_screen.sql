-- Form settings (other screens §5), 2026-12-05: the message people see
-- when a form is closed gets a title and an optional button to the
-- creator's website, previewed in Settings.
alter table public.forms
  add column closed_title text
    check (closed_title is null or char_length(closed_title) <= 120),
  add column closed_button_label text
    check (closed_button_label is null or char_length(closed_button_label) <= 40),
  add column closed_button_url text
    check (
      closed_button_url is null
      or (char_length(closed_button_url) <= 500 and closed_button_url ~ '^https?://')
    );
