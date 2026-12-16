/* kredit-HDWijaya: Template oleh HDWijaya (@h4dypurnomo) — https://aitsumerahputih.com. Lisensi Nonkomersial HDWijaya Studio: wajib kredit, dilarang dijual (lihat LICENSE). */
/* Sinkron: menyamakan data antar perangkat lewat Supabase.
   - Aplikasi tetap bekerja penuh tanpa internet. Semua perubahan disimpan dulu di perangkat (gudang.js, store "antrian").
   - Satu siklus: dorong antrian ke cloud (fungsi SQL "dorong"), lalu tarik baris yang lebih baru (kolom "urut").
   - Konflik: yang terakhir diubah menang, per rekaman. Penjualan, belanja, riwayat kasbon selalu rekaman baru.
   - Siklus jalan otomatis: saat dibuka, 2 detik setelah ada perubahan, tiap 30 detik, dan saat internet kembali.
   - Kunci publishable boleh ada di sini: tanpa login tidak ada data yang bisa diakses (Row Level Security). */
(function () {
  'use strict';
  var BAWAAN = { url: 'https://ejaaqoqbziktyhstjtss.supabase.co', kunci: 'sb_publishable_w6F8Y1YtuAvz5Z2hhXFyMg_ZJiEwHFD' };
  var KIRIM_SEKALI = 200, TARIK_SEKALI = 500, TUMPANG_URUT = 200, JEDA_OTOMATIS = 30000;
  var konfig = null, sesi = null, sibuk = null, pemicu = null, opsi = {}, timer = null;
  var status = { tahap: 'mati', pesan: '', terakhir: null, menunggu: 0 };

  function lapor(t, pesan) {
    if (t) status.tahap = t; status.pesan = pesan || '';
    return Gudang.jumlahAntrian().then(function (n) { status.menunggu = n; if (opsi.status) opsi.status(Object.assign({}, status, { email: sesi && sesi.email })); });
  }
  function galatRamah(j, kode) {
    var m = (j && (j.msg || j.message || j.error_description || j.error)) || '';
    if (/Invalid login credentials/i.test(m)) return 'Email atau kata sandi salah.';
    if (/Email not confirmed/i.test(m)) return 'Email belum dikonfirmasi. Buka email dari Supabase lalu klik tautan konfirmasinya.';
    if (/already registered|already exists/i.test(m)) return 'Email ini sudah terdaftar. Pakai tombol Masuk.';
    if (/at least 6|Password should/i.test(m)) return 'Kata sandi minimal 6 karakter.';
    if (/rate limit|over_email_send_rate/i.test(m) || kode === 429) return 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.';
    if (kode === 404 || (j && /PGRST202|PGRST205|42P01|42883/.test(j.code || ''))) return 'Tabel sinkron belum dibuat di Supabase. Jalankan berkas supabase/schema.sql di SQL Editor.';
    if (kode === 401 || kode === 403) return 'Sesi berakhir. Masuk lagi dengan akun toko.';
    return m || ('Server menjawab ' + kode + '.');
  }
  function minta(jalur, o) {
    o = o || {};
    var h = { apikey: konfig.kunci, 'Content-Type': 'application/json' };
    if (sesi && o.auth !== false) h.Authorization = 'Bearer ' + sesi.access_token;
    return fetch(konfig.url.replace(/\/+$/, '') + jalur, { method: o.method || 'GET', headers: h, body: o.body ? JSON.stringify(o.body) : undefined })
      .catch(function () { var e = new Error('Tidak bisa terhubung ke server. Periksa internet.'); e.jaringan = true; throw e; })
      .then(function (r) {
        return r.text().then(function (t) {
          var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = t; }
          if (!r.ok) { var e = new Error(galatRamah(j, r.status)); e.status = r.status; e.kode = j && j.code; throw e; }
          return j;
        });
      });
  }
  function simpanSesi(j, email) {
    sesi = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (j.expires_in || 3600),
      email: (j.user && j.user.email) || email, uid: j.user && j.user.id };
    return Gudang.tulisMeta('awanSesi', sesi);
  }
  function segarkan(paksa) {
    if (!sesi) return Promise.reject(new Error('Belum masuk.'));
    if (!paksa && sesi.expires_at - 90 > Date.now() / 1000) return Promise.resolve();
    return minta('/auth/v1/token?grant_type=refresh_token', { method: 'POST', auth: false, body: { refresh_token: sesi.refresh_token } })
      .then(function (j) { return simpanSesi(j, sesi.email); })
      .catch(function (e) { if (e.status === 400 || e.status === 401) { sesi = null; Gudang.tulisMeta('awanSesi', null); e.message = 'Sesi berakhir. Masuk lagi dengan akun toko.'; } throw e; });
  }

  function dorong() {
    return Gudang.ambilKiriman(KIRIM_SEKALI).then(function (daftar) {
      if (!daftar.length) return;
      var baris = daftar.map(function (r) { return { koleksi: r.koleksi, id: r.id, data: r.dihapus ? null : r.data, diubah: r.diubah, dihapus: r.dihapus, oleh: r.oleh }; });
      return minta('/rest/v1/rpc/dorong', { method: 'POST', body: { baris: baris } })
        .then(function () { return Gudang.selesaiKirim(daftar); })
        .then(function () { if (daftar.length === KIRIM_SEKALI) return dorong(); });
    });
  }
  // Tarik baris dengan urut > kursor. Kursor dikurangi sedikit (tumpang) supaya baris dari transaksi yang selesai
  // belakangan dengan nomor urut lebih kecil tetap ikut; baris yang sama diabaikan oleh Gudang.terapkan.
  function tarik() {
    var total = 0;
    function halaman(kursor) {
      var dari = Math.max(0, kursor - TUMPANG_URUT);
      return minta('/rest/v1/rekaman?select=koleksi,id,data,diubah,dihapus,oleh,urut&urut=gt.' + dari + '&order=urut.asc&limit=' + TARIK_SEKALI)
        .then(function (rows) {
          rows = rows || [];
          var maks = rows.reduce(function (m, r) { return Math.max(m, +r.urut); }, kursor);
          return Gudang.terapkan(rows).then(function (n) {
            total += n;
            return Gudang.tulisMeta('awanUrut', maks).then(function () { if (rows.length === TARIK_SEKALI && maks > kursor) return halaman(maks); });
          });
        });
    }
    return Gudang.bacaMeta('awanUrut').then(function (k) { return halaman(+k || 0); }).then(function () { return total; });
  }

  function siklus() {
    if (!sesi || !konfig) return Promise.resolve();
    if (sibuk) { pemicu = true; return sibuk; }
    if (navigator.onLine === false) return lapor('offline', 'Tidak ada internet. Perubahan disimpan dan dikirim nanti.');
    lapor('jalan');
    sibuk = segarkan(false)
      .then(dorong)
      .then(function () {
        // Data dari cloud hanya diterapkan saat aman (mis. tidak ada form yang sedang diisi), supaya isian tidak hilang.
        if (opsi.bolehTerapkan && !opsi.bolehTerapkan()) { pemicu = true; return 0; }
        return tarik();
      })
      .then(function (n) { status.terakhir = new Date().toISOString(); return (n && opsi.diterapkan ? opsi.diterapkan(n) : null); })
      .then(function () { return lapor('siap'); })
      .catch(function (e) {
        if (e.status === 401 && sesi) return segarkan(true).then(function () { sibuk = null; return siklus(); }).catch(function (e2) { return lapor(sesi ? 'galat' : 'mati', e2.message); });
        return lapor(e.jaringan ? 'offline' : sesi ? 'galat' : 'mati', e.message);
      })
      .then(function () { sibuk = null; if (pemicu) { pemicu = false; setTimeout(siklus, 1500); } });
    return sibuk;
  }
  var tundaUbah = null;
  function nanti(ms) { clearTimeout(tundaUbah); tundaUbah = setTimeout(siklus, ms); }
  function hidupkan() {
    clearInterval(timer);
    timer = setInterval(function () { if (document.visibilityState === 'visible') siklus(); }, JEDA_OTOMATIS);
    return siklus();
  }

  var Sinkron = {
    get status() { return Object.assign({}, status, { email: sesi && sesi.email }); },
    get masuk() { return !!sesi; },
    get konfig() { return Object.assign({}, konfig); },
    siapkan: function (o) {
      opsi = o || {};
      Gudang.padaTulis(function () { if (sesi) nanti(2000); });
      window.addEventListener('online', function () { if (sesi) siklus(); });
      window.addEventListener('offline', function () { if (sesi) lapor('offline', 'Tidak ada internet. Perubahan disimpan dan dikirim nanti.'); });
      document.addEventListener('visibilitychange', function () { if (sesi && document.visibilityState === 'visible') siklus(); });
      if (Gudang.mode !== 'idb') { konfig = BAWAAN; return lapor('mati', 'Sinkron butuh database perangkat (IndexedDB), yang tidak tersedia di browser ini.'); }
      return Promise.all([Gudang.bacaMeta('awanKonfig'), Gudang.bacaMeta('awanSesi')]).then(function (h) {
        konfig = h[0] || BAWAAN; sesi = h[1] || null;
        if (sesi) return hidupkan(); return lapor('mati');
      });
    },
    aturServer: function (url, kunci) {
      url = String(url || '').trim(); kunci = String(kunci || '').trim();
      // https wajib; http hanya untuk server pengembangan di perangkat sendiri (localhost)
      if (!(/^https:\/\/[^/]+/.test(url) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(url)) || !kunci) return Promise.reject(new Error('Alamat server harus diawali https:// dan kunci tidak boleh kosong.'));
      konfig = { url: url, kunci: kunci };
      return Gudang.tulisMeta('awanKonfig', konfig);
    },
    pakaiBawaan: function () { konfig = BAWAAN; return Gudang.tulisMeta('awanKonfig', null); },
    masukAkun: function (email, sandi) {
      return minta('/auth/v1/token?grant_type=password', { method: 'POST', auth: false, body: { email: email, password: sandi } })
        .then(function (j) { return simpanSesi(j, email); }).then(function () { return Gudang.tulisMeta('awanUrut', 0); });
    },
    // Hasil: { masuk: true } bila langsung aktif, atau { konfirmasi: true } bila Supabase meminta konfirmasi email dulu.
    daftarAkun: function (email, sandi) {
      return minta('/auth/v1/signup', { method: 'POST', auth: false, body: { email: email, password: sandi } }).then(function (j) {
        if (j && j.access_token) return simpanSesi(j, email).then(function () { return Gudang.tulisMeta('awanUrut', 0); }).then(function () { return { masuk: true }; });
        return { konfirmasi: true };
      });
    },
    mulai: hidupkan,
    keluar: function () {
      var lama = sesi; sesi = null; clearInterval(timer);
      if (lama) minta('/auth/v1/logout', { method: 'POST', body: {} }).catch(function () {});
      return Promise.all([Gudang.tulisMeta('awanSesi', null), Gudang.tulisMeta('awanUrut', null)]).then(function () { return lapor('mati'); });
    },
    sekarang: function () { return siklus(); },
    _siklus: siklus
  };
  window.Sinkron = Sinkron;
})();
