-- ============================================================
-- Packages, payments and extra columns
-- Rebuilt from src/types/database.ts and the app code (Dec 2026):
-- these objects existed in the old Supabase project but were
-- never saved as SQL. Run after schema.sql, rls-security-fix.sql,
-- admin-panel.sql and admin-panel-v1.sql.
-- ============================================================

-- Clinics: billing fields used by the admin panel
alter table clinics
  add column if not exists monthly_price numeric(10, 2),
  add column if not exists billing_notes text;

-- ============================================================
-- TREATMENT PACKAGES
-- ============================================================
create table if not exists treatment_packages (
  id                  uuid primary key default uuid_generate_v4(),
  created_at          timestamptz not null default now(),
  clinic_id           uuid not null references clinics(id) on delete cascade,
  client_id           uuid not null references clients(id) on delete cascade,
  service_id          uuid references services(id) on delete set null,
  package_name        text not null,
  total_price         numeric(10, 2) not null default 0 check (total_price >= 0),
  paid_amount         numeric(10, 2) not null default 0 check (paid_amount >= 0),
  total_sessions      integer not null default 1 check (total_sessions >= 1),
  completed_sessions  integer not null default 0 check (completed_sessions >= 0),
  status              text not null default 'active'
                        check (status in ('active', 'completed', 'cancelled')),
  notes               text
);

create index if not exists idx_packages_clinic on treatment_packages(clinic_id);
create index if not exists idx_packages_client on treatment_packages(client_id);

-- ============================================================
-- PACKAGE PAYMENTS
-- ============================================================
create table if not exists package_payments (
  id              uuid primary key default uuid_generate_v4(),
  created_at      timestamptz not null default now(),
  package_id      uuid not null references treatment_packages(id) on delete cascade,
  clinic_id       uuid not null references clinics(id) on delete cascade,
  amount          numeric(10, 2) not null check (amount > 0),
  paid_at         timestamptz not null default now(),
  payment_method  text not null default 'cash',
  notes           text
);

create index if not exists idx_package_payments_package on package_payments(package_id);
create index if not exists idx_package_payments_clinic  on package_payments(clinic_id);

-- ============================================================
-- APPOINTMENTS: price, payment flag, package link
-- ============================================================
alter table appointments
  add column if not exists price      numeric(10, 2),
  add column if not exists is_paid    boolean not null default false,
  add column if not exists package_id uuid references treatment_packages(id) on delete set null;

create index if not exists idx_appointments_package on appointments(package_id);

-- ============================================================
-- ROW LEVEL SECURITY
-- The app writes these tables with the service-role key; these
-- policies only matter for direct access with a user session.
-- ============================================================
alter table treatment_packages enable row level security;
alter table package_payments   enable row level security;

drop policy if exists "Staff manage packages" on treatment_packages;
create policy "Staff manage packages"
  on treatment_packages for all
  using (is_clinic_staff(clinic_id));

drop policy if exists "Staff manage package payments" on package_payments;
create policy "Staff manage package payments"
  on package_payments for all
  using (is_clinic_staff(clinic_id));

-- Public booking page (/book/[slug]) reads the clinic by slug with
-- the anon key, so clinics that accept online bookings must be readable.
drop policy if exists "Public read bookable clinics" on clinics;
create policy "Public read bookable clinics"
  on clinics for select
  using (booking_enabled = true);
