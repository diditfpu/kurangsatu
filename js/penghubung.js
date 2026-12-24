/* Menghubungkan aplikasi ke Supabase lewat bentuk yang sudah dikenal index.html: claude.use('db') dan claude.use('user').
   Tanpa konfigurasi atau tanpa login, aplikasi berjalan di mode coba (tersimpan di perangkat). */
{
const cfg = window.KS_CONFIG || {}, siap = !!(cfg.url && cfg.key && window.supabase);
const sb = siap ? window.supabase.createClient(cfg.url, cfg.key, { auth: { flowType: 'pkce' } }) : null;
const TABEL = ['players', 'links', 'posts', 'lobbies', 'chat', 'squads'], isi = {}, dengar = {};
let uid = null, kode = {}, privat = {};
const salah = e => Object.assign(new Error(e.message), { code: e.code === '42501' ? 'invalid_argument' : e.code || 'gagal' });
const cek = async q => { const { data, error } = await q; if (error) throw salah(error); return data; };
const gabung = (k, id, d) => {
  if (k === 'links' && id === uid) return { ...d, ...privat };
  if (k === 'lobbies' && Array.isArray(d.items)) return { ...d, items: d.items.map(x => { const c = kode[id + '/' + x.id]; return c ? { ...x, code: c.code, link: c.link } : x; }) };
  return d;
};
const foto = (k, id) => ({ id, exists: id in (isi[k] || {}), data: () => structuredClone(gabung(k, id, isi[k][id])) });
const kabari = k => { if (isi[k]) (dengar[k] || []).forEach(f => f({ docs: Object.keys(isi[k]).map(id => foto(k, id)), metadata: { fromCache: false } })); };
const muatKode = async () => { const r = await cek(sb.from('lobby_codes').select('owner,lobby_id,code,link')); kode = Object.fromEntries(r.map(x => [x.owner + '/' + x.lobby_id, x])); };
const muatPrivat = async () => { const r = await cek(sb.from('links_privat').select('data').eq('id', uid)); privat = r[0]?.data || {}; };
const susul = async (k, id) => {
  try { if (k === 'lobbies' || (k === 'links' && id === uid)) await muatKode(); if (k === 'links' && id === uid) await muatPrivat(); } catch {}
  kabari(k); if (k === 'links') kabari('lobbies');
};
const muat = async k => {
  const semua = {};
  for (let i = 0; ; i += 1000) {
    const r = await cek(sb.from(k).select('id,data').order('id').range(i, i + 999));
    r.forEach(x => semua[x.id] = x.data); if (r.length < 1000) break;
  }
  if (k === 'lobbies') await muatKode(); if (k === 'links') await muatPrivat();
  isi[k] = semua; kabari(k);
};
const db = {
  collection: k => ({
    onSnapshot(f, gagal) {
      (dengar[k] ||= []).push(f);
      isi[k] ? kabari(k) : muat(k).catch(e => gagal?.(e));
      return () => { dengar[k] = dengar[k].filter(x => x !== f); };
    }
  }),
  doc(p) {
    const [k, id] = p.split('/');
    return {
      async get() { return foto(k, id); },
      async set(d) { const r = await cek(sb.from(k).upsert({ id, data: d }).select('id,data').single()); (isi[k] ||= {})[id] = r.data; setTimeout(() => susul(k, id), 30); },
      async delete() { await cek(sb.from(k).delete().eq('id', id)); if (isi[k]) delete isi[k][id]; setTimeout(() => susul(k, id), 30); }
    };
  }
};
const user = {
  id: async () => uid, can: async () => true,
  isOwner: async () => { try { return (await cek(sb.from('pengelola').select('id').eq('id', uid))).length > 0; } catch { return false; } }
};
const sesi = siap ? sb.auth.getSession().then(({ data }) => {
  uid = data.session?.user.id || null;
  if (uid) {
    let c = sb.channel('kurang-satu');
    TABEL.forEach(k => { c = c.on('postgres_changes', { event: '*', schema: 'public', table: k }, e => {
      if (!isi[k]) return;
      const id = e.new?.id || e.old?.id; if (!id) return;
      if (e.eventType === 'DELETE') delete isi[k][id]; else isi[k][id] = e.new.data;
      susul(k, id);
    }); });
    let pernah = false;
    c.subscribe(s => { if (s === 'SUBSCRIBED') { if (pernah) Object.keys(isi).forEach(k => muat(k).catch(() => {})); pernah = true; } });
  }
}).catch(() => {}) : Promise.resolve();
window.claude = { use: async n => { await sesi; return !uid ? null : n === 'db' ? db : n === 'user' ? user : null; } };

/* ---------- masuk dan daftar ---------- */
const $ = i => document.getElementById(i), tombol = $('akun'), dlg = $('d-masuk'), pesan = t => { $('a-info').textContent = t; };
let cara = 'masuk';
const atur = c => {
  cara = c;
  $('a-t').textContent = $('a-go').textContent = { masuk: 'Masuk', daftar: 'Daftar', lupa: 'Kirim link', baru: 'Simpan sandi baru' }[c];
  $('a-email').closest('label').hidden = c === 'baru'; $('a-email').required = c !== 'baru';
  $('a-sandi').closest('label').hidden = c === 'lupa'; $('a-sandi').required = c !== 'lupa';
  $('a-sandi').autocomplete = c === 'masuk' ? 'current-password' : 'new-password';
  $('a-ganti').textContent = c === 'masuk' ? 'Belum punya akun? Daftar' : 'Sudah punya akun? Masuk';
  $('a-ganti').hidden = c === 'baru'; $('a-lupa').hidden = c !== 'masuk'; pesan('');
};
const ARTI = { invalid_credentials: 'Email atau sandi salah.', email_not_confirmed: 'Email belum dikonfirmasi. Buka link di emailmu dulu.', user_already_exists: 'Email ini sudah terdaftar. Coba masuk.', weak_password: 'Sandinya terlalu lemah. Pakai minimal 8 karakter.', over_email_send_rate_limit: 'Terlalu banyak email dikirim. Coba lagi nanti.', email_address_not_authorized: 'Pengiriman email untuk umum belum disiapkan pemilik situs.' };
tombol.hidden = !siap;
sesi.then(() => { tombol.textContent = uid ? 'Keluar' : 'Masuk'; });
tombol.addEventListener('click', async () => {
  await sesi;
  if (uid) { await sb.auth.signOut(); location.reload(); } else { atur('masuk'); dlg.showModal(); }
});
$('a-ganti').addEventListener('click', () => atur(cara === 'masuk' ? 'daftar' : 'masuk'));
$('a-lupa').addEventListener('click', () => atur('lupa'));
$('f-masuk').addEventListener('submit', async e => {
  e.preventDefault(); if (!sb) return;
  const email = $('a-email').value.trim(), password = $('a-sandi').value, balik = location.origin + location.pathname;
  $('a-go').disabled = true; pesan('Sebentar.');
  try {
    const { data, error } = await (cara === 'masuk' ? sb.auth.signInWithPassword({ email, password })
      : cara === 'daftar' ? sb.auth.signUp({ email, password, options: { emailRedirectTo: balik } })
      : cara === 'lupa' ? sb.auth.resetPasswordForEmail(email, { redirectTo: balik })
      : sb.auth.updateUser({ password }));
    if (error) pesan(ARTI[error.code] || 'Belum berhasil. Coba lagi sebentar.');
    else if (cara === 'lupa') pesan('Kalau email itu terdaftar, link ganti sandi sudah dikirim.');
    else if (cara === 'daftar' && !data.session) pesan('Cek emailmu, lalu buka link konfirmasinya.');
    else location.reload();
  } catch { pesan('Tidak bisa tersambung. Cek koneksi internetmu.'); }
  $('a-sandi').value = ''; $('a-go').disabled = false;
});
if (sb) sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') setTimeout(() => { atur('baru'); dlg.showModal(); }); });
}
