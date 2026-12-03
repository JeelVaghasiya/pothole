-- Single Unified Login System: password_hash on user_profiles + realtime sync
alter table public.user_profiles
  add column if not exists password_hash text default '';

-- Enable realtime on user_profiles so admin role changes propagate
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'user_profiles'
  ) then
    alter publication supabase_realtime add table public.user_profiles;
  end if;
end $$;
