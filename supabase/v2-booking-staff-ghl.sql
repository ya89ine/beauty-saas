-- ============================================================
-- V2 (Dec 2026): Morocco defaults, opening hours, online booking,
-- staff logins and GoHighLevel (OnePercent) sync.
-- Run after packages-and-payments.sql.
-- ============================================================

-- Morocco by default
alter table clinics alter column timezone set default 'Africa/Casablanca';
update clinics set timezone = 'Africa/Casablanca' where timezone = 'UTC';
alter table services alter column currency set default 'MAD';
update services set currency = 'MAD' where currency = 'USD';

-- Opening hours used by the public booking page
alter table clinics
  add column if not exists opening_hours jsonb not null default '{
    "mon": {"open": "09:30", "close": "19:00"},
    "tue": {"open": "09:30", "close": "19:00"},
    "wed": {"open": "09:30", "close": "19:00"},
    "thu": {"open": "09:30", "close": "19:00"},
    "fri": {"open": "09:30", "close": "19:00"},
    "sat": {"open": "09:30", "close": "14:00"},
    "sun": null
  }'::jsonb;

-- GoHighLevel (OnePercent) sync
alter table clinics
  add column if not exists ghl_location_id    text,
  add column if not exists ghl_token          text,
  add column if not exists ghl_calendar_id    text,
  add column if not exists ghl_webhook_secret text;

alter table clients
  add column if not exists ghl_contact_id text;

alter table staff
  add column if not exists ghl_user_id text;

alter table appointments
  add column if not exists ghl_event_id text,
  add column if not exists source text not null default 'glowbook';

create unique index if not exists uq_clients_ghl_contact
  on clients(clinic_id, ghl_contact_id) where ghl_contact_id is not null;
create unique index if not exists uq_appointments_ghl_event
  on appointments(clinic_id, ghl_event_id) where ghl_event_id is not null;
create index if not exists idx_clients_phone on clients(clinic_id, phone);

-- The public booking page now reads clinics on the server (service role);
-- anonymous visitors must never read clinic rows (they hold the GoHighLevel
-- credentials), so drop the broad public policy.
drop policy if exists "Public read bookable clinics" on clinics;
