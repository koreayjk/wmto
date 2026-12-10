-- 직접 가입(이메일·구글·애플)한 계정을 같은 이메일의 신청자/회원 행에 연결한다.
-- 이메일이 확인된(email_confirmed_at) 계정만 연결해, 남의 이메일로 가입해 회원 행을 가로채는 일을 막는다.
-- 돌려주는 값: active | applicant | inactive(연결됨) · none(연결할 행 없음) · unverified(이메일 미확인)
create or replace function link_my_member() returns text
language plpgsql security definer set search_path = wmto, auth as $$
declare uid uuid := auth.uid(); em text; confirmed timestamptz; mid uuid; st text;
begin
  if uid is null then return 'none'; end if;
  select status::text into st from members where auth_user_id = uid;
  if st is not null then return st; end if;
  select lower(email), email_confirmed_at into em, confirmed from auth.users where id = uid;
  if em is null then return 'none'; end if;
  if confirmed is null then return 'unverified'; end if;
  update members set auth_user_id = uid
   where id = (select id from members where lower(email) = em and auth_user_id is null
               order by (status = 'active') desc, created_at limit 1)
  returning status::text into st;
  return coalesce(st, 'none');
end $$;
revoke all on function link_my_member() from public, anon;
grant execute on function link_my_member() to authenticated;
