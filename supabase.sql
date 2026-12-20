-- I run this in my Supabase SQL Editor once.
create table if not exists public.leads (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null,
    npi text not null check (npi ~ '^[0-9]{10}$'),
    name text not null,
    specialty text not null default '',
    phone text not null default '',
    address text not null default '',
    status text not null default 'Not Contacted'
        check (status in ('Not Contacted', 'Contacted', 'Follow Up')),
    notes text not null default '' check (char_length(notes) <= 2000),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (owner_id, npi)
);

-- My backend uses a server-only service role key. I do not open the table to anonymous users.
alter table public.leads enable row level security;
revoke all on public.leads from anon, authenticated;
grant select, insert, update, delete on public.leads to service_role;
