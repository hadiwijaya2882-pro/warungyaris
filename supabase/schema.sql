-- Kas Warung YARIS: skema sinkron cloud untuk Supabase.
-- Jalankan SEKALI di Supabase: menu SQL Editor > New query > tempel seluruh isi file ini > Run.
-- Aman dijalankan ulang (memakai IF NOT EXISTS / CREATE OR REPLACE).
--
-- Cara kerja:
--  * Satu akun toko (email + kata sandi) dipakai di semua perangkat warung. Semua baris milik akun itu.
--  * Setiap rekaman aplikasi (catatan, barang, kasbon, shift, ...) adalah satu baris: (toko_id, koleksi, id).
--  * Konflik antar perangkat: yang paling baru diubah (kolom "diubah") menang. Data penjualan & belanja selalu
--    rekaman baru, jadi tidak saling menimpa; stok dihitung dari pergerakan, bukan disimpan.
--  * Kolom "urut" naik terus setiap kali baris ditulis; perangkat menarik perubahan dengan "urut > terakhir".
--  * Row Level Security: akun hanya bisa membaca & menulis baris miliknya sendiri. Kunci publishable aman
--    ditaruh di aplikasi karena tanpa login tidak ada baris yang bisa diakses.

create sequence if not exists public.rekaman_urut;

create table if not exists public.rekaman (
  toko_id  uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  koleksi  text        not null check (length(koleksi) between 1 and 40),
  id       text        not null check (length(id) between 1 and 120),
  data     jsonb,
  diubah   timestamptz not null,
  dihapus  boolean     not null default false,
  oleh     text,
  urut     bigint      not null default nextval('public.rekaman_urut'),
  primary key (toko_id, koleksi, id)
);
create index if not exists rekaman_toko_urut on public.rekaman (toko_id, urut);

-- Setiap tulis (baru atau ubah) mendapat nomor urut baru, supaya perangkat lain ikut menariknya.
create or replace function public.rekaman_beri_urut() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.urut := nextval('public.rekaman_urut');
  return new;
end $$;
drop trigger if exists rekaman_urut_trg on public.rekaman;
create trigger rekaman_urut_trg before insert or update on public.rekaman
  for each row execute function public.rekaman_beri_urut();

alter table public.rekaman enable row level security;
drop policy if exists "toko membaca miliknya" on public.rekaman;
drop policy if exists "toko menambah miliknya" on public.rekaman;
drop policy if exists "toko mengubah miliknya" on public.rekaman;
create policy "toko membaca miliknya" on public.rekaman for select to authenticated
  using (toko_id = (select auth.uid()));
create policy "toko menambah miliknya" on public.rekaman for insert to authenticated
  with check (toko_id = (select auth.uid()));
create policy "toko mengubah miliknya" on public.rekaman for update to authenticated
  using (toko_id = (select auth.uid())) with check (toko_id = (select auth.uid()));
-- Tidak ada kebijakan DELETE: penghapusan dikirim sebagai tanda dihapus = true, supaya perangkat lain ikut tahu.

revoke all on public.rekaman from anon;
grant select, insert, update on public.rekaman to authenticated;
grant usage on sequence public.rekaman_urut to authenticated;

-- Kirim banyak rekaman sekaligus. Baris di server hanya diganti bila kiriman LEBIH BARU (diubah lebih besar).
-- security invoker: berjalan sebagai pengguna yang login, jadi tetap dibatasi RLS di atas.
create or replace function public.dorong(baris jsonb) returns integer
language sql security invoker set search_path = '' as $$
  with masuk as (
    insert into public.rekaman as r (toko_id, koleksi, id, data, diubah, dihapus, oleh)
    select auth.uid(), b->>'koleksi', b->>'id', b->'data', (b->>'diubah')::timestamptz,
           coalesce((b->>'dihapus')::boolean, false), b->>'oleh'
    from jsonb_array_elements(baris) as b
    on conflict (toko_id, koleksi, id) do update
      set data = excluded.data, diubah = excluded.diubah, dihapus = excluded.dihapus, oleh = excluded.oleh
      where r.diubah < excluded.diubah
    returning 1
  )
  select count(*)::integer from masuk;
$$;
revoke execute on function public.dorong(jsonb) from public, anon;
grant execute on function public.dorong(jsonb) to authenticated;
