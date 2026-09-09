-- seed.sql — idempotent seed data.
-- Run after the migrations. Safe to run repeatedly.

-- The two branches (CLAUDE.md).
insert into branches (name) values ('Riverside'), ('Hillside')
on conflict (name) do nothing;

-- Manager/owner accounts are created via Supabase Auth (see supabase/README.md).
-- The on_auth_user_created trigger (migration 0005) inserts their profiles
-- automatically, so there is nothing to seed here for profiles.
--
-- If you created users BEFORE applying migration 0005, backfill any missing
-- profiles from existing auth users with:
--
--   insert into profiles (id, display_name)
--   select u.id, coalesce(u.raw_user_meta_data ->> 'display_name', u.email)
--   from auth.users u
--   on conflict (id) do nothing;
