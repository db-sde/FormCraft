-- Let the database linter (`supabase db lint`, plpgsql_check) see the
-- temporary tables three functions create while they run.
--
-- trash_responses (121), take_option_places (126) and
-- update_response_answers (127) each build a pg_temp table and then
-- query it. plpgsql_check reads function bodies without running them,
-- so it reported "relation pg_temp.… does not exist" as an error and
-- CI's "Database functions pass the linter" step failed.
--
-- The fix is plpgsql_check's `table:` pragma, which declares the
-- table's shape to the checker. It sits in an `if false` branch: the
-- checker still reads it, but it never runs, so the functions don't
-- need plpgsql_check installed (production doesn't have it). The call
-- names public because the functions run with an empty search_path and
-- the linter installs plpgsql_check in public. Nothing
-- else in the functions changes; each body is rewritten from
-- pg_get_functiondef, and the block checks every rewrite happened.

do $$
declare
  v_def text;
  v_new text;
  v_fn record;
begin
  for v_fn in
    select *
      from (values
        ('public.trash_responses',
         '  drop table if exists pg_temp.trash_snap;',
         '  if false then perform public.plpgsql_check_pragma(''table: trash_snap(response_id uuid, tables jsonb, relinks jsonb)''); end if;'),
        ('public.take_option_places',
         '  drop table if exists pg_temp.wanted_places;',
         '  if false then perform public.plpgsql_check_pragma(''table: wanted_places(q text, o text, n integer)''); end if;'),
        ('public.update_response_answers',
         '    drop table if exists pg_temp.edit_places;',
         '    if false then perform public.plpgsql_check_pragma(''table: edit_places(q text, o text, n integer)''); end if;')
      ) as t (fn, anchor, pragma)
  loop
    select pg_get_functiondef(p.oid) into v_def
      from pg_proc p
     where p.oid = v_fn.fn::regproc;

    if v_def is null or position(v_fn.anchor in v_def) = 0 then
      raise exception 'lint_temp_tables: % has no line "%"', v_fn.fn, v_fn.anchor;
    end if;
    if position('public.plpgsql_check_pragma' in v_def) > 0 then
      continue; -- already declared
    end if;

    v_new := replace(v_def, v_fn.anchor, v_fn.pragma || E'\n' || v_fn.anchor);
    execute v_new;
  end loop;
end $$;
