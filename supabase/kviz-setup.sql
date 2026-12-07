-- H&T Karácsonyi Kvíz 2026 — adatbázis
-- Supabase → SQL Editor → New query → az egészet bemásolod → Run
-- A szülinapi app tábláihoz nem nyúl: minden tábla kviz_ kezdetű.

-- Játékállapot (egyetlen sor, id = 1)
create table if not exists public.kviz_game (
  id int primary key default 1 check (id = 1),
  phase text not null default 'lobby',       -- lobby | ready | countdown | running | reveal
  start_at timestamptz,                       -- mikor indult a közös óra
  paused boolean not null default false,
  pause_started timestamptz,
  pause_total_ms bigint not null default 0,
  reveal_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.kviz_game (id) values (1) on conflict (id) do nothing;

-- Játékosok
create table if not exists public.kviz_players (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 30),
  ready boolean not null default false,
  kicked boolean not null default false,
  extra_ms bigint not null default 0,          -- admin által adott plusz idő (összesen)
  bets jsonb,                                  -- {winner, last, score}
  current_q int not null default 0,            -- hányadik kérdésnél tart (1..30)
  done_count int not null default 0,           -- hány kérdést zárt le
  score int not null default 0,                -- élő pontszám (tippek nélkül)
  streak int not null default 0,
  streak_bonus int not null default 0,
  override_pts int not null default 0,          -- admin által utólag elfogadott válaszok pontja
  double_used boolean not null default false,
  finished_at timestamptz,
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Válaszok (játékosonként kérdésenként egy sor)
create table if not exists public.kviz_answers (
  player_id uuid not null references public.kviz_players(id) on delete cascade,
  q_id text not null,
  kind text not null,                          -- tudas | tipp
  status text not null,                        -- correct | wrong | timeout | tipp | override
  attempts jsonb not null default '[]'::jsonb, -- [{mode:'text'|'opt', value, ok}]
  used_options boolean not null default false,
  doubled boolean not null default false,
  first_typed boolean not null default false,  -- elsőre, beírva jó
  points int not null default 0,
  speed_bonus int not null default 0,
  tipp_value numeric,
  time_ms int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (player_id, q_id)
);

-- Eseményfolyam a kivetítőre (név nélkül)
create table if not exists public.kviz_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  text text not null,
  kind text
);

-- Jogosultságok: bejelentkezés nélkül, a nyilvános kulccsal (mint a buliappnál)
alter table public.kviz_game enable row level security;
alter table public.kviz_players enable row level security;
alter table public.kviz_answers enable row level security;
alter table public.kviz_events enable row level security;

grant select, update on public.kviz_game to anon;
grant select, insert, update, delete on public.kviz_players to anon;
grant select, insert, update, delete on public.kviz_answers to anon;
grant select, insert, delete on public.kviz_events to anon;

drop policy if exists "kviz game all" on public.kviz_game;
create policy "kviz game all" on public.kviz_game for all to anon using (true) with check (true);
drop policy if exists "kviz players all" on public.kviz_players;
create policy "kviz players all" on public.kviz_players for all to anon using (true) with check (true);
drop policy if exists "kviz answers all" on public.kviz_answers;
create policy "kviz answers all" on public.kviz_answers for all to anon using (true) with check (true);
drop policy if exists "kviz events all" on public.kviz_events;
create policy "kviz events all" on public.kviz_events for all to anon using (true) with check (true);

-- Szerveridő a telefonok órájának szinkronizálásához
create or replace function public.kviz_now() returns timestamptz language sql stable as $$ select now() $$;
grant execute on function public.kviz_now() to anon;
