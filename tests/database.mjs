import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const db = new PGlite({ extensions: { pgcrypto } });
const users = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'];
const key = 'organizer-demo-gastos-v1';
const migrations = new URL('../supabase/migrations/', import.meta.url);

async function rpc(name, ...args) {
  const params = args.map((_, i) => '$' + (i + 1)).join(',');
  const sql = 'select public.organizer_demo_account_' + name + '(' + params + ') as result';
  return (await db.query(sql, args)).rows[0].result;
}

async function login(i) {
  await db.exec(`set role authenticated; set demo.uid='${users[i]}'`);
}

const save = (revision, data) => rpc('save', revision, JSON.stringify(data));
const month = '2026-12';
const summary = () => rpc('settlement', month);
const transfer = () => rpc('record_settlement', month, 5000, '11111111-2222-4000-8000-121212121212');

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema extensions;
    create extension pgcrypto with schema extensions;
    create schema auth;
    create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$select current_setting('demo.uid')::uuid$$;
    insert into auth.users values ('${users[0]}','a@example.test','{}'), ('${users[1]}','b@example.test','{}');
  `);
  for (const sql of fs.readdirSync(migrations).filter(name => name.endsWith('.sql')).sort()) {
    await db.exec(fs.readFileSync(new URL(sql, migrations), 'utf8'));
  }
  await db.exec('insert into organizer_demo.accounts(user_id) select id from auth.users');
  await login(0);
  await assert.rejects(db.query("select public.organizer_demo_load('')"), { code: '42501' });
  const item = { type: 'expense', id: 'x', date: '2026-12-01', desc: 'Aluguel',
    sharedWith: users[1], cents: 5001, sharedTotalCents: 10001 };
  const snapshot = { [key]: JSON.stringify([item]) };
  assert.equal(await save(0, snapshot), 1);
  assert.equal(await save(0, snapshot), null);
  assert.equal((await summary()).balance, 5000);
  await login(1);
  const backup = await rpc('backup');
  assert.deepEqual(backup.snapshot.data, {});
  assert.equal(backup.snapshot.shared[0].cents, 5000);
  assert.equal((await summary()).balance, -5000);
  assert.equal((await transfer()).balance, 0);
  assert.equal((await transfer()).history.length, 1);
  assert.equal((await rpc('backup')).settlements.length, 1);

  // Uma edição do valor após o pagamento deve recalcular a diferença.
  await login(0);
  const edited = { ...item, cents: 6000, sharedTotalCents: 12000 };
  assert.equal(await save(1, { [key]: JSON.stringify([edited]) }), 2);
  assert.equal((await summary()).balance, 1000);
  assert.equal(await save(2, snapshot), 3);
  assert.equal((await summary()).balance, 0);
  await db.exec("reset role; update organizer_demo.snapshots set expires_at=now()-interval '1 hour'");
  await login(1);
  assert.equal(await rpc('load'), null);
  assert.equal((await summary()).balance, null);
  assert.equal((await summary()).incomplete, true);
  await login(0);
  await assert.rejects(rpc('record_settlement', month, 1, '11111111-2222-4000-8000-121212121213'),
    /Incomplete settlement period/);

  // A nova gravação apaga o snapshot expirado. O histórico continua protegido.
  const purchase = { id: 'p', name: 'Curso', date: '2027-01-12', firstMonth: '2027-01',
    cents: 2001, installments: 3, allocation: 'shared', sharedWith: users[1] };
  const card = { id: 'c', name: 'Cartão', closeDay: 31, lastFour: '', purchases: [purchase] };
  assert.equal(await save(0, { [key + '-cartoes-v1']: JSON.stringify([card]) }), 1);
  await login(1);
  assert.equal((await summary()).balance, null);
  assert.equal((await summary()).history.length, 1);
  assert.equal((await rpc('load')).shared[0].cents, 1000);
  assert.equal((await rpc('settlement', '2027-01')).balance, -1000);
  await login(0);
  assert.equal(await save(1, {}), 2);
  await login(1);
  assert.equal(await rpc('load'), null);
  assert.equal((await rpc('settlement', '2027-01')).balance, 0);
  await assert.rejects(save(0, { [key + '-categorias']: 'á'.repeat(131072) }), { code: '22023' });
  console.log('OK — migrações, permissões, revisões, backup, compartilhamento, acerto e expiração');
} finally {
  await db.close();
}
