import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
test('konfigurasi hanya memuat kunci publishable', () => {
  const isi = readFileSync(new URL('../js/config.js', import.meta.url), 'utf8'), w = {};
  new Function('window', isi)(w);
  assert.match(w.KS_CONFIG.url, /^https:\/\/[a-z0-9]+\.supabase\.co$/);
  assert.match(w.KS_CONFIG.key, /^sb_publishable_/);
});
