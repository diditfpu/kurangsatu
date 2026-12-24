-- Akun hanya untuk 18 tahun ke atas. Tanggal lahir dipakai untuk menghitung, lalu tidak disimpan.
create table public.persetujuan (
  id uuid primary key references auth.users (id) on delete cascade,
  boleh boolean not null,
  aturan_versi text not null,
  dibuat timestamptz not null default now()
);
alter table public.persetujuan enable row level security;
revoke all on public.persetujuan from anon, authenticated;
grant select on public.persetujuan to authenticated;
create policy "lihat milik sendiri" on public.persetujuan
  for select to authenticated using (id = (select auth.uid()));

create function private.cukup_umur() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.persetujuan where id = auth.uid() and boleh);
$$;

create function private.catat_usia(p_lahir date, p_versi text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  hari date := (now() at time zone 'Asia/Jakarta')::date;
  hasil boolean;
begin
  if auth.uid() is null then raise exception 'belum masuk' using errcode = '42501'; end if;
  if p_lahir is null or p_lahir > hari or p_lahir < hari - interval '110 years' then
    raise exception 'tanggal lahir tidak masuk akal' using errcode = '22023';
  end if;
  -- Jawaban pertama yang berlaku, supaya tidak dicoba berulang.
  insert into public.persetujuan (id, boleh, aturan_versi)
    values (auth.uid(), p_lahir <= hari - interval '18 years', left(coalesce(p_versi, ''), 20))
    on conflict (id) do nothing;
  select boleh into hasil from public.persetujuan where id = auth.uid();
  return hasil;
end $$;

create function private.hapus_akun_sendiri() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'belum masuk' using errcode = '42501'; end if;
  delete from auth.users where id = auth.uid();
end $$;

-- Pintu yang dipanggil dari situs; hak khususnya tetap di skema private.
create function public.nyatakan_usia(lahir date, versi text) returns boolean
language sql security invoker set search_path = '' as $$ select private.catat_usia(lahir, versi); $$;
create function public.hapus_akun() returns void
language sql security invoker set search_path = '' as $$ select private.hapus_akun_sendiri(); $$;

revoke execute on function private.cukup_umur(), private.catat_usia(date, text), private.hapus_akun_sendiri(),
  public.nyatakan_usia(date, text), public.hapus_akun() from public, anon;
grant execute on function private.cukup_umur(), private.catat_usia(date, text), private.hapus_akun_sendiri(),
  public.nyatakan_usia(date, text), public.hapus_akun() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['players','links','posts','lobbies','chat','squads','lobby_codes','links_privat'] loop
    execute format('create policy "hanya 18 tahun ke atas" on public.%I as restrictive for all to authenticated
      using ((select private.cukup_umur())) with check ((select private.cukup_umur()))', t);
  end loop;
end $$;
