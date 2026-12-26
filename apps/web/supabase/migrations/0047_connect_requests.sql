-- 소개 요청: 다른 텐트 회원에게 "만나고 싶다"는 요청을 보냅니다. 상대가 수락하면 상대의 연락처(이메일·전화)가 요청한 사람에게 열립니다.
set search_path = wmto;

create table if not exists connect_requests (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references members(id) on delete cascade,
  to_id uuid not null references members(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 500),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (from_id <> to_id)
);
create unique index if not exists connect_requests_one_pending on connect_requests (from_id, to_id) where status = 'pending';
create index if not exists connect_requests_to_idx on connect_requests (to_id, created_at desc);
create index if not exists connect_requests_from_idx on connect_requests (from_id, created_at desc);
alter table connect_requests enable row level security;
-- 직접 접근은 막고, 아래 함수로만 다룹니다.

create or replace function send_connect_request(p_to uuid, p_message text) returns void
language plpgsql security definer set search_path = wmto as $$
declare me uuid := current_member_id(); nm text; msg text := btrim(coalesce(p_message, ''));
begin
  if me is null or me = p_to then raise exception 'forbidden'; end if;
  if char_length(msg) < 1 or char_length(msg) > 500 then raise exception 'bad message'; end if;
  if not exists (select 1 from members where id = p_to and role = 'mentor' and status = 'active') then raise exception 'not found'; end if;
  if (select count(*) from connect_requests where from_id = me and created_at > now() - interval '1 day') >= 10 then raise exception 'too many'; end if;
  if exists (select 1 from connect_requests where from_id = me and to_id = p_to and status = 'pending') then raise exception 'already pending'; end if;
  insert into connect_requests (from_id, to_id, message) values (me, p_to, msg);
  select name into nm from members where id = me;
  perform notify(p_to, 'connect_request', jsonb_build_object('name', nm), '/connect/directory');
end $$;

create or replace function respond_connect_request(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = wmto as $$
declare me uuid := current_member_id(); r connect_requests; nm text;
begin
  select * into r from connect_requests where id = p_id and to_id = me and status = 'pending';
  if not found then raise exception 'not found'; end if;
  update connect_requests set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now() where id = p_id;
  select name into nm from members where id = me;
  perform notify(r.from_id, case when p_accept then 'connect_accepted' else 'connect_declined' end, jsonb_build_object('name', nm), '/connect/directory');
end $$;

create or replace function my_connect_requests() returns jsonb
language plpgsql stable security definer set search_path = wmto as $$
declare me uuid := current_member_id();
begin
  if me is null then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'incoming', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'status', r.status, 'message', r.message, 'created_at', r.created_at,
        'from_id', m.id, 'name', m.name, 'photo_url', m.photo_url, 'business_name', p.business_name, 'industry', p.industry) order by r.created_at desc)
      from connect_requests r join members m on m.id = r.from_id left join mentor_profiles p on p.member_id = m.id
      where r.to_id = me), '[]'::jsonb),
    'outgoing', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'status', r.status, 'message', r.message, 'created_at', r.created_at,
        'to_id', m.id, 'name', m.name, 'photo_url', m.photo_url, 'business_name', p.business_name, 'industry', p.industry,
        'email', case when r.status = 'accepted' then m.email end, 'phone', case when r.status = 'accepted' then m.phone end) order by r.created_at desc)
      from connect_requests r join members m on m.id = r.to_id left join mentor_profiles p on p.member_id = m.id
      where r.from_id = me), '[]'::jsonb));
end $$;

revoke all on function send_connect_request(uuid, text), respond_connect_request(uuid, boolean), my_connect_requests() from public, anon;
grant execute on function send_connect_request(uuid, text), respond_connect_request(uuid, boolean), my_connect_requests() to authenticated;
