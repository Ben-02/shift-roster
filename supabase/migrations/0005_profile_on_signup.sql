-- 0005_profile_on_signup.sql
-- Auto-create a profiles row whenever an auth user is created, so the 4 seeded
-- accounts (and any future one) always have a profile without manual SQL.
-- display_name comes from user metadata if provided, else falls back to email.

create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', new.email)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();
