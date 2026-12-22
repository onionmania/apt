create table if not exists public.apt_months (
  lawd text not null check (lawd ~ '^\d{5}$'),
  ym text not null check (ym ~ '^\d{6}$'),
  fetched_at timestamptz not null default now(),
  rows jsonb not null,
  primary key (lawd, ym)
);
comment on table public.apt_months is '아파트 매매 실거래가 월별 보관. apt-trades 함수만 읽고 쓴다.';
alter table public.apt_months enable row level security;
revoke all on public.apt_months from anon, authenticated;
grant select, insert, update on public.apt_months to service_role;
