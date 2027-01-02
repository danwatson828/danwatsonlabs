-- Do midseason trades deliver what the players' numbers say? (docs/evals/team-fit-v0.md)
-- Run in the NBA Analytics snapshot (DuckDB). One row per season of sums for a regression of a
-- team's margin after its midseason moves on its margin before, last season's margin, and the
-- change in its top-eight Game Score. Results: data/nba/trade_check.json ("all"). The "active"
-- rows add two filters: a player counts only if he had played for his team in the 25 days
-- before its first move, and an arrival only if his gap between teams was 25 days or less.
with pg as (
  select player_id, team_id, season, game_date as d,
    (pts + 0.4*fgm - 0.7*fga - 0.4*(fta-ftm) + 0.7*oreb + 0.3*dreb + stl + 0.7*ast + 0.7*blk
      - 0.4*pf - turnover)::decimal(8,2) as gs
  from v_player_games
  where game_type = 'regular' and season between 2001 and 2025 and not is_dnp and minutes_played > 0
),
tg as (
  select season, game_date as d, home_team_id as team_id, home_margin as m from v_games
  where game_type = 'regular' and season between 2003 and 2025 and home_margin is not null
  union all
  select season, game_date, visitor_team_id, -home_margin from v_games
  where game_type = 'regular' and season between 2003 and 2025 and home_margin is not null
),
st as (
  select player_id, team_id, season, min(d) as f, max(d) as l, count(*) as n
  from pg where season >= 2004 group by all
),
-- A move: 5+ games for one team, then 5+ for another, arriving December 10 to the end of February.
mv as (
  select b.player_id, b.season, a.team_id as from_t, b.team_id as to_t, b.f as d
  from st a join st b
    on a.player_id = b.player_id and a.season = b.season and a.team_id <> b.team_id and a.l < b.f
  where a.n >= 5 and b.n >= 5
    and ((month(b.f) = 12 and day(b.f) >= 10) or month(b.f) in (1, 2))
),
tm as (
  select season, team_id, min(d) as d0, max(d) as d1
  from (select season, from_t as team_id, d from mv union all select season, to_t, d from mv)
  group by all
),
-- The three seasons with short or shifted schedules are left out.
ts as (select distinct season, team_id from tg where season >= 2004 and season not in (2011, 2019, 2020)),
cut as (
  select ts.season, ts.team_id, coalesce(tm.d0, make_date(ts.season+1, 2, 10)) as d0,
    coalesce(tm.d1, make_date(ts.season+1, 2, 10)) as d1, tm.d0 is not null as moved
  from ts left join tm using (season, team_id)
),
-- The preseason projection, stood in for by three past seasons weighted 3-2-1.
prior as (
  select t.season, p.player_id,
    sum(case t.season-p.season when 1 then 3 when 2 then 2 else 1 end * p.s)
      / sum(case t.season-p.season when 1 then 3 when 2 then 2 else 1 end * p.n) as proj
  from (select distinct season from ts) t
  join (select player_id, season, sum(gs)::double as s, count(*) as n from pg group by all) p
    on p.season between t.season-3 and t.season-1
  group by all having sum(p.n) >= 15
),
ros as (
  select c.season, c.team_id, s.player_id, true as bef,
    not exists (select 1 from mv where mv.season = c.season and mv.player_id = s.player_id
                and mv.from_t = c.team_id) as aft
  from cut c join st s on s.season = c.season and s.team_id = c.team_id and s.f < c.d0 and s.n >= 5
  where not exists (select 1 from mv where mv.season = c.season and mv.player_id = s.player_id
                    and mv.to_t = c.team_id)
  union all
  select c.season, c.team_id, mv.player_id, false, true
  from cut c join mv on mv.season = c.season and mv.to_t = c.team_id
),
cur as (
  select r.season, r.team_id, r.player_id, r.bef, r.aft, count(pg.d) as n,
    coalesce(sum(pg.gs)::double, 0) as s
  from ros r join cut c using (season, team_id)
  left join pg on pg.player_id = r.player_id and pg.season = r.season and pg.d < c.d1
  group by all
),
-- Current Game Score, as in the app: the projection counts as 8 games.
val as (
  select cur.*, (8*coalesce(proj, 4.0) + s) / (8 + n) as v
  from cur left join prior using (season, player_id)
),
top as (
  select season, team_id, sum(case when rb <= 8 and bef then v else 0 end) as tb,
    sum(case when ra <= 8 and aft then v else 0 end) as ta
  from (
    select *,
      row_number() over (partition by season, team_id, bef order by v desc, player_id) as rb,
      row_number() over (partition by season, team_id, aft order by v desc, player_id) as ra
    from val)
  group by all
),
mar as (
  select c.season, c.team_id, c.moved,
    avg(tg.m) filter (where tg.d < c.d0) as b, count(*) filter (where tg.d < c.d0) as nb,
    avg(tg.m) filter (where tg.d >= c.d1) as a, count(*) filter (where tg.d >= c.d1) as na
  from cut c join tg using (season, team_id) group by all
),
ly as (select season+1 as season, team_id, avg(m) as p from tg group by all),
f as (
  select m.season, m.moved, m.b, ly.p, top.ta - top.tb as x, m.a as y
  from mar m join top using (season, team_id) join ly using (season, team_id)
  where nb >= 15 and na >= 15
)
select season, count(*) as n, count(*) filter (where moved) as moved, round(stddev(x), 2) as sdx,
  round(sum(b), 2), round(sum(p), 2), round(sum(x), 2), round(sum(y), 2),
  round(sum(b*b), 2), round(sum(b*p), 2), round(sum(b*x), 2), round(sum(b*y), 2),
  round(sum(p*p), 2), round(sum(p*x), 2), round(sum(p*y), 2),
  round(sum(x*x), 2), round(sum(x*y), 2), round(sum(y*y), 2)
from f group by season order by season
