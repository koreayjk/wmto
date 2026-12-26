-- 소개 요청을 수락하면 요청한 분의 연락처도 수락한 분에게 보입니다(서로 공개).
set search_path = wmto;

create or replace function my_connect_requests() returns jsonb
language plpgsql stable security definer set search_path = wmto as $$
declare me uuid := current_member_id();
begin
  if me is null then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'incoming', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'status', r.status, 'message', r.message, 'created_at', r.created_at,
        'from_id', m.id, 'name', m.name, 'photo_url', m.photo_url, 'business_name', p.business_name, 'industry', p.industry,
        'email', case when r.status = 'accepted' then m.email end, 'phone', case when r.status = 'accepted' then m.phone end) order by r.created_at desc)
      from connect_requests r join members m on m.id = r.from_id left join mentor_profiles p on p.member_id = m.id
      where r.to_id = me), '[]'::jsonb),
    'outgoing', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'status', r.status, 'message', r.message, 'created_at', r.created_at,
        'to_id', m.id, 'name', m.name, 'photo_url', m.photo_url, 'business_name', p.business_name, 'industry', p.industry,
        'email', case when r.status = 'accepted' then m.email end, 'phone', case when r.status = 'accepted' then m.phone end) order by r.created_at desc)
      from connect_requests r join members m on m.id = r.to_id left join mentor_profiles p on p.member_id = m.id
      where r.from_id = me), '[]'::jsonb));
end $$;
