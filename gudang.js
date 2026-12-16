/* kredit-HDWijaya: Template oleh HDWijaya (@h4dypurnomo) — https://aitsumerahputih.com. Lisensi Nonkomersial HDWijaya Studio: wajib kredit, dilarang dijual (lihat LICENSE). */
/* Gudang: fondasi database Kas Warung.
   - Data disimpan di IndexedDB sebagai REKAMAN per koleksi: { kunci: 'koleksi/id', koleksi, id, data, diubah, dihapus, oleh }.
   - app.js tetap bekerja dengan satu objek D di memori. Setiap simpan(D), Gudang membandingkan D dengan rekaman terakhir
     dan hanya menulis yang berubah. Rekaman yang hilang dari D ditandai dihapus (tombstone), tidak langsung lenyap,
     supaya penghapusan ikut tersinkron ke perangkat lain.
   - Setiap perubahan juga masuk store "antrian" (kotak keluar sinkron). Tahap sinkron cloud membaca antrian ini.
   - Data lama di localStorage ('kasWarung.v1') dipindah otomatis sekali; salinan lama di localStorage TIDAK dihapus.
   - Bila IndexedDB tidak tersedia (mis. mode privat browser lama), Gudang kembali ke localStorage. */
(function () {
  'use strict';
  var NAMA_DB = 'kasWarungYaris', VERSI_DB = 1;
  // Koleksi berbentuk larik objek ber-id di D. Tambah koleksi baru cukup di sini.
  var LARIK = ['catatan', 'utang', 'barang', 'pemasok', 'operator', 'shift', 'belanja'];
  var db = null, mode = 'idb', kunciLokal = 'kasWarung.v1';
  var terakhir = {};            // kunci -> JSON data terakhir yang tersimpan
  var perangkat = null;         // id perangkat ini (untuk sinkron)
  var antreSimpan = null, tungguSimpan = null;

  function janji(req) { return new Promise(function (ok, gagal) { req.onsuccess = function () { ok(req.result); }; req.onerror = function () { gagal(req.error); }; }); }
  function selesai(tx) { return new Promise(function (ok, gagal) { tx.oncomplete = function () { ok(); }; tx.onerror = tx.onabort = function () { gagal(tx.error); }; }); }
  function acakId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  function bukaDb() {
    return new Promise(function (ok, gagal) {
      if (!window.indexedDB) { gagal(new Error('IndexedDB tidak tersedia')); return; }
      var req = indexedDB.open(NAMA_DB, VERSI_DB);
      req.onupgradeneeded = function () {
        var d = req.result;
        if (!d.objectStoreNames.contains('rekaman')) d.createObjectStore('rekaman', { keyPath: 'kunci' }).createIndex('koleksi', 'koleksi');
        if (!d.objectStoreNames.contains('antrian')) d.createObjectStore('antrian', { keyPath: 'kunci' });
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'k' });
      };
      req.onsuccess = function () { ok(req.result); };
      req.onerror = function () { gagal(req.error); };
      req.onblocked = function () { gagal(new Error('Database sedang dipakai tab lain')); };
    });
  }

  // D -> daftar rekaman {koleksi, id, data}
  function pecah(D) {
    var out = [];
    LARIK.forEach(function (k) { (D[k] || []).forEach(function (r) { if (r && r.id != null) out.push({ koleksi: k, id: String(r.id), data: r }); }); });
    var tgl = {}; Object.keys(D.kasAwal || {}).forEach(function (t) { tgl[t] = 1; }); Object.keys(D.tutup || {}).forEach(function (t) { tgl[t] = 1; });
    Object.keys(tgl).forEach(function (t) {
      var h = {}; if (D.kasAwal && D.kasAwal[t] != null) h.kasAwal = D.kasAwal[t]; if (D.tutup && D.tutup[t] != null) h.tutup = D.tutup[t];
      out.push({ koleksi: 'harian', id: t, data: h });
    });
    var setelan = {}; Object.keys(D).forEach(function (k) { if (LARIK.indexOf(k) < 0 && k !== 'kasAwal' && k !== 'tutup') setelan[k] = D[k]; });
    out.push({ koleksi: 'setelan', id: 'umum', data: setelan });
    return out;
  }
  // daftar rekaman -> D
  function rakit(rek) {
    var D = { kasAwal: {}, tutup: {} };
    LARIK.forEach(function (k) { D[k] = []; });
    rek.forEach(function (r) {
      if (r.dihapus) return;
      if (LARIK.indexOf(r.koleksi) >= 0) D[r.koleksi].push(r.data);
      else if (r.koleksi === 'harian') { if (r.data.kasAwal != null) D.kasAwal[r.id] = r.data.kasAwal; if (r.data.tutup != null) D.tutup[r.id] = r.data.tutup; }
      else if (r.koleksi === 'setelan') Object.keys(r.data || {}).forEach(function (k) { D[k] = r.data[k]; });
    });
    D.catatan.sort(function (a, b) { return a.t < b.t ? -1 : 1; });
    return D;
  }

  function bacaLokal() { try { return JSON.parse(localStorage.getItem(kunciLokal)); } catch (e) { return null; } }

  function tulis(berubah) {
    if (!berubah.length) return Promise.resolve();
    var tx = db.transaction(['rekaman', 'antrian'], 'readwrite'), rs = tx.objectStore('rekaman'), as = tx.objectStore('antrian');
    berubah.forEach(function (r) {
      rs.put(r);
      as.put({ kunci: r.kunci, koleksi: r.koleksi, id: r.id, diubah: r.diubah, dihapus: r.dihapus });
    });
    return selesai(tx);
  }

  function simpanSekarang(D) {
    if (mode === 'lokal') {
      try { localStorage.setItem(kunciLokal, JSON.stringify(D)); return Promise.resolve(); } catch (e) { return Promise.reject(e); }
    }
    var kini = new Date().toISOString(), ada = {}, berubah = [];
    pecah(D).forEach(function (r) {
      var kunci = r.koleksi + '/' + r.id, j = JSON.stringify(r.data); ada[kunci] = 1;
      if (terakhir[kunci] !== j) { terakhir[kunci] = j; berubah.push({ kunci: kunci, koleksi: r.koleksi, id: r.id, data: r.data, diubah: kini, dihapus: false, oleh: perangkat }); }
    });
    Object.keys(terakhir).forEach(function (kunci) {
      if (ada[kunci] || terakhir[kunci] === null) return;
      var p = kunci.indexOf('/');
      berubah.push({ kunci: kunci, koleksi: kunci.slice(0, p), id: kunci.slice(p + 1), data: null, diubah: kini, dihapus: true, oleh: perangkat });
      terakhir[kunci] = null;
    });
    // Salinan dalam (structured clone oleh IDB terjadi saat put, jadi data tidak ikut berubah sesudahnya)
    return tulis(berubah).then(function () { return berubah.length; });
  }

  var Gudang = {
    get mode() { return mode; },
    get perangkat() { return perangkat; },
    // Muat D. Mengembalikan null bila belum ada data sama sekali (app.js lalu membuat data contoh).
    muat: function (kunci) {
      if (kunci) kunciLokal = kunci;
      return bukaDb().then(function (d) {
        db = d;
        return Promise.all([janji(db.transaction('rekaman').objectStore('rekaman').getAll()), janji(db.transaction('meta').objectStore('meta').getAll())]);
      }).then(function (hasil) {
        var rek = hasil[0], meta = {}; hasil[1].forEach(function (m) { meta[m.k] = m.v; });
        perangkat = meta.perangkat || acakId();
        var tx = db.transaction('meta', 'readwrite'); tx.objectStore('meta').put({ k: 'perangkat', v: perangkat });
        rek.forEach(function (r) { terakhir[r.kunci] = r.dihapus ? null : JSON.stringify(r.data); });
        if (rek.length) return rakit(rek);
        // Database kosong: pindahkan data lama dari localStorage (sekali)
        var lama = bacaLokal();
        if (lama && Array.isArray(lama.catatan)) {
          tx.objectStore('meta').put({ k: 'migrasi', v: { dari: 'localStorage', kunci: kunciLokal, t: new Date().toISOString(), catatan: lama.catatan.length } });
          Gudang.dipindah = true;
          return lama;
        }
        return null;
      }).catch(function (e) {
        // IndexedDB gagal: tetap jalan dengan localStorage supaya warung tidak berhenti
        console.warn('Gudang: kembali ke localStorage', e);
        mode = 'lokal'; db = null; Gudang.galat = e;
        return bacaLokal();
      });
    },
    // Simpan D. Beberapa panggilan dalam satu giliran digabung jadi satu tulis.
    simpan: function (D) {
      tungguSimpan = D;
      if (antreSimpan) return antreSimpan;
      antreSimpan = new Promise(function (ok) { setTimeout(ok, 0); }).then(function () {
        var d = tungguSimpan; tungguSimpan = null; antreSimpan = null;
        return simpanSekarang(d);
      });
      return antreSimpan;
    },
    // Jumlah perubahan yang menunggu dikirim ke cloud (dipakai tahap sinkron)
    jumlahAntrian: function () {
      if (mode !== 'idb') return Promise.resolve(0);
      return janji(db.transaction('antrian').objectStore('antrian').count());
    },
    _pecah: pecah, _rakit: rakit
  };
  window.Gudang = Gudang;
})();
