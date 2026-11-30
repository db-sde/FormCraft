-- QA FC17-P13: blocks could be archived but never deleted. Editors may
-- now delete a block once it's archived (its versions go with it). The
-- app also refuses while a form's draft still holds a copy, since that
-- draft could no longer be saved; detaching the copy keeps its questions.
create policy "question_blocks: editors delete archived" on public.question_blocks
  for delete using (
    archived_at is not null and public.can_edit_workspace(workspace_id)
  );
