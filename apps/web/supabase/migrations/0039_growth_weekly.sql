-- 성장 지표 개편: 기준 기간을 최근 6개월로, 점수는 매주 월요일 새벽(한국시간)에 확정해 저장한다.
set search_path = wmto, public;

create table if not exists growth_snapshots (
  member_id uuid not null references members(id) on delete cascade,
  week_start date not null,
  total int not null,
  level text not null,
  items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  primary key (member_id, week_start)
);
alter table growth_snapshots enable row level security;
create policy growth_snapshots_self on growth_snapshots for select using (member_id = current_member_id());
create policy growth_snapshots_admin on growth_snapshots for select using (is_admin());
revoke insert, update, delete on growth_snapshots from anon, authenticated;

create or replace function growth_scores(p_member uuid, p_asof timestamptz default now())
returns table (k text, actual numeric, target numeric, max_points numeric, points numeric)
language plpgsql stable security definer set search_path = wmto as $$
declare
  ch uuid; joined timestamptz; scale numeric; win_start timestamptz;
  att_total numeric; att_me numeric; refs numeric; o2o numeric; vis numeric; svc numeric; lrn numeric; gra numeric;
begin
  select chapter_id, created_at into ch, joined from members where id = p_member;
  if joined is null then return; end if;
  -- 기준 기간은 최근 6개월(180일). 목표는 90일 기준치이고, 입회 후 기간(최대 180일)에 비례해 커진다.
  scale := greatest(0.3, least(2, (extract(epoch from (p_asof - joined)) / 86400.0) / 90.0));
  win_start := greatest(p_asof - interval '180 days', joined);

  select count(*) into att_total from events e where e.chapter_id = ch and e.start_at >= win_start and e.start_at < p_asof
     and not (exists (select 1 from absence_notices n where n.member_id = p_member and n.event_id = e.id)
              and not exists (select 1 from attendance a2 where a2.member_id = p_member and a2.event_id = e.id));
  select count(*) into att_me from attendance a join events e on e.id = a.event_id
   where a.member_id = p_member and e.chapter_id = ch and e.start_at >= win_start and e.start_at < p_asof;
  select count(*) into refs from referrals r where r.giver_id = p_member and r.created_at >= win_start and r.created_at < p_asof;
  select count(*) into o2o from one_to_ones o where o.status = 'confirmed' and (o.member_a = p_member or o.member_b = p_member) and o.held_at >= win_start and o.held_at < p_asof;
  select count(*) into vis from visitors v where v.invited_by = p_member and v.kind = 'guest' and v.status in ('attended', 'joined') and v.attended_at >= win_start and v.attended_at < p_asof;
  select count(*) into svc from mentoring_logs l where l.created_by = p_member and l.held_at >= win_start and l.held_at < p_asof;
  select count(*) into lrn from academy_completions c where c.member_id = p_member and c.completed_at >= win_start and c.completed_at < p_asof;
  lrn := lrn + coalesce((select sum(l.qty * case l.kind when 'scripture' then 1 when 'discipleship' then 2 when 'business' then 2 when 'book' then 2 else 1 end)
                          from learning_logs l where l.member_id = p_member and l.held_on >= win_start::date and l.held_on < p_asof::date + 1), 0);
  lrn := lrn + coalesce((select sum(e.learning_units) from attendance at join events e on e.id = at.event_id
                          where at.member_id = p_member and e.learning_units > 0 and e.start_at >= win_start and e.start_at < p_asof), 0);
  select count(*) into gra from gratitude x where x.from_member = p_member and x.created_at >= win_start and x.created_at < p_asof;
  svc := svc + (select count(*) * 2 from chapter_leaders where member_id = p_member)
            + (select count(*) from companions where buddy_id = p_member and started_at >= win_start and started_at < p_asof);

  k := 'attendance'; actual := case when att_total = 0 then 1 else att_me / att_total end; target := 0.9; max_points := 15;
  points := max_points * least(1, actual / target); return next;
  k := 'referrals'; actual := refs; target := 12 * scale; max_points := 20; points := max_points * least(1, actual / target); return next;
  k := 'one_to_one'; actual := o2o; target := 9 * scale; max_points := 15; points := max_points * least(1, actual / target); return next;
  k := 'visitors'; actual := vis; target := 2 * scale; max_points := 15; points := max_points * least(1, actual / target); return next;
  k := 'learning'; actual := lrn; target := 4 * scale; max_points := 10; points := max_points * least(1, actual / target); return next;
  k := 'gratitude'; actual := gra; target := 2 * scale; max_points := 10; points := max_points * least(1, actual / target); return next;
  k := 'service'; actual := svc; target := 2 * scale; max_points := 15; points := max_points * least(1, actual / target); return next;
end $$;

-- 주간 확정: 모든 활동 사업가의 점수를 저장(같은 주에 다시 돌리면 덮어씀). p_asof로 지난 주도 채울 수 있다.
create or replace function snapshot_growth(p_asof timestamptz default now()) returns int
language plpgsql security definer set search_path = wmto as $$
declare m record; ws date := (date_trunc('week', p_asof at time zone 'Asia/Seoul'))::date; n int := 0; sub numeric; av numeric; t int; it jsonb;
begin
  for m in select id from members where role = 'mentor' and status = 'active' loop
    select sum(points), sum(max_points), jsonb_agg(jsonb_build_object('key', k, 'actual', round(actual, 2), 'target', round(target, 2), 'max', max_points, 'points', round(points, 1)))
      into sub, av, it from growth_scores(m.id, p_asof);
    t := case when coalesce(av, 0) > 0 then round(sub / av * 100) else 0 end;
    insert into growth_snapshots (member_id, week_start, total, level, items) values (m.id, ws, t, growth_level(t), coalesce(it, '[]'::jsonb))
      on conflict (member_id, week_start) do update set total = excluded.total, level = excluded.level, items = excluded.items, created_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function snapshot_growth(timestamptz) from public, anon, authenticated;
grant execute on function snapshot_growth(timestamptz) to service_role;

-- 내 성장 지표: 지금 점수 + 이번 주 확정 점수와 지난주 대비 증감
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
  select week_start, total into cur from growth_snapshots where member_id = me order by week_start desc limit 1;
  select week_start, total into prv from growth_snapshots where member_id = me and week_start < cur.week_start order by week_start desc limit 1;
  return jsonb_build_object('total', total, 'level', growth_level(total), 'items', coalesce(items, '[]'::jsonb), 'history', hist,
    'age_days', floor(extract(epoch from (now() - joined)) / 86400), 'grace', (now() - joined) < interval '90 days',
    'week', case when cur.week_start is null then null else jsonb_build_object('start', cur.week_start, 'total', cur.total, 'level', growth_level(cur.total), 'prev', prv.total,
      'delta', case when prv.total is null then null else cur.total - prv.total end) end);
end $$;

create or replace function chapter_dashboard(p_chapter uuid) returns jsonb
language plpgsql stable security definer set search_path = wmto as $$
declare
  since timestamptz := now() - interval '90 days';
  weeks numeric := 90 / 7.0;
  n int; newm int; due int; ev int; att int; refs int; o2o int; vinv int; vatt int; vjoin int;
  open_cats jsonb; mem jsonb; lv jsonb; cname text;
begin
  if not (is_admin() or is_chapter_leader(p_chapter)) then raise exception 'forbidden'; end if;
  select name into cname from chapters where id = p_chapter;
  if cname is null then raise exception 'not found'; end if;

  select count(*) into n from members where chapter_id = p_chapter and role = 'mentor' and status = 'active';
  select count(*) into newm from members where chapter_id = p_chapter and role = 'mentor' and status = 'active' and created_at >= now() - interval '180 days';
  select count(*) into due from members where chapter_id = p_chapter and role = 'mentor' and status = 'active' and term_end <= current_date + 60;
  select count(*) into ev from events where chapter_id = p_chapter and start_at >= since and start_at < now();
  select count(*) into att from attendance a join events e on e.id = a.event_id join members m on m.id = a.member_id
   where e.chapter_id = p_chapter and e.start_at >= since and e.start_at < now() and m.chapter_id = p_chapter and m.role = 'mentor' and m.status = 'active';
  select count(*) into refs from referrals r join members m on m.id = r.giver_id
   where m.chapter_id = p_chapter and m.status = 'active' and r.created_at >= since;
  select count(*) into o2o from one_to_ones o join members m on m.id = o.member_a
   where m.chapter_id = p_chapter and o.status = 'confirmed' and o.held_at >= since;
  select count(*) filter (where created_at >= since), count(*) filter (where status in ('attended', 'joined') and attended_at >= since), count(*) filter (where status = 'joined' and attended_at >= since)
    into vinv, vatt, vjoin from visitors where chapter_id = p_chapter and kind = 'guest';

  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name_ko, 'group', g.name_ko) order by g.sort, c.sort, c.id), '[]'::jsonb) into open_cats
    from industry_categories c join industry_categories g on g.id = c.parent_id
   where c.active and not exists (
     select 1 from members m join mentor_profiles p on p.member_id = m.id
      where m.chapter_id = p_chapter and m.role = 'mentor' and m.status = 'active' and p.category_id = c.id);

  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'term_end', x.term_end, 'total', x.total, 'level', growth_level(x.total), 'weakest', x.weakest) order by x.total, x.name), '[]'::jsonb) into mem
    from (
      select m.id, m.name, m.term_end,
             coalesce((select gs.total from growth_snapshots gs where gs.member_id = m.id order by gs.week_start desc limit 1),
                      round((select sum(points) / nullif(sum(max_points), 0) * 100 from growth_scores(m.id))), 0) as total,
             (select k from growth_scores(m.id) order by points / max_points, k limit 1) as weakest
        from members m where m.chapter_id = p_chapter and m.role = 'mentor' and m.status = 'active') x;

  select jsonb_build_object(
    'peg', count(*) filter (where (e->>'level') = 'peg'), 'pole', count(*) filter (where (e->>'level') = 'pole'),
    'canvas', count(*) filter (where (e->>'level') = 'canvas'), 'lantern', count(*) filter (where (e->>'level') = 'lantern'))
    into lv from jsonb_array_elements(mem) e;

  return jsonb_build_object(
    'chapter', cname, 'size', n, 'cap', tent_cap(), 'new_members_6m', newm, 'renewal_due', due,
    'meetings', ev, 'attendance_rate', case when ev > 0 and n > 0 then round(att::numeric / (ev * n), 3) else null end,
    'referrals_per_member_week', case when n > 0 then round(refs / n / weeks, 2) else null end,
    'one_to_one_per_member_week', case when n > 0 then round(o2o * 2 / n / weeks, 2) else null end,
    'visitors_invited', vinv, 'visitors_attended', vatt, 'visitors_joined', vjoin,
    'conversion', case when vatt > 0 then round(vjoin::numeric / vatt, 2) else null end,
    'levels', lv, 'members', mem, 'open_categories', open_cats);
end $$;

-- 지난 12주 확정 점수를 채워 둔다(처음 한 번).
do $$ declare i int; begin for i in reverse 11 .. 0 loop perform snapshot_growth(now() - make_interval(days => 7 * i)); end loop; end $$;
