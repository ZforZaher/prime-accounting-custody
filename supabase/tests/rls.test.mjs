// Policy tests: runs all migrations on PGlite (in-memory Postgres) with minimal
// Supabase stubs (auth.uid, storage), then checks RLS and the workflow per role.
// Usage: npm run test:db
import { PGlite } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readdirSync, readFileSync } from 'node:fs'

const dir = new URL('../migrations/', import.meta.url)
const migration = readdirSync(dir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(new URL(f, dir), 'utf8'))
  .join('\n')
const db = new PGlite({ extensions: { btree_gist } })

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema extensions; create schema auth; create schema storage;
  grant usage on schema public, auth, storage, extensions to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public bool, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant select, insert on storage.objects to authenticated;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  set search_path = "$user", public, extensions;
`)
await db.exec(migration)
console.log('MIGRATION APPLIED OK')

const U = {
  A1: '00000000-0000-0000-0000-0000000000a1', // manager (admin)
  A2: '00000000-0000-0000-0000-0000000000a2', // cashier (admin, has custody)
  E1: '00000000-0000-0000-0000-0000000000e1', // Monira
  E2: '00000000-0000-0000-0000-0000000000e2',
}
await db.exec(`
  insert into auth.users values ('${U.A1}'),('${U.A2}'),('${U.E1}'),('${U.E2}');
  insert into profiles (id, full_name, phone, role) values
    ('${U.A1}','المدير','01000000001','admin'), ('${U.A2}','الصراف','01000000002','admin'),
    ('${U.E1}','منيرة','01000000003','employee'), ('${U.E2}','موظف ٢','01000000004','employee');
  insert into categories (id, name, requires_place) values
    ('00000000-0000-0000-0000-00000000c001','انتقالات',true), ('00000000-0000-0000-0000-00000000c002','نشر',false);
  insert into places (id, name, default_fare) values ('00000000-0000-0000-0000-0000000000f1', 'مأمورية مدينة نصر أول', 42);
`)
const TRANSPORT = '00000000-0000-0000-0000-00000000c001'
const PUBLISH = '00000000-0000-0000-0000-00000000c002'
const PLACE = '00000000-0000-0000-0000-0000000000f1'

let pass = 0, fail = 0
async function as(user, sql, params = []) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`)
  try { return await db.query(sql, params) } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`) }
}
async function ok(name, fn) {
  try { const r = await fn(); pass++; console.log('  ✓', name, r === undefined ? '' : JSON.stringify(r)) }
  catch (e) { fail++; console.log('  ✗', name, '→', e.message) }
}
async function denied(name, fn) {
  try { await fn(); fail++; console.log('  ✗', name, '→ was NOT blocked') }
  catch (e) { pass++; console.log('  ✓', name, '(blocked:', e.message + ')') }
}
async function expect(name, fn, want) {
  try {
    const got = await fn()
    if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('  ✓', name, JSON.stringify(got)) }
    else { fail++; console.log('  ✗', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want)) }
  } catch (e) { fail++; console.log('  ✗', name, '→', e.message) }
}
const one = async (u, sql, p) => (await as(u, sql, p)).rows

console.log('\nAdmin records money')
await ok('A1 records opening 74.53 for Monira', () => one(U.A1, `insert into custody_transactions (employee_id,type,txn_date,amount) values ($1,'opening','2026-11-01',74.53) returning status`, [U.E1]))
await ok('A1 records receipt 4200 cash', () => one(U.A1, `insert into custody_transactions (employee_id,type,txn_date,amount,method,giver_name) values ($1,'receipt','2026-11-02',4200,'cash','أ/ أحمد عبد الراضي') returning status, reviewed_by`, [U.E1]))
await denied('A2 records receipt into own account', () => one(U.A2, `insert into custody_transactions (employee_id,type,txn_date,amount,method) values ($1,'receipt','2026-11-02',100,'cash')`, [U.A2]))

console.log('\nEmployee adds expenses and tasks')
await denied('E1 transport expense without place', () => one(U.E1, `insert into custody_transactions (employee_id,type,txn_date,amount,category_id) values ($1,'expense','2026-11-03',20,$2)`, [U.E1, TRANSPORT]))
const t1 = (await one(U.E1, `insert into custody_transactions (employee_id,type,txn_date,amount,category_id,place_id,status) values ($1,'expense','2026-11-03',50,$2,$3,'approved') returning id,status,over_fare`, [U.E1, TRANSPORT, PLACE]))[0]
await expect('E1 transport 50 > fare 42: pending + over_fare (status forced)', async () => ({ s: t1.status, f: t1.over_fare }), { s: 'pending', f: true })
const t2 = (await one(U.E1, `insert into custody_transactions (employee_id,type,txn_date,amount,category_id) values ($1,'expense','2026-11-03',2752,$2) returning id`, [U.E1, PUBLISH]))[0]
await ok('E1 records a task without amount', () => one(U.E1, `insert into custody_transactions (employee_id,type,txn_date,description) values ($1,'task','2026-11-03','استلام بطاقة ضريبية') returning status`, [U.E1]))
await denied('E1 records a receipt (top-up) for herself', () => one(U.E1, `insert into custody_transactions (employee_id,type,txn_date,amount,method) values ($1,'receipt','2026-11-03',1000,'cash')`, [U.E1]))
await denied('E1 inserts an expense for E2', () => one(U.E1, `insert into custody_transactions (employee_id,type,txn_date,amount,category_id) values ($1,'expense','2026-11-03',10,$2)`, [U.E2, PUBLISH]))
await ok('E1 edits her pending expense 50 → 42 (over_fare clears)', () => one(U.E1, `update custody_transactions set amount=42 where id=$1 returning amount, over_fare`, [t1.id]))
await denied('E1 approves her own expense', () => one(U.E1, `update custody_transactions set status='approved' where id=$1`, [t1.id]))

console.log('\nVisibility')
await ok('E2 adds an expense', () => one(U.E2, `insert into custody_transactions (employee_id,type,txn_date,amount,category_id) values ($1,'expense','2026-11-03',15,$2)`, [U.E2, PUBLISH]))
await expect('E1 sees only her own rows', async () => (await one(U.E1, `select count(distinct employee_id)::int n from custody_transactions`))[0].n, 1)
await expect('E1 sees only her own balance row', async () => (await one(U.E1, `select count(*)::int n from custody_balances`))[0].n, 1)
await expect('E1 cannot read profiles of others', async () => (await one(U.E1, `select count(*)::int n from profiles`))[0].n, 1)
await expect('E1 cannot read audit_log', async () => (await one(U.E1, `select count(*)::int n from audit_log`))[0].n, 0)
await expect('Admin sees everyone', async () => (await one(U.A1, `select count(*)::int n from custody_balances`))[0].n, 4)

console.log('\nReview')
await denied('A1 rejects without reason', () => one(U.A1, `update custody_transactions set status='rejected' where id=$1`, [t2.id]))
await ok('A1 approves transport expense', () => one(U.A1, `update custody_transactions set status='approved' where id=$1 returning status, reviewed_by is not null as has_reviewer`, [t1.id]))
await ok('A1 rejects publishing expense with reason', () => one(U.A1, `update custody_transactions set status='rejected', reject_reason='لا يوجد إيصال' where id=$1 returning status`, [t2.id]))
await denied('E1 edits approved expense', () => one(U.E1, `update custody_transactions set amount=10 where id=$1`, [t1.id]))
await denied('E1 cancels approved expense', () => one(U.E1, `update custody_transactions set status='cancelled' where id=$1`, [t1.id]))
await denied('A1 edits amount of approved expense', () => one(U.A1, `update custody_transactions set amount=10 where id=$1`, [t1.id]))
const a2e = (await one(U.A2, `insert into custody_transactions (employee_id,type,txn_date,amount,category_id) values ($1,'expense','2026-11-04',30,$2) returning id`, [U.A2, PUBLISH]))[0]
await denied('A2 approves her own expense', () => one(U.A2, `update custody_transactions set status='approved' where id=$1`, [a2e.id]))
await ok('A1 approves A2 expense', () => one(U.A1, `update custody_transactions set status='approved' where id=$1 returning status`, [a2e.id]))

console.log('\nBalances (74.53 + 4200 − 42 approved; 2752 rejected → 0)')
await expect('Monira balance', async () => (await one(U.E1, `select opening, received, spent_approved, spent_pending, balance from custody_balances`))[0],
  { opening: '74.53', received: '4200.00', spent_approved: '42.00', spent_pending: '0.00', balance: '4232.53' })
await ok('Daily view', () => one(U.E1, `select txn_date::text, received, spent, task_count::int, opening_balance, closing_balance from custody_daily order by txn_date`))
await ok('Ledger running balance', () => one(U.E1, `select type, status, amount, balance_effect, running_balance from custody_ledger order by txn_date, created_at`))

console.log('\nPeriod close')
const p3 = (await one(U.E1, `insert into custody_transactions (employee_id,type,txn_date,amount,category_id) values ($1,'expense','2026-11-05',5,$2) returning id`, [U.E1, PUBLISH]))[0]
await denied('Close period while an expense is pending', () => one(U.A1, `select close_period($1,'2026-11-01','2026-11-30')`, [U.E1]))
await ok('E1 cancels her pending expense', () => one(U.E1, `update custody_transactions set status='cancelled' where id=$1 returning status, cancelled_by is not null as by`, [p3.id]))
await denied('E1 closes her own period', () => one(U.E1, `select close_period($1,'2026-11-01','2026-11-30')`, [U.E1]))
await ok('A1 closes November', () => one(U.A1, `select close_period($1,'2026-11-01','2026-11-30') is not null as closed`, [U.E1]))
await denied('Overlapping period', () => one(U.A1, `select close_period($1,'2026-11-30','2026-12-05')`, [U.E1]))
await denied('E1 adds expense dated in closed period', () => one(U.E1, `insert into custody_transactions (employee_id,type,txn_date,amount,category_id) values ($1,'expense','2026-11-10',5,$2)`, [U.E1, PUBLISH]))
await denied('A1 edits a locked receipt', () => one(U.A1, `update custody_transactions set amount=1 where type='receipt' and employee_id=$1`, [U.E1]))
await ok('E1 adds expense in December (open)', () => one(U.E1, `insert into custody_transactions (employee_id,type,txn_date,amount,category_id) values ($1,'expense','2026-12-01',5,$2) returning status`, [U.E1, PUBLISH]))

console.log('\nNo hard deletes')
await denied('Admin deletes a transaction', () => one(U.A1, `delete from custody_transactions where employee_id=$1`, [U.E2]))
await denied('Admin deletes audit log', () => one(U.A1, `delete from audit_log`))
await denied('Even postgres cannot delete a transaction', () => db.query(`delete from custody_transactions`))
await expect('Audit log has entries', async () => (await one(U.A1, `select count(*) > 10 as ok from audit_log`))[0].ok, true)

console.log('\nClients / places')
await ok('A1 adds client "العلامه التجاريه"', () => one(U.A1, `insert into clients (name) values ('العلامه التجاريه') returning name_key`))
await denied('Duplicate spelling "العلامة التجارية " blocked', () => one(U.A1, `insert into clients (name) values ('العلامة  التجارية ')`))
await ok('E1 adds new client (flagged)', () => one(U.E1, `insert into clients (name, needs_review) values ('ام ام اي', true) returning needs_review`))
await denied('E1 adds unflagged client', () => one(U.E1, `insert into clients (name) values ('عميل جديد')`))
await denied('E1 adds place with a fare', () => one(U.E1, `insert into places (name, needs_review, default_fare) values ('مكان', true, 10)`))
await expect('normalize "ا/ حمد" vs "أ/حمد"', async () => (await db.query(`select private.normalize_name('ا/ حمد ') = private.normalize_name('أ/حمد') as eq`)).rows[0].eq, true)

console.log('\nAssets')
const asset = (await one(U.A1, `insert into assets (code, asset_type, name) values ('LAP-01','laptop','Dell') returning id`))[0]
const asg = (await one(U.A1, `insert into asset_assignments (asset_id, employee_id) values ($1,$2) returning id`, [asset.id, U.E1]))[0]
await expect('Asset now assigned', async () => (await one(U.A1, `select status from assets where id=$1`, [asset.id]))[0].status, 'assigned')
await expect('E1 sees her asset', async () => (await one(U.E1, `select count(*)::int n from assets`))[0].n, 1)
await expect('E2 sees no assets', async () => (await one(U.E2, `select count(*)::int n from assets`))[0].n, 0)
await denied('E1 marks it returned', () => one(U.E1, `update asset_assignments set returned_at=now() where id=$1`, [asg.id]))
await ok('E1 confirms receipt', () => one(U.E1, `update asset_assignments set employee_confirmed_at=now(), employee_signature_path='x' where id=$1 returning employee_confirmed_at is not null as confirmed`, [asg.id]))
await denied('Second assignment of the same asset', () => one(U.A1, `insert into asset_assignments (asset_id, employee_id) values ($1,$2)`, [asset.id, U.E2]))
await ok('A1 records return', () => one(U.A1, `update asset_assignments set returned_at=now() where id=$1 returning received_back_by is not null as by`, [asg.id]))
await expect('Asset available again', async () => (await one(U.A1, `select status from assets where id=$1`, [asset.id]))[0].status, 'available')

console.log('\nProfiles & storage')
await denied('E1 changes own role', () => one(U.E1, `update profiles set role='admin' where id=$1 returning id`, [U.E1]).then(r => { if (!r.length) throw new Error('0 rows'); }))
await denied('A1 demotes self', () => one(U.A1, `update profiles set role='employee' where id=$1`, [U.A1]))
await ok('A1 deactivates E2', () => one(U.A1, `update profiles set active=false where id=$1 returning active`, [U.E2]))
await expect('Deactivated E2 sees nothing', async () => (await one(U.E2, `select count(*)::int n from custody_transactions`))[0].n, 0)
await denied('Deactivated E2 cannot add expense', () => one(U.E2, `insert into custody_transactions (employee_id,type,txn_date,amount,category_id) values ($1,'expense','2026-12-02',5,$2)`, [U.E2, PUBLISH]))
await ok('E1 uploads receipt to own folder', () => one(U.E1, `insert into storage.objects (bucket_id, name) values ('receipts', $1) returning bucket_id`, [`${U.E1}/t/1.jpg`]))
await denied('E1 uploads into E2 folder', () => one(U.E1, `insert into storage.objects (bucket_id, name) values ('receipts', $1)`, [`${U.E2}/t/1.jpg`]))
await denied('anon reads transactions', async () => { await db.exec(`set role anon`); try { await db.query(`select * from custody_transactions`) } finally { await db.exec('reset role') } })

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
