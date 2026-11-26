-- demo_seed.sql — reset the database to the public demo dataset.
--
-- DESTRUCTIVE. Deletes every staff member, shift, day override, day note and
-- week lock, renames the two branches, inserts an invented restaurant's staff
-- and three weeks of rosters, and clears the audit log. Keeps auth accounts
-- and profiles. Every name in here is invented.
--
-- Run by hand in the Supabase SQL Editor (it runs as the postgres role, so
-- RLS does not apply and auth.uid() is null: updated_by / locked_by stay
-- empty and the app shows plain "Finalised"). It is one transaction: if any
-- statement fails, nothing changes. Re-run it at any time to reset the demo —
-- the weeks are relative to the day it runs (Perth time):
--
--   last week  both branches rostered; Riverside finalised, Hillside not
--   this week  both branches; Hillside closed Tuesday (public holiday), an
--              understaffed Wednesday dinner at Hillside, cross-branch cover
--   next week  Riverside part-built (Tue–Thu, plus an opened Monday for a
--              private function); Hillside empty, ready for Copy last week
--
-- Demo restaurant: Lantern Noodle House — branches Riverside and Hillside.

begin;

-- ---------------------------------------------------------------------------
-- 0. The weeks, relative to today in Perth. weekStart = the Monday.
-- ---------------------------------------------------------------------------
create temp table demo_weeks (week_off int primary key, monday date not null)
  on commit drop;

insert into demo_weeks (week_off, monday)
select o, date_trunc('week', (now() at time zone 'Australia/Perth')::date)::date + 7 * o
  from generate_series(-1, 1) as o;

-- ---------------------------------------------------------------------------
-- 1. Branches: exactly two rows, renamed in place so their ids (and anything
--    the app remembers about the selected branch) survive. Whichever name
--    sorts first becomes Hillside, which keeps a re-run stable.
-- ---------------------------------------------------------------------------
do $$
begin
  if (select count(*) from branches) <> 2 then
    raise exception 'demo_seed expects exactly 2 branches, found %',
      (select count(*) from branches);
  end if;
end;
$$;

with ordered as (
  select id, row_number() over (order by name) as rn from branches
)
update branches b
   set name = case o.rn when 1 then 'Hillside' else 'Riverside' end
  from ordered o
 where b.id = o.id;

-- ---------------------------------------------------------------------------
-- 2. Wipe. week_locks first: the lock trigger would reject deleting shifts,
--    overrides or notes inside a finalised week. Then children before parents.
-- ---------------------------------------------------------------------------
delete from week_locks;
delete from day_notes;
delete from day_overrides;
delete from assignments;
delete from employee_branches;
delete from employees;

-- ---------------------------------------------------------------------------
-- 3. Staff. Two people work at both branches; Grace was deactivated after
--    last week (history kept, so she shows in last week's roster and is
--    skipped by Copy last week); Felix was deactivated without ever being
--    rostered, so the Deactivated staff screen offers Delete for him only.
-- ---------------------------------------------------------------------------
create temp table demo_staff (
  name text primary key,
  department text not null,
  branches text[] not null,
  active boolean not null default true
) on commit drop;

insert into demo_staff (name, department, branches, active) values
  -- Riverside
  ('Mia',   'FOH', '{Riverside}', true),
  ('Josh',  'FOH', '{Riverside}', true),
  ('Priya', 'FOH', '{Riverside}', true),
  ('Leo',   'FOH', '{Riverside}', true),
  ('Kai',   'BOH', '{Riverside}', true),
  ('Hana',  'BOH', '{Riverside}', true),
  ('Tom',   'BOH', '{Riverside}', true),
  -- Hillside
  ('Ella',  'FOH', '{Hillside}',  true),
  ('Ravi',  'FOH', '{Hillside}',  true),
  ('Chloe', 'FOH', '{Hillside}',  true),
  ('Sam',   'BOH', '{Hillside}',  true),
  ('Yuki',  'BOH', '{Hillside}',  true),
  ('Dan',   'BOH', '{Hillside}',  true),
  -- Both branches
  ('Nina',  'FOH', '{Riverside,Hillside}', true),
  ('Omar',  'BOH', '{Riverside,Hillside}', true),
  -- Deactivated
  ('Grace', 'FOH', '{Riverside}', false),
  ('Felix', 'BOH', '{Hillside}',  false);

insert into employees (name, department, active)
select name, department, active from demo_staff;

-- Deactivated staff keep their memberships ("former branches").
insert into employee_branches (employee_id, branch_id)
select e.id, b.id
  from demo_staff s
  join employees e on e.name = s.name
  join branches b on b.name = any (s.branches);

-- ---------------------------------------------------------------------------
-- 4. Day overrides, before any shifts so generation can skip closed days.
--    Hillside closed this Tuesday; Riverside opens next Monday (normally
--    closed) for a private function.
-- ---------------------------------------------------------------------------
insert into day_overrides (branch_id, date, is_open)
select b.id, w.monday + 1, false
  from branches b, demo_weeks w
 where b.name = 'Hillside' and w.week_off = 0;

insert into day_overrides (branch_id, date, is_open)
select b.id, w.monday, true
  from branches b, demo_weeks w
 where b.name = 'Riverside' and w.week_off = 1;

-- ---------------------------------------------------------------------------
-- 5. Weekly patterns. `days` lists ISO weekdays (2 = Tue … 7 = Sun).
--    only_week null = every rostered week.
-- ---------------------------------------------------------------------------
create temp table demo_pattern (
  name text not null,
  branch text not null,
  service text not null,
  days text not null,
  only_week int
) on commit drop;

insert into demo_pattern (name, branch, service, days, only_week) values
  -- Riverside FOH
  ('Mia',   'Riverside', 'lunch',  '2345',   null),
  ('Mia',   'Riverside', 'dinner', '2345',   null),
  ('Josh',  'Riverside', 'lunch',  '67',     null),
  ('Josh',  'Riverside', 'dinner', '4567',   null),
  ('Priya', 'Riverside', 'lunch',  '2367',   null),
  ('Priya', 'Riverside', 'dinner', '23',     null),
  ('Leo',   'Riverside', 'lunch',  '45',     null),
  ('Leo',   'Riverside', 'dinner', '67',     null),
  ('Nina',  'Riverside', 'lunch',  '6',      null),
  ('Nina',  'Riverside', 'dinner', '5',      null),
  ('Grace', 'Riverside', 'lunch',  '23',     -1),
  ('Grace', 'Riverside', 'dinner', '2',      -1),
  -- Riverside BOH
  ('Kai',   'Riverside', 'lunch',  '23456',  null),
  ('Kai',   'Riverside', 'dinner', '234',    null),
  ('Hana',  'Riverside', 'lunch',  '7',      null),
  ('Hana',  'Riverside', 'dinner', '567',    null),
  ('Tom',   'Riverside', 'lunch',  '45',     null),
  ('Tom',   'Riverside', 'dinner', '2367',   null),
  ('Omar',  'Riverside', 'lunch',  '67',     null),
  ('Omar',  'Riverside', 'dinner', '67',     null),
  -- Hillside FOH
  ('Ella',  'Hillside',  'lunch',  '2345',   null),
  ('Ella',  'Hillside',  'dinner', '2345',   null),
  ('Ravi',  'Hillside',  'lunch',  '67',     null),
  ('Ravi',  'Hillside',  'dinner', '34567',  null),
  ('Chloe', 'Hillside',  'lunch',  '2367',   null),
  ('Chloe', 'Hillside',  'dinner', '267',    null),
  ('Nina',  'Hillside',  'lunch',  '45',     null),
  -- Hillside BOH
  ('Sam',   'Hillside',  'lunch',  '234567', null),
  ('Sam',   'Hillside',  'dinner', '234',    null),
  ('Yuki',  'Hillside',  'dinner', '567',    null),
  ('Dan',   'Hillside',  'lunch',  '67',     null),
  ('Dan',   'Hillside',  'dinner', '2',      null),
  ('Omar',  'Hillside',  'lunch',  '45',     null),
  ('Omar',  'Hillside',  'dinner', '34',     null);

-- Which (branch, week) get the pattern, and up to which weekday: next week
-- is part-built at Riverside (Tue–Thu) and empty at Hillside.
create temp table demo_rostered (
  branch text not null,
  week_off int not null,
  last_dow int not null
) on commit drop;

insert into demo_rostered (branch, week_off, last_dow) values
  ('Riverside', -1, 7), ('Hillside', -1, 7),
  ('Riverside',  0, 7), ('Hillside',  0, 7),
  ('Riverside',  1, 4);

-- Template times (CLAUDE.md): lunch 10:00–14:30 Tue–Fri, 10:00–15:00 Sat–Sun;
-- dinner 17:00–20:30. Department = the employee's default.
insert into assignments
  (branch_id, employee_id, date, service, department, start_time, end_time)
select b.id, e.id, d.date, p.service, e.department,
       case p.service when 'lunch' then time '10:00' else time '17:00' end,
       case
         when p.service = 'dinner' then time '20:30'
         when d.dow in (6, 7)      then time '15:00'
         else                           time '14:30'
       end
  from demo_pattern p
  join employees e on e.name = p.name
  join branches b on b.name = p.branch
  join demo_rostered r on r.branch = p.branch
  join demo_weeks w on w.week_off = r.week_off
 cross join lateral (
   select ch::int as dow, w.monday + (ch::int - 1) as date
     from regexp_split_to_table(p.days, '') as ch
 ) d
 where (p.only_week is null or p.only_week = r.week_off)
   and d.dow <= r.last_dow
   and not exists (
     select 1 from day_overrides o
      where o.branch_id = b.id and o.date = d.date and not o.is_open
   );

-- ---------------------------------------------------------------------------
-- 6. One-off shifts.
-- ---------------------------------------------------------------------------
-- Ravi (Hillside staff) covers a Riverside dinner this Tuesday: he shows as
-- "cover" in Riverside's picker, and Copy last week will skip him next week
-- as "not on Riverside's staff list".
insert into assignments
  (branch_id, employee_id, date, service, department, start_time, end_time, notes)
select b.id, e.id, w.monday + 1, 'dinner', e.department,
       time '17:00', time '20:30', 'cover from Hillside'
  from branches b, employees e, demo_weeks w
 where b.name = 'Riverside' and e.name = 'Ravi' and w.week_off = 0;

-- Next Monday's private function at Riverside: a longer dinner.
insert into assignments
  (branch_id, employee_id, date, service, department, start_time, end_time)
select b.id, e.id, w.monday, 'dinner', e.department, time '17:00', time '22:00'
  from branches b, employees e, demo_weeks w
 where b.name = 'Riverside' and e.name in ('Mia', 'Josh', 'Kai')
   and w.week_off = 1;

-- Hillside this Wednesday dinner: everyone but Ella called off, so the
-- service shows the understaffed badge.
delete from assignments a
 using branches b, employees e, demo_weeks w
 where a.branch_id = b.id and a.employee_id = e.id
   and b.name = 'Hillside' and w.week_off = 0
   and a.date = w.monday + 2 and a.service = 'dinner'
   and e.name <> 'Ella';

-- ---------------------------------------------------------------------------
-- 7. Times that differ from the template (chips show them; the hours report
--    counts them). week_off null = every week.
-- ---------------------------------------------------------------------------
create temp table demo_times (
  name text, branch text, week_off int, dow int, service text,
  start_time time, end_time time
) on commit drop;

insert into demo_times values
  ('Josh', 'Riverside', -1, 6, 'dinner', '17:00', '21:30'),  -- big Saturday
  ('Ella', 'Hillside',  -1, 5, 'lunch',  '11:00', '14:30'),  -- late start
  ('Mia',  'Riverside',  0, 4, 'lunch',  '11:00', '14:30'),  -- appointment
  ('Hana', 'Riverside', null, 7, 'lunch', '09:30', '15:00'), -- Sunday prep
  ('Ravi', 'Hillside',   0, 6, 'dinner', '17:00', '21:00');

update assignments a
   set start_time = t.start_time, end_time = t.end_time
  from demo_times t
  join employees e on e.name = t.name
  join branches b on b.name = t.branch
  join demo_weeks w on t.week_off is null or w.week_off = t.week_off
 where a.employee_id = e.id and a.branch_id = b.id
   and a.date = w.monday + (t.dow - 1) and a.service = t.service;

-- ---------------------------------------------------------------------------
-- 8. Shift notes (≤ 60 chars). week_off / service null = all.
-- ---------------------------------------------------------------------------
create temp table demo_shift_notes (
  name text, branch text, week_off int, service text, note text
) on commit drop;

insert into demo_shift_notes values
  ('Mia',   'Riverside', null, 'lunch',  'cashier'),
  ('Josh',  'Riverside', null, 'dinner', 'cashier'),
  ('Priya', 'Riverside', null, 'lunch',  'barista'),
  ('Leo',   'Riverside', null, 'dinner', 'runner'),
  ('Nina',  'Riverside',    0, null,     'training on the till'),
  ('Ella',  'Hillside',  null, 'lunch',  'barista'),
  ('Chloe', 'Hillside',  null, 'dinner', 'cashier');

update assignments a
   set notes = n.note
  from demo_shift_notes n
  join employees e on e.name = n.name
  join branches b on b.name = n.branch
 where a.employee_id = e.id and a.branch_id = b.id
   and (n.service is null or a.service = n.service)
   and (n.week_off is null or date_trunc('week', a.date)::date =
        (select monday from demo_weeks where week_off = n.week_off));

-- ---------------------------------------------------------------------------
-- 9. Day notes (≤ 140 chars, shown in full on the day card).
-- ---------------------------------------------------------------------------
insert into day_notes (branch_id, date, note)
select b.id, w.monday + (v.dow - 1), v.note
  from (values
    ('Hillside',  -1, 5, 'Health inspection expected this afternoon. Fridges labelled and temperature log filled in before lunch.'),
    ('Riverside',  0, 3, 'Staff tasting of the new winter menu after lunch, 2:30. Stay if you can.'),
    ('Riverside',  0, 6, 'Catering order: 40 noodle boxes going out at 12:30. Extra hands on prep from 10.'),
    ('Hillside',   0, 2, 'Closed for the public holiday.'),
    ('Hillside',   0, 3, 'Dinner is short-staffed. Message the group chat if you can cover.'),
    ('Riverside',  1, 1, 'Private function, 30 guests. Dinner only, set menu, no walk-ins.')
  ) as v (branch, week_off, dow, note)
  join branches b on b.name = v.branch
  join demo_weeks w on w.week_off = v.week_off;

-- ---------------------------------------------------------------------------
-- 10. Finalise last week at Riverside (last, so nothing above hits the lock).
--     Hillside's last week stays open: the hours report shows both states.
-- ---------------------------------------------------------------------------
insert into week_locks (branch_id, week_start, locked)
select b.id, w.monday, true
  from branches b, demo_weeks w
 where b.name = 'Riverside' and w.week_off = -1;

-- ---------------------------------------------------------------------------
-- 11. Clear the audit log. It held the deleted data (and this script's own
--     deletes wrote the old rows into it), and every signed-in user can read
--     it, so the demo starts with an empty trail.
-- ---------------------------------------------------------------------------
truncate audit_log restart identity;

commit;

-- Quick check after running:
--   select b.name, count(*) from assignments a join branches b on b.id = a.branch_id group by 1;
