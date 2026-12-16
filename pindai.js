/* kredit-HDWijaya: Template oleh HDWijaya (@h4dypurnomo) — https://aitsumerahputih.com. Lisensi Nonkomersial HDWijaya Studio: wajib kredit, dilarang dijual (lihat LICENSE). */
/* Pindai: membaca barcode.
   1. Scanner USB/Bluetooth bekerja seperti keyboard yang mengetik sangat cepat lalu menekan Enter.
      Pindai mengenali "ketikan beruntun" (rata-rata < 40ms per huruf, minimal 6 karakter) dan memberi tahu app.js,
      yang lalu mengembalikan numpad/kolom ke keadaan sebelum ketikan itu.
   2. Kamera: pakai BarcodeDetector bawaan browser (Chrome Android) bila ada; bila tidak (mis. Safari iPhone),
      muat pustaka ZXing sekali dari jsDelivr (versi dikunci + hash SRI).
      Kamera hanya diizinkan browser di https atau localhost. */
(function () {
  'use strict';
  var ZXING_URL = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
  var ZXING_SRI = 'sha384-BzBxP10ZE72aitqj5UMmUsbKFliP/DZqA8Wq+BNNhlIJDGoEd1tpkMYXOg9+n6sB';
  var FORMAT = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'];

  // ---------- Scanner keyboard ----------
  var JEDA_BARU = 120, RATA_MAKS = 40, PANJANG_MIN = 6;
  var buf = '', tMulai = 0, tAkhir = 0, opsi = null;
  function pasangScanner(o) {
    opsi = o; // { mulai: fn(), kode: fn(kode, target), aktif: fn() -> bool }
    document.addEventListener('keydown', function (e) {
      if (!opsi || (opsi.aktif && !opsi.aktif())) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var t = performance.now();
      if (e.key === 'Enter') {
        var n = buf.length, rata = n > 1 ? (tAkhir - tMulai) / (n - 1) : 999;
        if (n >= PANJANG_MIN && rata < RATA_MAKS && t - tAkhir < JEDA_BARU) {
          e.preventDefault(); e.stopImmediatePropagation();
          var kode = buf; buf = '';
          opsi.kode(kode, e.target);
          return;
        }
        buf = ''; return;
      }
      if (e.key.length !== 1) return;
      if (t - tAkhir > JEDA_BARU) { buf = ''; tMulai = t; if (opsi.mulai) opsi.mulai(e.target); }
      buf += e.key; tAkhir = t;
    }, true);
  }

  // ---------- Kamera ----------
  var aliran = null, putar = false, pembaca = null;
  function muatZxing() {
    if (window.ZXing) return Promise.resolve(window.ZXing);
    return new Promise(function (ok, gagal) {
      var s = document.createElement('script');
      s.src = ZXING_URL; s.integrity = ZXING_SRI; s.crossOrigin = 'anonymous'; s.async = true;
      s.onload = function () { window.ZXing ? ok(window.ZXing) : gagal(new Error('ZXing tidak termuat')); };
      s.onerror = function () { gagal(new Error('Pustaka pemindai tidak bisa diunduh. Periksa internet.')); };
      document.head.appendChild(s);
    });
  }
  function detektorBawaan() {
    if (!('BarcodeDetector' in window)) return Promise.resolve(null);
    return window.BarcodeDetector.getSupportedFormats().then(function (f) {
      var pakai = FORMAT.filter(function (x) { return f.indexOf(x) >= 0; });
      return pakai.length ? new window.BarcodeDetector({ formats: pakai }) : null;
    }).catch(function () { return null; });
  }
  function berhenti() {
    putar = false;
    if (pembaca) { try { pembaca.reset(); } catch (e) {} pembaca = null; }
    if (aliran) { aliran.getTracks().forEach(function (t) { t.stop(); }); aliran = null; }
  }
  function pesanGalat(e) {
    if (!window.isSecureContext) return 'Kamera hanya bisa dipakai bila aplikasi dibuka lewat https. Pakai scanner USB/Bluetooth, atau ketik kodenya di bawah.';
    var n = e && e.name;
    if (n === 'NotAllowedError' || n === 'SecurityError') return 'Izin kamera ditolak. Izinkan kamera untuk situs ini di pengaturan browser, lalu coba lagi.';
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'Kamera tidak ditemukan di perangkat ini. Ketik kodenya di bawah.';
    if (n === 'NotReadableError') return 'Kamera sedang dipakai aplikasi lain. Tutup aplikasi itu lalu coba lagi.';
    return (e && e.message) || 'Kamera tidak bisa dibuka.';
  }
  // Mulai memindai ke elemen <video>. Memanggil cb(kode) sekali saat barcode terbaca.
  function kamera(video, cb, cbGalat, cbSiap) {
    cbSiap = cbSiap || function () {};
    berhenti();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { cbGalat(pesanGalat({ name: window.isSecureContext ? 'NotFoundError' : '' })); return; }
    putar = true;
    detektorBawaan().then(function (det) {
      if (det) {
        return navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }).then(function (s) {
          if (!putar) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
          aliran = s; video.srcObject = s; return video.play().then(function () {
            cbSiap();
            (function cari() {
              if (!putar) return;
              det.detect(video).then(function (h) {
                if (!putar) return;
                if (h && h.length) { var k = h[0].rawValue; berhenti(); cb(k); } else setTimeout(cari, 120);
              }).catch(function () { setTimeout(cari, 250); });
            })();
          });
        });
      }
      return muatZxing().then(function (ZX) {
        if (!putar) return;
        pembaca = new ZX.BrowserMultiFormatReader();
        return pembaca.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } }, audio: false }, video, function (hasil) {
          if (hasil && putar) { var k = hasil.getText(); berhenti(); cb(k); }
        }).then(function () { if (putar) cbSiap(); });
      });
    }).catch(function (e) { berhenti(); cbGalat(pesanGalat(e)); });
  }

  window.Pindai = { pasangScanner: pasangScanner, kamera: kamera, berhenti: berhenti, _muatZxing: muatZxing };
})();
