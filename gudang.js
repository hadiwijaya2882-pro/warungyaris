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
  var versiTulis = 0;           // naik setiap kali ada tulis lokal (dipakai sinkron untuk mendeteksi perubahan di tengah jalan)
  var pendengarTulis = [];      // dipanggil setelah ada perubahan lokal tersimpan
  // Medan turunan yang tidak disimpan (dihitung ulang di app.js): stok barang dihitung dari pergerakan.
  var TURUNAN = { barang: ['stok'] };
  function tanpaTurunan(koleksi, r) {
    var t = TURUNAN[koleksi]; if (!t) return r;
    var o = {}; Object.keys(r).forEach(function (k) { if (t.indexOf(k) < 0) o[k] = r[k]; }); return o;
  }

  function janji(req) { return new Promise(function (ok, gagal) { req.onsuccess = function () { ok(req.result); }; req.onerror = function () { gagal(req.error); }; }); }
  function selesai(tx) { return new Promise(function (ok, gagal) { tx.oncomplete = function () { ok(); }; tx.onerror = tx.onabort = function () { gagal(tx.error); }; }); }
  // JSON dengan kunci terurut: Postgres (jsonb) menyimpan kunci dengan urutan berbeda, jadi pembanding perubahan
  // tidak boleh bergantung pada urutan kunci. Tanpa ini, data yang ditarik dari cloud akan dianggap berubah dan dikirim balik terus.
  function stabil(x) {
    if (x === null || typeof x !== 'object') return JSON.stringify(x);
    if (Array.isArray(x)) return '[' + x.map(function (v) { return v === undefined ? 'null' : stabil(v); }).join(',') + ']';
    return '{' + Object.keys(x).sort().filter(function (k) { return x[k] !== undefined && typeof x[k] !== 'function'; }).map(function (k) { return JSON.stringify(k) + ':' + stabil(x[k]); }).join(',') + '}';
  }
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
  // Riwayat kasbon & foto barang jadi rekaman sendiri, supaya dua perangkat yang menambah kasbon pelanggan
  // yang sama (atau mengganti foto) tidak saling menimpa satu rekaman besar.
  function pecah(D) {
    var out = [];
    LARIK.forEach(function (k) {
      (D[k] || []).forEach(function (r) {
        if (!r || r.id == null) return;
        if (k === 'utang') {
          var kepala = {}; Object.keys(r).forEach(function (x) { if (x !== 'riwayat') kepala[x] = r[x]; });
          out.push({ koleksi: 'utang', id: String(r.id), data: kepala });
          (r.riwayat || []).forEach(function (h) { if (h.id) out.push({ koleksi: 'utang_riwayat', id: String(h.id), data: Object.assign({ utang: r.id }, h) }); });
        } else out.push({ koleksi: k, id: String(r.id), data: tanpaTurunan(k, r) });
      });
    });
    Object.keys(D.foto || {}).forEach(function (nm) { out.push({ koleksi: 'foto', id: nm, data: { src: D.foto[nm] } }); });
    var tgl = {}; Object.keys(D.kasAwal || {}).forEach(function (t) { tgl[t] = 1; }); Object.keys(D.tutup || {}).forEach(function (t) { tgl[t] = 1; });
    Object.keys(tgl).forEach(function (t) {
      var h = {}; if (D.kasAwal && D.kasAwal[t] != null) h.kasAwal = D.kasAwal[t]; if (D.tutup && D.tutup[t] != null) h.tutup = D.tutup[t];
      out.push({ koleksi: 'harian', id: t, data: h });
    });
    var setelan = {}; Object.keys(D).forEach(function (k) { if (LARIK.indexOf(k) < 0 && k !== 'kasAwal' && k !== 'tutup' && k !== 'foto') setelan[k] = D[k]; });
    out.push({ koleksi: 'setelan', id: 'umum', data: setelan });
    return out;
  }
  // daftar rekaman -> D
  function rakit(rek) {
    var D = { kasAwal: {}, tutup: {} }, riwayat = {}, foto = null;
    LARIK.forEach(function (k) { D[k] = []; });
    rek.forEach(function (r) {
      if (r.dihapus) return;
      if (r.koleksi === 'utang_riwayat') { var u = r.data.utang; (riwayat[u] || (riwayat[u] = [])).push(r.data); }
      else if (r.koleksi === 'foto') { (foto || (foto = {}))[r.id] = r.data.src; }
      else if (LARIK.indexOf(r.koleksi) >= 0) D[r.koleksi].push(JSON.parse(JSON.stringify(r.data)));
      else if (r.koleksi === 'harian') { if (r.data.kasAwal != null) D.kasAwal[r.id] = r.data.kasAwal; if (r.data.tutup != null) D.tutup[r.id] = r.data.tutup; }
      else if (r.koleksi === 'setelan') Object.keys(r.data || {}).forEach(function (k) { D[k] = r.data[k]; });
    });
    D.catatan.sort(function (a, b) { return a.t < b.t ? -1 : 1; });
    D.utang.forEach(function (u) {
      var h = riwayat[u.id];
      if (h) u.riwayat = h.map(function (x) { var o = Object.assign({}, x); delete o.utang; return o; }).sort(function (a, b) { return a.t < b.t ? -1 : a.t > b.t ? 1 : 0; });
      else if (!Array.isArray(u.riwayat)) u.riwayat = []; // format lama: riwayat masih menempel di rekaman utang
    });
    if (foto) D.foto = Object.assign({}, D.foto || {}, foto);
    return D;
  }

  function bacaLokal() { try { return JSON.parse(localStorage.getItem(kunciLokal)); } catch (e) { return null; } }

  // Rekaman yang dihapus sebelum pernah terkirim ke cloud cukup dibuang di perangkat: tidak perlu tanda hapus
  // (mis. data contoh yang dikosongkan sebelum login). Penanda `terkirim` diisi saat kirim berhasil / data datang dari cloud.
  function tulis(berubah) {
    if (!berubah.length) return Promise.resolve();
    var tx = db.transaction(['rekaman', 'antrian'], 'readwrite'), rs = tx.objectStore('rekaman'), as = tx.objectStore('antrian');
    berubah.forEach(function (r) {
      var antre = { kunci: r.kunci, koleksi: r.koleksi, id: r.id, diubah: r.diubah, dihapus: r.dihapus };
      var q = rs.get(r.kunci);
      q.onsuccess = function () {
        var lama = q.result;
        if (r.dihapus && !(lama && lama.terkirim)) { rs.delete(r.kunci); as.delete(r.kunci); return; }
        if (lama && lama.terkirim) r.terkirim = true;
        rs.put(r); as.put(antre);
      };
    });
    return selesai(tx);
  }

  function simpanSekarang(D) {
    if (mode === 'lokal') {
      try { localStorage.setItem(kunciLokal, JSON.stringify(D)); return Promise.resolve(); } catch (e) { return Promise.reject(e); }
    }
    var kini = new Date().toISOString(), ada = {}, berubah = [];
    pecah(D).forEach(function (r) {
      var kunci = r.koleksi + '/' + r.id, j = stabil(r.data); ada[kunci] = 1;
      if (terakhir[kunci] !== j) { terakhir[kunci] = j; berubah.push({ kunci: kunci, koleksi: r.koleksi, id: r.id, data: r.data, diubah: kini, dihapus: false, oleh: perangkat }); }
    });
    Object.keys(terakhir).forEach(function (kunci) {
      if (ada[kunci] || terakhir[kunci] === null) return;
      var p = kunci.indexOf('/');
      berubah.push({ kunci: kunci, koleksi: kunci.slice(0, p), id: kunci.slice(p + 1), data: null, diubah: kini, dihapus: true, oleh: perangkat });
      terakhir[kunci] = null;
    });
    // Salinan dalam (structured clone oleh IDB terjadi saat put, jadi data tidak ikut berubah sesudahnya)
    if (berubah.length) versiTulis++;
    return tulis(berubah).then(function () {
      if (berubah.length) pendengarTulis.forEach(function (f) { try { f(berubah.length); } catch (e) {} });
      return berubah.length;
    });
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
        rek.forEach(function (r) { terakhir[r.kunci] = r.dihapus ? null : stabil(r.data); });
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
    // ----- Untuk sinkron.js -----
    get versiTulis() { return versiTulis; },
    padaTulis: function (f) { pendengarTulis.push(f); },
    tunggu: function () { return antreSimpan || Promise.resolve(); },
    bacaMeta: function (k) { if (mode !== 'idb') return Promise.resolve(null); return janji(db.transaction('meta').objectStore('meta').get(k)).then(function (m) { return m ? m.v : null; }); },
    tulisMeta: function (k, v) {
      if (mode !== 'idb') return Promise.resolve();
      var tx = db.transaction('meta', 'readwrite'); if (v == null) tx.objectStore('meta').delete(k); else tx.objectStore('meta').put({ k: k, v: v }); return selesai(tx);
    },
    // Ambil sampai `maks` perubahan tertunda beserta isi rekaman terbarunya
    ambilKiriman: function (maks) {
      if (mode !== 'idb') return Promise.resolve([]);
      var tx = db.transaction(['antrian', 'rekaman']);
      return janji(tx.objectStore('antrian').getAll()).then(function (antri) {
        antri.sort(function (a, b) { return a.diubah < b.diubah ? -1 : 1; }); antri = antri.slice(0, maks || 200);
        return Promise.all(antri.map(function (a) { return janji(tx.objectStore('rekaman').get(a.kunci)); }));
      }).then(function (rek) { return rek.filter(Boolean).map(function (r) { return { kunci: r.kunci, koleksi: r.koleksi, id: r.id, data: r.data, diubah: r.diubah, dihapus: !!r.dihapus, oleh: r.oleh || null }; }); });
    },
    // Hapus dari antrian yang sudah terkirim (kecuali rekaman itu berubah lagi sesudah dikirim)
    selesaiKirim: function (daftar) {
      var tx = db.transaction(['antrian', 'rekaman'], 'readwrite'), as = tx.objectStore('antrian'), rs = tx.objectStore('rekaman');
      daftar.forEach(function (k) {
        var q = as.get(k.kunci); q.onsuccess = function () { if (q.result && q.result.diubah === k.diubah) as.delete(k.kunci); };
        var g = rs.get(k.kunci); g.onsuccess = function () { if (g.result && !g.result.terkirim) { g.result.terkirim = true; rs.put(g.result); } };
      });
      return selesai(tx);
    },
    // Terapkan baris dari cloud. Hanya yang lebih baru dari salinan lokal yang dipakai (yang terakhir diubah menang).
    terapkan: function (baris) {
      return Gudang.tunggu().then(function () {
        var tx = db.transaction(['rekaman', 'antrian'], 'readwrite'), rs = tx.objectStore('rekaman'), as = tx.objectStore('antrian'), dipakai = 0;
        baris.forEach(function (b) {
          var kunci = b.koleksi + '/' + b.id, diubah = new Date(b.diubah).toISOString(), q = rs.get(kunci);
          q.onsuccess = function () {
            var lokal = q.result;
            if (lokal && Date.parse(lokal.diubah) >= Date.parse(diubah)) return; // salinan lokal sama atau lebih baru
            rs.put({ kunci: kunci, koleksi: b.koleksi, id: b.id, data: b.data, diubah: diubah, dihapus: !!b.dihapus, oleh: b.oleh || null, terkirim: true });
            as.delete(kunci);
            terakhir[kunci] = b.dihapus ? null : stabil(b.data);
            dipakai++;
          };
        });
        return selesai(tx).then(function () { return dipakai; });
      });
    },
    // Bangun ulang D dari database (setelah menerima data cloud). Diulang bila ada tulis lokal di tengah jalan.
    rakitUlang: function () {
      var v = versiTulis;
      return Gudang.tunggu().then(function () { return janji(db.transaction('rekaman').objectStore('rekaman').getAll()); })
        .then(function (rek) { return v === versiTulis ? rakit(rek) : Gudang.rakitUlang(); });
    },
    // Jumlah perubahan yang menunggu dikirim ke cloud (dipakai tahap sinkron)
    jumlahAntrian: function () {
      if (mode !== 'idb') return Promise.resolve(0);
      return janji(db.transaction('antrian').objectStore('antrian').count());
    },
    _pecah: pecah, _rakit: rakit, _stabil: stabil
  };
  window.Gudang = Gudang;
})();
