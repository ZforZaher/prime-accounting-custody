-- Reference data. Runs after migrations (supabase db reset) or by hand in the SQL editor.
-- LibraSoft account numbers are still unknown (CLAUDE.md §14, open question 3).
-- Users, clients, places and Monira's November transactions are imported in Phase 2
-- once the office's lists arrive.

insert into public.categories (name, requires_place, sort_order) values
  ('انتقالات', true,  10),
  ('نشر',      false, 20),
  ('تدوين',    false, 30),
  ('أخرى',     false, 99)
on conflict (name) do nothing;
