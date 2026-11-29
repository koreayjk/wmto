-- 발표 자료를 "모임"에 붙인다: 발표자 자료는 어느 모임의 발표인지 기록하고, 모임 화면에서 그날의 자료를 한곳에서 본다.
set search_path = wmto;

alter table presentations add column if not exists event_id uuid references events(id) on delete set null;
create index if not exists presentations_event_idx on presentations (event_id) where event_id is not null;

-- 같은 인자 이름의 새 버전(모임 지정 포함). 기존 7개 인자 버전은 그대로 둔다.
create or replace function register_presentation(p_kind text, p_title text, p_description text, p_path text, p_name text, p_type text, p_size int, p_event uuid)
returns uuid language plpgsql security definer set search_path = wmto as $$
declare me uuid := current_member_id(); new_id uuid;
begin
  if request_view_as() is not null then raise exception 'view only'; end if;
  if me is null or current_member_role() <> 'mentor' then raise exception 'forbidden'; end if;
  if p_kind not in ('pitch', 'feature') then raise exception 'bad kind'; end if;
  if coalesce(btrim(p_title), '') = '' then raise exception 'title required'; end if;
  if coalesce(p_path, '') = '' or left(p_path, length(me::text) + 1) <> me::text || '/' then raise exception 'bad path'; end if;
  if (select count(*) from presentations where member_id = me) >= 60 then raise exception 'too many'; end if;
  if p_event is not null then
    if p_kind <> 'feature' then raise exception 'event only for feature'; end if;
    if not exists (select 1 from events e join members m on m.id = me and m.chapter_id = e.chapter_id where e.id = p_event) then raise exception 'bad event'; end if;
  end if;
  insert into presentations (member_id, kind, title, description, file_path, file_name, file_type, file_size, event_id)
  values (me, p_kind, left(btrim(p_title), 120), nullif(left(btrim(coalesce(p_description, '')), 600), ''), p_path, left(p_name, 200), left(p_type, 100), p_size, p_event)
  returning id into new_id;
  return new_id;
end $$;

-- 한 모임의 발표자 자료: 그 모임에 올린 자료. 없으면 모임을 지정하지 않고 올린 가장 최근 자료.
create or replace function feature_decks(p_member uuid, p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = wmto as $$
declare r jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'description', x.description, 'file_name', x.file_name, 'file_type', x.file_type) order by x.created_at), '[]'::jsonb)
    into r from presentations x where x.member_id = p_member and x.kind = 'feature' and x.event_id = p_event;
  if jsonb_array_length(r) = 0 then
    select coalesce(jsonb_agg(jsonb_build_object('id', y.id, 'title', y.title, 'description', y.description, 'file_name', y.file_name, 'file_type', y.file_type)), '[]'::jsonb)
      into r from (select * from presentations x where x.member_id = p_member and x.kind = 'feature' and x.event_id is null order by x.created_at desc limit 1) y;
  end if;
  return r;
end $$;
revoke all on function feature_decks(uuid, uuid) from public, anon, authenticated;

-- 모임 화면: 그날 발표자와 자료, 참석한 회원들의 30초 소개 자료
create or replace function meeting_materials(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = wmto as $$
declare ev events; fm uuid; feat jsonb; pit jsonb;
begin
  select * into ev from events where id = p_event;
  if not found then return null; end if;
  if not (in_my_tent(ev.chapter_id) or is_admin()) then raise exception 'forbidden'; end if;
  select featured_member into fm from meeting_plans where event_id = p_event;
  if fm is not null then
    select jsonb_build_object('member_id', m.id, 'name', m.name, 'photo_url', m.photo_url, 'business_name', p.business_name,
             'topic', (select featured_topic from meeting_plans where event_id = p_event), 'decks', feature_decks(m.id, p_event))
      into feat from members m left join mentor_profiles p on p.member_id = m.id where m.id = fm;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('member_id', m.id, 'name', m.name, 'photo_url', m.photo_url, 'business_name', p.business_name,
           'industry', coalesce((select c.name_ko from industry_categories c where c.id = p.category_id), p.industry),
           'pitch', (select jsonb_build_object('id', x.id, 'title', x.title, 'file_name', x.file_name, 'file_type', x.file_type)
                       from presentations x where x.member_id = m.id and x.kind = 'pitch' order by x.created_at desc limit 1)) order by m.name), '[]'::jsonb)
    into pit from members m left join mentor_profiles p on p.member_id = m.id
   where m.role = 'mentor' and m.status = 'active' and exists (select 1 from attendance a where a.event_id = p_event and a.member_id = m.id)
     and exists (select 1 from presentations x where x.member_id = m.id and x.kind = 'pitch');
  return jsonb_build_object('featured', feat, 'pitches', pit);
end $$;

-- 지난 발표 보관함: 발표자가 있었던 지난 모임(최근 24개)
create or replace function tent_feature_archive(p_chapter uuid) returns jsonb
language plpgsql stable security definer set search_path = wmto as $$
begin
  if not (in_my_tent(p_chapter) or is_admin()) then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('event_id', e.id, 'held_on', e.start_at, 'title', e.title, 'member_id', m.id, 'name', m.name, 'photo_url', m.photo_url,
             'topic', mp.featured_topic, 'decks', jsonb_array_length(feature_decks(m.id, e.id))) order by e.start_at desc)
    from (select * from events where chapter_id = p_chapter and start_at < now() order by start_at desc limit 24) e
    join meeting_plans mp on mp.event_id = e.id join members m on m.id = mp.featured_member where mp.featured_member is not null), '[]'::jsonb);
end $$;

-- 발표 순서의 자료는 그 모임에 올린 자료를 먼저 쓴다.
create or replace function featured_schedule(p_chapter uuid) returns jsonb
language plpgsql stable security definer set search_path = wmto as $$
begin
  if not (in_my_tent(p_chapter) or is_admin()) then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'event_id', e.id, 'held_on', e.start_at, 'title', e.title, 'member_id', mp.featured_member, 'name', m.name, 'photo_url', m.photo_url,
      'topic', mp.featured_topic, 'business_name', p.business_name,
      'deck', (feature_decks(mp.featured_member, e.id) -> 0)
    ) order by e.start_at)
    from events e join meeting_plans mp on mp.event_id = e.id join members m on m.id = mp.featured_member left join mentor_profiles p on p.member_id = m.id
    where e.chapter_id = p_chapter and e.start_at >= now() - interval '14 days' and mp.featured_member is not null), '[]'::jsonb);
end $$;

grant execute on function register_presentation(text, text, text, text, text, text, int, uuid), meeting_materials(uuid), tent_feature_archive(uuid), featured_schedule(uuid) to authenticated;
