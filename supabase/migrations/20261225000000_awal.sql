-- Struktur awal Kurang Satu.
-- Tiap jenis data punya satu baris per pemain; isinya sama dengan bentuk data di aplikasi.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.pengelola (
  id uuid primary key references auth.users (id) on delete cascade
);
alter table public.pengelola enable row level security;
revoke all on public.pengelola from anon, authenticated;
grant select on public.pengelola to authenticated;
create policy "lihat status sendiri" on public.pengelola
  for select to authenticated using (id = (select auth.uid()));

create function private.pengelola_aktif() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.pengelola where id = auth.uid());
$$;

do $$
declare t text;
begin
  foreach t in array array['players','links','posts','lobbies','chat','squads'] loop
    execute format($f$
      create table public.%1$I (
        id uuid primary key references auth.users (id) on delete cascade,
        data jsonb not null default '{}'::jsonb
          check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 200000),
        updated_at timestamptz not null default now()
      );
      alter table public.%1$I enable row level security;
      revoke all on public.%1$I from anon, authenticated;
      grant select, insert, update, delete on public.%1$I to authenticated;
      create policy "pemain masuk boleh baca" on public.%1$I
        for select to authenticated using (true);
      create policy "tulis milik sendiri" on public.%1$I
        for insert to authenticated with check (id = (select auth.uid()) or (select private.pengelola_aktif()));
      create policy "ubah milik sendiri" on public.%1$I
        for update to authenticated
        using (id = (select auth.uid()) or (select private.pengelola_aktif()))
        with check (id = (select auth.uid()) or (select private.pengelola_aktif()));
      create policy "hapus milik sendiri" on public.%1$I
        for delete to authenticated using (id = (select auth.uid()) or (select private.pengelola_aktif()));
    $f$, t);
  end loop;
end $$;

-- ID dan link lobby disimpan terpisah, hanya untuk tuan rumah dan pemain yang duduk.
create table public.lobby_codes (
  owner uuid not null references auth.users (id) on delete cascade,
  lobby_id text not null,
  code text not null default '',
  link text not null default '',
  primary key (owner, lobby_id)
);
alter table public.lobby_codes enable row level security;
revoke all on public.lobby_codes from anon, authenticated;
grant select on public.lobby_codes to authenticated;

-- Daftar sembunyikan dan penanda notifikasi hanya untuk pemiliknya.
create table public.links_privat (
  id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb
);
alter table public.links_privat enable row level security;
revoke all on public.links_privat from anon, authenticated;
grant select on public.links_privat to authenticated;
create policy "lihat milik sendiri" on public.links_privat
  for select to authenticated using (id = (select auth.uid()));

create function private.duduk(p_owner uuid, p_lobby text, p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  with l as (
    select least(9, coalesce(
      nullif(case when jsonb_typeof(i -> 'need') = 'array' then jsonb_array_length(i -> 'need') end, 0),
      case when jsonb_typeof(i -> 'size') = 'number' then greatest(2, least(10, (i ->> 'size')::numeric))::int - 1 end,
      4)) as kursi
    from public.lobbies b, jsonb_array_elements(b.data -> 'items') i
    where b.id = p_owner and i ->> 'id' = p_lobby
    limit 1
  ), j as (
    select id, row_number() over (order by (data -> 'join' ->> p_lobby)::numeric, id) as n
    from public.links
    where id <> p_owner and jsonb_typeof(data -> 'join' -> p_lobby) = 'number'
  )
  select exists (select 1 from j, l where j.id = p_uid and j.n <= l.kursi);
$$;

create policy "tuan rumah dan yang duduk" on public.lobby_codes
  for select to authenticated
  using (owner = (select auth.uid()) or private.duduk(owner, lobby_id, (select auth.uid())));

create function private.rapikan_umum() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Waktu duduk memakai jam server, bukan jam perangkat pemain.
create function private.rapikan_links() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  lama jsonb := '{}'; baru jsonb := '{}'; k text;
  kini bigint := floor(extract(epoch from clock_timestamp()) * 1000);
  priv jsonb;
begin
  if tg_op = 'UPDATE' and jsonb_typeof(old.data -> 'join') = 'object' then lama := old.data -> 'join'; end if;
  if jsonb_typeof(new.data -> 'join') = 'object' then
    for k in select jsonb_object_keys(new.data -> 'join') loop
      baru := baru || jsonb_build_object(k, coalesce(lama -> k, to_jsonb(kini)));
    end loop;
  end if;
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into priv
    from jsonb_each(new.data) where key in ('hide', 'seen');
  if priv <> '{}'::jsonb then
    insert into public.links_privat as p (id, data) values (new.id, priv)
    on conflict (id) do update set data = p.data || excluded.data;
  end if;
  new.data := (new.data - 'hide' - 'seen') || jsonb_build_object('join', baru);
  new.updated_at := now();
  return new;
end $$;

create function private.rapikan_lobbies() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  i jsonb; hasil jsonb := '[]'; ids text[] := '{}'; lid text; c text; k text;
begin
  if jsonb_typeof(new.data -> 'items') = 'array' then
    for i in select value from jsonb_array_elements(new.data -> 'items') loop
      lid := i ->> 'id';
      if lid is null or length(lid) > 60 or lid = any (ids) then continue; end if;
      ids := ids || lid;
      -- Tanpa kunci code/link berarti "tidak diubah".
      if i ? 'code' or i ? 'link' then
        c := left(coalesce(i ->> 'code', ''), 60); k := left(coalesce(i ->> 'link', ''), 600);
        if c = '' and k = '' then
          delete from public.lobby_codes where owner = new.id and lobby_id = lid;
        else
          insert into public.lobby_codes (owner, lobby_id, code, link) values (new.id, lid, c, k)
          on conflict (owner, lobby_id) do update set code = excluded.code, link = excluded.link;
        end if;
      end if;
      hasil := hasil || jsonb_build_array((i - 'code' - 'link') || jsonb_build_object('ada',
        exists (select 1 from public.lobby_codes x where x.owner = new.id and x.lobby_id = lid)));
    end loop;
  end if;
  delete from public.lobby_codes where owner = new.id and not (lobby_id = any (ids));
  new.data := new.data || jsonb_build_object('items', hasil);
  new.updated_at := now();
  return new;
end $$;

create function private.bersihkan() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'lobbies' then delete from public.lobby_codes where owner = old.id;
  else delete from public.links_privat where id = old.id; end if;
  return old;
end $$;

create trigger rapikan before insert or update on public.players for each row execute function private.rapikan_umum();
create trigger rapikan before insert or update on public.posts for each row execute function private.rapikan_umum();
create trigger rapikan before insert or update on public.chat for each row execute function private.rapikan_umum();
create trigger rapikan before insert or update on public.squads for each row execute function private.rapikan_umum();
create trigger rapikan before insert or update on public.links for each row execute function private.rapikan_links();
create trigger rapikan before insert or update on public.lobbies for each row execute function private.rapikan_lobbies();
create trigger bersihkan after delete on public.links for each row execute function private.bersihkan();
create trigger bersihkan after delete on public.lobbies for each row execute function private.bersihkan();

revoke execute on all functions in schema private from public;
grant execute on function private.pengelola_aktif(), private.duduk(uuid, text, uuid) to authenticated;

alter publication supabase_realtime add table
  public.players, public.links, public.posts, public.lobbies, public.chat, public.squads;
