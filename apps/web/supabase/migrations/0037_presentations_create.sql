-- 모임 발표 자료: 매주 돌아가며 하는 30초 사업 소개(자료 포함)와, 한 주에 한 명씩 길게 하는 "이번 주 발표자".
-- 회원이 올린 자료는 같은 텐트 회원만 볼 수 있습니다. 파일은 비공개 저장소(wmto-slides)에 두고 서버가 짧게 유효한 주소를 만들어 줍니다.
set search_path = wmto;

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public) values ('wmto-slides', 'wmto-slides', false) on conflict (id) do nothing;
    begin
      execute 'update storage.buckets set file_size_limit = 26214400 where id = ''wmto-slides''';
    exception when undefined_column then null;  -- 로컬 시험용 대역에는 이 열이 없을 수 있습니다
    end;
  end if;
end $$;

create table if not exists presentations (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  kind text not null check (kind in ('pitch', 'feature')),     -- pitch: 30초 소개, feature: 이번 주 발표자 자료
  title text not null check (length(btrim(title)) between 1 and 120),
  description text check (description is null or length(description) <= 600),
  file_path text not null,                                      -- 저장소 경로(데모는 /demo/… 정적 파일)
  file_name text, file_type text, file_size int,
  created_at timestamptz not null default now()
);
create index if not exists presentations_member_idx on presentations (member_id, kind, created_at desc);
alter table presentations enable row level security;
create policy presentations_owner_read on presentations for select using (member_id = current_member_id());
create policy presentations_admin on presentations for all using (is_admin()) with check (is_admin());

create table if not exists featured_speakers (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references chapters(id) on delete cascade,
  held_on date not null,
  member_id uuid not null references members(id) on delete cascade,
  topic text check (topic is null or length(topic) <= 200),
  created_by uuid references members(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (chapter_id, held_on)
);
alter table featured_speakers enable row level security;
create policy featured_admin on featured_speakers for all using (is_admin()) with check (is_admin());

-- 같은 텐트의 활동 중인 사업가인지
create or replace function in_my_tent(p_chapter uuid) returns boolean
language sql stable security definer set search_path = wmto as $$
  select p_chapter is not null and exists (select 1 from members a where a.id = current_member_id() and a.chapter_id = p_chapter);
$$;

create or replace function register_presentation(p_kind text, p_title text, p_description text, p_path text, p_name text, p_type text, p_size int)
returns uuid language plpgsql security definer set search_path = wmto as $$
declare me uuid := current_member_id(); new_id uuid;
begin
  if request_view_as() is not null then raise exception 'view only'; end if;
  if me is null or current_member_role() <> 'mentor' then raise exception 'forbidden'; end if;
  if p_kind not in ('pitch', 'feature') then raise exception 'bad kind'; end if;
  if coalesce(btrim(p_title), '') = '' then raise exception 'title required'; end if;
  if coalesce(p_path, '') = '' or left(p_path, length(me::text) + 1) <> me::text || '/' then raise exception 'bad path'; end if;
  if (select count(*) from presentations where member_id = me) >= 30 then raise exception 'too many'; end if;
  insert into presentations (member_id, kind, title, description, file_path, file_name, file_type, file_size)
  values (me, p_kind, left(btrim(p_title), 120), nullif(left(btrim(coalesce(p_description, '')), 600), ''), p_path, left(p_name, 200), left(p_type, 100), p_size)
  returning id into new_id;
  return new_id;
end $$;

create or replace function delete_presentation(p_id uuid) returns text
language plpgsql security definer set search_path = wmto as $$
declare r presentations;
begin
  if request_view_as() is not null then raise exception 'view only'; end if;
  select * into r from presentations where id = p_id and member_id = current_member_id();
  if not found then raise exception 'forbidden'; end if;
  delete from presentations where id = p_id;
  return r.file_path;
end $$;

-- 자료를 열 수 있으면 저장 경로를 돌려줍니다(본인, 같은 텐트 회원, 운영진).
create or replace function presentation_access(p_id uuid) returns text
language plpgsql stable security definer set search_path = wmto as $$
declare r presentations; ch uuid;
begin
  select * into r from presentations where id = p_id;
  if not found then raise exception 'not found'; end if;
  select chapter_id into ch from members where id = r.member_id;
  if not (r.member_id = current_member_id() or is_admin() or in_my_tent(ch)) then raise exception 'forbidden'; end if;
  return r.file_path;
end $$;

-- 텐트 발표 자료실: 회원별 최신 30초 소개 자료와 발표자 자료
create or replace function tent_presentations(p_chapter uuid) returns jsonb
language plpgsql stable security definer set search_path = wmto as $$
begin
  if not (in_my_tent(p_chapter) or is_admin()) then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'member_id', m.id, 'name', m.name, 'photo_url', m.photo_url, 'business_name', p.business_name,
      'industry', coalesce((select c.name_ko from industry_categories c where c.id = p.category_id), p.industry),
      'pitch', (select jsonb_build_object('id', x.id, 'title', x.title, 'description', x.description, 'file_name', x.file_name, 'file_type', x.file_type, 'created_at', x.created_at)
                  from presentations x where x.member_id = m.id and x.kind = 'pitch' order by x.created_at desc limit 1),
      'features', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'description', x.description, 'file_name', x.file_name, 'file_type', x.file_type, 'created_at', x.created_at) order by x.created_at desc), '[]'::jsonb)
                  from presentations x where x.member_id = m.id and x.kind = 'feature')
    ) order by m.name)
    from members m left join mentor_profiles p on p.member_id = m.id
    where m.chapter_id = p_chapter and m.role = 'mentor' and m.status = 'active'), '[]'::jsonb);
end $$;

-- 발표 순서(지난 2회 + 앞으로)
create or replace function featured_schedule(p_chapter uuid) returns jsonb
language plpgsql stable security definer set search_path = wmto as $$
begin
  if not (in_my_tent(p_chapter) or is_admin()) then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', f.id, 'held_on', f.held_on, 'member_id', f.member_id, 'name', m.name, 'photo_url', m.photo_url, 'topic', f.topic,
      'business_name', p.business_name,
      'deck', (select jsonb_build_object('id', x.id, 'title', x.title, 'file_name', x.file_name, 'file_type', x.file_type)
                 from presentations x where x.member_id = f.member_id and x.kind = 'feature' order by x.created_at desc limit 1)
    ) order by f.held_on)
    from featured_speakers f join members m on m.id = f.member_id left join mentor_profiles p on p.member_id = f.member_id
    where f.chapter_id = p_chapter and f.held_on >= current_date - 14), '[]'::jsonb);
end $$;

create or replace function set_featured(p_chapter uuid, p_held_on date, p_member uuid, p_topic text default null) returns void
language plpgsql security definer set search_path = wmto as $$
declare me uuid := current_member_id();
begin
  if request_view_as() is not null then raise exception 'view only'; end if;
  if not is_chapter_leader(p_chapter) then raise exception 'forbidden'; end if;
  if not exists (select 1 from members where id = p_member and chapter_id = p_chapter and role = 'mentor' and status = 'active') then raise exception 'bad member'; end if;
  insert into featured_speakers (chapter_id, held_on, member_id, topic, created_by) values (p_chapter, p_held_on, p_member, nullif(left(btrim(coalesce(p_topic, '')), 200), ''), me)
  on conflict (chapter_id, held_on) do update set member_id = excluded.member_id, topic = excluded.topic, created_by = excluded.created_by;
  perform notify(p_member, 'featured_assigned', jsonb_build_object('date', p_held_on), '/connect/presentations');
end $$;

create or replace function clear_featured(p_id uuid) returns void
language plpgsql security definer set search_path = wmto as $$
declare f featured_speakers;
begin
  if request_view_as() is not null then raise exception 'view only'; end if;
  select * into f from featured_speakers where id = p_id;
  if not found then raise exception 'not found'; end if;
  if not is_chapter_leader(f.chapter_id) then raise exception 'forbidden'; end if;
  delete from featured_speakers where id = p_id;
end $$;

-- 앞으로 p_weeks 번의 모임에 발표자를 돌아가며 채웁니다(아직 발표 안 한 회원부터).
create or replace function auto_featured(p_chapter uuid, p_weeks int default 8) returns int
language plpgsql security definer set search_path = wmto as $$
declare me uuid := current_member_id(); d date; dates date[] := '{}'; mem uuid[]; i int := 0; n int := 0; added int := 0; last_d date;
begin
  if request_view_as() is not null then raise exception 'view only'; end if;
  if not is_chapter_leader(p_chapter) then raise exception 'forbidden'; end if;
  select coalesce(array_agg(x order by x), '{}') into dates from (
    select distinct start_at::date x from events where chapter_id = p_chapter and start_at::date >= current_date order by 1 limit p_weeks) s;
  last_d := coalesce(dates[array_length(dates, 1)], current_date);
  while coalesce(array_length(dates, 1), 0) < p_weeks loop last_d := last_d + 7; dates := dates || last_d; end loop;
  select array_agg(m.id order by coalesce((select max(f.held_on) from featured_speakers f where f.member_id = m.id), date '1900-01-01'), m.created_at)
    into mem from members m where m.chapter_id = p_chapter and m.role = 'mentor' and m.status = 'active'
     and not exists (select 1 from featured_speakers f where f.member_id = m.id and f.held_on >= current_date);
  n := coalesce(array_length(mem, 1), 0);
  if n = 0 then return 0; end if;
  foreach d in array dates loop
    continue when exists (select 1 from featured_speakers where chapter_id = p_chapter and held_on = d);
    exit when i >= n;
    i := i + 1;
    insert into featured_speakers (chapter_id, held_on, member_id, created_by) values (p_chapter, d, mem[i], me);
    perform notify(mem[i], 'featured_assigned', jsonb_build_object('date', d), '/connect/presentations');
    added := added + 1;
  end loop;
  return added;
end $$;

-- 같은 텐트 회원 카드에 30초 소개 자료를 함께 내려줍니다.
create or replace function tent_member_card(p_member uuid) returns jsonb
language plpgsql stable security definer set search_path = wmto as $$
declare
  me uuid := current_member_id(); t members; p mentor_profiles; cat text; self boolean;
  met int; last_met timestamptz; rs int; rr int; pitch jsonb;
begin
  if me is null then raise exception 'forbidden'; end if;
  select * into t from members where id = p_member and role = 'mentor' and status = 'active';
  if not found then raise exception 'not found'; end if;
  if t.id <> me and not exists (select 1 from members a where a.id = me and a.chapter_id is not null and a.chapter_id = t.chapter_id) then
    raise exception 'forbidden';
  end if;
  select * into p from mentor_profiles where member_id = t.id;
  select c.name_ko into cat from industry_categories c where c.id = p.category_id;
  self := t.id = me;
  select count(*), max(held_at) into met, last_met from one_to_ones
   where status = 'confirmed' and ((member_a = me and member_b = t.id) or (member_a = t.id and member_b = me));
  select count(*) into rs from referrals where giver_id = me and receiver_id = t.id;
  select count(*) into rr from referrals where giver_id = t.id and receiver_id = me;
  select jsonb_build_object('id', x.id, 'title', x.title, 'file_name', x.file_name, 'file_type', x.file_type) into pitch
    from presentations x where x.member_id = t.id and x.kind = 'pitch' order by x.created_at desc limit 1;
  return jsonb_build_object(
    'id', t.id, 'name', t.name, 'photo_url', t.photo_url, 'chapter', t.chapter, 'joined_at', t.created_at, 'is_me', self,
    'business_name', p.business_name, 'industry', coalesce(cat, p.industry), 'intro', p.intro, 'keywords', p.keywords, 'years', p.years_in_business,
    'website', case when self or coalesce((p.share->>'website')::boolean, true) then p.website end,
    'business_address', case when self or coalesce((p.share->>'business_address')::boolean, true) then p.business_address end,
    'business_phone', case when self or coalesce((p.share->>'business_phone')::boolean, true) then p.business_phone end,
    'church', case when self or coalesce((p.share->>'church')::boolean, false) then p.church end,
    'faith_story', case when self or coalesce((p.share->>'faith_story')::boolean, false) then p.faith_story end,
    'phone', case when self or coalesce((p.share->>'phone')::boolean, false) then t.phone end,
    'email', case when self or coalesce((p.share->>'email')::boolean, false) then t.email end,
    'contact_shared', self or coalesce((p.share->>'phone')::boolean, false) or coalesce((p.share->>'email')::boolean, false),
    'pitch', pitch,
    'met', met, 'last_met', last_met, 'ref_sent', rs, 'ref_received', rr);
end $$;
