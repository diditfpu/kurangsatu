import test from 'node:test';
import assert from 'node:assert/strict';
import { buatDb } from './siapkan.mjs';
const d = await buatDb(), nyata = (u, lahir) => d.sebagai(u, 'select public.nyatakan_usia($1::date, $2) as ok', [lahir, 'tes']);
const lahir = (tahun, hari = 0) => { const t = new Date(Date.now() + 7 * 36e5); t.setUTCFullYear(t.getUTCFullYear() - tahun); t.setUTCDate(t.getUTCDate() + hari); return t.toISOString().slice(0, 10); };

test('akun yang belum menyatakan usia tidak bisa membaca atau menulis', async () => {
  const lama = await d.orang(), u = await d.orang(null); await d.simpan(lama, 'players', { nick: 'Lama' });
  assert.equal((await d.sebagai(u, 'select * from public.players')).length, 0);
  await assert.rejects(d.simpan(u, 'players', { nick: 'X' }), /row-level security/);
});
test('tepat 18 tahun boleh, kurang sehari tidak', async () => {
  const a = await d.orang(null), b = await d.orang(null);
  assert.equal((await nyata(a, lahir(18)))[0].ok, true); await d.simpan(a, 'players', { nick: 'A' });
  assert.equal((await nyata(b, lahir(18, 1)))[0].ok, false); await assert.rejects(d.simpan(b, 'players', { nick: 'B' }), /row-level security/);
  assert.equal((await nyata(b, lahir(30)))[0].ok, false, 'jawaban pertama yang berlaku');
});
test('persetujuan tidak bisa ditulis langsung dan tanggal ngawur ditolak', async () => {
  const u = await d.orang(null);
  await assert.rejects(d.sebagai(u, "insert into public.persetujuan values ($1, true, 'x')", [u]), /permission denied/);
  await assert.rejects(nyata(u, '1800-01-01'), /tidak masuk akal/); await assert.rejects(nyata(u, '2999-01-01'), /tidak masuk akal/);
  await assert.rejects(d.sebagai(null, "select public.nyatakan_usia('2000-01-01', 'x')"), /permission denied/);
});
test('hapus akun hanya menghapus akun sendiri', async () => {
  const a = await d.orang(), b = await d.orang(); await d.simpan(a, 'players', { nick: 'A' });
  await d.sebagai(a, 'select public.hapus_akun()');
  const sisa = (await d.pg.query('select id from auth.users')).rows.map(x => x.id); assert.ok(!sisa.includes(a)); assert.ok(sisa.includes(b));
  assert.equal((await d.pg.query('select * from public.players where id = $1', [a])).rows.length, 0);
});
