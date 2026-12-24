import test from 'node:test';
import assert from 'node:assert/strict';
import { buatDb } from './siapkan.mjs';
const d = await buatDb(), [tuan, a, b, c] = [await d.orang(), await d.orang(), await d.orang(), await d.orang()];
const lobby = x => ({ items: [{ id: 'L1', g: 'ml', title: 'Uji', size: 2, need: ['Roamer'], ...x }] });
const kode = async u => (await d.sebagai(u, 'select code, link from public.lobby_codes')).map(x => x.code);

test('pengunjung tanpa login tidak bisa membaca atau menulis', async () => {
  for (const t of ['players', 'links', 'lobbies', 'lobby_codes', 'links_privat', 'pengelola']) await assert.rejects(d.sebagai(null, `select * from public.${t}`), /permission denied/);
  await assert.rejects(d.sebagai(null, 'insert into public.players (id) values ($1)', [a]), /permission denied/);
});
test('pemain hanya bisa mengubah datanya sendiri', async () => {
  await d.simpan(a, 'players', { nick: 'A' });
  await assert.rejects(d.simpan(b, 'players', { nick: 'palsu' }, a), /row-level security/);
  await d.sebagai(b, 'delete from public.players where id = $1', [a]);
  assert.equal((await d.sebagai(b, 'select data from public.players where id = $1', [a]))[0].data.nick, 'A');
  await assert.rejects(d.sebagai(b, 'insert into public.pengelola values ($1)', [b]), /permission denied/);
});
test('ID lobby hanya untuk tuan rumah dan pemain yang duduk', async () => {
  const [r] = await d.simpan(tuan, 'lobbies', lobby({ code: '123456', link: '' }));
  assert.equal(r.data.items[0].ada, true); assert.ok(!('code' in r.data.items[0]));
  assert.deepEqual(await kode(tuan), ['123456']); assert.deepEqual(await kode(a), []);
  await d.simpan(a, 'links', { join: { L1: 1 } }); assert.deepEqual(await kode(a), ['123456']);
  await new Promise(r => setTimeout(r, 5));
  await d.simpan(b, 'links', { join: { L1: 1 } }); assert.deepEqual(await kode(b), [], 'antrean tidak dapat ID');
  await d.simpan(a, 'links', { join: {} }); assert.deepEqual(await kode(b), ['123456'], 'antrean naik ke kursi'); assert.deepEqual(await kode(a), []);
});
test('menyimpan lobby tanpa kunci code tidak menghapus ID, kode kosong menghapusnya', async () => {
  await d.simpan(tuan, 'lobbies', lobby({ note: 'x' })); assert.deepEqual(await kode(tuan), ['123456']);
  const [r] = await d.simpan(tuan, 'lobbies', lobby({ code: '', link: '' })); assert.equal(r.data.items[0].ada, false); assert.deepEqual(await kode(tuan), []);
  await d.simpan(tuan, 'lobbies', lobby({ code: '9999' })); await d.simpan(tuan, 'lobbies', { items: [] }); assert.deepEqual(await kode(tuan), []);
});
test('urutan duduk memakai jam server dan tidak bisa dipalsukan', async () => {
  const [x] = await d.simpan(c, 'links', { join: { L9: 1 } }); assert.ok(x.data.join.L9 > 1.7e12);
  await new Promise(r => setTimeout(r, 5));
  const [y] = await d.simpan(c, 'links', { join: { L9: 5, L8: 5 } }); assert.equal(y.data.join.L9, x.data.join.L9); assert.ok(y.data.join.L8 > x.data.join.L9);
});
test('daftar sembunyikan tidak terbaca pemain lain', async () => {
  await d.simpan(a, 'links', { hide: [b], seen: 7, to: [] });
  assert.ok(!('hide' in (await d.sebagai(b, 'select data from public.links where id = $1', [a]))[0].data));
  assert.equal((await d.sebagai(b, 'select * from public.links_privat')).length, 0);
  await d.simpan(a, 'links', { to: [b] });
  assert.deepEqual((await d.sebagai(a, 'select data from public.links_privat'))[0].data, { hide: [b], seen: 7 });
});
test('hapus data ikut menghapus data tersembunyi', async () => {
  await d.simpan(tuan, 'lobbies', lobby({ code: '555' }));
  await d.sebagai(tuan, 'delete from public.lobbies where id = $1', [tuan]); await d.sebagai(a, 'delete from public.links where id = $1', [a]);
  assert.equal((await d.pg.query('select * from public.lobby_codes')).rows.length, 0); assert.equal((await d.pg.query('select * from public.links_privat where id = $1', [a])).rows.length, 0);
});
test('pengelola bisa menghapus postingan pemain lain', async () => {
  await d.simpan(b, 'posts', { items: [{ id: 'P', text: 'x' }] }); await d.pg.query('insert into public.pengelola values ($1)', [c]);
  await d.simpan(c, 'posts', { items: [] }, b); assert.equal((await d.sebagai(a, 'select data from public.posts where id = $1', [b]))[0].data.items.length, 0);
});
test('data rusak atau terlalu besar ditolak', async () => {
  await assert.rejects(d.simpan(a, 'players', []), /check constraint/); await assert.rejects(d.simpan(a, 'players', { x: 'y'.repeat(210000) }), /check constraint/);
  await d.simpan(tuan, 'lobbies', { items: 'bukan daftar' }); await d.simpan(a, 'links', { join: 'bukan objek' });
});
