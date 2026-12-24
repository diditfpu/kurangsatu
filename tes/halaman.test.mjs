import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buatDb, klien } from './siapkan.mjs';
const baca = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), tunggu = n => new Promise(r => setTimeout(r, n)), galat = [];
function buka(sb, luar = {}) {
  const vc = new VirtualConsole(); vc.on('jsdomError', e => galat.push(e.message));
  const html = baca('index.html').replace(/<link rel="stylesheet"[^>]*>/, '').replace(/<script src="js\/vendor\/supabase.js"><\/script>/, '').replace(/<script src="js\/config.js"><\/script>/, '').replace(/<script src="js\/penghubung.js"><\/script>/, () => '<script>' + baca('js/penghubung.js') + '</script>');
  const w = new JSDOM(html, { runScripts: 'dangerously', url: 'https://tes.lokal/', virtualConsole: vc, beforeParse(w) {
    w.scrollTo = () => {}; w.structuredClone = structuredClone; w.HTMLDialogElement.prototype.showModal = function () { this.open = true; }; w.HTMLDialogElement.prototype.close = function () { this.open = false; };
    w.fetch = async () => ({ json: async () => ({ external: luar }) }); if (sb) { w.KS_CONFIG = { url: 'x', key: 'y' }; w.supabase = { createClient: () => sb }; }
  } }).window;
  const $ = i => w.document.getElementById(i);
  return { w, $, klik: s => { const e = w.document.querySelector(s); assert.ok(e, 'tidak ada ' + s); e.click(); }, kirim: f => $(f).dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true })) };
}
const kenalan = async (p, nick) => { p.klik('[data-a="on"]'); p.$('o-nick').value = nick; p.kirim('f-on'); await tunggu(150); };

test('tanpa konfigurasi berjalan di mode coba', async () => {
  const p = buka(); await tunggu(150);
  assert.match(p.$('note-t').textContent, /Mode coba/); assert.equal(p.$('akun').hidden, true);
  await kenalan(p, 'Lokal'); assert.match(p.w.localStorage.getItem('kurangsatu-v1'), /Lokal/); p.w.close();
});
test('dua pemain: buka lobby, duduk, menerima ID, lalu hapus data', async () => {
  const d = await buatDb(), dengar = {}, [u1, u2] = [await d.orang(), await d.orang()];
  const a = buka(klien(d, u1, dengar)), b = buka(klien(d, u2, dengar)); await tunggu(400);
  assert.doesNotMatch(a.$('note-t').textContent, /Mode coba|Menyambung/); assert.equal(a.$('akun').textContent, 'Keluar');
  await kenalan(a, 'Tuan'); await kenalan(b, 'Tamu');
  a.klik('#nav [data-i="lobby"]'); a.klik('#v-lobby [data-a="new"]');
  a.$('n-title').value = 'Lobby uji'; a.$('n-inv').value = 'ID 20481337'; a.kirim('f-new'); await tunggu(300);
  b.klik('#nav [data-i="lobby"]'); const kartu = [...b.w.document.querySelectorAll('.lb')].find(x => /Lobby uji/.test(x.textContent));
  assert.ok(kartu, 'tamu melihat lobby'); assert.match(kartu.textContent, /ID lobby siap/);
  assert.doesNotMatch(JSON.stringify(await d.sebagai(u2, 'select data from public.lobbies')), /20481337/);
  kartu.querySelector('[data-a="join"]').click(); await tunggu(400);
  assert.match(b.$('dv-b').textContent, /20481337/, 'tamu yang duduk melihat ID');
  a.klik('#hb-me'); a.klik('#p-wipe'); a.klik('#p-wipe'); await tunggu(400);
  assert.equal((await d.sebagai(u1, 'select id from public.players where id = $1', [u1])).length, 0);
  assert.equal((await d.sebagai(u2, 'select id from public.players where id = $1', [u2])).length, 1);
  a.w.close(); b.w.close();
});
test('akun baru ditanya usia, dan yang di bawah 18 tetap di mode coba', async () => {
  const d = await buatDb(), u = await d.orang(null), p = buka(klien(d, u, {})); await tunggu(300);
  assert.equal(p.$('d-usia').open, true); assert.match(p.$('note-t').textContent, /Mode coba/);
  p.$('u-lahir').value = (new Date().getFullYear() - 15) + '-01-01'; p.$('u-lahir').dispatchEvent(new p.w.Event('input', { bubbles: true }));
  assert.match(p.$('u-umur').textContent, /15 tahun/); p.kirim('f-usia'); await tunggu(200);
  assert.equal(p.$('u-tolak').hidden, false); assert.equal(p.$('u-isi').hidden, true); p.w.close();
});
test('tombol Google hanya muncul bila penyedianya aktif', async () => {
  const d = await buatDb(), panggil = [], sb = () => { const k = klien(d, null, {}); k.auth.signInWithOAuth = async o => { panggil.push(o); return { error: null }; }; return k; };
  const mati = buka(sb()); await tunggu(150); mati.klik('#akun'); await tunggu(50); assert.equal(mati.$('a-luar').hidden, true);
  const nyala = buka(sb(), { google: true }); await tunggu(150); nyala.klik('#akun'); await tunggu(50); assert.equal(nyala.$('a-luar').hidden, false);
  nyala.klik('#a-google'); await tunggu(20); assert.equal(panggil[0].provider, 'google'); assert.equal(panggil[0].options.redirectTo, 'https://tes.lokal/');
  mati.w.close(); nyala.w.close();
});
test('tidak ada galat skrip', () => assert.deepEqual(galat, []));
