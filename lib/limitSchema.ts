// 하루 사용 한도 저장소. 앱 계정(diet_app)은 표를 직접 못 보고 아래 함수들만 부를 수 있습니다.
export const LIMIT_SCHEMA = [
  `CREATE SCHEMA IF NOT EXISTS diet_usage`,
  `CREATE TABLE IF NOT EXISTS diet_usage.days (
     day date PRIMARY KEY, requests int NOT NULL DEFAULT 0, cost_usd numeric(12,6) NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS diet_usage.visitors (
     day date NOT NULL, visitor text NOT NULL, requests int NOT NULL DEFAULT 0, PRIMARY KEY (day, visitor))`,
  `ALTER TABLE diet_usage.days ADD COLUMN IF NOT EXISTS visitors int NOT NULL DEFAULT 0`,
  // 기능별 하루 합계 (누가 무엇을 넣었는지는 없음)
  `CREATE TABLE IF NOT EXISTS diet_usage.features (
     day date NOT NULL, name text NOT NULL, ok int NOT NULL DEFAULT 0, failed int NOT NULL DEFAULT 0,
     ms_total bigint NOT NULL DEFAULT 0, PRIMARY KEY (day, name))`,
  `CREATE OR REPLACE FUNCTION diet_usage.track(p_name text, p_ok boolean, p_ms int)
   RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
     INSERT INTO diet_usage.features AS f (day, name, ok, failed, ms_total)
       VALUES ((now() AT TIME ZONE 'Asia/Seoul')::date, left(p_name, 40), p_ok::int, (NOT p_ok)::int, p_ms)
       ON CONFLICT (day, name) DO UPDATE SET ok = f.ok + excluded.ok, failed = f.failed + excluded.failed, ms_total = f.ms_total + excluded.ms_total $$`,
  // 그날 행을 잠그고 확인·기록하므로 동시에 눌러도 한도를 넘지 않음. 하루는 한국 시간 0시부터
  `CREATE OR REPLACE FUNCTION diet_usage.reserve(p_visitor text, p_cost numeric, p_visitor_limit int, p_cost_limit numeric)
   RETURNS TABLE (status text, usage_day text) LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
   DECLARE d date := (now() AT TIME ZONE 'Asia/Seoul')::date; spent numeric; used int;
   BEGIN
     INSERT INTO diet_usage.days (day) VALUES (d) ON CONFLICT DO NOTHING;
     SELECT cost_usd INTO spent FROM diet_usage.days WHERE day = d FOR UPDATE;
     SELECT requests INTO used FROM diet_usage.visitors WHERE day = d AND visitor = p_visitor;
     IF coalesce(used, 0) >= p_visitor_limit THEN RETURN QUERY SELECT 'visitor'::text, d::text; RETURN; END IF;
     IF spent + p_cost > p_cost_limit THEN RETURN QUERY SELECT 'cost'::text, d::text; RETURN; END IF;
     UPDATE diet_usage.days SET requests = requests + 1, cost_usd = cost_usd + p_cost, visitors = visitors + (used IS NULL)::int WHERE day = d;
     INSERT INTO diet_usage.visitors AS v (day, visitor, requests) VALUES (d, p_visitor, 1)
       ON CONFLICT (day, visitor) DO UPDATE SET requests = v.requests + 1;
     DELETE FROM diet_usage.visitors WHERE day < d - 7;
     RETURN QUERY SELECT 'ok'::text, d::text;
   END $$`,
  `CREATE OR REPLACE FUNCTION diet_usage.settle(p_day text, p_delta numeric)
   RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
     UPDATE diet_usage.days SET cost_usd = greatest(0, cost_usd + p_delta) WHERE day = p_day::date $$`,
  `REVOKE ALL ON FUNCTION diet_usage.reserve(text, numeric, int, numeric), diet_usage.settle(text, numeric), diet_usage.track(text, boolean, int) FROM PUBLIC`,
];
export const LIMIT_GRANTS = [
  `GRANT USAGE ON SCHEMA diet_usage TO diet_app`,
  `GRANT EXECUTE ON FUNCTION diet_usage.reserve(text, numeric, int, numeric), diet_usage.settle(text, numeric), diet_usage.track(text, boolean, int) TO diet_app`,
];
