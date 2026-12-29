-- 실제 회원과 데모(가상 회원)의 데이터를 서로 보이지 않게 나눕니다.
--  · 데모 회원: 이메일이 @demo.wmto.invalid  · 데모 일정·강의: 제목이 "[데모]"로 시작하거나 데모 텐트의 일정
-- 관리자 화면(is_admin 정책)은 그대로 모두 볼 수 있습니다.
set search_path = wmto;

-- 지금 보고 있는 사람이 데모 쪽인지. 로그인하지 않은 방문자는 실제 쪽입니다.
create or replace function in_demo() returns boolean
language sql stable security definer set search_path = wmto as $$
  select coalesce((select email like '%@demo.wmto.invalid' from members where id = current_member_id()), is_demo_viewer(), false);
$$;
-- 상대 회원이 나와 같은 쪽(실제끼리·데모끼리)인지
create or replace function same_side(p_member uuid) returns boolean
language sql stable security definer set search_path = wmto as $$
  select coalesce((select email like '%@demo.wmto.invalid' from members where id = p_member) = in_demo(), false);
$$;
create or replace function is_demo_event(p_title text, p_chapter uuid) returns boolean
language sql stable security definer set search_path = wmto as $$
  select p_title like '[데모]%' or exists (select 1 from chapters where id = p_chapter and name like '[데모]%');
$$;
grant execute on function in_demo(), same_side(uuid), is_demo_event(text, uuid) to anon, authenticated, service_role;

drop policy if exists events_read on events;
create policy events_read on events for select using (is_demo_event(title, chapter_id) = (select in_demo()));
drop policy if exists academy_read on academy_videos;
create policy academy_read on academy_videos for select
  using (current_member_role() is not null and current_member_role() = any (for_roles) and (title like '[데모]%') = (select in_demo()));
drop policy if exists referrals_giver_insert on referrals;
create policy referrals_giver_insert on referrals for insert
  with check (giver_id = current_member_id() and current_member_role() = 'mentor' and is_active_member_with_role(receiver_id, 'mentor') and same_side(receiver_id));

create or replace function mentor_directory()
returns table(id uuid, name text, industry text, business_name text, country text, region text, district text, chapter text, contribution_types text[], stage text, mentee_count integer, joined_at timestamptz, photo_url text)
language sql stable security definer set search_path = wmto as $$
  select m.id, m.name, mp.industry, mp.business_name,
         m.country, coalesce(nullif(m.region, ''), m.country), m.district, coalesce(c.name, m.chapter),
         mp.contribution_types::text[], mp.stage::text,
         (select count(*)::int from matchings x where x.mentor_id = m.id),
         m.created_at, m.photo_url
  from members m
  join mentor_profiles mp on mp.member_id = m.id
  left join chapters c on c.id = m.chapter_id
  where m.role = 'mentor' and m.status = 'active'
    and current_member_role() = 'mentor' and m.id <> current_member_id()
    and (m.email like '%@demo.wmto.invalid') = (select in_demo())
  order by m.name;
$$;

create or replace function member_showcase() returns jsonb
language plpgsql stable security definer set search_path = wmto as $$
declare me uuid := current_member_id(); demo boolean := in_demo();
begin
  if me is null or not exists (select 1 from members where id = me and status = 'active') then
    raise exception 'forbidden';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', m.id, 'name', m.name, 'photo_url', m.photo_url, 'is_me', m.id = me,
      'chapter', coalesce(c.name, m.chapter), 'country', m.country, 'region', coalesce(nullif(m.region, ''), m.country), 'district', m.district,
      'business_name', p.business_name, 'industry', coalesce(ic.name_ko, p.industry), 'category_id', p.category_id,
      'intro', p.intro, 'keywords', p.keywords, 'years', p.years_in_business,
      'offerings', p.offerings, 'seeking', p.seeking,
      'website', case when m.id = me or coalesce((p.share->>'website')::boolean, true) then p.website end,
      'business_phone', case when m.id = me or coalesce((p.share->>'business_phone')::boolean, true) then p.business_phone end,
      'business_address', case when m.id = me or coalesce((p.share->>'business_address')::boolean, true) then p.business_address end
    ) order by m.name)
    from members m
    join mentor_profiles p on p.member_id = m.id
    left join chapters c on c.id = m.chapter_id
    left join industry_categories ic on ic.id = p.category_id
    where m.role = 'mentor' and m.status = 'active'
      and (m.email like '%@demo.wmto.invalid') = demo
  ), '[]'::jsonb);
end $$;

create or replace function send_connect_request(p_to uuid, p_message text) returns void
language plpgsql security definer set search_path = wmto as $$
declare me uuid := current_member_id(); nm text; msg text := btrim(coalesce(p_message, ''));
begin
  if request_view_as() is not null then raise exception 'view only'; end if;
  if me is null or me = p_to then raise exception 'forbidden'; end if;
  if char_length(msg) < 1 or char_length(msg) > 500 then raise exception 'bad message'; end if;
  if not same_side(p_to) or not exists (select 1 from members where id = p_to and role = 'mentor' and status = 'active') then raise exception 'not found'; end if;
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
  if request_view_as() is not null then raise exception 'view only'; end if;
  select * into r from connect_requests where id = p_id and to_id = me and status = 'pending' for update;
  if not found then raise exception 'not found'; end if;
  update connect_requests set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now() where id = p_id;
  select name into nm from members where id = me;
  perform notify(r.from_id, case when p_accept then 'connect_accepted' else 'connect_declined' end, jsonb_build_object('name', nm), '/connect/directory');
end $$;

create or replace function open_matching_requests()
returns table(id uuid, partner_name text, mission_field text, contribution_type contribution_type, message text, created_at timestamptz, partner_chapter uuid)
language sql stable security definer set search_path = wmto as $$
  select r.id, p.name, pp.mission_field, r.contribution_type, r.message, r.created_at, p.chapter_id
  from matching_requests r
  join members p on p.id = r.partner_id
  left join partner_profiles pp on pp.member_id = r.partner_id
  where r.status = 'pending'
    and current_member_role() = 'mentor'
    and (p.email like '%@demo.wmto.invalid') = (select in_demo())
    and r.contribution_type = any (
      coalesce((select contribution_types from mentor_profiles where member_id = current_member_id()), '{}'))
  order by r.created_at;
$$;

create or replace function accept_matching_request(p_request uuid) returns uuid
language plpgsql security definer set search_path = wmto as $$
declare
  me uuid := current_member_id();
  req matching_requests;
  new_id uuid;
begin
  if me is null or current_member_role() <> 'mentor' then raise exception 'forbidden'; end if;
  if not has_mission_access() then raise exception 'mission access required'; end if;
  select * into req from matching_requests where id = p_request and status = 'pending' for update;
  if not found or not same_side(req.partner_id) then raise exception 'request not available'; end if;
  if not (req.contribution_type = any (
        coalesce((select contribution_types from mentor_profiles where member_id = me), '{}'))) then
    raise exception 'contribution type mismatch';
  end if;
  insert into matchings (mentor_id, partner_id, contribution_type)
    values (me, req.partner_id, req.contribution_type) returning id into new_id;
  update matching_requests set status = 'accepted', mentor_id = me, responded_at = now() where id = req.id;
  return new_id;
end $$;

create or replace function tent_welcome(p_request uuid) returns void
language plpgsql security definer set search_path = wmto as $$
declare
  me uuid := current_member_id();
  my_tent uuid;
  req matching_requests;
begin
  if request_view_as() is not null then raise exception 'view only'; end if;
  if me is null or current_member_role() <> 'mentor' then raise exception 'forbidden'; end if;
  select chapter_id into my_tent from members where id = me;
  if my_tent is null then raise exception 'no tent'; end if;
  select * into req from matching_requests where id = p_request and status = 'pending';
  if not found or not same_side(req.partner_id) then raise exception 'request not available'; end if;
  update members set chapter_id = my_tent, chapter = (select name from chapters where id = my_tent)
   where id = req.partner_id and role = 'partner' and chapter_id is null;
end $$;

create or replace function fund_overview()
returns table(total_lent numeric, total_repaid numeric, loans integer, active_loans integer, partners_started integer, reflowed numeric)
language sql stable security definer set search_path = wmto as $$
  select coalesce(sum(l.amount), 0), coalesce(sum(l.repaid), 0), count(*)::integer,
         count(*) filter (where l.status = 'active')::integer, count(distinct l.partner_id)::integer,
         coalesce(sum(l.amount) filter (where l.funded_by_repayment), 0)
  from fund_loans l join members p on p.id = l.partner_id
  where current_member_role() in ('sponsor', 'mentor')
    and (p.email like '%@demo.wmto.invalid') = (select in_demo());
$$;

create or replace function event_signup_summary() returns table(event_id uuid, signups integer, mine boolean)
language sql stable security definer set search_path = wmto as $$
  select e.id, (select count(*)::int from event_signups s where s.event_id = e.id),
         exists (select 1 from event_signups s where s.event_id = e.id and s.member_id = current_member_id())
  from events e
  where current_member_id() is not null and e.start_at > now() - interval '1 day'
    and is_demo_event(e.title, e.chapter_id) = (select in_demo())
    and (e.chapter_id is null or e.chapter_id = (select chapter_id from members where id = current_member_id()));
$$;
