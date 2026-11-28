-- 발표 순서는 이미 있는 "모임 순서(meeting_plans)"의 나눔 발표자를 그대로 씁니다. 0037에서 만든 별도 순서표와 함수는 지웁니다.
set search_path = wmto;

drop function if exists set_featured(uuid, date, uuid, text);
drop function if exists clear_featured(uuid);
drop table if exists featured_speakers;

create or replace function featured_schedule(p_chapter uuid) returns jsonb
language plpgsql stable security definer set search_path = wmto as $$
begin
  if not (in_my_tent(p_chapter) or is_admin()) then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'event_id', e.id, 'held_on', e.start_at, 'title', e.title, 'member_id', mp.featured_member, 'name', m.name, 'photo_url', m.photo_url,
      'topic', mp.featured_topic, 'business_name', p.business_name,
      'deck', (select jsonb_build_object('id', x.id, 'title', x.title, 'file_name', x.file_name, 'file_type', x.file_type)
                 from presentations x where x.member_id = mp.featured_member and x.kind = 'feature' order by x.created_at desc limit 1)
    ) order by e.start_at)
    from events e join meeting_plans mp on mp.event_id = e.id join members m on m.id = mp.featured_member left join mentor_profiles p on p.member_id = m.id
    where e.chapter_id = p_chapter and e.start_at >= now() - interval '14 days' and mp.featured_member is not null), '[]'::jsonb);
end $$;

-- 앞으로의 모임 중 발표자가 없는 모임에 발표자를 돌아가며 채웁니다(가장 오래 발표하지 않은 분부터).
create or replace function auto_featured(p_chapter uuid, p_weeks int default 8) returns int
language plpgsql security definer set search_path = wmto as $$
declare me uuid := current_member_id(); ev record; mem uuid[]; i int := 0; n int; added int := 0;
begin
  if request_view_as() is not null then raise exception 'view only'; end if;
  if not is_chapter_leader(p_chapter) then raise exception 'forbidden'; end if;
  select array_agg(m.id order by coalesce((select max(e.start_at) from meeting_plans mp join events e on e.id = mp.event_id where mp.featured_member = m.id and e.start_at < now()), timestamptz '1900-01-01'), m.created_at)
    into mem from members m where m.chapter_id = p_chapter and m.role = 'mentor' and m.status = 'active'
     and not exists (select 1 from meeting_plans mp join events e on e.id = mp.event_id where mp.featured_member = m.id and e.start_at >= now());
  n := coalesce(array_length(mem, 1), 0);
  if n = 0 then return 0; end if;
  for ev in select e.id, e.title from events e left join meeting_plans mp on mp.event_id = e.id
             where e.chapter_id = p_chapter and e.start_at >= now() and mp.featured_member is null order by e.start_at limit greatest(1, p_weeks) loop
    exit when i >= n;
    i := i + 1;
    insert into meeting_plans (event_id, featured_member, updated_by) values (ev.id, mem[i], me)
    on conflict (event_id) do update set featured_member = excluded.featured_member, updated_by = excluded.updated_by, updated_at = now();
    perform notify(mem[i], 'featured_assigned', jsonb_build_object('title', ev.title), '/connect/meeting/' || ev.id::text);
    added := added + 1;
  end loop;
  return added;
end $$;

grant execute on function featured_schedule(uuid), auto_featured(uuid, int) to authenticated;
