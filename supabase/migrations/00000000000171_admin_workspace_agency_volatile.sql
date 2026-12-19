-- The staff customer page's agency box never loaded: admin_workspace_agency
-- was STABLE, so it runs in a read-only transaction, but its staff check
-- (private.check_staff) records the staff session's last-seen time. Every
-- call failed with "cannot execute INSERT in a read-only transaction" and
-- the page quietly left the agency out. Same fix as admin_list_agencies in
-- migration 169. Safe to run twice.
alter function public.admin_workspace_agency(uuid) volatile;
