-- 0039의 my_growth: 변수 total 과 열 total 이 겹쳐 오류가 나던 것을 별칭으로 바로잡는다.
set search_path = wmto;

create or replace function my_growth(p_weeks int default 12) returns jsonb
language plpgsql stable security definer set search_path = wmto as $$
declare me uuid := current_member_id(); items jsonb; total numeric; hist jsonb := '[]'::jsonb; i int; t numeric; sub_total numeric; avail numeric; avail2 numeric; joined timestamptz; cur record; prv record;
begin
  if me is null or current_member_role() <> 'mentor' then return null; end if;
  select created_at into joined from members where id = me;
  select jsonb_agg(jsonb_build_object('key', k, 'actual', round(actual, 2), 'target', round(target, 2), 'max', max_points, 'points', round(points, 1))), sum(points), sum(max_points)
    into items, sub_total, avail from growth_scores(me, now());
  total := case when avail > 0 then round(sub_total / avail * 100) else 0 end;
  for i in reverse greatest(1, least(p_weeks, 26)) - 1 .. 0 loop
    select sum(points), sum(max_points) into sub_total, avail2 from growth_scores(me, now() - make_interval(days => 7 * i));
    t := case when coalesce(avail2, 0) > 0 then round(sub_total / avail2 * 100) else 0 end;
    hist := hist || jsonb_build_object('weeks_ago', i, 'total', t);
  end loop;
  select gs.week_start, gs.total into cur from growth_snapshots gs where gs.member_id = me order by gs.week_start desc limit 1;
  select gs.week_start, gs.total into prv from growth_snapshots gs where gs.member_id = me and gs.week_start < cur.week_start order by gs.week_start desc limit 1;
  return jsonb_build_object('total', total, 'level', growth_level(total), 'items', coalesce(items, '[]'::jsonb), 'history', hist,
    'age_days', floor(extract(epoch from (now() - joined)) / 86400), 'grace', (now() - joined) < interval '90 days',
    'week', case when cur.week_start is null then null else jsonb_build_object('start', cur.week_start, 'total', cur.total, 'level', growth_level(cur.total), 'prev', prv.total,
      'delta', case when prv.total is null then null else cur.total - prv.total end) end);
end $$;
