/* kredit-HDWijaya: Template oleh HDWijaya (@h4dypurnomo) — https://aitsumerahputih.com. Lisensi Nonkomersial HDWijaya Studio: wajib kredit, dilarang dijual (lihat LICENSE). */
/* Kode: membuat gambar barcode (SVG) tanpa internet, untuk label barang.
   - EAN-13 / EAN-8 untuk kode angka standar (kemasan pabrik & kode toko).
   - Code 128 untuk kode lain (huruf, panjang bebas).
   - kodeToko(): kode EAN-13 berawalan "2" (rentang 20-29 memang disediakan GS1 untuk pemakaian di dalam toko),
     jadi tidak akan bentrok dengan barcode pabrik. Tabel pola Code 128 diambil dari ZXing. */
(function () {
  'use strict';
  var L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  var G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
  var R = L.map(function (p) { return p.replace(/./g, function (b) { return b === '0' ? '1' : '0'; }); });
  var PARITAS = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  var C128 = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112').split(' ');

  // Digit pemeriksa EAN/UPC untuk angka tanpa digit terakhirnya
  function cekDigit(s) {
    var t = 0; for (var i = 0; i < s.length; i++) t += (+s[s.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
    return String((10 - t % 10) % 10);
  }
  function eanSah(k) { return /^(\d{8}|\d{13})$/.test(k) && cekDigit(k.slice(0, -1)) === k.slice(-1); }

  function ean13(k) {
    var p = PARITAS[+k[0]], bit = '101';
    for (var i = 1; i <= 6; i++) bit += (p[i - 1] === 'L' ? L : G)[+k[i]];
    bit += '01010';
    for (i = 7; i <= 12; i++) bit += R[+k[i]];
    return bit + '101';
  }
  function ean8(k) {
    var bit = '101'; for (var i = 0; i < 4; i++) bit += L[+k[i]];
    bit += '01010'; for (i = 4; i < 8; i++) bit += R[+k[i]];
    return bit + '101';
  }
  function code128(k) {
    var nilai, angka = /^\d+$/.test(k) && k.length % 2 === 0 && k.length >= 4;
    if (angka) { nilai = [105]; for (var i = 0; i < k.length; i += 2) nilai.push(+k.substr(i, 2)); } // Set C: 2 digit per simbol
    else {
      nilai = [104];
      for (i = 0; i < k.length; i++) { var c = k.charCodeAt(i); if (c < 32 || c > 126) return null; nilai.push(c - 32); } // Set B
    }
    var cek = nilai[0]; for (i = 1; i < nilai.length; i++) cek += i * nilai[i];
    nilai.push(cek % 103); nilai.push(106);
    var bit = '';
    nilai.forEach(function (v) { C128[v].split('').forEach(function (w, j) { bit += (j % 2 === 0 ? '1' : '0').repeat(+w); }); });
    return bit;
  }

  // Gambar SVG. Lebar mengikuti jumlah modul; ukuran fisik diatur CSS (width 100%).
  function svg(kode, opsi) {
    opsi = opsi || {};
    kode = String(kode || '').trim(); if (!kode) return '';
    if (/^\d{12}$/.test(kode) && eanSah('0' + kode)) kode = '0' + kode; // UPC-A = EAN-13 berawalan 0
    var bit, jenis;
    if (eanSah(kode)) { bit = kode.length === 13 ? ean13(kode) : ean8(kode); jenis = 'EAN'; }
    else { bit = code128(kode); jenis = 'Code 128'; }
    if (!bit) return '';
    var tepi = 10, tinggi = opsi.tinggi || 48, lebar = bit.length + tepi * 2, garis = '';
    for (var i = 0; i < bit.length;) {
      if (bit[i] === '1') { var j = i; while (bit[j] === '1') j++; garis += 'M' + (i + tepi) + ' 0h' + (j - i) + 'v' + tinggi + 'h-' + (j - i) + 'z'; i = j; } else i++;
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" class="barcode" viewBox="0 0 ' + lebar + ' ' + (tinggi + 12) + '" role="img" aria-label="Barcode ' + jenis + ' ' + kode.replace(/[<&"]/g, '') + '">' +
      '<rect width="' + lebar + '" height="' + (tinggi + 12) + '" fill="#fff"/><path d="' + garis + '" fill="#000"/>' +
      '<text x="' + lebar / 2 + '" y="' + (tinggi + 10) + '" text-anchor="middle" font-size="10" font-family="ui-monospace, Menlo, Consolas, monospace" fill="#000">' + kode.replace(/[<&"]/g, '') + '</text></svg>';
  }

  // Kode toko EAN-13: "2" + 11 digit acak + digit pemeriksa; dicek tidak bentrok dengan daftar yang ada.
  function kodeToko(sudahAda) {
    for (var n = 0; n < 50; n++) {
      var dasar = '2' + String(Math.floor(Math.random() * 1e11)).padStart(11, '0'), k = dasar + cekDigit(dasar);
      if (!sudahAda || !sudahAda(k)) return k;
    }
    return null;
  }

  window.Kode = { svg: svg, kodeToko: kodeToko, eanSah: eanSah, cekDigit: cekDigit, _bit: { ean13: ean13, ean8: ean8, code128: code128 } };
})();
