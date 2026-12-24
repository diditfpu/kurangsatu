// Database Postgres di memori dengan tiruan bagian auth Supabase, plus klien tiruan untuk uji halaman.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const akar = new URL('../', import.meta.url);
export async function buatDb() {
  const pg = new PGlite();
  await pg.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('tes.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    create publication supabase_realtime;`);
  const dir = new URL('supabase/migrations/', akar);
  for (const f of readdirSync(dir).sort()) await pg.exec(readFileSync(new URL(f, dir), 'utf8'));
  const orang = async (cukup = true) => { const id = randomUUID(); await pg.query('insert into auth.users values ($1)', [id]); if (cukup !== null) await pg.query("insert into public.persetujuan (id, boleh, aturan_versi) values ($1, $2, 'tes')", [id, cukup]); return id; };
  const sebagai = (id, sql, p = [], peran = id ? 'authenticated' : 'anon') => pg.transaction(async t => {
    await t.query("select set_config('tes.uid', $1, true)", [id || '']); await t.exec(`set local role ${peran}`);
    return (await t.query(sql, p)).rows;
  });
  const simpan = (id, tabel, data, baris = id) => sebagai(id, `insert into public.${tabel} (id, data) values ($1, $2) on conflict (id) do update set data = excluded.data returning id, data`, [baris, JSON.stringify(data)]);
  return { pg, orang, sebagai, simpan };
}
export function klien({ sebagai, simpan }, uid, dengar) {
  const bungkus = f => { const q = { then: (a, b) => f().then(data => ({ data, error: null }), e => ({ data: null, error: { code: e.code, message: e.message } })).then(a, b) }; return q; };
  return {
    auth: { getSession: async () => ({ data: { session: uid ? { user: { id: uid } } : null } }), onAuthStateChange() {}, signOut: async () => {} },
    channel: () => { const c = { on: (_, o, f) => { (dengar[o.table] ||= new Set()).add(f); return c; }, subscribe: f => f('SUBSCRIBED') }; return c; },
    rpc: (f, a = {}) => bungkus(async () => (await sebagai(uid, `select public.${f}(${Object.keys(a).map((k, i) => `${k} => $${i + 1}`).join(', ')}) as hasil`, Object.values(a)))[0].hasil),
    from: t => ({
      select: k => {
        let di = '', p = [];
        const q = bungkus(() => sebagai(uid, `select ${k} from public.${t} ${di}`, p));
        q.order = () => q; q.range = () => q; q.eq = (kol, v) => { di = `where ${kol} = $1`; p = [v]; return q; };
        return q;
      },
      upsert: b => ({ select: () => ({ single: () => bungkus(async () => { const [r] = await simpan(uid, t, b.data, b.id); dengar[t]?.forEach(f => setTimeout(() => f({ eventType: 'UPDATE', new: structuredClone(r) }))); return r; }) }) }),
      delete: () => ({ eq: (_, id) => bungkus(async () => { await sebagai(uid, `delete from public.${t} where id = $1`, [id]); dengar[t]?.forEach(f => setTimeout(() => f({ eventType: 'DELETE', old: { id } }))); }) })
    })
  };
}
