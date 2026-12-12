-- Cebimde eşitlemesi için Supabase kurulumu.
-- Supabase panelinde SQL Editor > New query içine yapıştırıp bir kez çalıştırın.
-- Sunucuda yalnızca şifreli veri durur; her kullanıcı yalnızca kendi satırlarını görebilir.

create table if not exists public.kasalar (
  kullanici uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  tuz text not null,
  sinama text not null,
  olusturma timestamptz not null default now()
);

create table if not exists public.kayitlar (
  kullanici uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,40}$'),
  g bigint not null,
  silindi boolean not null default false,
  veri text not null default '',
  degisti timestamptz not null default now(),
  primary key (kullanici, id)
);

alter table public.kasalar enable row level security;
alter table public.kayitlar enable row level security;

drop policy if exists "kendi kasasi" on public.kasalar;
create policy "kendi kasasi" on public.kasalar
  for all to authenticated
  using (kullanici = (select auth.uid()))
  with check (kullanici = (select auth.uid()));

drop policy if exists "kendi kayitlari" on public.kayitlar;
create policy "kendi kayitlari" on public.kayitlar
  for all to authenticated
  using (kullanici = (select auth.uid()))
  with check (kullanici = (select auth.uid()));

-- İki cihaz aynı anda gönderirse sonradan değişen kalsın: eski tarihli güncelleme yok sayılır.
create or replace function public.kayit_eskiyse_atla() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.g <= old.g then
    return null;
  end if;
  new.degisti := now();
  return new;
end $$;

drop trigger if exists kayit_eskiyse_atla on public.kayitlar;
create trigger kayit_eskiyse_atla before update on public.kayitlar
  for each row execute function public.kayit_eskiyse_atla();

-- Ekli fotoğraf ve PDF'ler için özel (herkese kapalı) depo.
insert into storage.buckets (id, name, public, file_size_limit)
values ('dosyalar', 'dosyalar', false, 52428800)
on conflict (id) do nothing;

drop policy if exists "kendi dosyalari okuma" on storage.objects;
create policy "kendi dosyalari okuma" on storage.objects
  for select to authenticated
  using (bucket_id = 'dosyalar' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "kendi dosyalari yukleme" on storage.objects;
create policy "kendi dosyalari yukleme" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'dosyalar' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "kendi dosyalari guncelleme" on storage.objects;
create policy "kendi dosyalari guncelleme" on storage.objects
  for update to authenticated
  using (bucket_id = 'dosyalar' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "kendi dosyalari silme" on storage.objects;
create policy "kendi dosyalari silme" on storage.objects
  for delete to authenticated
  using (bucket_id = 'dosyalar' and (storage.foldername(name))[1] = (select auth.uid())::text);
