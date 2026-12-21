-- Migration 002: Safe additive extensions for QR Payment Verification & Cloud Khata Ledger
-- Strictly backward-compatible: adds nullable/defaulted columns and new additive tables only.

alter table public.orders
  add column if not exists paid_amount numeric,
  add column if not exists remaining_khata_balance numeric default 0,
  add column if not exists payment_reference text,
  add column if not exists payment_verified boolean not null default false;

create table if not exists public.qr_payment_verifications (
  id text primary key,
  shop_id text not null references public.shops(id) on delete cascade,
  order_id text,
  order_number text,
  customer_id text,
  customer_name text,
  payment_reference text not null,
  utr_number text,
  payment_method text not null default 'upi',
  total_bill numeric not null default 0,
  paid_amount numeric not null default 0,
  cash_change numeric not null default 0,
  remaining_khata numeric not null default 0,
  verification_status text not null default 'pending' check (verification_status in ('pending', 'verified', 'partial_khata')),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_qr_verifications_shop_created on public.qr_payment_verifications (shop_id, created_at desc);
create index if not exists idx_qr_verifications_ref on public.qr_payment_verifications (payment_reference);

create table if not exists public.khata_cloud_entries (
  id text primary key,
  shop_id text not null references public.shops(id) on delete cascade,
  customer_id text not null,
  customer_name text not null,
  bill_number text,
  order_id text,
  qr_reference text,
  debit numeric not null default 0,
  credit numeric not null default 0,
  remaining_balance numeric not null default 0,
  payment_status text not null default 'due',
  payment_method text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_khata_cloud_shop_customer on public.khata_cloud_entries (shop_id, customer_id, created_at desc);
create index if not exists idx_khata_cloud_qr_ref on public.khata_cloud_entries (qr_reference);

drop trigger if exists trg_qr_verifications_updated_at on public.qr_payment_verifications;
create trigger trg_qr_verifications_updated_at before update on public.qr_payment_verifications
for each row execute function public.set_updated_at();

drop trigger if exists trg_khata_cloud_updated_at on public.khata_cloud_entries;
create trigger trg_khata_cloud_updated_at before update on public.khata_cloud_entries
for each row execute function public.set_updated_at();

alter table public.qr_payment_verifications enable row level security;
alter table public.khata_cloud_entries enable row level security;

grant select, insert, update on public.qr_payment_verifications, public.khata_cloud_entries to anon, authenticated;

create policy "Read qr verifications" on public.qr_payment_verifications for select to anon, authenticated using (shop_id is not null);
create policy "Insert qr verifications" on public.qr_payment_verifications for insert to anon, authenticated with check (shop_id is not null);
create policy "Update qr verifications" on public.qr_payment_verifications for update to anon, authenticated using (shop_id is not null) with check (shop_id is not null);

create policy "Read khata cloud entries" on public.khata_cloud_entries for select to anon, authenticated using (shop_id is not null);
create policy "Insert khata cloud entries" on public.khata_cloud_entries for insert to anon, authenticated with check (shop_id is not null);
create policy "Update khata cloud entries" on public.khata_cloud_entries for update to anon, authenticated using (shop_id is not null) with check (shop_id is not null);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'qr_payment_verifications'
  ) then
    alter publication supabase_realtime add table public.qr_payment_verifications;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'khata_cloud_entries'
  ) then
    alter publication supabase_realtime add table public.khata_cloud_entries;
  end if;
end $$;
