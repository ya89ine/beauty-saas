-- Client ratings of practitioners (stars + comment), one per appointment.
create table if not exists public.appointment_reviews (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  appointment_id uuid not null unique references public.appointments(id) on delete cascade,
  staff_id uuid references public.staff(id) on delete set null,
  client_id uuid references public.clients(id) on delete set null,
  token text not null unique,
  rating smallint check (rating between 1 and 5),
  comment text,
  submitted_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists appointment_reviews_clinic_idx on public.appointment_reviews (clinic_id, submitted_at);
alter table public.appointment_reviews enable row level security;

alter table public.clinics add column if not exists google_review_url text;
