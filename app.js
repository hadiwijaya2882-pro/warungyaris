/* kredit-HDWijaya: Template oleh HDWijaya (@h4dypurnomo) — https://aitsumerahputih.com. Lisensi Nonkomersial HDWijaya Studio: wajib kredit, dilarang dijual (lihat LICENSE). */
/* Kas Warung — buku kas harian untuk warung. HTML/CSS/JS murni, data di IndexedDB lewat gudang.js (barcode: pindai.js).
   Dibuat oleh HDWijaya (@h4dypurnomo), aitsumerahputih.com (Lisensi Nonkomersial HDWijaya Studio). Peta kode: lihat .claude/skills/ubah-kas-warung/SKILL.md */
// KONFIG gambar — ganti logo/foto cukup timpa berkas di img/ atau ubah path di sini.
var KONFIG = {
  logo: 'img/logo.svg',
  fotoBarang: { 'Mi instan': 'img/produk.svg', 'Kopi sachet': 'img/produk.svg' } // nama barang → path foto (kosong = inisial)
};
(function () {
  'use strict';
  var KUNCI = 'kasWarung.v1';
  var VERSI = 3; // 2: barang, metode bayar, item per catatan. 3: stok dihitung dari pergerakan (aman untuk sinkron)
  var NAMA_TEMA = (window.TEMA && window.TEMA.nama) || 'Warung Saya';

  // ---------- Utilitas ----------
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function rp(n) { n = Math.round(n || 0); return (n < 0 ? '−' : '') + 'Rp' + Math.abs(n).toLocaleString('id-ID'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function dua(n) { return (n < 10 ? '0' : '') + n; }
  function kunciTgl(d) { return d.getFullYear() + '-' + dua(d.getMonth() + 1) + '-' + dua(d.getDate()); }
  function dariKunci(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function tambahHari(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  var HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  var BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var BULAN_P = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var kurangGerak = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Data ----------
  // Skema: { versi, kasAwal:{'YYYY-MM-DD':n}, tutup:{'YYYY-MM-DD':nFisik},
  //          catatan:[{id,t,jenis:'masuk'|'keluar',jumlah,barang, metode?:'qris'|'transfer'|'kasbon' (kosong = tunai),
  //                    items?:[{id,nama,qty,harga,beli}], pelanggan?:idUtang, pelangganNama?}],
  //          utang:[{id,nama,hp,riwayat:[{t,jenis:'utang'|'bayar',jumlah,ket,catatan?}]}],
  //          barang:[{id,nama,kode,satuan,hargaJual,hargaBeli,stokAwal?,stokSejak?,stokMin}] (stok = turunan, lihat hitungStok), fav:{masuk:[..],keluar:[..]},
  //          operator:[{id,nama}], shift:[{id,operator,operatorNama,perangkat,mulai,selesai?,modal,hitung?}],
  //          pemasok:[{id,nama}], belanja:[{id,t,pemasok,pemasokNama,items:[{id,nama,qty,hargaBeli,hargaBeliLama}],total,bayar:'tunai'|'transfer'|'tempo',catatan?}],
  //          struk:{alamat,penutup,kertas} }
  // Catatan yang dibuat saat ada shift membawa {operator, operatorNama, shift}; catatan belanja membawa {belanja}.
  // Penyimpanan per rekaman ada di gudang.js; di sini cukup ubah D lalu panggil simpan().
  function dataKosong() {
    return { versi: VERSI, kasAwal: {}, tutup: {}, catatan: [], utang: [], barang: [], operator: [], shift: [], pemasok: [], belanja: [],
      struk: { alamat: '', penutup: 'Terima kasih, sampai jumpa lagi', kertas: '58' },
      fav: { masuk: ['Mi instan', 'Kopi sachet', 'Rokok', 'Gas 3kg', 'Telur', 'Minyak goreng', 'Es teh', 'Gula'], keluar: ['Belanja stok', 'Gas LPG', 'Listrik', 'Plastik', 'Es batu'] } };
  }
  function semai(s) { return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
  function dataContoh() {
    var d = dataKosong(), acak = semai(20261107), kini = new Date();
    var jual = [['Mi instan', 3500, 9], ['Kopi sachet', 2500, 8], ['Rokok', 28000, 5], ['Gas 3kg', 22000, 2], ['Telur', 28000, 2], ['Minyak goreng', 19000, 2], ['Es teh', 4000, 6], ['Gula', 17000, 2], ['Beras 5kg', 72000, 1], ['Sabun cuci', 5000, 2]];
    for (var h = 34; h >= 0; h--) {
      var tgl = tambahHari(kini, -h); tgl.setHours(6, 30, 0, 0);
      var k = kunciTgl(tgl); d.kasAwal[k] = 200000;
      var jamMaks = h === 0 ? Math.max(7, kini.getHours()) : 21;
      jual.forEach(function (j) {
        var n = Math.round(j[2] * (0.4 + acak() * 1.2));
        for (var i = 0; i < n; i++) {
          var t = new Date(tgl); t.setHours(6 + Math.floor(acak() * (jamMaks - 6)), Math.floor(acak() * 60));
          if (t > kini) continue;
          var q = j[1] < 6000 ? 1 + Math.floor(acak() * 3) : 1;
          d.catatan.push({ id: uid() + i + h, t: t.toISOString(), jenis: 'masuk', jumlah: j[1] * q, barang: j[0] });
        }
      });
      // belanja stok: tiap 3 hari besar, kadang kecil (bikin beberapa hari rugi)
      if (h % 3 === 1) d.catatan.push({ id: uid() + 'b' + h, t: new Date(tgl.getTime() + 3600e3).toISOString(), jenis: 'keluar', jumlah: Math.round((520 + acak() * 380)) * 1000, barang: 'Belanja stok' });
      if (acak() > .55) d.catatan.push({ id: uid() + 'g' + h, t: new Date(tgl.getTime() + 7200e3).toISOString(), jenis: 'keluar', jumlah: 22000, barang: 'Gas LPG' });
      if (acak() > .7) d.catatan.push({ id: uid() + 'e' + h, t: new Date(tgl.getTime() + 9000e3).toISOString(), jenis: 'keluar', jumlah: 10000, barang: 'Es batu' });
      if (h > 0) {
        var m = 0, kl = 0; d.catatan.forEach(function (c) { if (kunciTgl(new Date(c.t)) === k) { if (c.jenis === 'masuk') m += c.jumlah; else kl += c.jumlah; } });
        d.tutup[k] = 200000 + m - kl - (acak() > .8 ? 5000 : 0);
      }
    }
    var hr = function (n, jam) { var t = tambahHari(kini, -n); t.setHours(jam || 10, 0, 0, 0); return t.toISOString(); };
    d.utang = [
      { id: uid() + 'u1', nama: 'Pak Darto', hp: '', riwayat: [{ t: hr(9), jenis: 'utang', jumlah: 85000, ket: 'Beras + minyak' }, { t: hr(4), jenis: 'bayar', jumlah: 50000, ket: 'Cicil' }, { t: hr(1), jenis: 'utang', jumlah: 28000, ket: 'Rokok' }] },
      { id: uid() + 'u2', nama: 'Mbak Rini', hp: '', riwayat: [{ t: hr(6), jenis: 'utang', jumlah: 44000, ket: 'Gas 3kg + telur' }] },
      { id: uid() + 'u3', nama: 'Kang Ujang', hp: '', riwayat: [{ t: hr(12), jenis: 'utang', jumlah: 60000, ket: 'Kopi 1 renteng' }, { t: hr(2), jenis: 'bayar', jumlah: 60000, ket: 'Lunas' }] },
      { id: uid() + 'u4', nama: 'Bu Endang', hp: '', riwayat: [{ t: hr(3), jenis: 'utang', jumlah: 125000, ket: 'Sembako' }, { t: hr(0, 8), jenis: 'utang', jumlah: 17000, ket: 'Gula' }] }
    ];
    d.contoh = true;
    return d;
  }
  var D;
  function siapkan(x) {
    D = x;
    if (!D || !Array.isArray(D.catatan)) D = dataContoh();
    // Migrasi: lengkapi field yang belum ada di data lama (jangan hapus data pengguna)
    var k = dataKosong();
    Object.keys(k).forEach(function (f) { if (D[f] === undefined) D[f] = k[f]; });
    if (!D.fav.masuk) D.fav.masuk = k.fav.masuk; if (!D.fav.keluar) D.fav.keluar = k.fav.keluar;
    if (!D.foto) D.foto = {};
    ['barang', 'operator', 'shift', 'pemasok', 'belanja'].forEach(function (k) { if (!Array.isArray(D[k])) D[k] = []; });
    // Versi 3: stok lama (angka yang terus diubah) jadi titik dasar; selanjutnya stok dihitung dari pergerakan.
    var kini = new Date().toISOString();
    D.barang.forEach(function (b) { if (typeof b.stok === 'number' && b.stokAwal == null) { b.stokAwal = b.stok; b.stokSejak = kini; } });
    D.utang.forEach(function (u) { (u.riwayat || []).forEach(function (x) { if (!x.id) x.id = uid(); }); });
    hitungStok();
    if (!D.struk) D.struk = dataKosong().struk;
    D.versi = VERSI;
  }
  function muat() {
    return Gudang.muat(KUNCI).then(function (x) {
      siapkan(x); simpan();
      if (Gudang.dipindah) toast('Data lama sudah dipindah ke database baru');
      else if (Gudang.mode === 'lokal') toast('Database perangkat tidak tersedia. Data disimpan cara lama, rajin backup ya.');
    });
  }
  function simpan() { D.utang.forEach(function (u) { u.riwayat.forEach(function (x) { if (!x.id) x.id = uid(); }); }); hitungStok(); Gudang.simpan(D).catch(function (e) { console.error(e); toast('Gagal menyimpan. Memori perangkat mungkin penuh.'); }); }

  // ---------- Hitungan ----------
  function catatanTgl(k) { return D.catatan.filter(function (c) { return kunciTgl(new Date(c.t)) === k; }); }
  // masuk/keluar = uang yang benar-benar diterima/dikeluarkan. Penjualan kasbon belum jadi uang, jadi dihitung terpisah
  // (uangnya masuk nanti lewat "Bayar kasbon"). tunai = yang seharusnya ada di laci.
  function ringkasTgl(k) {
    var r = { masuk: 0, keluar: 0, tunai: 0, nonTunai: 0, kasbon: 0, laba: 0, adaLaba: false };
    catatanTgl(k).forEach(function (c) {
      var m = c.metode || 'tunai';
      if (c.jenis === 'masuk') {
        if (m === 'kasbon') r.kasbon += c.jumlah;
        else { r.masuk += c.jumlah; if (m === 'tunai') r.tunai += c.jumlah; else r.nonTunai += c.jumlah; }
      } else { r.keluar += c.jumlah; if (m === 'tunai') r.tunai -= c.jumlah; } // belanja via transfer tidak mengurangi laci
      labaDari(c, r);
    });
    r.untung = r.masuk - r.keluar;
    return r;
  }
  function labaDari(c, r) { (c.items || []).forEach(function (it) { if (it.beli != null) { r.laba += (it.harga - it.beli) * it.qty; r.adaLaba = true; } }); }
  var LABEL_METODE = { tunai: 'Tunai', qris: 'QRIS', transfer: 'Transfer', kasbon: 'Kasbon' };
  function cariBarang(id) { return D.barang.find(function (b) { return b.id === id; }); }
  function polosKode(k) { return String(k || '').trim().replace(/^0+/, ''); } // UPC-A 12 digit == EAN-13 berawalan 0
  function cariKode(kode) { var p = polosKode(kode); return p ? D.barang.find(function (b) { return b.kode && polosKode(b.kode) === p; }) : null; }
  function cariNamaBarang(nm) { nm = String(nm || '').trim().toLowerCase(); return nm ? D.barang.find(function (b) { return b.nama.toLowerCase() === nm; }) : null; }
  function statusStok(b) { if (typeof b.stok !== 'number') return ''; if (b.stok <= 0) return 'habis'; if (b.stok <= (b.stokMin || 0)) return 'menipis'; return ''; }
  function angkaStok(n) { return (Math.round(n * 100) / 100).toLocaleString('id-ID'); }
  // Stok TIDAK disimpan sebagai angka yang terus diubah (dua perangkat bisa saling menimpa).
  // Stok = stokAwal (diatur pemilik pada waktu stokSejak) + belanja sesudahnya - penjualan sesudahnya.
  // Penjualan & belanja selalu rekaman baru, jadi aman digabung dari banyak perangkat.
  function hitungStok() {
    var peta = {};
    D.barang.forEach(function (b) { if (b.stokAwal == null) delete b.stok; else { b.stok = b.stokAwal; peta[b.id] = b; } });
    D.catatan.forEach(function (c) { if (!c.items) return; var t = c.dibuat || c.t;
      c.items.forEach(function (it) { var b = peta[it.id]; if (b && t >= b.stokSejak) b.stok -= it.qty; }); });
    D.belanja.forEach(function (bl) { bl.items.forEach(function (it) { var b = peta[it.id]; if (b && bl.t >= b.stokSejak) b.stok += it.qty; }); });
    Object.keys(peta).forEach(function (id) { peta[id].stok = Math.round(peta[id].stok * 100) / 100; });
  }
  function aturStok(b, n) { if (n == null) { delete b.stokAwal; delete b.stokSejak; delete b.stok; } else { b.stokAwal = n; b.stokSejak = new Date().toISOString(); } hitungStok(); }
  // Efek samping sebuah catatan: kasbon pelanggan bertambah & stok dihitung ulang. arah -1 membatalkan (hapus/urungkan).
  function efek(c, arah) {
    hitungStok();
    if (c.belanja) { // catatan pembayaran belanja: dihapus = belanja kembali jadi belum dibayar
      var bl = D.belanja.find(function (x) { return x.id === c.belanja; });
      if (bl) { if (arah < 0) { bl.bayarLama = bl.bayar; bl.bayar = 'tempo'; bl.catatan = null; } else { bl.bayar = bl.bayarLama || 'tunai'; bl.catatan = c.id; } }
    }
    if (c.metode === 'kasbon' && c.pelanggan) {
      var u = D.utang.find(function (x) { return x.id === c.pelanggan; }); if (!u) return;
      if (arah > 0) u.riwayat.push({ id: uid(), t: c.t, jenis: 'utang', jumlah: c.jumlah, ket: c.barang, catatan: c.id });
      else u.riwayat = u.riwayat.filter(function (x) { return x.catatan !== c.id; });
    }
  }
  function sisaUtang(u) { return u.riwayat.reduce(function (s, r) { return s + (r.jenis === 'utang' ? r.jumlah : -r.jumlah); }, 0); }

  // ---------- Animasi angka ----------
  function hitungKe(el, nilai) {
    var awal = +(el.dataset.nilai || 0); el.dataset.nilai = nilai;
    if (kurangGerak || awal === nilai) { el.textContent = rp(nilai); return; }
    var t0 = performance.now(), dur = 650;
    (function langkah(t) {
      var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = rp(awal + (nilai - awal) * e);
      if (p < 1) requestAnimationFrame(langkah);
    })(t0);
  }

  // ---------- Toast ----------
  var tmToast;
  function toast(pesan, aksi) {
    var t = $('#toast'); t.innerHTML = '<span>' + esc(pesan) + '</span>';
    if (aksi) { var b = document.createElement('button'); b.textContent = aksi.label; b.onclick = function () { aksi.fn(); t.classList.remove('tampil'); }; t.appendChild(b); }
    t.classList.add('tampil'); clearTimeout(tmToast); tmToast = setTimeout(function () { t.classList.remove('tampil'); }, aksi ? 5000 : 2600);
  }

  // ---------- Navigasi ----------
  var halAktif = 'hari';
  function buka(hal) {
    halAktif = hal;
    $$('.hal').forEach(function (s) { s.hidden = s.id !== 'hal-' + hal; });
    $$('.nav').forEach(function (b) { var a = b.dataset.hal === hal; b.classList.toggle('aktif', a); if (a) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    $('#fab').hidden = hal !== 'hari';
    if (hal === 'hari') renderHari(); else if (hal === 'barang') renderBarang(); else if (hal === 'utang') renderUtang(); else if (hal === 'laporan') renderLaporan(); else renderAtur();
    try { history.replaceState(null, '', '#' + hal); } catch (e) {}
    window.scrollTo(0, 0);
  }
  $$('.nav').forEach(function (b) { b.addEventListener('click', function () { buka(b.dataset.hal); }); });

  // ---------- HARI INI ----------
  var tglAktif = kunciTgl(new Date()), saring = 'semua', idBaru = null;
  function labelTanggal(k) {
    var hariIni = kunciTgl(new Date()), kemarin = kunciTgl(tambahHari(new Date(), -1)), d = dariKunci(k);
    var dasar = HARI[d.getDay()] + ', ' + d.getDate() + ' ' + BULAN[d.getMonth()];
    return k === hariIni ? 'Hari ini · ' + d.getDate() + ' ' + BULAN[d.getMonth()] : k === kemarin ? 'Kemarin · ' + d.getDate() + ' ' + BULAN[d.getMonth()] : dasar;
  }
  function sapaan() { var j = new Date().getHours(); return j < 11 ? 'Selamat pagi' : j < 15 ? 'Selamat siang' : j < 18 ? 'Selamat sore' : 'Selamat malam'; }

  // ---------- Logo & foto ----------
  function fotoDari(nama) { return (D.foto && D.foto[nama]) || KONFIG.fotoBarang[nama] || ''; }
  function inisial(t) { return esc((t || '?').trim().charAt(0).toUpperCase() || '?'); }
  function htmlFoto(nama, kls) {
    var f = fotoDari(nama);
    return f ? '<img class="' + kls + '" src="' + esc(f) + '" alt="" loading="lazy" onerror="this.outerHTML=\'<span class=&quot;' + kls + ' inisial&quot;>' + inisial(nama) + '</span>\'">' : '';
  }
  function kecilkan(file, maks, cb) {
    var r = new FileReader();
    r.onload = function () { var im = new Image(); im.onload = function () {
      var k = Math.min(1, maks / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); cb(c.toDataURL('image/jpeg', .82));
    }; im.onerror = function () { toast('Berkas bukan gambar'); }; im.src = r.result; };
    r.readAsDataURL(file);
  }
  function pasangLogo() {
    var img = $('#logoUsaha'); if (!img) return;
    img.onerror = function () { var s = document.createElement('span'); s.className = 'logo-inisial'; s.id = 'logoUsaha'; s.textContent = ((window.TEMA && TEMA.nama) || 'W').charAt(0).toUpperCase(); img.replaceWith(s); };
    img.src = D.logo || KONFIG.logo;
  }
  function renderHari() {
    var hariIni = kunciTgl(new Date());
    $('#sapa').textContent = sapaan() + ', ' + NAMA_TEMA;
    $('#jHari').textContent = tglAktif === hariIni ? 'Kas hari ini' : 'Kas ' + labelTanggal(tglAktif);
    $('#labelTgl').textContent = labelTanggal(tglAktif);
    $('#hariMaju').disabled = tglAktif >= hariIni;
    renderShiftPil();
    var r = ringkasTgl(tglAktif);
    var kartu = $('.untung'); kartu.classList.toggle('rugi', r.untung < 0);
    $('.untung-atas .label').textContent = tglAktif === hariIni ? 'Untung hari ini' : 'Untung ' + labelTanggal(tglAktif).toLowerCase();
    $('#statusUntung').textContent = r.untung < 0 ? 'Rugi' : r.untung === 0 ? 'Impas' : 'Untung';
    hitungKe($('#angkaUntung'), r.untung); hitungKe($('#totMasuk'), r.masuk); hitungKe($('#totKeluar'), r.keluar);
    var tot = r.masuk + r.keluar; $('#barMasuk').style.width = (tot ? r.masuk / tot * 100 : 50) + '%';
    var awal = D.kasAwal[tglAktif] || 0;
    $('#kasAwal').textContent = rp(awal);
    $('#kasAkhir').textContent = rp(awal + r.tunai);
    var nt = $('#kasNonTunai'), bagian = [];
    if (r.nonTunai) bagian.push('QRIS/transfer ' + rp(r.nonTunai) + ' tidak di laci');
    if (r.kasbon) bagian.push('kasbon ' + rp(r.kasbon) + ' belum dibayar');
    nt.hidden = !bagian.length; nt.textContent = bagian.join(' · ');
    var sel = $('#kasSelisih');
    if (D.tutup[tglAktif] != null) {
      var s = D.tutup[tglAktif] - (awal + r.tunai); sel.hidden = false; sel.classList.toggle('minus', s < 0);
      sel.textContent = 'Laci dihitung ' + rp(D.tutup[tglAktif]) + (s === 0 ? ': pas, tidak ada selisih.' : s < 0 ? ': kurang ' + rp(-s) + ' dari seharusnya.' : ': lebih ' + rp(s) + '.');
    } else sel.hidden = true;
    var semua = catatanTgl(tglAktif).sort(function (a, b) { return b.t < a.t ? -1 : 1; });
    $('#jmlCatat').textContent = semua.length;
    var daftar = semua.filter(function (c) { return saring === 'semua' || c.jenis === saring; });
    var ul = $('#daftarCatat');
    if (!daftar.length) {
      ul.innerHTML = '<li class="kosong" style="display:block;border:0"><svg><use href="#i-kosong"/></svg><b>Belum ada catatan</b>Tekan angka di papan, pilih barang, lalu “Catat”.</li>';
    } else {
      ul.innerHTML = daftar.slice(0, 60).map(function (c, i) {
        var t = new Date(c.t);
        return '<li style="--i:' + Math.min(i, 12) + '" data-id="' + c.id + '"' + (c.id === idBaru ? ' class="baru"' : '') + '>' +
          (fotoDari(c.barang) ? htmlFoto(c.barang, 'foto-catat') : '<span class="ikon-jenis ' + c.jenis + '"><svg><use href="#i-' + (c.jenis === 'masuk' ? 'naik' : 'turun') + '"/></svg></span>') +
          '<div><b>' + esc(c.barang || (c.jenis === 'masuk' ? 'Penjualan' : 'Pengeluaran')) + '</b><small>' + dua(t.getHours()) + '.' + dua(t.getMinutes()) + ' · ' +
          (c.metode === 'kasbon' ? 'Kasbon ' + esc(c.pelangganNama || '') : (c.jenis === 'masuk' ? 'Uang masuk' : 'Uang keluar') + (c.metode ? ' · ' + LABEL_METODE[c.metode] : '')) + (c.operatorNama ? ' · ' + esc(c.operatorNama) : '') + '</small></div>' +
          (c.metode === 'kasbon' ? '<span class="nilai kasbon">' + rp(c.jumlah) + '</span>' : '<span class="nilai ' + c.jenis + '">' + (c.jenis === 'masuk' ? '+' : '−') + rp(c.jumlah) + '</span>') +
          '<div class="aksi-baris">' + (c.jenis === 'masuk' ? '<button class="hapus-btn struk-btn" data-struk="' + c.id + '" aria-label="Struk ' + esc(c.barang || 'penjualan') + ' ' + rp(c.jumlah) + '"><svg aria-hidden="true"><use href="#i-struk"/></svg></button>' : '') +
          '<button class="hapus-btn" data-hapus="' + c.id + '" aria-label="Hapus catatan ' + esc(c.barang || '') + ' ' + rp(c.jumlah) + '"><svg><use href="#i-hapus"/></svg></button></div></li>';
      }).join('');
    }
    idBaru = null;
  }
  $('#hariMundur').onclick = function () { tglAktif = kunciTgl(tambahHari(dariKunci(tglAktif), -1)); renderHari(); };
  $('#hariMaju').onclick = function () { var n = kunciTgl(tambahHari(dariKunci(tglAktif), 1)); if (n <= kunciTgl(new Date())) { tglAktif = n; renderHari(); } };
  $$('[data-saring]').forEach(function (b) { b.onclick = function () { saring = b.dataset.saring; $$('[data-saring]').forEach(function (x) { x.setAttribute('aria-selected', x === b); }); renderHari(); }; });
  $('#daftarCatat').addEventListener('click', function (e) {
    var sb = e.target.closest('[data-struk]'); if (sb) { var cs = D.catatan.find(function (c) { return c.id === sb.dataset.struk; }); if (cs) bukaStruk(cs); return; }
    var b = e.target.closest('[data-hapus]'); if (!b) return;
    var id = b.dataset.hapus, idx = D.catatan.findIndex(function (c) { return c.id === id; }); if (idx < 0) return;
    var lama = D.catatan[idx], li = b.closest('li');
    var jalan = function () {
      D.catatan.splice(D.catatan.indexOf(lama), 1); efek(lama, -1); simpan(); renderHari();
      toast('Catatan dihapus' + (lama.items ? ', stok dikembalikan' : ''), { label: 'Urungkan', fn: function () { D.catatan.push(lama); efek(lama, 1); simpan(); renderHari(); } });
    };
    if (kurangGerak) jalan(); else { li.classList.add('pergi'); setTimeout(jalan, 260); }
  });
  $('#ubahKasAwal').onclick = function () {
    tanyaAngka('Kas awal', 'Uang di laci saat warung buka (' + labelTanggal(tglAktif) + ').', D.kasAwal[tglAktif] || 0, function (n) { D.kasAwal[tglAktif] = n; simpan(); renderHari(); toast('Kas awal disimpan'); });
  };
  $('#tutupKas').onclick = function () {
    var r = ringkasTgl(tglAktif), harus = (D.kasAwal[tglAktif] || 0) + r.tunai;
    tanyaAngka('Tutup kas', 'Hitung uang tunai di laci sekarang. Seharusnya ' + rp(harus) + (r.nonTunai ? ' (QRIS/transfer tidak dihitung)' : '') + '.', D.tutup[tglAktif] != null ? D.tutup[tglAktif] : harus, function (n) {
      D.tutup[tglAktif] = n; var besok = kunciTgl(tambahHari(dariKunci(tglAktif), 1));
      if (D.kasAwal[besok] == null) D.kasAwal[besok] = n;
      simpan(); renderHari(); toast(n === harus ? 'Kas pas. Mantap!' : 'Kas ditutup, selisih ' + rp(n - harus));
    });
  };

  // ---------- Panel catat (numpad) ----------
  var jenis = 'masuk', nominal = 0, barangPilih = '', metode = 'tunai', keranjang = [];
  var panel = $('#panelCatat'), layar = $('#layarAngka'), inBarang = $('#inBarang');
  function totalKeranjang() { return keranjang.reduce(function (s, k) { var b = cariBarang(k.id); return s + (b ? (b.hargaJual || 0) * k.qty : 0); }, 0); }
  function renderNominal(denyut) {
    var tk = jenis === 'masuk' ? totalKeranjang() : 0;
    layar.textContent = rp(nominal + tk);
    $('#layarLabel').textContent = tk ? 'Barang ' + rp(tk) + (nominal ? ' + ketik ' + rp(nominal) : '') : jenis === 'masuk' ? 'Penjualan / uang masuk' : 'Modal / belanja / uang keluar';
    if (denyut && !kurangGerak) { layar.classList.remove('denyut'); void layar.offsetWidth; layar.classList.add('denyut'); }
  }
  function labelTombolCatat() { $('#btnCatat span').textContent = jenis === 'keluar' ? 'Catat uang keluar' : metode === 'kasbon' ? 'Catat kasbon' : 'Catat uang masuk'; }
  function setJenis(j) {
    if (j === 'keluar' && keranjang.length) { toast('Kosongkan barang scan dulu untuk mencatat uang keluar'); return false; }
    jenis = j; panel.dataset.jenis = j;
    $$('.jenis-btn').forEach(function (b) { b.setAttribute('aria-checked', b.dataset.jenis === j); });
    $('#metodeWrap').hidden = j !== 'masuk';
    labelTombolCatat();
    barangPilih = ''; inBarang.value = ''; renderChip(); renderNominal();
    return true;
  }
  function setMetode(m) {
    metode = m;
    $$('[data-metode]').forEach(function (b) { b.setAttribute('aria-checked', b.dataset.metode === m); b.tabIndex = b.dataset.metode === m ? 0 : -1; });
    $('#pelangganWrap').hidden = m !== 'kasbon';
    $('#dlPelanggan').innerHTML = D.utang.map(function (u) { return '<option value="' + esc(u.nama) + '">'; }).join('');
    labelTombolCatat();
  }
  $$('[data-metode]').forEach(function (b) { b.onclick = function () { setMetode(b.dataset.metode); if (metode === 'kasbon') $('#inPelanggan').focus(); }; });
  $('.metode').addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    var urut = ['tunai', 'qris', 'transfer', 'kasbon'], i = urut.indexOf(metode) + (e.key === 'ArrowRight' ? 1 : -1);
    setMetode(urut[(i + 4) % 4]); $('[data-metode="' + metode + '"]').focus(); e.preventDefault();
  });
  // ---------- Keranjang (barang hasil scan / dipilih) ----------
  var idKeranjangBaru = null;
  function renderKeranjang() {
    var box = $('#keranjang'); box.hidden = !keranjang.length;
    $('#jmlKeranjang').textContent = keranjang.reduce(function (s, k) { return s + k.qty; }, 0);
    $('#daftarKeranjang').innerHTML = keranjang.map(function (k) {
      var b = cariBarang(k.id); if (!b) return '';
      return '<li data-id="' + esc(b.id) + '"' + (b.id === idKeranjangBaru ? ' class="baru"' : '') + '><div class="k-nama"><b>' + esc(b.nama) + '</b><small>' + rp(b.hargaJual) + ' / ' + esc(b.satuan || 'pcs') + '</small></div>' +
        '<div class="qty"><button type="button" data-qty="-1" aria-label="Kurangi ' + esc(b.nama) + '"><svg aria-hidden="true"><use href="#i-' + (k.qty > 1 ? 'min' : 'hapus') + '"/></svg></button><span aria-label="Jumlah ' + esc(b.nama) + '">' + angkaStok(k.qty) + '</span>' +
        '<button type="button" data-qty="1" aria-label="Tambah ' + esc(b.nama) + '"><svg aria-hidden="true"><use href="#i-plus"/></svg></button></div><b class="k-sub">' + rp((b.hargaJual || 0) * k.qty) + '</b></li>';
    }).join('');
    idKeranjangBaru = null;
    renderNominal();
  }
  function tambahKeKeranjang(b) {
    if (jenis !== 'masuk') setJenis('masuk');
    var k = keranjang.find(function (x) { return x.id === b.id; });
    if (k) k.qty++; else { k = { id: b.id, qty: 1 }; keranjang.push(k); }
    idKeranjangBaru = b.id; renderKeranjang(); renderNominal(true);
    if (typeof b.stok === 'number' && k.qty > b.stok) toast('Stok ' + b.nama + ' tercatat ' + angkaStok(b.stok) + '. Periksa stok nanti.');
    else toast(b.nama + ' masuk keranjang');
    if (innerWidth <= 900) bukaLembar();
  }
  $('#daftarKeranjang').addEventListener('click', function (e) {
    var t = e.target.closest('[data-qty]'); if (!t) return;
    var id = t.closest('li').dataset.id, k = keranjang.find(function (x) { return x.id === id; }); if (!k) return;
    k.qty += +t.dataset.qty;
    if (k.qty <= 0) keranjang = keranjang.filter(function (x) { return x !== k; });
    renderKeranjang();
    var sama = $('#daftarKeranjang li[data-id="' + CSS.escape(id) + '"] [data-qty="' + t.dataset.qty + '"]'); if (sama) sama.focus(); else if (!keranjang.length) inBarang.focus();
  });
  $('#kosongkanKeranjang').onclick = function () {
    var lama = keranjang; keranjang = []; renderKeranjang(); inBarang.focus();
    toast('Keranjang dikosongkan', { label: 'Urungkan', fn: function () { keranjang = lama; renderKeranjang(); } });
  };
  function renderChip() {
    var fav = D.fav[jenis] || [];
    $('#chipBarang').innerHTML = fav.map(function (f) { return '<button type="button" aria-pressed="' + (f === barangPilih) + '">' + htmlFoto(f, 'foto-chip') + '<span>' + esc(f) + '</span></button>'; }).join('');
    var semua = {}; if (jenis === 'masuk') D.barang.forEach(function (b) { semua[b.nama] = 1; });
    D.catatan.forEach(function (c) { if (c.jenis === jenis && c.barang && !c.items) semua[c.barang] = 1; });
    $('#dlBarang').innerHTML = Object.keys(semua).slice(0, 50).map(function (b) { return '<option value="' + esc(b) + '">'; }).join('');
  }
  $$('.jenis-btn').forEach(function (b) { b.onclick = function () { setJenis(b.dataset.jenis); }; });
  $('.jenis').addEventListener('keydown', function (e) { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { var j = jenis === 'masuk' ? 'keluar' : 'masuk'; if (setJenis(j)) $('.jenis-btn[data-jenis="' + j + '"]').focus(); e.preventDefault(); } });
  $('#chipBarang').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var nm = b.querySelector('span:not(.inisial)'); nm = nm ? nm.textContent : b.textContent;
    var brg = jenis === 'masuk' && cariNamaBarang(nm);
    if (brg) { tambahKeKeranjang(brg); return; } // tombol barang yang terdaftar langsung masuk keranjang dengan harganya
    barangPilih = barangPilih === nm ? '' : nm; inBarang.value = barangPilih; renderChip();
  });
  inBarang.addEventListener('input', function () { barangPilih = inBarang.value.trim(); renderChip(); });
  function tekan(n) {
    if (n === 'del') nominal = Math.floor(nominal / 10);
    else { var s = String(nominal === 0 ? '' : nominal) + n; if (s.length > 10) return; nominal = +s; }
    renderNominal(true);
  }
  $('.numpad').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) tekan(b.dataset.n); });
  $('.cepat').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; nominal = Math.min(9999999999, nominal + +b.dataset.tambah); renderNominal(true); });
  function goyang(pesan) { var bt = $('#btnCatat'); bt.classList.remove('btnCatat-goyang'); void bt.offsetWidth; bt.classList.add('btnCatat-goyang'); toast(pesan); }
  function catat() {
    var masuk = jenis === 'masuk', tk = masuk ? totalKeranjang() : 0, total = nominal + tk;
    if (!total) { goyang('Masukkan jumlah uang atau scan barang dulu'); return; }
    var met = masuk ? metode : 'tunai', pel = null;
    if (met === 'kasbon') {
      var nm = $('#inPelanggan').value.trim();
      if (!nm) { goyang('Isi nama pelanggan untuk kasbon'); $('#inPelanggan').focus(); return; }
      pel = D.utang.find(function (u) { return u.nama.toLowerCase() === nm.toLowerCase(); });
      if (!pel) { pel = { id: uid(), nama: nm.slice(0, 40), hp: '', riwayat: [] }; D.utang.push(pel); }
    }
    var t = new Date(); var hariIni = kunciTgl(t);
    if (tglAktif !== hariIni) { var d = dariKunci(tglAktif); d.setHours(20, 0, 0, 0); t = d; }
    var items = masuk ? keranjang.map(function (k) { var b = cariBarang(k.id); return b ? { id: b.id, nama: b.nama, qty: k.qty, harga: b.hargaJual || 0, beli: b.hargaBeli > 0 ? b.hargaBeli : null } : null; }).filter(Boolean) : [];
    var manual = inBarang.value.trim().slice(0, 40);
    var teks = items.map(function (i) { return i.nama + (i.qty !== 1 ? ' ×' + angkaStok(i.qty) : ''); }).join(', ');
    if (items.length && nominal) teks += ', ' + (manual || 'lain-lain'); else if (!items.length) teks = manual;
    var c = { id: uid(), t: t.toISOString(), dibuat: new Date().toISOString(), jenis: jenis, jumlah: total, barang: teks.slice(0, 160) };
    if (met !== 'tunai') c.metode = met;
    if (items.length) c.items = items;
    if (pel) { c.pelanggan = pel.id; c.pelangganNama = pel.nama; }
    tandaiShift(c);
    D.catatan.push(c); efek(c, 1); hitungStok(); idBaru = c.id;
    if (manual && !cariNamaBarang(manual) && D.fav[jenis].indexOf(manual) < 0 && D.fav[jenis].length < 14) D.fav[jenis].push(manual);
    var tipis = items.map(function (i) { return cariBarang(i.id); }).filter(function (b) { return b && statusStok(b); });
    simpan(); nominal = 0; barangPilih = ''; inBarang.value = ''; keranjang = []; $('#inPelanggan').value = '';
    renderKeranjang(); renderChip(); setMetode('tunai');
    if (saring !== 'semua' && saring !== jenis) { saring = 'semua'; $$('[data-saring]').forEach(function (x) { x.setAttribute('aria-selected', x.dataset.saring === 'semua'); }); }
    renderHari(); tutupLembar();
    var pesan = met === 'kasbon' ? 'Kasbon ' + pel.nama + ' ' + rp(c.jumlah) + ' dicatat' : (jenis === 'masuk' ? 'Uang masuk ' : 'Uang keluar ') + rp(c.jumlah) + (met !== 'tunai' ? ' (' + LABEL_METODE[met] + ')' : '') + ' dicatat';
    if (tipis.length) pesan += '. Stok ' + tipis.map(function (b) { return b.nama + ' sisa ' + angkaStok(b.stok); }).join(', ');
    toast(pesan, { label: 'Urungkan', fn: function () { D.catatan = D.catatan.filter(function (x) { return x.id !== c.id; }); efek(c, -1); simpan(); renderHari(); } });
  }
  $('#btnCatat').onclick = catat;
  // keyboard laptop: angka, Backspace, Enter
  document.addEventListener('keydown', function (e) {
    if (halAktif !== 'hari' || $('#dlg').open || $('#dlgScan').open) return;
    var tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') {
      if (e.key === 'Enter' && e.target === inBarang) {
        e.preventDefault(); var brg = jenis === 'masuk' && cariNamaBarang(inBarang.value);
        if (brg) { inBarang.value = ''; tambahKeKeranjang(brg); } else catat();
      }
      return;
    }
    if (/^[0-9]$/.test(e.key)) { tekan(e.key); e.preventDefault(); }
    else if (e.key === 'Backspace') { tekan('del'); e.preventDefault(); }
    else if (e.key === 'Enter' && e.target === document.body) { catat(); e.preventDefault(); }
  });
  // lembar bawah (HP)
  var fokusSebelum;
  function bukaLembar() { fokusSebelum = document.activeElement; panel.classList.add('buka'); $('#selubung').hidden = false; setTimeout(function () { $('.jenis-btn[aria-checked="true"]').focus(); }, 50); }
  function tutupLembar() { if (!panel.classList.contains('buka')) return; panel.classList.remove('buka'); $('#selubung').hidden = true; if (fokusSebelum && fokusSebelum.focus) fokusSebelum.focus(); }
  $('#fab').onclick = bukaLembar; $('#tutupLembar').onclick = tutupLembar; $('#selubung').onclick = tutupLembar;
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') tutupLembar(); });

  // ---------- Dialog ----------
  function dialog(judul, isiHtml, okLabel, onOk, batalLabel) {
    var dlg = $('#dlg'); $('#dlgJudul').textContent = judul; $('#dlgIsi').innerHTML = isiHtml; $('#dlgOk').textContent = okLabel || 'Simpan'; $('#dlgBatal').textContent = batalLabel || 'Batal';
    dlg.onclose = function () { if (dlg.returnValue === 'ok') onOk(dlg); };
    dlg.returnValue = ''; dlg.showModal();
    var f = $('input', dlg); if (f) { f.focus(); if (f.select) f.select(); } // langsung, tanpa jeda: jeda bisa merebut fokus dari kolom yang sedang diisi
  }
  function angkaDari(v) { return +(String(v).replace(/[^\d]/g, '')) || 0; }
  function tanyaAngka(judul, ket, awal, fn) {
    dialog(judul, '<p>' + esc(ket) + '</p><label class="label" for="dlgAngka">Jumlah (Rp)</label><input id="dlgAngka" inputmode="numeric" value="' + (awal ? awal.toLocaleString('id-ID') : '') + '">', 'Simpan', function () { fn(angkaDari($('#dlgAngka').value)); });
    pasangFormatRp($('#dlgAngka'));
  }
  function pasangFormatRp(inp) { inp.addEventListener('input', function () { var n = angkaDari(inp.value); inp.value = n ? n.toLocaleString('id-ID') : ''; }); }

  // ---------- BARANG & STOK ----------
  var saringStok = 'semua';
  function renderBarang() {
    var semua = D.barang.slice().sort(function (a, b) { return a.nama.localeCompare(b.nama, 'id'); });
    var perlu = semua.filter(function (b) { return statusStok(b); }).length;
    $('#jmlBarang').textContent = semua.length;
    hitungKe($('#nilaiStok'), semua.reduce(function (s, b) { return s + Math.max(0, b.stok || 0) * (b.hargaBeli || 0); }, 0));
    $('#perluBelanja').textContent = perlu ? perlu + ' barang' : 'Tidak ada';
    renderBelanja();
    var q = $('#cariBarang').value.trim().toLowerCase();
    var daftar = semua.filter(function (b) {
      if (saringStok !== 'semua' && statusStok(b) !== saringStok) return false;
      return !q || b.nama.toLowerCase().indexOf(q) >= 0 || (b.kode || '').indexOf(q) >= 0;
    });
    var ul = $('#daftarBarang');
    if (!semua.length) { ul.innerHTML = '<li class="kosong"><svg aria-hidden="true"><use href="#i-kotak"/></svg><b>Belum ada barang</b>Scan barcode kemasan atau tekan “Tambah barang”. Isi harga beli supaya laba per barang terhitung.</li>'; return; }
    if (!daftar.length) { ul.innerHTML = '<li class="kosong"><b>' + (q ? 'Tidak ada barang yang cocok dengan “' + esc(q) + '”' : saringStok === 'habis' ? 'Tidak ada barang yang habis' : 'Tidak ada barang yang menipis') + '</b>' + (q ? 'Coba kata lain atau scan barcodenya.' : 'Stok aman.') + '</li>'; return; }
    ul.innerHTML = daftar.map(function (b, i) {
      var st = statusStok(b), laba = b.hargaBeli > 0 ? (b.hargaJual || 0) - b.hargaBeli : null;
      return '<li data-id="' + esc(b.id) + '" style="--i:' + Math.min(i, 12) + '"><div class="b-nama"><b>' + esc(b.nama) + '</b><small>' + (b.kode ? esc(b.kode) : 'Tanpa barcode') + ' · ' + esc(b.satuan || 'pcs') + '</small></div>' +
        '<div class="b-harga"><b>' + rp(b.hargaJual) + '</b><small>' + (laba == null ? 'Harga beli belum diisi' : 'Laba ' + rp(laba)) + '</small></div>' +
        '<span class="b-stok ' + st + '">' + (typeof b.stok === 'number' ? angkaStok(b.stok) + ' ' + esc(b.satuan || 'pcs') : 'Stok tidak dihitung') + (st ? '<small>' + (st === 'habis' ? 'Habis' : 'Menipis') + '</small>' : '') + '</span>' +
        '<div class="b-aksi"><button class="tombol kecil garis" data-stok-tambah aria-label="Tambah stok ' + esc(b.nama) + '"><svg aria-hidden="true"><use href="#i-plus"/></svg>Stok</button>' +
        '<button class="ikon-btn" data-ubah aria-label="Ubah ' + esc(b.nama) + '"><svg aria-hidden="true"><use href="#i-pensil"/></svg></button></div></li>';
    }).join('');
  }
  $('#cariBarang').addEventListener('input', renderBarang);
  $$('[data-stok]').forEach(function (b) { b.onclick = function () { saringStok = b.dataset.stok; $$('[data-stok]').forEach(function (x) { x.setAttribute('aria-selected', x === b); }); renderBarang(); }; });
  function angkaDesimal(v) { var n = parseFloat(String(v).replace(/\./g, '').replace(',', '.')); return isNaN(n) ? null : n; }
  // Form barang baru/ubah. draf = nilai yang sudah diisi (dipakai saat form dibuka ulang karena galat).
  function formBarang(b, draf, setelah) {
    var x = draf || b || {}, baru = !b;
    dialog(baru ? 'Barang baru' : 'Ubah barang',
      '<label class="label" for="bNama">Nama barang</label><input id="bNama" required maxlength="60" autocomplete="off" value="' + esc(x.nama || '') + '">' +
      '<label class="label" for="bKode">Barcode</label><div class="baris-barang"><input id="bKode" data-terima-scan inputmode="numeric" maxlength="40" autocomplete="off" placeholder="Scan atau ketik, boleh kosong" value="' + esc(x.kode || '') + '"><button type="button" class="tombol garis ikon-saja" id="bScan" aria-label="Scan barcode dengan kamera"><svg aria-hidden="true"><use href="#i-barcode"/></svg></button></div>' +
      '<button type="button" class="tautan-btn" id="bKodeToko">Barang curah tanpa barcode? Buat kode toko</button>' +
      '<div class="dua-kolom"><div><label class="label" for="bJual">Harga jual (Rp)</label><input id="bJual" inputmode="numeric" required value="' + (x.hargaJual ? x.hargaJual.toLocaleString('id-ID') : '') + '"></div>' +
      '<div><label class="label" for="bBeli">Harga beli (Rp)</label><input id="bBeli" inputmode="numeric" placeholder="Untuk hitung laba" value="' + (x.hargaBeli ? x.hargaBeli.toLocaleString('id-ID') : '') + '"></div></div>' +
      '<div class="tiga-kolom"><div><label class="label" for="bStok">Stok</label><input id="bStok" inputmode="decimal" placeholder="Kosong = tidak dihitung" value="' + (typeof x.stok === 'number' ? angkaStok(x.stok) : '') + '"></div>' +
      '<div><label class="label" for="bMin">Stok minimum</label><input id="bMin" inputmode="decimal" value="' + (x.stokMin != null ? angkaStok(x.stokMin) : '') + '"></div>' +
      '<div><label class="label" for="bSatuan">Satuan</label><input id="bSatuan" list="dlSatuan" maxlength="12" value="' + esc(x.satuan || 'pcs') + '"><datalist id="dlSatuan"><option value="pcs"><option value="bungkus"><option value="sachet"><option value="botol"><option value="kg"><option value="liter"><option value="renteng"><option value="dus"></datalist></div></div>' +
      (baru ? '' : '<button type="button" class="tautan-btn bahaya-teks" id="bHapus">Hapus barang ini</button>'),
      baru ? 'Simpan barang' : 'Simpan perubahan', function () {
        var isi = { nama: $('#bNama').value.trim().slice(0, 60), kode: $('#bKode').value.trim(), hargaJual: angkaDari($('#bJual').value), hargaBeli: angkaDari($('#bBeli').value),
          stok: angkaDesimal($('#bStok').value), stokMin: angkaDesimal($('#bMin').value), satuan: ($('#bSatuan').value.trim() || 'pcs').slice(0, 12) };
        var ganda = isi.kode && cariKode(isi.kode);
        if (ganda && ganda !== b) { toast('Barcode itu sudah dipakai ' + ganda.nama); setTimeout(function () { formBarang(b, isi, setelah); }, 0); return; }
        var kembar = cariNamaBarang(isi.nama);
        if (kembar && kembar !== b) { toast('Nama ' + isi.nama + ' sudah ada di daftar barang'); setTimeout(function () { formBarang(b, isi, setelah); }, 0); return; }
        var t = b || { id: uid() };
        t.nama = isi.nama; t.kode = isi.kode; t.hargaJual = isi.hargaJual; t.hargaBeli = isi.hargaBeli; t.satuan = isi.satuan;
        if (baru || isi.stok !== (typeof t.stok === 'number' ? t.stok : null)) aturStok(t, isi.stok); // stok diketik = titik dasar baru
        if (isi.stokMin == null) delete t.stokMin; else t.stokMin = isi.stokMin;
        if (baru) D.barang.push(t);
        simpan(); if (halAktif === 'barang') renderBarang(); renderChip(); renderKeranjang();
        toast(baru ? t.nama + ' ditambahkan' : 'Perubahan ' + t.nama + ' disimpan');
        if (setelah) setelah(t);
      });
    pasangFormatRp($('#bJual')); pasangFormatRp($('#bBeli'));
    $('#bScan').onclick = function () { bukaScan(function (k) { $('#bKode').value = k; $('#bKode').focus(); }); };
    $('#bKodeToko').onclick = function () { var k = Kode.kodeToko(function (x) { return !!cariKode(x); }); if (k) { $('#bKode').value = k; toast('Kode toko ' + k + ' dibuat. Cetak labelnya dari tombol Cetak label.'); } };
    if (x.nama && !$('#bKode').value) $('#bKode').focus();
    else if (x.kode && !x.nama) $('#bNama').focus();
    var hps = $('#bHapus');
    if (hps) hps.onclick = function () {
      $('#dlg').close('batal');
      setTimeout(function () {
        dialog('Hapus ' + b.nama + '?', '<p>Barang dihapus dari daftar. Catatan penjualan yang sudah ada tidak berubah.</p>', 'Hapus', function () {
          D.barang = D.barang.filter(function (y) { return y !== b; }); keranjang = keranjang.filter(function (k) { return k.id !== b.id; });
          simpan(); renderBarang(); renderKeranjang(); renderChip(); toast(b.nama + ' dihapus');
        });
      }, 0);
    };
  }
  $('#tambahBarang').onclick = function () { formBarang(null); };
  $('#daftarBarang').addEventListener('click', function (e) {
    var t = e.target.closest('button'); if (!t) return;
    var b = cariBarang(t.closest('li').dataset.id); if (!b) return;
    if (t.hasAttribute('data-ubah')) formBarang(b);
    else if (t.hasAttribute('data-stok-tambah')) {
      dialog('Tambah stok · ' + b.nama, '<p>Stok sekarang ' + (typeof b.stok === 'number' ? angkaStok(b.stok) + ' ' + esc(b.satuan || 'pcs') : 'belum dihitung') + '.</p>' +
        '<label class="label" for="sJml">Jumlah masuk (' + esc(b.satuan || 'pcs') + ')</label><input id="sJml" inputmode="decimal" required>' +
        '<label class="label" for="sBeli">Harga beli per ' + esc(b.satuan || 'pcs') + ' (Rp)</label><input id="sBeli" inputmode="numeric" value="' + (b.hargaBeli ? b.hargaBeli.toLocaleString('id-ID') : '') + '">',
        'Tambah stok', function () {
          var n = angkaDesimal($('#sJml').value); if (!n || n <= 0) { toast('Jumlah stok belum diisi'); return; }
          var hb = angkaDari($('#sBeli').value);
          aturStok(b, Math.round(((typeof b.stok === 'number' ? b.stok : 0) + n) * 100) / 100); if (hb) b.hargaBeli = hb;
          simpan(); renderBarang(); toast('Stok ' + b.nama + ' jadi ' + angkaStok(b.stok) + ' ' + (b.satuan || 'pcs'));
        });
      pasangFormatRp($('#sBeli'));
    }
  });

  // ---------- SCAN (kamera & scanner) ----------
  var scanCb = null;
  function bukaScan(cb) {
    var d = $('#dlgScan'), st = $('#scanStatus');
    scanCb = cb; $('#scanKode').value = ''; st.classList.remove('galat'); st.textContent = 'Menyalakan kamera…';
    d.showModal();
    Pindai.kamera($('#scanVideo'), function (k) { selesaiScan(k); }, function (pesan) { st.textContent = pesan; st.classList.add('galat'); $('#scanKode').focus(); },
      function () { st.textContent = 'Arahkan barcode ke garis merah. Tahan sebentar sampai terbaca.'; });
  }
  function selesaiScan(k) {
    var cb = scanCb; scanCb = null; if ($('#dlgScan').open) $('#dlgScan').close();
    if (cb && k) cb(String(k).trim());
  }
  $('#dlgScan').addEventListener('close', function () { Pindai.berhenti(); });
  $('#scanTutup').onclick = function () { scanCb = null; $('#dlgScan').close(); };
  $('#scanManual').addEventListener('submit', function (e) { e.preventDefault(); var k = $('#scanKode').value.trim(); if (!k) { $('#scanKode').focus(); return; } Pindai.berhenti(); selesaiScan(k); });
  // Hasil scan dari mana pun diarahkan sesuai halaman yang terbuka
  function hasilScan(kode) {
    var b = cariKode(kode);
    if (halAktif === 'barang') { if (b) formBarang(b); else formBarang(null, { kode: kode }); return; }
    if (halAktif !== 'hari') buka('hari');
    if (b) tambahKeKeranjang(b);
    else { toast('Barcode ' + kode + ' belum terdaftar. Lengkapi datanya dulu.'); formBarang(null, { kode: kode }, function (nb) { if (halAktif === 'hari') tambahKeKeranjang(nb); }); }
  }
  $('#scanCatat').onclick = function () { bukaScan(hasilScan); };
  $('#scanBarang').onclick = function () { bukaScan(hasilScan); };
  // Scanner USB/Bluetooth: kembalikan numpad/kolom seperti sebelum ketikan scanner, lalu proses kodenya
  var sebelumScan = null;
  Pindai.pasangScanner({
    mulai: function (target) { sebelumScan = { nominal: nominal, el: target && target.tagName === 'INPUT' ? target : null, nilai: target && target.tagName === 'INPUT' ? target.value : null }; },
    kode: function (kode, target) {
      var s = sebelumScan; sebelumScan = null;
      if (target && target.hasAttribute && target.hasAttribute('data-terima-scan')) { target.value = kode; return; } // mis. kolom barcode di form barang
      if (s) { nominal = s.nominal; renderNominal(); if (s.el) s.el.value = s.nilai; }
      if ($('#dlgScan').open) { Pindai.berhenti(); selesaiScan(kode); return; }
      if ($('#dlg').open && belanjaAktif) { belanjaAktif(kode); return; } // dialog belanja: barang masuk daftar belanja
      if ($('#dlg').open) return; // dialog lain sedang terbuka: abaikan
      hasilScan(kode);
    }
  });

  // ---------- SHIFT OPERATOR ----------
  // Shift milik perangkat ini yang belum ditutup. Transaksi selama shift ditandai nama operatornya.
  function jamDari(iso) { var d = new Date(iso); return dua(d.getHours()) + '.' + dua(d.getMinutes()); }
  function shiftAktif() { return D.shift.find(function (s) { return !s.selesai && s.perangkat === Gudang.perangkat; }); }
  function tandaiShift(c) { var s = shiftAktif(); if (s) { c.shift = s.id; c.operator = s.operator; c.operatorNama = s.operatorNama; } }
  function renderShiftPil() {
    var s = shiftAktif(), b = $('#shiftPil');
    b.classList.toggle('aktif', !!s);
    $('#shiftLabel').innerHTML = s ? esc(s.operatorNama) + '<span class="shift-jam"> · sejak ' + jamDari(s.mulai) + '</span>' : 'Mulai shift';
    b.setAttribute('aria-label', s ? 'Shift ' + s.operatorNama + ' sejak ' + jamDari(s.mulai) + '. Tutup shift' : 'Mulai shift');
  }
  function ringkasShift(s) {
    var r = { n: 0, masuk: 0, keluar: 0, tunai: 0, nonTunai: 0, kasbon: 0 };
    D.catatan.forEach(function (c) {
      if (c.shift !== s.id) return; r.n++; var m = c.metode || 'tunai';
      if (c.jenis === 'masuk') { if (m === 'kasbon') r.kasbon += c.jumlah; else { r.masuk += c.jumlah; if (m === 'tunai') r.tunai += c.jumlah; else r.nonTunai += c.jumlah; } }
      else { r.keluar += c.jumlah; if (m === 'tunai') r.tunai -= c.jumlah; }
    });
    r.harus = (s.modal || 0) + r.tunai; return r;
  }
  function bukaShift(draf) {
    var hariIni = kunciTgl(new Date()), ops = D.operator.slice().sort(function (a, b) { return a.nama.localeCompare(b.nama, 'id'); });
    var adaHariIni = D.kasAwal[hariIni] != null || catatanTgl(hariIni).length;
    var saran = draf ? draf.modal : adaHariIni ? (D.kasAwal[hariIni] || 0) + ringkasTgl(hariIni).tunai : null;
    dialog('Mulai shift',
      (ops.length ? '<fieldset class="pilih-opsi"><legend class="label">Siapa yang jaga?</legend>' + ops.map(function (o) {
        return '<label class="opsi"><input type="radio" name="op" value="' + esc(o.id) + '"' + (draf && draf.op === o.id ? ' checked' : '') + '><span>' + esc(o.nama) + '</span></label>';
      }).join('') + '</fieldset>' : '') +
      '<label class="label" for="opBaru">' + (ops.length ? 'Atau tulis nama baru' : 'Nama yang jaga') + '</label><input id="opBaru" maxlength="30" autocomplete="off" value="' + esc(draf ? draf.baru : '') + '">' +
      '<label class="label" for="opModal">Uang di laci saat mulai (Rp)</label><input id="opModal" inputmode="numeric" value="' + (saran ? saran.toLocaleString('id-ID') : '') + '">' +
      (adaHariIni && !draf ? '<p class="ket-kecil">Terisi dari kas laci seharusnya saat ini. Ubah kalau hasil hitung berbeda.</p>' : ''),
      'Mulai shift', function () {
        var pilih = $('input[name="op"]:checked'), baru = $('#opBaru').value.trim(), modal = angkaDari($('#opModal').value);
        var op = baru ? D.operator.find(function (o) { return o.nama.toLowerCase() === baru.toLowerCase(); }) : pilih && D.operator.find(function (o) { return o.id === pilih.value; });
        if (!op && !baru) { toast('Pilih atau tulis nama yang jaga'); setTimeout(function () { bukaShift({ op: '', baru: '', modal: modal }); }, 0); return; }
        if (!op) { op = { id: uid(), nama: baru.slice(0, 30) }; D.operator.push(op); }
        var s = { id: uid(), operator: op.id, operatorNama: op.nama, perangkat: Gudang.perangkat, mulai: new Date().toISOString(), modal: modal };
        D.shift.push(s);
        if (D.kasAwal[hariIni] == null) D.kasAwal[hariIni] = modal; // shift pertama hari ini sekaligus mengisi kas awal
        simpan(); renderHari(); toast('Shift ' + op.nama + ' dimulai');
      });
    pasangFormatRp($('#opModal'));
  }
  function tutupShift() {
    var s = shiftAktif(); if (!s) return;
    var r = ringkasShift(s);
    dialog('Tutup shift · ' + s.operatorNama,
      '<dl class="rincian-shift"><div><dt>Mulai</dt><dd>' + jamDari(s.mulai) + '</dd></div><div><dt>Transaksi</dt><dd>' + r.n + '</dd></div>' +
      '<div><dt>Uang di laci saat mulai</dt><dd>' + rp(s.modal || 0) + '</dd></div><div><dt>Tunai masuk dikurangi keluar</dt><dd>' + rp(r.tunai) + '</dd></div>' +
      (r.nonTunai ? '<div><dt>QRIS/transfer (tidak di laci)</dt><dd>' + rp(r.nonTunai) + '</dd></div>' : '') +
      (r.kasbon ? '<div><dt>Kasbon (belum dibayar)</dt><dd>' + rp(r.kasbon) + '</dd></div>' : '') +
      '<div class="total"><dt>Seharusnya di laci</dt><dd>' + rp(r.harus) + '</dd></div></dl>' +
      '<label class="label" for="opHitung">Hasil hitung uang di laci (Rp)</label><input id="opHitung" inputmode="numeric" required>',
      'Tutup shift', function () {
        var h = angkaDari($('#opHitung').value), sel = h - r.harus;
        s.selesai = new Date().toISOString(); s.hitung = h; s.harus = r.harus; s.ringkas = { n: r.n, tunai: r.tunai, nonTunai: r.nonTunai, kasbon: r.kasbon };
        simpan(); renderHari();
        toast('Shift ' + s.operatorNama + ' ditutup. ' + (sel === 0 ? 'Laci pas.' : sel < 0 ? 'Laci kurang ' + rp(-sel) + '.' : 'Laci lebih ' + rp(sel) + '.'), { label: 'Shift baru', fn: function () { bukaShift(); } });
      });
    pasangFormatRp($('#opHitung'));
  }
  $('#shiftPil').onclick = function () { if (shiftAktif()) tutupShift(); else bukaShift(); };
  function renderDaftarShift(set) {
    var ul = $('#daftarShift');
    var list = D.shift.filter(function (s) { return set[kunciTgl(new Date(s.mulai))]; }).sort(function (a, b) { return b.mulai < a.mulai ? -1 : 1; });
    if (!list.length) { ul.innerHTML = '<li class="kosong"><b>Belum ada shift di periode ini</b>Mulai shift dari tombol nama di halaman Hari ini. Setiap transaksi lalu tercatat atas nama yang jaga.</li>'; return; }
    ul.innerHTML = list.slice(0, 30).map(function (s) {
      var r = s.ringkas || ringkasShift(s), status, kelas;
      if (!s.selesai) { status = 'Masih berjalan'; kelas = 'jalan'; }
      else { var sel = s.hitung - s.harus; status = sel === 0 ? 'Laci pas' : sel < 0 ? 'Kurang ' + rp(-sel) : 'Lebih ' + rp(sel); kelas = sel === 0 ? 'pas' : sel < 0 ? 'kurang' : 'lebih'; }
      return '<li><div><b>' + esc(s.operatorNama) + '</b><small>' + labelTanggal(kunciTgl(new Date(s.mulai))) + ' · ' + jamDari(s.mulai) + (s.selesai ? ' sampai ' + jamDari(s.selesai) : '') + '</small></div>' +
        '<div class="s-angka"><b>' + r.n + ' transaksi</b><small>Tunai bersih ' + rp(r.tunai) + '</small></div><span class="s-status ' + kelas + '">' + status + '</span></li>';
    }).join('');
  }
  function renderOperator() {
    var ul = $('#daftarOperator'), aktif = shiftAktif();
    if (!D.operator.length) { ul.innerHTML = '<li class="kosong">Belum ada operator. Tambahkan saat mulai shift.</li>'; return; }
    ul.innerHTML = D.operator.map(function (o) {
      return '<li><span>' + esc(o.nama) + (aktif && aktif.operator === o.id ? ' <small>(sedang jaga)</small>' : '') + '</span><button class="tombol kecil garis" data-hapus-op="' + esc(o.id) + '" aria-label="Hapus operator ' + esc(o.nama) + '"><svg aria-hidden="true"><use href="#i-hapus"/></svg>Hapus</button></li>';
    }).join('');
  }
  $('#daftarOperator').addEventListener('click', function (e) {
    var b = e.target.closest('[data-hapus-op]'); if (!b) return;
    var o = D.operator.find(function (x) { return x.id === b.dataset.hapusOp; }); if (!o) return;
    var a = shiftAktif(); if (a && a.operator === o.id) { toast('Tutup shift ' + o.nama + ' dulu'); return; }
    dialog('Hapus operator ' + o.nama + '?', '<p>Nama ini tidak muncul lagi saat mulai shift. Riwayat shift dan transaksinya tetap ada.</p>', 'Hapus', function () {
      D.operator = D.operator.filter(function (x) { return x !== o; }); simpan(); renderOperator(); toast(o.nama + ' dihapus dari daftar operator');
    });
  });

  // ---------- CETAK (struk & label) ----------
  // Isi #cetak lalu panggil dialog cetak browser. CSS @media print hanya menampilkan #cetak.
  function cetak(html, ukuran) {
    var c = $('#cetak'); c.innerHTML = html; c.className = 'cetak cetak-' + ukuran;
    var g = $('#gayaCetak'); if (!g) { g = document.createElement('style'); g.id = 'gayaCetak'; document.head.appendChild(g); }
    g.textContent = ukuran === 'a4' ? '@page { size: A4; margin: 8mm; }' : '@page { margin: 0; }';
    setTimeout(function () { window.print(); }, 60);
  }
  window.addEventListener('afterprint', function () { $('#cetak').innerHTML = ''; });

  // ---------- STRUK ----------
  function bungkus(t, n) {
    var baris = [], kini = '';
    String(t).split(/\s+/).forEach(function (k) {
      while (k.length > n) { if (kini) { baris.push(kini); kini = ''; } baris.push(k.slice(0, n)); k = k.slice(n); }
      if (!k) return;
      if (!kini) kini = k; else if ((kini + ' ' + k).length <= n) kini += ' ' + k; else { baris.push(kini); kini = k; }
    });
    if (kini) baris.push(kini); return baris.length ? baris : [''];
  }
  function tengah(t, n) { return bungkus(t, n).map(function (l) { return ' '.repeat(Math.floor((n - l.length) / 2)) + l; }).join('\n'); }
  function kiriKanan(a, b, n) { a = String(a); b = String(b); var sp = n - a.length - b.length; return sp >= 1 ? a + ' '.repeat(sp) + b : bungkus(a, n).join('\n') + '\n' + ' '.repeat(Math.max(0, n - b.length)) + b; }
  function angkaRp(x) { return Math.round(x).toLocaleString('id-ID'); }
  // Struk teks monospace: printer thermal mencetak huruf berlebar sama, jadi kolom harga rata kanan dengan spasi.
  function teksStruk(c) {
    var n = D.struk.kertas === '80' ? 48 : 32, garis = '-'.repeat(n), d = new Date(c.t), L = [];
    L.push(tengah(NAMA_TEMA.toUpperCase(), n)); if (D.struk.alamat) L.push(tengah(D.struk.alamat, n)); L.push(garis);
    L.push(kiriKanan(dua(d.getDate()) + '/' + dua(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + dua(d.getHours()) + '.' + dua(d.getMinutes()), c.operatorNama ? 'Kasir: ' + c.operatorNama : '', n));
    L.push('No. ' + String(c.id).slice(-6).toUpperCase()); L.push(garis);
    if (c.items && c.items.length) {
      var jml = 0;
      c.items.forEach(function (it) { jml += it.harga * it.qty; L.push(bungkus(it.nama, n).join('\n')); L.push(kiriKanan('  ' + angkaStok(it.qty) + ' x ' + angkaRp(it.harga), angkaRp(it.harga * it.qty), n)); });
      if (c.jumlah - jml > 0) L.push(kiriKanan('Lain-lain', angkaRp(c.jumlah - jml), n));
    } else L.push(kiriKanan(c.barang || 'Penjualan', angkaRp(c.jumlah), n));
    L.push(garis); L.push(kiriKanan('TOTAL', 'Rp' + angkaRp(c.jumlah), n));
    L.push(kiriKanan('Bayar', LABEL_METODE[c.metode || 'tunai'] + (c.pelangganNama ? ' ' + c.pelangganNama : ''), n));
    if (c.metode === 'kasbon') L.push(tengah('Dicatat sebagai kasbon', n));
    L.push(garis); if (D.struk.penutup) L.push(tengah(D.struk.penutup, n));
    return L.join('\n');
  }
  function nomorWa(hp) { var d = String(hp || '').replace(/\D/g, ''); if (/^0/.test(d)) d = '62' + d.slice(1); return d.length >= 9 ? d : ''; }
  function bukaStruk(c) {
    var teks = teksStruk(c), u = c.pelanggan && D.utang.find(function (x) { return x.id === c.pelanggan; });
    var wa = 'https://wa.me/' + nomorWa(u && u.hp) + '?text=' + encodeURIComponent('```\n' + teks + '\n```');
    dialog('Struk', '<pre class="struk" tabindex="0" aria-label="Isi struk">' + esc(teks) + '</pre>' +
      '<div class="baris-tombol"><a class="tombol garis" href="' + wa + '" target="_blank" rel="noopener" id="strukWa"><svg aria-hidden="true"><use href="#i-kirim"/></svg><span>Kirim lewat WhatsApp</span></a></div>' +
      '<p class="ket-kecil">Cetak memakai printer yang terpasang di perangkat (mis. printer thermal Bluetooth lewat aplikasi seperti RawBT di Android).</p>',
      'Cetak struk', function () { cetak('<pre class="struk struk-' + (D.struk.kertas || '58') + '">' + esc(teks) + '</pre>', D.struk.kertas || '58'); }, 'Tutup');
  }
  $('#simpanStruk').onclick = function () {
    D.struk = { alamat: $('#inStrukAlamat').value.trim().slice(0, 80), penutup: $('#inStrukPenutup').value.trim().slice(0, 60), kertas: $('#inStrukKertas').value === '80' ? '80' : '58' };
    simpan(); toast('Pengaturan struk disimpan');
  };

  // ---------- BELANJA DARI PEMASOK ----------
  var belanjaAktif = null; // diisi saat dialog belanja terbuka: menerima hasil scan
  $('#dlg').addEventListener('close', function () { belanjaAktif = null; });
  function efekBelanja(bl, arah) {
    bl.items.forEach(function (it) {
      var b = cariBarang(it.id); if (!b) return;
      if (b.stokAwal == null) { b.stokAwal = 0; b.stokSejak = bl.t; } // barang yang belum dihitung stoknya mulai dari belanja ini
      if (it.hargaBeli > 0) b.hargaBeli = arah > 0 ? it.hargaBeli : (it.hargaBeliLama || b.hargaBeli);
    });
    hitungStok();
  }
  function catatBayarBelanja(bl, cara) {
    var c = { id: uid(), t: new Date().toISOString(), jenis: 'keluar', jumlah: bl.total, barang: ('Belanja ke ' + bl.pemasokNama).slice(0, 160), belanja: bl.id };
    if (cara === 'transfer') c.metode = 'transfer';
    tandaiShift(c); D.catatan.push(c); bl.bayar = cara; bl.catatan = c.id; return c;
  }
  function formBelanja(draf) {
    var baris = draf ? draf.baris : [], bayar = draf ? draf.bayar : 'tunai';
    dialog('Belanja stok',
      '<label class="label" for="blPemasok">Pemasok / sales</label><input id="blPemasok" list="dlPemasok" maxlength="40" required autocomplete="off" placeholder="mis. Grosir Makmur" value="' + esc(draf ? draf.pemasok : '') + '">' +
      '<datalist id="dlPemasok">' + D.pemasok.map(function (p) { return '<option value="' + esc(p.nama) + '">'; }).join('') + '</datalist>' +
      '<label class="label" for="blCari">Tambah barang (ketik nama lalu Enter, atau scan)</label><div class="baris-barang"><input id="blCari" list="dlBarangBl" autocomplete="off" maxlength="60">' +
      '<button type="button" class="tombol garis ikon-saja" id="blScan" aria-label="Scan barcode dengan kamera"><svg aria-hidden="true"><use href="#i-barcode"/></svg></button></div>' +
      '<datalist id="dlBarangBl">' + D.barang.map(function (b) { return '<option value="' + esc(b.nama) + '">'; }).join('') + '</datalist>' +
      '<ul class="belanja-baris" id="blBaris"></ul><p class="bl-total">Total belanja <b id="blTotal">Rp0</b></p>' +
      '<fieldset class="pilih-opsi sebaris"><legend class="label">Dibayar</legend>' +
      [['tunai', 'Tunai dari laci'], ['transfer', 'Transfer'], ['tempo', 'Belum dibayar']].map(function (o) { return '<label class="opsi"><input type="radio" name="blBayar" value="' + o[0] + '"' + (bayar === o[0] ? ' checked' : '') + '><span>' + o[1] + '</span></label>'; }).join('') + '</fieldset>',
      'Simpan belanja', function () {
        var nama = $('#blPemasok').value.trim().slice(0, 40), cara = ($('input[name="blBayar"]:checked') || {}).value || 'tunai';
        baris = baris.filter(function (x) { return x.qty > 0; });
        if (!baris.length) { toast('Tambahkan minimal satu barang'); setTimeout(function () { formBelanja({ pemasok: nama, baris: baris, bayar: cara }); }, 0); return; }
        var p = D.pemasok.find(function (x) { return x.nama.toLowerCase() === nama.toLowerCase(); });
        if (!p) { p = { id: uid(), nama: nama }; D.pemasok.push(p); }
        var bl = { id: uid(), t: new Date().toISOString(), pemasok: p.id, pemasokNama: p.nama, bayar: 'tempo',
          items: baris.map(function (x) { var b = cariBarang(x.id); return { id: x.id, nama: b ? b.nama : '', qty: x.qty, hargaBeli: x.harga, hargaBeliLama: b ? b.hargaBeli : 0 }; }) };
        bl.total = bl.items.reduce(function (s, it) { return s + it.qty * it.hargaBeli; }, 0);
        efekBelanja(bl, 1); D.belanja.push(bl);
        if (cara !== 'tempo' && bl.total > 0) catatBayarBelanja(bl, cara);
        simpan(); renderBarang();
        toast('Belanja ke ' + p.nama + ' ' + rp(bl.total) + ' dicatat. Stok ' + bl.items.length + ' barang bertambah', { label: 'Urungkan', fn: function () { hapusBelanja(bl); } });
      });
    var ul = $('#blBaris');
    function render(fokusId) {
      if (!baris.length) ul.innerHTML = '<li class="kosong">Belum ada barang. Ketik nama atau scan barcode di atas.</li>';
      else ul.innerHTML = baris.map(function (x, i) {
        var b = cariBarang(x.id); if (!b) return '';
        return '<li data-i="' + i + '"><div class="bl-nama"><b>' + esc(b.nama) + '</b><small>Stok sekarang ' + (typeof b.stok === 'number' ? angkaStok(b.stok) : '0') + ' ' + esc(b.satuan || 'pcs') + '</small></div>' +
          '<div class="bl-isi"><label class="label-kecil" for="blQ' + i + '">Jumlah</label><input id="blQ' + i + '" class="bl-qty" inputmode="decimal" value="' + angkaStok(x.qty) + '"></div>' +
          '<div class="bl-isi"><label class="label-kecil" for="blH' + i + '">Harga beli / ' + esc(b.satuan || 'pcs') + '</label><input id="blH' + i + '" class="bl-harga" inputmode="numeric" value="' + (x.harga ? x.harga.toLocaleString('id-ID') : '') + '"></div>' +
          '<button type="button" class="ikon-btn" data-hapus-bl aria-label="Hapus ' + esc(b.nama) + ' dari belanja"><svg aria-hidden="true"><use href="#i-hapus"/></svg></button></li>';
      }).join('');
      total();
      if (fokusId != null) { var q = $('#blQ' + fokusId); if (q) { q.focus(); q.select(); } }
    }
    function total() { $('#blTotal').textContent = rp(baris.reduce(function (s, x) { return s + x.qty * x.harga; }, 0)); }
    function tambah(b) {
      var i = baris.findIndex(function (x) { return x.id === b.id; });
      if (i >= 0) baris[i].qty++; else { baris.push({ id: b.id, qty: 1, harga: b.hargaBeli || 0 }); i = baris.length - 1; }
      render(i);
    }
    function tambahDari(v) {
      var b = cariNamaBarang(v) || cariKode(v);
      if (b) { tambah(b); $('#blCari').value = ''; }
      else toast((v ? '“' + v + '” belum terdaftar. ' : '') + 'Daftarkan dulu lewat Tambah barang.');
    }
    $('#blCari').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); tambahDari($('#blCari').value.trim()); } });
    $('#blCari').addEventListener('change', function () { var b = cariNamaBarang($('#blCari').value); if (b) { tambah(b); $('#blCari').value = ''; } }); // pilih dari daftar saran
    $('#blScan').onclick = function () { bukaScan(function (k) { tambahDari(k); }); };
    ul.addEventListener('input', function (e) {
      var li = e.target.closest('li'); if (!li) return; var x = baris[+li.dataset.i];
      if (e.target.classList.contains('bl-qty')) x.qty = angkaDesimal(e.target.value) || 0;
      if (e.target.classList.contains('bl-harga')) { x.harga = angkaDari(e.target.value); e.target.value = x.harga ? x.harga.toLocaleString('id-ID') : ''; }
      total();
    });
    ul.addEventListener('click', function (e) {
      var t = e.target.closest('[data-hapus-bl]'); if (!t) return;
      baris.splice(+t.closest('li').dataset.i, 1); render(); $('#blCari').focus();
    });
    belanjaAktif = tambahDari;
    render();
    if (draf && draf.pemasok) $('#blCari').focus();
  }
  function hapusBelanja(bl) {
    efekBelanja(bl, -1);
    if (bl.catatan) D.catatan = D.catatan.filter(function (c) { return c.id !== bl.catatan; });
    D.belanja = D.belanja.filter(function (x) { return x !== bl; });
    simpan(); if (halAktif === 'barang') renderBarang(); else if (halAktif === 'hari') renderHari();
  }
  function renderBelanja() {
    var ul = $('#daftarBelanja'), list = D.belanja.slice().sort(function (a, b) { return b.t < a.t ? -1 : 1; });
    var tempo = list.filter(function (b) { return b.bayar === 'tempo'; });
    var jt = $('#jmlTempo'); jt.hidden = !tempo.length; jt.textContent = tempo.length + ' belum dibayar';
    if (!list.length) { ul.innerHTML = '<li class="kosong"><svg aria-hidden="true"><use href="#i-truk"/></svg><b>Belum ada belanja</b>Tekan “Belanja stok” saat barang datang dari sales atau grosir. Stok dan harga beli ikut diperbarui.</li>'; return; }
    ul.innerHTML = list.slice(0, 15).map(function (bl) {
      var d = new Date(bl.t), nama = bl.items.map(function (it) { return it.nama + ' ×' + angkaStok(it.qty); }).join(', ');
      return '<li data-id="' + esc(bl.id) + '"><div class="b-nama"><b>' + esc(bl.pemasokNama) + '</b><small>' + labelTanggal(kunciTgl(d)) + ' · ' + esc(nama) + '</small></div>' +
        '<b class="bl-jumlah">' + rp(bl.total) + '</b><span class="status-bayar ' + (bl.bayar === 'tempo' ? 'tempo' : 'lunas') + '">' + (bl.bayar === 'tempo' ? 'Belum dibayar' : 'Lunas · ' + LABEL_METODE[bl.bayar]) + '</span>' +
        '<div class="b-aksi">' + (bl.bayar === 'tempo' ? '<button class="tombol kecil utama" data-lunasi aria-label="Bayar belanja ke ' + esc(bl.pemasokNama) + '"><svg aria-hidden="true"><use href="#i-dompet"/></svg>Bayar</button>' : '') +
        '<button class="ikon-btn" data-hapus-belanja aria-label="Hapus belanja ke ' + esc(bl.pemasokNama) + '"><svg aria-hidden="true"><use href="#i-hapus"/></svg></button></div></li>';
    }).join('');
  }
  $('#belanjaStok').onclick = function () { if (!D.barang.length) { toast('Belum ada barang. Tambah barang dulu.'); return; } formBelanja(); };
  $('#daftarBelanja').addEventListener('click', function (e) {
    var t = e.target.closest('button'); if (!t) return;
    var bl = D.belanja.find(function (x) { return x.id === t.closest('li').dataset.id; }); if (!bl) return;
    if (t.hasAttribute('data-lunasi')) {
      dialog('Bayar belanja ke ' + bl.pemasokNama, '<p>Total ' + rp(bl.total) + '. Dicatat sebagai uang keluar hari ini.</p><fieldset class="pilih-opsi sebaris"><legend class="label">Dibayar dengan</legend>' +
        '<label class="opsi"><input type="radio" name="lnBayar" value="tunai" checked><span>Tunai dari laci</span></label><label class="opsi"><input type="radio" name="lnBayar" value="transfer"><span>Transfer</span></label></fieldset>',
        'Catat pembayaran', function () {
          var cara = ($('input[name="lnBayar"]:checked') || {}).value || 'tunai';
          catatBayarBelanja(bl, cara); simpan(); renderBarang(); toast('Belanja ke ' + bl.pemasokNama + ' lunas');
        });
    } else if (t.hasAttribute('data-hapus-belanja')) {
      dialog('Hapus belanja ke ' + bl.pemasokNama + '?', '<p>Stok yang ditambahkan belanja ini dikurangi lagi' + (bl.catatan ? ', dan catatan uang keluarnya ikut dihapus' : '') + '.</p>', 'Hapus', function () {
        hapusBelanja(bl); toast('Belanja dihapus');
      });
    }
  });

  // ---------- LABEL BARCODE ----------
  $('#cetakLabel').onclick = function () {
    if (!D.barang.length) { toast('Belum ada barang. Tambah barang dulu.'); return; }
    var list = D.barang.slice().sort(function (a, b) { return a.nama.localeCompare(b.nama, 'id'); });
    dialog('Cetak label barcode',
      '<p>Centang barang dan isi jumlah labelnya. Barang tanpa barcode otomatis dibuatkan kode toko.</p>' +
      '<ul class="pilih-label">' + list.map(function (b, i) {
        return '<li><label class="opsi"><input type="checkbox" name="lb" value="' + esc(b.id) + '"><span>' + esc(b.nama) + '<small>' + (b.kode ? esc(b.kode) : 'Belum ada barcode') + '</small></span></label>' +
          '<label class="sr" for="lbN' + i + '">Jumlah label ' + esc(b.nama) + '</label><input id="lbN' + i + '" class="lb-n" data-id="' + esc(b.id) + '" type="number" min="1" max="99" value="1"></li>';
      }).join('') + '</ul>' +
      '<fieldset class="pilih-opsi sebaris"><legend class="label">Kertas</legend><label class="opsi"><input type="radio" name="lbKertas" value="a4" checked><span>Stiker A4 (3 kolom)</span></label><label class="opsi"><input type="radio" name="lbKertas" value="58"><span>Printer thermal 58 mm</span></label></fieldset>' +
      '<label class="opsi"><input type="checkbox" id="lbHarga" checked><span>Tampilkan harga jual</span></label>',
      'Cetak label', function () {
        var pilih = $$('input[name="lb"]:checked').map(function (x) { return x.value; });
        if (!pilih.length) { toast('Centang minimal satu barang'); return; }
        var kertas = ($('input[name="lbKertas"]:checked') || {}).value || 'a4', harga = $('#lbHarga').checked, baru = 0, isi = '';
        pilih.forEach(function (id) {
          var b = cariBarang(id); if (!b) return;
          if (!b.kode) { b.kode = Kode.kodeToko(function (x) { return !!cariKode(x); }); baru++; }
          var n = Math.min(99, Math.max(1, parseInt($('.lb-n[data-id="' + CSS.escape(id) + '"]').value, 10) || 1));
          var satu = '<div class="lbl"><b>' + esc(b.nama) + '</b>' + (harga ? '<span>' + rp(b.hargaJual) + '</span>' : '') + Kode.svg(b.kode) + '</div>';
          for (var i = 0; i < n; i++) isi += satu;
        });
        if (baru) { simpan(); renderBarang(); toast(baru + ' kode toko baru dibuat'); }
        cetak('<div class="lembar-label lembar-' + kertas + '">' + isi + '</div>', kertas === 'a4' ? 'a4' : '58');
      });
    // centang otomatis saat jumlah diubah
    $('#dlgIsi').oninput = function (e) { if (e.target.classList.contains('lb-n')) { var c = e.target.closest('li').querySelector('input[name="lb"]'); if (c) c.checked = true; } };
  };

  // ---------- SINKRON CLOUD ----------
  var TEKS_LOKAL = 'Data tersimpan di perangkat ini.<br>Rajin backup, ya.';
  function renderHalaman() { // gambar ulang halaman aktif tanpa pindah halaman / gulir ke atas
    if (halAktif === 'hari') renderHari(); else if (halAktif === 'barang') renderBarang(); else if (halAktif === 'utang') renderUtang(); else if (halAktif === 'laporan') renderLaporan(); else renderAtur();
  }
  function renderStatusAwan(st) {
    var masuk = Sinkron.masuk, jam = st.terakhir ? jamDari(st.terakhir) : '', tunggu = st.menunggu ? st.menunggu + ' perubahan menunggu dikirim' : '';
    var teks = !masuk ? (st.pesan ? st.pesan : 'Belum masuk. Data hanya ada di perangkat ini.')
      : st.tahap === 'jalan' ? 'Menyinkronkan…'
      : st.tahap === 'offline' ? 'Offline. ' + (tunggu || 'Semua perubahan sudah terkirim.')
      : st.tahap === 'galat' ? 'Sinkron gagal: ' + st.pesan
      : 'Tersinkron' + (jam ? ' pukul ' + jam : '') + (tunggu ? ' · ' + tunggu : '');
    var el = $('#statusAwan'); el.textContent = (masuk && st.email ? st.email + ' · ' : '') + teks;
    el.className = 'status-awan ' + (st.tahap === 'galat' || (!masuk && st.pesan) ? 'galat' : st.tahap === 'offline' ? 'offline' : masuk ? 'aktif' : '');
    $('#formAwan').hidden = masuk; $('#awanMasuk').hidden = !masuk;
    $('#statusSamping').innerHTML = !masuk ? TEKS_LOKAL : esc(st.tahap === 'galat' ? 'Sinkron gagal. Buka halaman Data.' : st.tahap === 'offline' ? 'Offline' + (st.menunggu ? ' · ' + st.menunggu + ' menunggu' : '') : st.tahap === 'jalan' ? 'Menyinkronkan…' : 'Tersinkron ke cloud' + (jam ? ' · ' + jam : ''));
  }
  function bolehTerapkan() {
    var a = document.activeElement, tag = a && a.tagName;
    return !$('#dlg').open && !$('#dlgScan').open && !(tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') && !panel.classList.contains('buka');
  }
  function diterapkan() {
    return Gudang.rakitUlang().then(function (x) {
      siapkan(x); renderChip(); renderKeranjang(); renderHalaman();
    });
  }
  function mulaiSinkronSetelahMasuk() {
    if (!D.contoh) { Sinkron.mulai(); toast('Masuk berhasil. Menyinkronkan data…'); return; }
    dialog('Perangkat ini berisi data contoh', '<p>Catatan bawaan template masih ada di perangkat ini. Kosongkan dulu supaya data contoh tidak ikut terkirim ke akun toko? Daftar barang tetap disimpan.</p>',
      'Kosongkan lalu sinkron', function () { var fav = D.fav, barang = D.barang; D = dataKosong(); D.fav = fav; D.barang = barang; simpan(); keranjang = []; renderKeranjang(); renderChip(); renderHalaman(); }, 'Kirim apa adanya');
    $('#dlg').addEventListener('close', function () { Gudang.tunggu().then(function () { Sinkron.mulai(); }); toast('Menyinkronkan data…'); }, { once: true });
  }
  $('#formAwan').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, aksi = (e.submitter && e.submitter.value) || 'masuk', email = $('#awanEmail').value.trim(), sandi = $('#awanSandi').value;
    if (!$('#awanEmail').checkValidity()) { toast('Tulis email akun toko dengan benar'); $('#awanEmail').focus(); return; }
    if (sandi.length < 6) { toast('Kata sandi minimal 6 karakter'); $('#awanSandi').focus(); return; }
    var tombol = $$('button', f); tombol.forEach(function (b) { b.disabled = true; });
    renderStatusAwan({ tahap: 'mati', pesan: aksi === 'daftar' ? 'Membuat akun…' : 'Masuk…' }); $('#statusAwan').className = 'status-awan';
    (aksi === 'daftar' ? Sinkron.daftarAkun(email, sandi) : Sinkron.masukAkun(email, sandi).then(function () { return { masuk: true }; }))
      .then(function (h) {
        $('#awanSandi').value = '';
        if (h.konfirmasi) { renderStatusAwan({ tahap: 'mati', pesan: '' }); $('#statusAwan').textContent = 'Akun dibuat. Buka email ' + email + ', klik tautan konfirmasi dari Supabase, lalu tekan Masuk.'; $('#statusAwan').className = 'status-awan aktif'; return; }
        renderStatusAwan(Sinkron.status); mulaiSinkronSetelahMasuk();
      })
      .catch(function (err) { renderStatusAwan({ tahap: 'mati', pesan: err.message }); })
      .then(function () { tombol.forEach(function (b) { b.disabled = false; }); });
  });
  $('#awanSekarang').onclick = function () { Sinkron.sekarang(); };
  $('#awanKeluar').onclick = function () {
    dialog('Keluar dari akun toko?', '<p>Data di perangkat ini tetap ada, tapi tidak tersinkron lagi sampai masuk kembali. Perubahan yang belum terkirim akan dikirim saat masuk lagi.</p>', 'Keluar', function () { Sinkron.keluar().then(function () { toast('Keluar dari akun toko'); }); });
  };
  $('#awanSimpanServer').onclick = function () { Sinkron.aturServer($('#awanUrl').value, $('#awanKunci').value).then(function () { toast('Server disimpan'); }).catch(function (e) { toast(e.message); }); };
  $('#awanBawaan').onclick = function () { Sinkron.pakaiBawaan().then(function () { var k = Sinkron.konfig; $('#awanUrl').value = k.url; $('#awanKunci').value = k.kunci; toast('Kembali ke server bawaan'); }); };

  // ---------- KASBON ----------
  function renderUtang() {
    var aktif = D.utang.map(function (u) { return { u: u, sisa: sisaUtang(u) }; }).sort(function (a, b) { return b.sisa - a.sisa; });
    var tot = aktif.reduce(function (s, x) { return s + Math.max(0, x.sisa); }, 0);
    hitungKe($('#totUtang'), tot); $('#jmlUtang').textContent = aktif.filter(function (x) { return x.sisa > 0; }).length + ' orang';
    var ul = $('#daftarUtang');
    if (!aktif.length) { ul.innerHTML = '<li class="panel kosong"><svg><use href="#i-utang"/></svg><b>Belum ada kasbon</b>Catat pelanggan yang ambil barang dulu, bayar belakangan.</li>'; return; }
    ul.innerHTML = aktif.map(function (x, i) {
      var u = x.u, ini = u.nama.split(/\s+/).map(function (s) { return s[0]; }).join('').slice(0, 2).toUpperCase();
      var rw = u.riwayat.slice().sort(function (a, b) { return b.t < a.t ? -1 : 1; }).slice(0, 3).map(function (r) {
        var d = new Date(r.t); return '<li><span>' + d.getDate() + ' ' + BULAN[d.getMonth()] + ' · ' + (r.jenis === 'utang' ? 'Ambil' : 'Bayar') + (r.ket ? ' · ' + esc(r.ket) : '') + '</span><span>' + (r.jenis === 'utang' ? '+' : '−') + rp(r.jumlah) + '</span></li>';
      }).join('');
      return '<li class="panel" data-bagian="panel" style="--i:' + i + '"><div class="utang-atas"><span class="avatar" aria-hidden="true">' + esc(ini) + '</span><div><b>' + esc(u.nama) + '</b><small>' + u.riwayat.length + ' catatan</small></div>' +
        '<span class="utang-sisa' + (x.sisa <= 0 ? ' lunas' : '') + '">' + (x.sisa <= 0 ? 'Lunas' : rp(x.sisa)) + '</span></div><ul class="riwayat">' + rw + '</ul>' +
        '<div class="baris-tombol"><button class="tombol kecil garis" data-ambil="' + u.id + '"><svg><use href="#i-plus"/></svg>Tambah utang</button>' +
        (x.sisa > 0 ? '<button class="tombol kecil utama" data-bayar="' + u.id + '"><svg><use href="#i-dompet"/></svg>Bayar</button>' : '<button class="tombol kecil garis" data-hapus-utang="' + u.id + '" aria-label="Hapus ' + esc(u.nama) + '"><svg><use href="#i-hapus"/></svg>Hapus</button>') + '</div></li>';
    }).join('');
  }
  function formUtang(judul, denganNama, okLabel, fn, ketAwal) {
    dialog(judul, (denganNama ? '<label class="label" for="uNama">Nama pelanggan</label><input id="uNama" required maxlength="40" autocomplete="off">' : '') +
      '<label class="label" for="uJml">Jumlah (Rp)</label><input id="uJml" inputmode="numeric" required>' +
      '<label class="label" for="uKet">Keterangan</label><input id="uKet" maxlength="60" value="' + esc(ketAwal || '') + '" placeholder="mis. Beras 5kg">', okLabel, function () {
      var n = angkaDari($('#uJml').value); if (!n) { toast('Jumlah belum diisi'); return; }
      fn(n, $('#uKet').value.trim(), denganNama ? $('#uNama').value.trim() : '');
    });
    pasangFormatRp($('#uJml'));
  }
  $('#tambahUtang').onclick = function () {
    formUtang('Kasbon baru', true, 'Simpan kasbon', function (n, ket, nama) {
      if (!nama) { toast('Nama belum diisi'); return; }
      var ada = D.utang.find(function (u) { return u.nama.toLowerCase() === nama.toLowerCase(); });
      var r = { t: new Date().toISOString(), jenis: 'utang', jumlah: n, ket: ket };
      if (ada) ada.riwayat.push(r); else D.utang.push({ id: uid(), nama: nama, hp: '', riwayat: [r] });
      simpan(); renderUtang(); toast('Kasbon ' + nama + ' dicatat');
    });
  };
  $('#daftarUtang').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var id = b.dataset.ambil || b.dataset.bayar || b.dataset.hapusUtang, u = D.utang.find(function (x) { return x.id === id; }); if (!u) return;
    if (b.dataset.ambil) formUtang('Tambah utang · ' + u.nama, false, 'Tambah', function (n, ket) { u.riwayat.push({ id: uid(), t: new Date().toISOString(), jenis: 'utang', jumlah: n, ket: ket }); simpan(); renderUtang(); toast('Utang ditambah'); });
    else if (b.dataset.bayar) {
      formUtang('Bayar · ' + u.nama + ' (sisa ' + rp(sisaUtang(u)) + ')', false, 'Terima bayaran', function (n, ket) {
        u.riwayat.push({ id: uid(), t: new Date().toISOString(), jenis: 'bayar', jumlah: n, ket: ket || 'Bayar' });
        D.catatan.push({ id: uid(), t: new Date().toISOString(), jenis: 'masuk', jumlah: n, barang: 'Bayar kasbon ' + u.nama });
        simpan(); renderUtang(); toast(sisaUtang(u) <= 0 ? u.nama + ' lunas!' : 'Pembayaran dicatat & masuk kas');
      }, 'Bayar');
      var j = $('#uJml'); j.value = sisaUtang(u).toLocaleString('id-ID'); j.focus(); j.select();
    } else {
      dialog('Hapus ' + u.nama + '?', '<p>Riwayat kasbon pelanggan ini akan dihapus. Catatan kas tidak berubah.</p>', 'Hapus', function () { D.utang = D.utang.filter(function (x) { return x !== u; }); simpan(); renderUtang(); toast('Pelanggan dihapus'); });
    }
  });

  // ---------- LAPORAN ----------
  var rentang = 'minggu', geser = 0;
  function periode() {
    var kini = new Date(); kini.setHours(0, 0, 0, 0);
    if (rentang === 'minggu') {
      var senin = tambahHari(kini, -((kini.getDay() + 6) % 7) + geser * 7), hari = [];
      for (var i = 0; i < 7; i++) hari.push(tambahHari(senin, i));
      var a = hari[0], b = hari[6];
      return { hari: hari, label: a.getDate() + ' ' + BULAN[a.getMonth()] + ' – ' + b.getDate() + ' ' + BULAN[b.getMonth()] + ' ' + b.getFullYear() };
    }
    var awal = new Date(kini.getFullYear(), kini.getMonth() + geser, 1), hs = [];
    for (var d = new Date(awal); d.getMonth() === awal.getMonth(); d = tambahHari(d, 1)) hs.push(d);
    return { hari: hs, label: BULAN_P[awal.getMonth()] + ' ' + awal.getFullYear() };
  }
  function renderLaporan() {
    var p = periode(), hariIni = kunciTgl(new Date());
    $('#lapLabel').textContent = p.label; $('#lapMaju').disabled = geser >= 0;
    var set = {}; p.hari.forEach(function (h) { set[kunciTgl(h)] = 1; });
    var tM = 0, tK = 0, laris = {}, aktif = 0, laba = 0, adaLaba = false;
    var data = p.hari.map(function (h) { var k = kunciTgl(h), r = ringkasTgl(k); tM += r.masuk; tK += r.keluar; laba += r.laba; adaLaba = adaLaba || r.adaLaba; if (r.masuk || r.keluar) aktif++; return { h: h, k: k, r: r, nanti: k > hariIni }; });
    var tambahLaris = function (nm, n, uang) { var x = laris[nm] || (laris[nm] = { n: 0, rp: 0 }); x.n += n; x.rp += uang; };
    D.catatan.forEach(function (c) {
      if (c.jenis !== 'masuk' || !set[kunciTgl(new Date(c.t))]) return;
      if (c.items) c.items.forEach(function (it) { tambahLaris(it.nama, it.qty, it.harga * it.qty); }); // barang scan: hitung per barang & jumlahnya
      else if (c.barang && !/^Bayar kasbon/.test(c.barang)) tambahLaris(c.barang, 1, c.jumlah);
    });
    hitungKe($('#lapMasuk'), tM); hitungKe($('#lapKeluar'), tK); hitungKe($('#lapUntung'), tM - tK); hitungKe($('#lapRata'), aktif ? (tM - tK) / aktif : 0);
    renderDaftarShift(set);
    hitungKe($('#lapLaba'), laba); $('#lapLabaKet').textContent = adaLaba ? 'Harga jual dikurangi harga beli' : 'Isi harga beli di halaman Barang';
    grafik(data);
    var top = Object.keys(laris).map(function (k) { return { nm: k, n: laris[k].n, rp: laris[k].rp }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 6);
    var maks = top.length ? top[0].n : 1;
    $('#terlaris').innerHTML = top.length ? top.map(function (t, i) {
      return '<li style="--i:' + i + '"><span class="nm">' + esc(t.nm) + '</span><span class="jml">' + angkaStok(t.n) + '× · ' + rp(t.rp) + '</span><span class="bar"><i style="width:' + (t.n / maks * 100) + '%"></i></span></li>';
    }).join('') : '<li class="kosong" style="display:block">Belum ada penjualan dengan nama barang di periode ini.</li>';
  }
  function grafik(data) {
    var el = $('#grafik'), W = Math.max(280, el.clientWidth || 640), H = Math.max(220, el.clientHeight || 250), pad = { k: 52, a: 10, b: 26 }, n = data.length;
    var maxP = Math.max(0, Math.max.apply(null, data.map(function (d) { return d.r.untung; })));
    var maxN = Math.max(0, Math.max.apply(null, data.map(function (d) { return -d.r.untung; })));
    var skala = Math.max(maxP, maxN, 1); // skala SAMA untuk positif & negatif
    var tinggi = H - pad.a - pad.b, unit = tinggi / ((maxP + maxN) || 1), y0 = (maxP + maxN) ? pad.a + maxP * unit : pad.a + tinggi;
    var lebar = (W - pad.k) / n, bw = Math.max(4, Math.min(42, lebar * .62));
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '"  aria-hidden="true">';
    [skala, skala / 2].forEach(function (v) { if (v <= maxP) { var y = y0 - v * unit; s += '<line class="bantu" x1="' + pad.k + '" x2="' + W + '" y1="' + y + '" y2="' + y + '"/><text x="0" y="' + (y + 4) + '">' + singkat(v) + '</text>'; } });
    if (maxN) { var yn = y0 + maxN * unit; s += '<line class="bantu" x1="' + pad.k + '" x2="' + W + '" y1="' + yn + '" y2="' + yn + '"/><text x="0" y="' + (yn + 4) + '">' + singkat(-maxN) + '</text>'; }
    s += '<line class="nol" x1="' + pad.k + '" x2="' + W + '" y1="' + y0 + '" y2="' + y0 + '"/>';
    data.forEach(function (d, i) {
      var x = pad.k + i * lebar + (lebar - bw) / 2, v = d.r.untung, h = Math.abs(v) * unit;
      if (h && h < 2) h = 2;
      var y = v >= 0 ? y0 - h : y0;
      s += '<rect class="batang' + (v < 0 ? ' neg' : '') + '" style="--i:' + i + '" x="' + x + '" y="' + y + '" width="' + bw + '" height="' + h + '" rx="' + Math.min(6, bw / 3) + '" fill="' + (v < 0 ? 'var(--rugi)' : 'var(--naik)') + '"' + (d.nanti ? ' opacity=".25"' : '') + '><title>' + HARI[d.h.getDay()] + ' ' + d.h.getDate() + ' ' + BULAN[d.h.getMonth()] + ': ' + rp(v) + '</title></rect>';
      if (n <= 7 || i % (W < 500 ? 5 : 3) === 0) s += '<text x="' + (x + bw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + (n <= 7 ? (W < 500 ? HARI[d.h.getDay()] : HARI[d.h.getDay()] + ' ' + d.h.getDate()) : d.h.getDate()) + '</text>';
    });
    el.innerHTML = s + '</svg>';
    el.setAttribute('aria-label', 'Grafik untung per hari: ' + data.filter(function (d) { return !d.nanti; }).map(function (d) { return HARI[d.h.getDay()] + ' ' + d.h.getDate() + ' ' + rp(d.r.untung); }).join(', '));
  }
  function singkat(v) { var a = Math.abs(v), t = a >= 1e6 ? (a / 1e6).toFixed(1).replace('.0', '') + 'jt' : a >= 1e3 ? Math.round(a / 1e3) + 'rb' : String(Math.round(a)); return (v < 0 ? '−' : '') + t; }
  $$('[data-rentang]').forEach(function (b) { b.onclick = function () { rentang = b.dataset.rentang; geser = 0; $$('[data-rentang]').forEach(function (x) { x.setAttribute('aria-selected', x === b); }); renderLaporan(); }; });
  var tmR; window.addEventListener('resize', function () { clearTimeout(tmR); tmR = setTimeout(function () { if (halAktif === 'laporan') renderLaporan(); }, 200); });
  $('#lapMundur').onclick = function () { geser--; renderLaporan(); };
  $('#lapMaju').onclick = function () { if (geser < 0) { geser++; renderLaporan(); } };

  // ---------- DATA: ekspor, backup ----------
  function baris() {
    return D.catatan.slice().sort(function (a, b) { return a.t < b.t ? -1 : 1; }).map(function (c) {
      var d = new Date(c.t), r = { laba: 0, adaLaba: false }; labaDari(c, r);
      return [kunciTgl(d), dua(d.getHours()) + ':' + dua(d.getMinutes()), c.jenis === 'masuk' ? 'Masuk' : 'Keluar', c.barang || '', c.jumlah, LABEL_METODE[c.metode || 'tunai'] + (c.pelangganNama ? ' ' + c.pelangganNama : ''), r.adaLaba ? r.laba : ''];
    });
  }
  function unduh(nama, isi, tipe) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([isi], { type: tipe })); a.download = nama;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  $('#eksCsv').onclick = function () {
    var q = function (v) { v = String(v); return /[",;\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var csv = [['Tanggal', 'Jam', 'Jenis', 'Barang', 'Jumlah', 'Metode', 'Laba barang']].concat(baris()).map(function (r) { return r.map(q).join(','); }).join('\n');
    unduh('kas-warung-' + kunciTgl(new Date()) + '.csv', '﻿' + csv, 'text/csv'); toast('CSV diunduh');
  };
  $('#salinSheets').onclick = function () {
    var tsv = [['Tanggal', 'Jam', 'Jenis', 'Barang', 'Jumlah', 'Metode', 'Laba barang']].concat(baris()).map(function (r) { return r.join('\t'); }).join('\n');
    var ok = function () { toast('Tersalin. Tempel (Ctrl+V) di Google Sheets'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(tsv).then(ok, cadang); else cadang();
    function cadang() { var t = document.createElement('textarea'); t.value = tsv; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); ok(); } catch (e) { toast('Gagal menyalin'); } t.remove(); }
  };
  $('#backup').onclick = function () { unduh('backup-kas-warung-' + kunciTgl(new Date()) + '.json', JSON.stringify(D, null, 1), 'application/json'); toast('Backup diunduh'); };
  $('#pulih').onchange = function (e) {
    var f = e.target.files[0]; if (!f) return; var r = new FileReader();
    r.onload = function () {
      try {
        var x = JSON.parse(r.result); if (!x || !Array.isArray(x.catatan)) throw 0;
        dialog('Pulihkan backup?', '<p>Data sekarang diganti dengan isi berkas (' + x.catatan.length + ' catatan, ' + (x.utang || []).length + ' kasbon, ' + (x.barang || []).length + ' barang).</p>', 'Pulihkan', function () { siapkan(x); muat2(); toast('Backup dipulihkan'); });
      } catch (er) { toast('Berkas bukan backup Kas Warung'); }
      e.target.value = '';
    };
    r.readAsText(f);
  };
  function muat2() { simpan(); keranjang = []; renderKeranjang(); renderChip(); buka(halAktif); }
  function renderAtur() {
    var sel = $('#pilihBarangFoto'); if (sel) sel.innerHTML = D.fav.masuk.concat(D.fav.keluar).map(function (f) { return '<option>' + esc(f) + '</option>'; }).join('');
 $('#inFavMasuk').value = D.fav.masuk.join(', '); $('#inFavKeluar').value = D.fav.keluar.join(', ');
    if (window.Sinkron && Sinkron.konfig) { var kf = Sinkron.konfig; if (document.activeElement !== $('#awanUrl')) $('#awanUrl').value = kf.url || ''; if (document.activeElement !== $('#awanKunci')) $('#awanKunci').value = kf.kunci || ''; }
    $('#inStrukAlamat').value = D.struk.alamat || ''; $('#inStrukPenutup').value = D.struk.penutup || ''; $('#inStrukKertas').value = D.struk.kertas || '58';
    renderOperator(); }
  $('#simpanFav').onclick = function () {
    var p = function (v) { return v.split(',').map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 14); };
    D.fav.masuk = p($('#inFavMasuk').value); D.fav.keluar = p($('#inFavKeluar').value); simpan(); renderChip(); toast('Tombol barang disimpan');
  };
  $('#hapusSemua').onclick = function () {
    dialog('Hapus semua data?', '<p>Semua catatan kas, kas awal, dan kasbon akan dihapus dari perangkat ini. Daftar barang tetap disimpan. Backup dulu kalau ragu. Ketik <b>HAPUS</b> untuk lanjut.</p><label class="label" for="konf">Konfirmasi</label><input id="konf" autocomplete="off">', 'Hapus semua', function () {
      if ($('#konf').value.trim().toUpperCase() !== 'HAPUS') { toast('Dibatalkan. Ketik HAPUS untuk konfirmasi.'); return; }
      var fav = D.fav, barang = D.barang; D = dataKosong(); D.fav = fav; D.barang = barang; simpan(); keranjang = []; renderKeranjang(); renderChip(); buka(halAktif); toast('Data dikosongkan. Daftar barang tetap ada.');
    });
  };

  // ---------- Tema (customizer tema, lihat tema.css & tema.js) ----------
  var FONT_OK = ['Plus Jakarta Sans', 'Inter', 'Poppins', 'DM Sans', 'Space Grotesk', 'Nunito'];
  function terapkanTema(t) {
    var r = document.documentElement, st = r.style;
    if (t.utama) st.setProperty('--tema-utama', t.utama);
    if (t.aksen) st.setProperty('--tema-aksen', t.aksen);
    if (t.radius != null) st.setProperty('--tema-radius', typeof t.radius === 'number' ? t.radius + 'px' : t.radius);
    if (t.font) {
      var f = String(t.font).split(',')[0].replace(/["']/g, '').trim();
      st.setProperty('--tema-font', '"' + f + '", system-ui, sans-serif');
      var l = $('#fontTema'); if (l && FONT_OK.indexOf(f) >= 0) l.href = 'https://fonts.googleapis.com/css2?family=' + f.replace(/ /g, '+') + ':wght@400;500;600;700;800&display=swap';
    }
    if (t.mode) r.setAttribute('data-mode', t.mode === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'gelap' : 'terang') : t.mode);
    if (t.bagian) terapkanBagian(t.bagian);
    if (t.nama) { NAMA_TEMA = t.nama; $$('[data-tema-nama]').forEach(function (e) { e.textContent = t.nama; }); if (halAktif === 'hari') $('#sapa').textContent = sapaan() + ', ' + NAMA_TEMA; }
    setTimeout(hitungTeksBagian, 0);
  }
  window.addEventListener('message', function (e) { if (e.data && e.data.tipe === 'tema') terapkanTema(e.data); });

  // ---------- Bagian (warna per bagian, sorot, tap-untuk-pilih) ----------
  var NAMA_BAGIAN = { nav: 'Navigasi', latar: 'Latar', panel: 'Panel', utama: 'Warna utama', aksen: 'Aksen', teks: 'Teks' };
  var VAR_BAGIAN = { latar: '--latar', panel: '--kartu', nav: '--nav', teks: '--teks' };
  var PETA_TAMBAHAN = { aksen: '.cepat button, .pil-status, .avatar, .terlaris .bar i, .ikon-judul', teks: 'h1, h2, .angka-besar', utama: '.nav.aktif' };
  function tandaiBagian() {
    Object.keys(PETA_TAMBAHAN).forEach(function (b) { $$(PETA_TAMBAHAN[b]).forEach(function (el) { if (!el.hasAttribute('data-bagian')) el.setAttribute('data-bagian', b); }); });
  }
  function warnaNyata(v) {
    var p = document.createElement('i'); p.style.cssText = 'position:absolute;width:0;height:0;background:var(' + v + ')';
    document.body.appendChild(p); var c = getComputedStyle(p).backgroundColor; p.remove();
    var m = (c.match(/[\d.]+/g) || [255, 255, 255]).map(Number);
    if (/^color\(srgb/.test(c)) m = m.map(function (x) { return x * 255; });
    return m.slice(0, 3);
  }
  function teksUntuk(v) {
    var l = warnaNyata(v).map(function (c) { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
    return (0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]) > 0.4 ? '#14171a' : '#ffffff';
  }
  function hitungTeksBagian() {
    var st = document.documentElement.style;
    st.setProperty('--tema-nav-teks', teksUntuk('--nav'));
    st.setProperty('--tema-utama-teks', teksUntuk('--utama'));
  }
  function terapkanBagian(bg) {
    var st = document.documentElement.style;
    Object.keys(VAR_BAGIAN).forEach(function (k) {
      if (bg[k] === undefined) return;
      if (bg[k]) { st.setProperty('--tema-' + k, bg[k]); st.setProperty(VAR_BAGIAN[k], bg[k]); }
      else { st.removeProperty('--tema-' + k); st.removeProperty(VAR_BAGIAN[k]); }
    });
  }
  var sorotAktif = null;
  function sorot(b) {
    sorotAktif = b;
    $$('[data-sorot]').forEach(function (e) { e.removeAttribute('data-sorot'); });
    $$('.label-sorot').forEach(function (e) { e.remove(); });
    if (!b) return;
    $$('[data-bagian="' + b + '"]').forEach(function (e) {
      e.setAttribute('data-sorot', '');
      var r = e.getBoundingClientRect(); if (!r.width || !r.height) return;
      var lb = document.createElement('span'); lb.className = 'label-sorot'; lb.textContent = NAMA_BAGIAN[b] || b;
      lb.style.left = Math.max(2, r.left + 4) + 'px'; lb.style.top = Math.max(2, r.top + 4) + 'px';
      document.body.appendChild(lb);
    });
  }
  var modePilih = false, hoverEl = null;
  function bagianDari(t) { return t && t.closest ? t.closest('[data-bagian]') : null; }
  function setPilih(on) {
    modePilih = !!on; document.documentElement.classList.toggle('mode-pilih', modePilih);
    if (!modePilih && hoverEl) { hoverEl.removeAttribute('data-pilih-hover'); hoverEl = null; }
  }
  ['click', 'pointerdown', 'mousedown', 'touchstart', 'submit', 'keydown'].forEach(function (tipe) {
    document.addEventListener(tipe, function (e) {
      if (!modePilih) return;
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      if (tipe === 'click') { var el = bagianDari(e.target); if (el) parent.postMessage({ tipe: 'bagian-dipilih', bagian: el.getAttribute('data-bagian') }, '*'); }
    }, { capture: true, passive: false });
  });
  document.addEventListener('mouseover', function (e) {
    if (!modePilih) return; var el = bagianDari(e.target);
    if (hoverEl && hoverEl !== el) hoverEl.removeAttribute('data-pilih-hover');
    hoverEl = el; if (el) el.setAttribute('data-pilih-hover', '');
  }, true);
  window.addEventListener('message', function (e) {
    var d = e.data; if (!d) return;
    if (d.tipe === 'sorot') sorot(d.bagian || null);
    else if (d.tipe === 'mode-pilih') setPilih(d.aktif);
  });
  new MutationObserver(function (ms) {
    var mode = ms.some(function (m) { return m.type === 'attributes'; });
    var dom = ms.some(function (m) { return m.type === 'childList' && Array.prototype.some.call(m.addedNodes, function (n) { return n.nodeType === 1 && n.className !== 'label-sorot'; }); });
    if (dom) { tandaiBagian(); if (sorotAktif) sorot(sorotAktif); } if (mode) hitungTeksBagian();
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-mode'] });

  // ---------- Mulai ----------
  muat().then(mulai).catch(function (e) {
    console.error(e); document.documentElement.classList.remove('memuat');
    $('#utama').insertAdjacentHTML('afterbegin', '<p class="galat-muat" role="alert"><b>Data warung tidak bisa dibuka.</b> Muat ulang halaman. Kalau tetap gagal, pulihkan dari berkas backup di halaman Data.</p>');
  });
  function mulai() {
  pasangLogo();
  $('#inLogo').addEventListener('change', function (e) { var f = e.target.files[0]; if (!f) return; kecilkan(f, 400, function (u) { D.logo = u; simpan(); location.reload(); }); e.target.value = ''; });
  $('#inFoto').addEventListener('change', function (e) { var f = e.target.files[0], nm = $('#pilihBarangFoto').value; if (!f || !nm) return; kecilkan(f, 400, function (u) { D.foto[nm] = u; simpan(); renderChip(); toast('Foto ' + nm + ' disimpan'); }); e.target.value = ''; });
  $$('[data-tema-nama]').forEach(function (e) { e.textContent = NAMA_TEMA; });
  setJenis('masuk'); setMetode('tunai'); renderNominal();
  var awalHal = (location.hash || '').slice(1);
  buka(['hari', 'barang', 'utang', 'laporan', 'atur'].indexOf(awalHal) >= 0 ? awalHal : 'hari');
  tandaiBagian(); hitungTeksBagian();
  document.documentElement.classList.remove('memuat');
  Sinkron.siapkan({ status: renderStatusAwan, bolehTerapkan: bolehTerapkan, diterapkan: diterapkan }).then(function () { if (halAktif === 'atur') renderAtur(); });
  }
})();
