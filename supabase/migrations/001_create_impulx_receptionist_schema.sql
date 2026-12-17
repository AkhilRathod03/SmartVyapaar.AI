-- 1. Shops table
create table if not exists public.shops (
  id text primary key,
  name text not null,
  owner_name text not null,
  phone text not null,
  locality text not null,
  city text not null,
  address text not null,
  distance_km numeric default 0.6,
  rating numeric default 4.8,
  opening_hours text default '7:00 AM – 10:30 PM',
  is_open boolean not null default true,
  is_delivery_available boolean not null default true,
  is_pickup_available boolean not null default true,
  delivery_min_order numeric not null default 200,
  delivery_fee numeric not null default 15,
  created_at timestamptz not null default now()
);

-- 2. Inventory table
create table if not exists public.inventory_items (
  id text primary key,
  shop_id text not null references public.shops(id) on delete cascade,
  product_name text not null,
  category text not null,
  price numeric not null check (price >= 0),
  quantity integer not null default 0 check (quantity >= 0),
  unit text not null default 'piece',
  min_stock_level integer not null default 5,
  status text not null default 'in_stock' check (status in ('in_stock', 'low_stock', 'out_of_stock')),
  brand text,
  updated_at timestamptz not null default now()
);

create index if not exists idx_inventory_shop_id on public.inventory_items (shop_id);
create index if not exists idx_inventory_shop_status on public.inventory_items (shop_id, status);

-- 3. Persistent 24/7 Receptionist Config & Privacy Settings
create table if not exists public.receptionist_config (
  shop_id text primary key references public.shops(id) on delete cascade,
  is_live boolean not null default false,
  greeting_language text not null default 'en-IN',
  auto_create_orders boolean not null default true,
  max_concurrent_calls integer not null default 5,
  notify_sms_on_order boolean not null default true,
  notify_customer_confirmation boolean not null default true,
  store_call_transcripts boolean not null default true,
  mask_customer_phone boolean not null default false,
  require_voice_pin_for_reject boolean not null default false,
  allow_after_hours_orders boolean not null default true,
  blocked_numbers text[] not null default '{}',
  activated_at timestamptz,
  deactivated_at timestamptz,
  updated_at timestamptz not null default now()
);

-- 4. Live & Historical Receptionist Calls (Concurrent Call Handling)
create table if not exists public.receptionist_calls (
  id uuid primary key default gen_random_uuid(),
  shop_id text not null references public.shops(id) on delete cascade,
  call_sid text not null unique,
  caller_phone text not null default 'Unknown',
  caller_name text not null default 'Customer',
  channel text not null default 'twilio_phone' check (channel in ('twilio_phone', 'web_voice')),
  status text not null default 'in_progress' check (status in ('ringing', 'in_progress', 'completed', 'offline_rejected', 'failed')),
  language text not null default 'en-IN',
  transcript jsonb not null default '[]'::jsonb,
  parsed_items jsonb not null default '[]'::jsonb,
  created_order_id text,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists idx_receptionist_calls_shop_started on public.receptionist_calls (shop_id, started_at desc);
create index if not exists idx_receptionist_calls_status on public.receptionist_calls (shop_id, status);

-- 5. Orders table (Synced in Realtime with Shopkeeper Orders Dashboard)
create table if not exists public.orders (
  id text primary key,
  order_number text not null,
  shop_id text not null references public.shops(id) on delete cascade,
  shop_name text not null,
  customer_name text not null,
  customer_phone text not null,
  delivery_address text,
  order_type text not null default 'delivery' check (order_type in ('delivery', 'pickup')),
  items jsonb not null default '[]'::jsonb,
  subtotal numeric not null default 0,
  delivery_fee numeric not null default 0,
  total numeric not null default 0,
  status text not null default 'request_sent',
  order_source text not null default '24/7 AI Call Receptionist',
  estimated_time text,
  notes text,
  status_notes text,
  prep_duration_minutes integer,
  prep_deadline bigint,
  waiting_partner_start_time bigint,
  payment_method text default 'cash',
  payment_status text default 'pending',
  call_sid text,
  status_history jsonb not null default '[]'::jsonb,
  voice_log jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_shop_created on public.orders (shop_id, created_at desc);
create index if not exists idx_orders_shop_status on public.orders (shop_id, status);

-- 6. Customer Notifications table
create table if not exists public.customer_notifications (
  id text primary key,
  order_id text not null,
  order_number text not null,
  shop_id text not null references public.shops(id) on delete cascade,
  shop_name text not null,
  customer_name text not null,
  customer_phone text not null,
  type text not null default 'general',
  title text not null,
  message_en text not null,
  message_te text not null,
  message_hi text not null,
  sms_sent boolean not null default false,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_customer_notifications_shop_created on public.customer_notifications (shop_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_inventory_updated_at on public.inventory_items;
create trigger trg_inventory_updated_at before update on public.inventory_items
for each row execute function public.set_updated_at();

drop trigger if exists trg_receptionist_config_updated_at on public.receptionist_config;
create trigger trg_receptionist_config_updated_at before update on public.receptionist_config
for each row execute function public.set_updated_at();

drop trigger if exists trg_receptionist_calls_updated_at on public.receptionist_calls;
create trigger trg_receptionist_calls_updated_at before update on public.receptionist_calls
for each row execute function public.set_updated_at();

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at before update on public.orders
for each row execute function public.set_updated_at();

alter table public.shops enable row level security;
alter table public.inventory_items enable row level security;
alter table public.receptionist_config enable row level security;
alter table public.receptionist_calls enable row level security;
alter table public.orders enable row level security;
alter table public.customer_notifications enable row level security;

grant select, insert, update on public.shops, public.inventory_items, public.receptionist_config, public.receptionist_calls, public.orders, public.customer_notifications to anon, authenticated;

create policy "Public read shops" on public.shops for select to anon, authenticated using (true);
create policy "Public read inventory" on public.inventory_items for select to anon, authenticated using (shop_id is not null);
create policy "Shop inventory update" on public.inventory_items for update to anon, authenticated using (shop_id is not null) with check (shop_id is not null);
create policy "Shop inventory insert" on public.inventory_items for insert to anon, authenticated with check (shop_id is not null);

create policy "Read receptionist config" on public.receptionist_config for select to anon, authenticated using (shop_id is not null);
create policy "Upsert receptionist config" on public.receptionist_config for insert to anon, authenticated with check (shop_id is not null);
create policy "Update receptionist config" on public.receptionist_config for update to anon, authenticated using (shop_id is not null) with check (shop_id is not null);

create policy "Read receptionist calls" on public.receptionist_calls for select to anon, authenticated using (shop_id is not null);
create policy "Insert receptionist calls" on public.receptionist_calls for insert to anon, authenticated with check (shop_id is not null);
create policy "Update receptionist calls" on public.receptionist_calls for update to anon, authenticated using (shop_id is not null) with check (shop_id is not null);

create policy "Read orders" on public.orders for select to anon, authenticated using (shop_id is not null);
create policy "Insert orders" on public.orders for insert to anon, authenticated with check (shop_id is not null);
create policy "Update orders" on public.orders for update to anon, authenticated using (shop_id is not null) with check (shop_id is not null);

create policy "Read notifications" on public.customer_notifications for select to anon, authenticated using (shop_id is not null);
create policy "Insert notifications" on public.customer_notifications for insert to anon, authenticated with check (shop_id is not null);
create policy "Update notifications" on public.customer_notifications for update to anon, authenticated using (shop_id is not null) with check (shop_id is not null);

alter publication supabase_realtime add table public.receptionist_config;
alter publication supabase_realtime add table public.receptionist_calls;
alter publication supabase_realtime add table public.orders;
alter publication supabase_realtime add table public.inventory_items;
alter publication supabase_realtime add table public.customer_notifications;
