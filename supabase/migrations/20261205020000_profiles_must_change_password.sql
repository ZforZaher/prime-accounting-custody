-- Accounts are created by an admin with a temporary password. The user must
-- choose their own password at first login (and after an admin reset).
-- The flag is set/cleared only by the admin-users Edge Function.
alter table public.profiles
  add column must_change_password boolean not null default true;
