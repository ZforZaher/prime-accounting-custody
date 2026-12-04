-- =============================================================================
-- Initial schema — Custody Management System (نظام العُهد)
-- See CLAUDE.md §4 (domain), §5 (roles), §11 (data model), §12 (rules).
--
-- Design notes
-- * One continuous custody account per employee. The balance is derived from
--   custody_transactions only (never stored): opening + receipts
--   − (approved + pending expenses) − refunds. Rejected/cancelled rows count 0.
-- * Opening balance is a transaction of type 'opening' (signed amount), so it
--   is audited like everything else.
-- * Money: numeric(12,2). No hard deletes: DELETE is revoked and blocked.
-- * Every write goes through RLS + BEFORE triggers that enforce the workflow
--   (status transitions, no self-review, locked periods). Triggers apply to
--   API users; when auth.uid() is null (service role / SQL editor, e.g. the
--   Excel import) the workflow defaults are not forced, but locks still hold.
-- * Helper functions live in schema `private`, which PostgREST does not expose.
-- =============================================================================

create extension if not exists btree_gist with schema extensions;

create schema if not exists private;
grant usage on schema private to authenticated;

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type public.user_role      as enum ('admin', 'employee');
create type public.txn_type       as enum ('opening', 'receipt', 'expense', 'task', 'refund');
create type public.txn_status     as enum ('pending', 'approved', 'rejected', 'cancelled');
create type public.payment_method as enum ('cash', 'instapay', 'bank_transfer');
create type public.asset_type     as enum ('laptop', 'stamp', 'file', 'other');
create type public.asset_status   as enum ('available', 'assigned', 'maintenance', 'retired');

-- -----------------------------------------------------------------------------
-- Generic helpers
-- -----------------------------------------------------------------------------

-- Normalize Arabic names for duplicate detection:
-- أ/إ/آ/ٱ → ا, ة → ه, ى → ي, drop tatweel and diacritics, collapse spaces,
-- "ا/ احمد" = "ا/احمد". Catches "العلامه" = "العلامة", "ام ام اي " = "ام ام اي".
create function private.normalize_name(t text)
returns text
language sql immutable parallel safe
set search_path = ''
as $$
  select nullif(
    btrim(
      regexp_replace(
        regexp_replace(
          regexp_replace(translate(lower(t), 'أإآٱةىـ', 'ااااهي'), '[ً-ْ]', '', 'g'),
          '\s*/\s*', '/', 'g'),
        '\s+', ' ', 'g')),
    '')
$$;

create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create function private.forbid_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Hard deletes are not allowed on %; cancel or deactivate instead', tg_table_name;
end;
$$;

-- -----------------------------------------------------------------------------
-- Reference tables
-- -----------------------------------------------------------------------------
create table public.branches (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique check (btrim(name) <> ''),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One row per auth user. Accounts are created by admins only (Edge Function
-- with the service role); employees log in with phone + password, mapped to
-- the internal email <phone>@prime.local.
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete restrict,
  full_name  text not null check (btrim(full_name) <> ''),
  phone      text not null unique check (phone ~ '^01[0-9]{9}$'),
  role       public.user_role not null default 'employee',
  branch_id  uuid references public.branches (id),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Role helpers (security definer: they read profiles without recursing into RLS).
create function private.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin' and p.active
  );
$$;

create function private.is_active_user()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.active
  );
$$;

create table public.clients (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (btrim(name) <> ''),
  name_key       text generated always as (private.normalize_name(name)) stored,
  needs_review   boolean not null default false,   -- added by an employee, admin to clean up
  merged_into_id uuid references public.clients (id),
  active         boolean not null default true,
  created_by     uuid references public.profiles (id) default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (merged_into_id is distinct from id)
);
create unique index clients_name_key_uq on public.clients (name_key) where merged_into_id is null;

-- Places (destinations) with their usual fare (تعريفة).
create table public.places (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (btrim(name) <> ''),
  name_key       text generated always as (private.normalize_name(name)) stored,
  default_fare   numeric(12,2) check (default_fare > 0),
  needs_review   boolean not null default false,
  merged_into_id uuid references public.places (id),
  active         boolean not null default true,
  created_by     uuid references public.profiles (id) default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (merged_into_id is distinct from id)
);
create unique index places_name_key_uq on public.places (name_key) where merged_into_id is null;

create table public.categories (
  id               uuid primary key default gen_random_uuid(),
  name             text not null unique check (btrim(name) <> ''),
  librasoft_account text,                          -- expense account number in LibraSoft
  requires_place   boolean not null default false, -- e.g. انتقالات
  sort_order       integer not null default 0,
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Periods (تقفيلة): a row is a closed, locked date range for one employee.
-- -----------------------------------------------------------------------------
create table public.periods (
  id          uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles (id),
  date_from   date not null,
  date_to     date not null,
  closed_by   uuid references public.profiles (id),
  closed_at   timestamptz not null default now(),
  note        text,
  check (date_to >= date_from),
  constraint periods_no_overlap exclude using gist (
    employee_id with =,
    daterange(date_from, date_to, '[]') with &&
  )
);

-- -----------------------------------------------------------------------------
-- Custody transactions (حركات العهدة)
-- -----------------------------------------------------------------------------
create table public.custody_transactions (
  -- The client may supply the id, so an offline queue can retry inserts safely.
  id            uuid primary key default gen_random_uuid(),
  employee_id   uuid not null references public.profiles (id),
  type          public.txn_type not null,
  txn_date      date not null,
  amount        numeric(12,2),
  category_id   uuid references public.categories (id),
  client_id     uuid references public.clients (id),
  place_id      uuid references public.places (id),
  description   text,                          -- البيان
  giver_name    text,                          -- receipt: who handed over the cash
  method        public.payment_method,         -- receipt / refund
  billable      boolean not null default false, -- مطالبة (meaning still to confirm)
  over_fare     boolean not null default false, -- amount above the place's fare → flag in review
  status        public.txn_status not null default 'pending',
  reviewed_by   uuid references public.profiles (id),
  reviewed_at   timestamptz,
  reject_reason text,
  cancelled_by  uuid references public.profiles (id),
  cancelled_at  timestamptz,
  cancel_reason text,
  period_id     uuid references public.periods (id),
  created_by    uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint amount_by_type check (
    case type
      when 'task'    then amount is null
      when 'opening' then amount is not null
      else amount is not null and amount > 0
    end),
  constraint expense_has_category check (type <> 'expense' or category_id is not null),
  constraint receipt_has_method   check (type <> 'receipt' or method is not null),
  constraint task_has_subject     check (
    type <> 'task' or client_id is not null or place_id is not null
    or nullif(btrim(description), '') is not null),
  constraint reject_has_reason    check (status <> 'rejected' or nullif(btrim(reject_reason), '') is not null),
  constraint reviewed_has_reviewer check (status not in ('approved', 'rejected') or reviewed_at is not null)
);

create index custody_txn_employee_date_idx on public.custody_transactions (employee_id, txn_date, created_at);
create index custody_txn_pending_idx       on public.custody_transactions (created_at) where status = 'pending';
create index custody_txn_category_idx      on public.custody_transactions (category_id);
create index custody_txn_client_idx        on public.custody_transactions (client_id);
create index custody_txn_place_idx         on public.custody_transactions (place_id);
create index custody_txn_period_idx        on public.custody_transactions (period_id);

-- Effect of one transaction on the balance. Single source of truth for all views.
create function private.txn_effect(p_type public.txn_type, p_status public.txn_status, p_amount numeric)
returns numeric
language sql immutable parallel safe
set search_path = ''
as $$
  select (case
    when p_status in ('rejected', 'cancelled') then 0
    when p_type in ('opening', 'receipt')      then p_amount
    when p_type in ('expense', 'refund')       then -p_amount
    else 0
  end)::numeric(12,2);
$$;

-- Shared row checks for insert and content edits.
create function private.prepare_txn(r public.custody_transactions)
returns public.custody_transactions
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_requires_place boolean;
  v_fare numeric(12,2);
begin
  if exists (
    select 1 from public.periods p
    where p.employee_id = r.employee_id and r.txn_date between p.date_from and p.date_to
  ) then
    raise exception 'التاريخ % يقع في فترة مقفلة', r.txn_date;
  end if;

  r.description := nullif(btrim(r.description), '');
  r.giver_name  := nullif(btrim(r.giver_name), '');

  if r.type = 'expense' then
    select c.requires_place into v_requires_place from public.categories c where c.id = r.category_id;
    if v_requires_place and r.place_id is null then
      raise exception 'المكان مطلوب لهذا النوع من المصروفات';
    end if;
  end if;

  r.over_fare := false;
  if r.type = 'expense' and r.place_id is not null then
    select pl.default_fare into v_fare from public.places pl where pl.id = r.place_id;
    r.over_fare := coalesce(r.amount > v_fare, false);
  end if;

  return r;
end;
$$;

create function private.custody_txn_before_insert()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  new.created_at := now();
  new.updated_at := now();

  if v_actor is not null then
    -- Nobody records money into their own account: the other admin does it.
    if new.type in ('opening', 'receipt', 'refund') and new.employee_id = v_actor then
      raise exception 'لا يمكنك تسجيل استلام أو رد في عهدتك؛ يسجّله المسؤول الآخر';
    end if;

    new.created_by    := v_actor;
    new.period_id     := null;
    new.cancelled_by  := null;
    new.cancelled_at  := null;
    new.cancel_reason := null;
    new.reject_reason := null;

    if new.type = 'expense' then
      -- No approval before spending; review happens after.
      new.status      := 'pending';
      new.reviewed_by := null;
      new.reviewed_at := null;
    else
      -- Receipts/refunds/opening are recorded by an admin; tasks carry no money.
      new.status      := 'approved';
      new.reviewed_by := v_actor;
      new.reviewed_at := now();
    end if;
  end if;

  return private.prepare_txn(new);
end;
$$;

create function private.custody_txn_before_update()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_admin boolean := private.is_admin();
  v_content_changed boolean;
begin
  if new.id <> old.id or new.employee_id <> old.employee_id or new.type <> old.type
     or new.created_by is distinct from old.created_by or new.created_at <> old.created_at then
    raise exception 'لا يمكن تغيير الموظف أو نوع الحركة';
  end if;

  if old.period_id is not null then
    raise exception 'الحركة ضمن فترة مقفلة ولا يمكن تعديلها';
  end if;

  v_content_changed :=
    (new.txn_date, new.amount, new.category_id, new.client_id, new.place_id,
     new.description, new.giver_name, new.method, new.billable)
    is distinct from
    (old.txn_date, old.amount, old.category_id, old.client_id, old.place_id,
     old.description, old.giver_name, old.method, old.billable);

  new.updated_at := now();
  new.over_fare  := old.over_fare;

  if v_actor is null then
    -- Service role / maintenance: no workflow, but keep row checks.
    if v_content_changed then
      return private.prepare_txn(new);
    end if;
    return new;
  end if;

  -- Allowed status transitions.
  if new.status <> old.status and not (
       (old.status = 'pending'  and new.status in ('approved', 'rejected', 'cancelled'))
    or (old.status = 'approved' and new.status = 'cancelled')
    or (old.status = 'rejected' and new.status = 'pending')
  ) then
    raise exception 'لا يمكن تغيير الحالة من % إلى %', old.status, new.status;
  end if;

  if not v_admin then
    -- Employee (RLS already limits to own expense/task rows).
    if new.period_id is distinct from old.period_id then
      raise exception 'غير مسموح';
    end if;
    if old.type = 'expense' and old.status <> 'pending' then
      raise exception 'لا يمكن تعديل المصروف بعد مراجعته';
    end if;
    if old.status = 'cancelled' then
      raise exception 'الحركة ملغاة';
    end if;
    if new.status <> old.status and new.status <> 'cancelled' then
      raise exception 'غير مسموح';
    end if;
    new.reviewed_by   := old.reviewed_by;
    new.reviewed_at   := old.reviewed_at;
    new.reject_reason := old.reject_reason;
  else
    if new.status in ('approved', 'rejected') and new.status <> old.status then
      if old.employee_id = v_actor then
        raise exception 'لا يمكنك مراجعة مصروفاتك؛ يراجعها المسؤول الآخر';
      end if;
      new.reviewed_by := v_actor;
      new.reviewed_at := now();
      if new.status = 'approved' then
        new.reject_reason := null;
      end if;
    elsif old.status = 'rejected' and new.status = 'pending' then
      new.reviewed_by   := null;
      new.reviewed_at   := null;
      new.reject_reason := null;
    else
      new.reviewed_by   := old.reviewed_by;
      new.reviewed_at   := old.reviewed_at;
      new.reject_reason := old.reject_reason;
    end if;

    if v_content_changed and old.type = 'expense' and old.status in ('approved', 'rejected') then
      raise exception 'لا يمكن تعديل مصروف بعد مراجعته؛ ألغِه وأدخله من جديد';
    end if;
  end if;

  if new.status = 'cancelled' and old.status <> 'cancelled' then
    if old.status = 'approved' and old.type <> 'task' and nullif(btrim(new.cancel_reason), '') is null then
      raise exception 'سبب الإلغاء مطلوب';
    end if;
    new.cancelled_by := v_actor;
    new.cancelled_at := now();
  else
    new.cancelled_by  := old.cancelled_by;
    new.cancelled_at  := old.cancelled_at;
    new.cancel_reason := old.cancel_reason;
  end if;

  if v_content_changed then
    return private.prepare_txn(new);
  end if;
  return new;
end;
$$;

create trigger custody_txn_before_insert before insert on public.custody_transactions
  for each row execute function private.custody_txn_before_insert();
create trigger custody_txn_before_update before update on public.custody_transactions
  for each row execute function private.custody_txn_before_update();

-- -----------------------------------------------------------------------------
-- Attachments (receipt photos). Files live in the private `receipts` bucket at
-- <employee_id>/<transaction_id>/<file>.jpg and are served via signed URLs.
-- -----------------------------------------------------------------------------
create table public.attachments (
  id             uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.custody_transactions (id),
  storage_path   text not null unique,
  mime_type      text not null default 'image/jpeg',
  size_bytes     integer check (size_bytes > 0),
  uploaded_by    uuid references public.profiles (id) default auth.uid(),
  removed_at     timestamptz,  -- soft delete
  removed_by     uuid references public.profiles (id),
  created_at     timestamptz not null default now()
);
create index attachments_txn_idx on public.attachments (transaction_id);

-- -----------------------------------------------------------------------------
-- Assets (عهد الأصول)
-- -----------------------------------------------------------------------------
create table public.assets (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique check (btrim(code) <> ''),
  asset_type    public.asset_type not null,
  name          text not null check (btrim(name) <> ''),
  serial_number text,
  status        public.asset_status not null default 'available',
  branch_id     uuid references public.branches (id),
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.asset_assignments (
  id                      uuid primary key default gen_random_uuid(),
  asset_id                uuid not null references public.assets (id),
  employee_id             uuid not null references public.profiles (id),
  assigned_by             uuid references public.profiles (id) default auth.uid(),
  assigned_at             timestamptz not null default now(),
  handover_condition      text,
  handover_photo_path     text,
  employee_confirmed_at   timestamptz,   -- employee confirms receipt in the app
  employee_signature_path text,
  returned_at             timestamptz,
  received_back_by        uuid references public.profiles (id),
  return_condition        text,
  return_photo_path       text,
  return_signature_path   text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  check (returned_at is null or returned_at >= assigned_at)
);
create unique index asset_assignments_one_open_uq on public.asset_assignments (asset_id) where returned_at is null;
create index asset_assignments_employee_idx on public.asset_assignments (employee_id);

-- Keep assets.status in step with assignments; employees may only confirm receipt.
create function private.asset_assignment_sync()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if (select a.status from public.assets a where a.id = new.asset_id) <> 'available' then
      raise exception 'الأصل غير متاح للتسليم';
    end if;
    update public.assets set status = 'assigned' where id = new.asset_id;
  elsif tg_op = 'UPDATE' then
    if (select auth.uid()) is not null and not private.is_admin() then
      if (new.asset_id, new.employee_id, new.assigned_by, new.assigned_at, new.handover_condition,
          new.handover_photo_path, new.returned_at, new.received_back_by, new.return_condition,
          new.return_photo_path, new.return_signature_path)
         is distinct from
         (old.asset_id, old.employee_id, old.assigned_by, old.assigned_at, old.handover_condition,
          old.handover_photo_path, old.returned_at, old.received_back_by, old.return_condition,
          old.return_photo_path, old.return_signature_path) then
        raise exception 'يمكنك فقط تأكيد استلام الأصل';
      end if;
      if old.employee_confirmed_at is not null then
        raise exception 'تم تأكيد الاستلام من قبل';
      end if;
      new.employee_confirmed_at := now();
    end if;
    if old.returned_at is null and new.returned_at is not null then
      new.received_back_by := coalesce(new.received_back_by, (select auth.uid()));
      update public.assets set status = 'available' where id = new.asset_id and status = 'assigned';
    end if;
  end if;
  return new;
end;
$$;

create trigger asset_assignment_sync before insert or update on public.asset_assignments
  for each row execute function private.asset_assignment_sync();

-- -----------------------------------------------------------------------------
-- Notifications, settings, audit log
-- -----------------------------------------------------------------------------
create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id),
  kind         text not null,          -- negative_balance, pending_review, low_balance, …
  title        text not null,
  body         text,
  link         text,
  read_at      timestamptz,
  created_at   timestamptz not null default now()
);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);

create table public.settings (
  key         text primary key,
  value       jsonb not null,
  description text,
  updated_by  uuid references public.profiles (id),
  updated_at  timestamptz not null default now()
);

-- Money thresholds are stored as strings to keep them exact.
insert into public.settings (key, value, description) values
  ('alert_negative_balance_below', '"500.00"', 'نبّه عندما يقل الرصيد عن سالب هذا المبلغ'),
  ('alert_low_balance_below',      '"100.00"', 'نبّه الموظف عندما يقترب رصيده من الصفر'),
  ('alert_pending_review_days',    '3',        'نبّه المسؤولين عن المصروفات المعلّقة أكثر من هذا العدد من الأيام');

create table public.audit_log (
  id         bigint generated always as identity primary key,
  table_name text not null,
  row_id     text,
  action     text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  old_data   jsonb,
  new_data   jsonb,
  actor_id   uuid,       -- auth.uid(); null = service role / SQL editor
  at         timestamptz not null default now()
);
create index audit_log_row_idx on public.audit_log (table_name, row_id);
create index audit_log_at_idx  on public.audit_log (at desc);

create function private.audit_row()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
begin
  insert into public.audit_log (table_name, row_id, action, old_data, new_data, actor_id)
  values (
    tg_table_name,
    coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'key', v_old ->> 'key'),
    tg_op, v_old, v_new, (select auth.uid())
  );
  return null;
end;
$$;

create function private.audit_log_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log is append-only';
end;
$$;

create trigger audit_log_immutable before update or delete on public.audit_log
  for each row execute function private.audit_log_immutable();

-- Admins cannot demote or deactivate themselves (avoids locking the office out).
create function private.profiles_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id = (select auth.uid()) and (new.role <> old.role or not new.active) then
    raise exception 'لا يمكنك تغيير صلاحيتك أو إيقاف حسابك';
  end if;
  if new.id <> old.id then
    raise exception 'غير مسموح';
  end if;
  return new;
end;
$$;

create trigger profiles_guard before update on public.profiles
  for each row execute function private.profiles_guard();

-- updated_at, audit and no-delete triggers.
do $$
declare
  t text;
begin
  foreach t in array array['branches', 'profiles', 'clients', 'places', 'categories',
                           'assets', 'asset_assignments'] loop
    execute format('create trigger set_updated_at before update on public.%I
                    for each row execute function private.set_updated_at()', t);
  end loop;

  foreach t in array array['branches', 'profiles', 'clients', 'places', 'categories', 'periods',
                           'custody_transactions', 'attachments', 'assets', 'asset_assignments',
                           'settings'] loop
    execute format('create trigger audit after insert or update or delete on public.%I
                    for each row execute function private.audit_row()', t);
  end loop;

  foreach t in array array['branches', 'profiles', 'clients', 'places', 'categories', 'periods',
                           'custody_transactions', 'attachments', 'assets', 'asset_assignments'] loop
    execute format('create trigger forbid_delete before delete on public.%I
                    for each row execute function private.forbid_delete()', t);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Views (security_invoker: the caller's RLS applies, so employees see only themselves)
-- -----------------------------------------------------------------------------

-- Every transaction with its effect and the running balance after it.
create view public.custody_ledger
with (security_invoker = true) as
select
  t.*,
  private.txn_effect(t.type, t.status, t.amount) as balance_effect,
  sum(private.txn_effect(t.type, t.status, t.amount)) over (
    partition by t.employee_id
    order by t.txn_date, (t.type <> 'opening'), t.created_at, t.id
    rows between unbounded preceding and current row
  )::numeric(12,2) as running_balance
from public.custody_transactions t;

-- One row per employee per day (the old "one sheet per day"), with closing balance.
create view public.custody_daily
with (security_invoker = true) as
select
  d.employee_id,
  d.txn_date,
  d.received,
  d.spent,
  d.refunded,
  d.task_count,
  d.net_change,
  (sum(d.net_change) over (partition by d.employee_id order by d.txn_date) - d.net_change)::numeric(12,2) as opening_balance,
  sum(d.net_change) over (partition by d.employee_id order by d.txn_date)::numeric(12,2) as closing_balance
from (
  select
    t.employee_id,
    t.txn_date,
    coalesce(sum(t.amount) filter (where t.type = 'receipt' and t.status = 'approved'), 0)::numeric(12,2)               as received,
    coalesce(sum(t.amount) filter (where t.type = 'expense' and t.status in ('approved', 'pending')), 0)::numeric(12,2) as spent,
    coalesce(sum(t.amount) filter (where t.type = 'refund' and t.status = 'approved'), 0)::numeric(12,2)                as refunded,
    count(*) filter (where t.type = 'task' and t.status <> 'cancelled')                                                 as task_count,
    sum(private.txn_effect(t.type, t.status, t.amount))::numeric(12,2)                                                  as net_change
  from public.custody_transactions t
  group by t.employee_id, t.txn_date
) d;

-- Current balance per person.
create view public.custody_balances
with (security_invoker = true) as
select
  p.id        as employee_id,
  p.full_name,
  p.branch_id,
  p.active,
  coalesce(sum(t.amount) filter (where t.type = 'opening' and t.status = 'approved'), 0)::numeric(12,2)  as opening,
  coalesce(sum(t.amount) filter (where t.type = 'receipt' and t.status = 'approved'), 0)::numeric(12,2)  as received,
  coalesce(sum(t.amount) filter (where t.type = 'expense' and t.status = 'approved'), 0)::numeric(12,2)  as spent_approved,
  coalesce(sum(t.amount) filter (where t.type = 'expense' and t.status = 'pending'), 0)::numeric(12,2)   as spent_pending,
  count(*) filter (where t.type = 'expense' and t.status = 'pending')                                    as pending_count,
  coalesce(sum(t.amount) filter (where t.type = 'refund' and t.status = 'approved'), 0)::numeric(12,2)   as refunded,
  coalesce(sum(private.txn_effect(t.type, t.status, t.amount)), 0)::numeric(12,2)                         as balance,
  max(t.txn_date)                                                                                         as last_activity
from public.profiles p
left join public.custody_transactions t on t.employee_id = p.id
group by p.id;

-- -----------------------------------------------------------------------------
-- RPC: close a period (تقفيلة) — admin only, nothing may be pending inside it.
-- -----------------------------------------------------------------------------
create function public.close_period(p_employee uuid, p_from date, p_to date, p_note text default null)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not private.is_admin() then
    raise exception 'للمسؤولين فقط';
  end if;
  if p_employee = (select auth.uid()) then
    raise exception 'يقفل فترتك المسؤول الآخر';
  end if;
  if exists (
    select 1 from public.custody_transactions t
    where t.employee_id = p_employee and t.txn_date between p_from and p_to and t.status = 'pending'
  ) then
    raise exception 'توجد مصروفات بانتظار المراجعة في هذه الفترة';
  end if;

  insert into public.periods (employee_id, date_from, date_to, closed_by, note)
  values (p_employee, p_from, p_to, (select auth.uid()), p_note)
  returning id into v_id;

  update public.custody_transactions t
  set period_id = v_id
  where t.employee_id = p_employee and t.txn_date between p_from and p_to;

  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- (select …) wrappers let Postgres evaluate the helper once per statement.
-- No DELETE policies anywhere: hard deletes are not allowed.
-- -----------------------------------------------------------------------------
alter table public.branches             enable row level security;
alter table public.profiles             enable row level security;
alter table public.clients              enable row level security;
alter table public.places               enable row level security;
alter table public.categories           enable row level security;
alter table public.periods              enable row level security;
alter table public.custody_transactions enable row level security;
alter table public.attachments          enable row level security;
alter table public.assets               enable row level security;
alter table public.asset_assignments    enable row level security;
alter table public.notifications        enable row level security;
alter table public.settings             enable row level security;
alter table public.audit_log            enable row level security;

-- profiles: own row, admins all. Writes by admins (account creation uses the service role).
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));
create policy profiles_insert_admin on public.profiles for insert to authenticated
  with check ((select private.is_admin()));
create policy profiles_update_admin on public.profiles for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- branches, categories, settings: read by any active user, written by admins.
create policy branches_select on public.branches for select to authenticated
  using ((select private.is_active_user()));
create policy branches_write_admin on public.branches for insert to authenticated
  with check ((select private.is_admin()));
create policy branches_update_admin on public.branches for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy categories_select on public.categories for select to authenticated
  using ((select private.is_active_user()));
create policy categories_insert_admin on public.categories for insert to authenticated
  with check ((select private.is_admin()));
create policy categories_update_admin on public.categories for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy settings_select on public.settings for select to authenticated
  using ((select private.is_active_user()));
create policy settings_insert_admin on public.settings for insert to authenticated
  with check ((select private.is_admin()));
create policy settings_update_admin on public.settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- clients / places: everyone reads (picker); employees may add new ones, flagged for cleanup.
create policy clients_select on public.clients for select to authenticated
  using ((select private.is_active_user()));
create policy clients_insert_admin on public.clients for insert to authenticated
  with check ((select private.is_admin()));
create policy clients_insert_employee on public.clients for insert to authenticated
  with check ((select private.is_active_user()) and needs_review and merged_into_id is null
              and created_by = (select auth.uid()));
create policy clients_update_admin on public.clients for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy places_select on public.places for select to authenticated
  using ((select private.is_active_user()));
create policy places_insert_admin on public.places for insert to authenticated
  with check ((select private.is_admin()));
create policy places_insert_employee on public.places for insert to authenticated
  with check ((select private.is_active_user()) and needs_review and merged_into_id is null
              and default_fare is null and created_by = (select auth.uid()));
create policy places_update_admin on public.places for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- periods: employees see their own; created only through close_period (admin).
create policy periods_select on public.periods for select to authenticated
  using ((select private.is_admin()) or employee_id = (select auth.uid()));
create policy periods_insert_admin on public.periods for insert to authenticated
  with check ((select private.is_admin()));

-- custody_transactions
create policy txn_select on public.custody_transactions for select to authenticated
  using ((select private.is_admin())
         or (employee_id = (select auth.uid()) and (select private.is_active_user())));
create policy txn_insert_admin on public.custody_transactions for insert to authenticated
  with check ((select private.is_admin()));
create policy txn_insert_employee on public.custody_transactions for insert to authenticated
  with check (employee_id = (select auth.uid()) and type in ('expense', 'task')
              and (select private.is_active_user()));
create policy txn_update_admin on public.custody_transactions for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy txn_update_employee on public.custody_transactions for update to authenticated
  using (employee_id = (select auth.uid()) and type in ('expense', 'task')
         and (select private.is_active_user()))
  with check (employee_id = (select auth.uid()));

-- attachments: follow the transaction's visibility.
create policy attachments_select on public.attachments for select to authenticated
  using ((select private.is_admin()) or exists (
    select 1 from public.custody_transactions t
    where t.id = attachments.transaction_id and t.employee_id = (select auth.uid())));
create policy attachments_insert on public.attachments for insert to authenticated
  with check ((select private.is_admin()) or exists (
    select 1 from public.custody_transactions t
    where t.id = attachments.transaction_id and t.employee_id = (select auth.uid())
      and t.status = 'pending' and (select private.is_active_user())));
create policy attachments_update_admin on public.attachments for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- assets: admins all; employees see what they currently hold.
create policy assets_select on public.assets for select to authenticated
  using ((select private.is_admin()) or exists (
    select 1 from public.asset_assignments a
    where a.asset_id = assets.id and a.employee_id = (select auth.uid()) and a.returned_at is null));
create policy assets_insert_admin on public.assets for insert to authenticated
  with check ((select private.is_admin()));
create policy assets_update_admin on public.assets for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy asset_assignments_select on public.asset_assignments for select to authenticated
  using ((select private.is_admin()) or employee_id = (select auth.uid()));
create policy asset_assignments_insert_admin on public.asset_assignments for insert to authenticated
  with check ((select private.is_admin()));
create policy asset_assignments_update_admin on public.asset_assignments for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy asset_assignments_confirm_employee on public.asset_assignments for update to authenticated
  using (employee_id = (select auth.uid()) and returned_at is null and (select private.is_active_user()))
  with check (employee_id = (select auth.uid()));

-- notifications: own only; employees may only mark them read (column grant below).
create policy notifications_select on public.notifications for select to authenticated
  using (recipient_id = (select auth.uid()));
create policy notifications_insert_admin on public.notifications for insert to authenticated
  with check ((select private.is_admin()));
create policy notifications_update_own on public.notifications for update to authenticated
  using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));

-- audit_log: admins read; rows are written only by the audit trigger.
create policy audit_log_select_admin on public.audit_log for select to authenticated
  using ((select private.is_admin()));

-- -----------------------------------------------------------------------------
-- Grants (defense in depth on top of RLS)
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke delete, truncate on all tables in schema public from authenticated;
revoke insert, update on public.audit_log from authenticated;
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

revoke all on all functions in schema private from public, anon;
grant execute on function private.is_admin()                                         to authenticated;
grant execute on function private.is_active_user()                                   to authenticated;
grant execute on function private.normalize_name(text)                               to authenticated;
grant execute on function private.txn_effect(public.txn_type, public.txn_status, numeric) to authenticated;

revoke execute on function public.close_period(uuid, date, date, text) from public, anon;
grant execute on function public.close_period(uuid, date, date, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Storage: private buckets. Paths start with the employee's id.
--   receipts/<employee_id>/<transaction_id>/<file>.jpg
--   asset-docs/<employee_id>/<assignment_id>/<file>.(jpg|png)   (photos, signatures)
-- No update/delete policies: files are never overwritten or removed via the API.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('receipts',   'receipts',   false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('asset-docs', 'asset-docs', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "custody files: upload own folder or admin" on storage.objects for insert to authenticated
  with check (
    bucket_id in ('receipts', 'asset-docs')
    and ((select private.is_admin())
         or ((storage.foldername(name))[1] = (select auth.uid())::text and (select private.is_active_user())))
  );

create policy "custody files: read own folder or admin" on storage.objects for select to authenticated
  using (
    bucket_id in ('receipts', 'asset-docs')
    and ((select private.is_admin()) or (storage.foldername(name))[1] = (select auth.uid())::text)
  );
