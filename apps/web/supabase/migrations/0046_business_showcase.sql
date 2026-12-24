-- 사업 소개 카드: 회원이 하는 일(대표 서비스·상품)과 "이런 고객·연결을 찾습니다"를 적고,
-- 승인된 회원끼리(텐트 구분 없이) 둘러볼 수 있게 합니다. 연락처(휴대전화·이메일)는 내려주지 않습니다.
set search_path = wmto;

alter table mentor_profiles add column if not exists offerings jsonb not null default '[]'::jsonb;
alter table mentor_profiles add column if not exists seeking text;
grant update (offerings, seeking) on mentor_profiles to authenticated;

create or replace function member_showcase() returns jsonb
language plpgsql stable security definer set search_path = wmto as $$
declare me uuid := current_member_id();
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
      and (m.email not like '%@demo.wmto.invalid' or (select email from members where id = me) like '%@demo.wmto.invalid')
  ), '[]'::jsonb);
end $$;
revoke all on function member_showcase() from public, anon;
grant execute on function member_showcase() to authenticated;
