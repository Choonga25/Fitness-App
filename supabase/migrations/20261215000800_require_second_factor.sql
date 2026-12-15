-- Enforce two-factor sign-in in the database, not just in the app (§27).
-- Once the owner has a verified authenticator factor, every read and write
-- needs a session that passed the second factor (aal2). Accounts without a
-- factor are unaffected.

grant usage on schema private to authenticated;

create or replace function private.mfa_satisfied()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = (select auth.uid()) and f.status = 'verified'
      );
$$;

revoke all on function private.mfa_satisfied() from public, anon;
grant execute on function private.mfa_satisfied() to authenticated;

-- Used by the app's proxy to decide whether to show the code page.
create or replace function public.second_factor_required()
returns boolean
language sql
stable
set search_path = ''
as $$
  select not private.mfa_satisfied();
$$;

revoke all on function public.second_factor_required() from public, anon;
grant execute on function public.second_factor_required() to authenticated;

do $$
declare
  t record;
begin
  for t in
    select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
  loop
    execute format(
      'create policy "second factor when enabled" on public.%I as restrictive
         for all to authenticated
         using ((select private.mfa_satisfied()))
         with check ((select private.mfa_satisfied()))', t.relname);
  end loop;
end;
$$;

create policy "second factor when enabled" on storage.objects as restrictive
  for all to authenticated
  using ((select private.mfa_satisfied()))
  with check ((select private.mfa_satisfied()));
