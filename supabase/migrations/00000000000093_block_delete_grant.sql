-- QA run 18 (FC17-P13): deleting an archived block always failed. Migration
-- 92 added the row policy, but signed-in users had no DELETE privilege on
-- the table at all. The policy still limits it to editors and archived
-- blocks; versions go with the block through the foreign key's cascade.
grant delete on public.question_blocks to authenticated;
