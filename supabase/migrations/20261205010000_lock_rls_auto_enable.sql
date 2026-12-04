-- Supabase's "auto-enable RLS" feature installs public.rls_auto_enable(), an event-trigger
-- function owned by postgres. It was exposed as an RPC to anon/authenticated (advisor lints
-- 0028/0029). Event triggers fire regardless of EXECUTE grants, so revoking is safe.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;
