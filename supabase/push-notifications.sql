-- Phone app (PWA) push notifications.
-- Server-only tables: RLS on with no policies, accessed with the service role.

create table if not exists public.app_config (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.app_config enable row level security;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  role text not null default 'staff',
  staff_id uuid references public.staff(id) on delete set null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_clinic_idx on public.push_subscriptions (clinic_id);
alter table public.push_subscriptions enable row level security;
