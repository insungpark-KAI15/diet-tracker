// 동의한 사용자의 음식 기록·사진 저장소. 앱 계정(diet_app)은 표를 읽을 수 없고 저장·삭제 함수만 부를 수 있습니다.
export const KEEP_DAYS = 180;
export const DAILY_PER_PERSON = 100;
export const DAILY_TOTAL = 2000;
/** 이 크기를 넘으면 사진은 빼고 기록만 저장, 두 배를 넘으면 저장하지 않음 (DB 용량 보호) */
export const PHOTO_STOP_BYTES = 200_000_000;

/** 문의 하루 한도. 같은 와이파이는 한 방문자로 보이므로 넉넉하게 */
export const INQUIRY_PER_VISITOR = 50;
export const INQUIRY_TOTAL = 300;
const INQUIRY_SHOT_STOP_BYTES = 100_000_000; // 넘으면 화면 사진은 빼고 저장

export const COLLECT_SCHEMA = [
  `CREATE SCHEMA IF NOT EXISTS diet_data`,
  `CREATE TABLE IF NOT EXISTS diet_data.records (
     id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, person uuid NOT NULL, consent_version int NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now(), meal text NOT NULL, input text NOT NULL, people int NOT NULL,
     ai jsonb NOT NULL, saved jsonb NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS records_person ON diet_data.records (person, created_at)`,
  `CREATE INDEX IF NOT EXISTS records_created ON diet_data.records (created_at)`,
  `CREATE TABLE IF NOT EXISTS diet_data.photos (
     record_id bigint PRIMARY KEY REFERENCES diet_data.records (id) ON DELETE CASCADE, jpeg bytea NOT NULL)`,
  // 문의: visitor는 하루 횟수 제한에만 쓰고 7일 뒤 비움
  `CREATE TABLE IF NOT EXISTS diet_data.inquiries (
     id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), visitor text,
     message text NOT NULL, contact text NOT NULL, context jsonb NOT NULL, shot bytea)`,
  `CREATE OR REPLACE FUNCTION diet_data.purge() RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
   DECLARE n int;
   BEGIN
     DELETE FROM diet_data.records WHERE created_at < now() - interval '${KEEP_DAYS} days';
     GET DIAGNOSTICS n = ROW_COUNT;
     DELETE FROM diet_data.inquiries WHERE created_at < now() - interval '${KEEP_DAYS} days';
     UPDATE diet_data.inquiries SET visitor = NULL WHERE visitor IS NOT NULL AND created_at < now() - interval '7 days';
     RETURN n;
   END $$`,
  // 접수번호를 돌려줌. 하루 한도를 넘으면 NULL
  `CREATE OR REPLACE FUNCTION diet_data.inquire(p_visitor text, p_message text, p_contact text, p_context jsonb, p_shot text)
   RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
   DECLARE rid bigint; since timestamptz := now() - interval '1 day';
   BEGIN
     PERFORM pg_advisory_xact_lock(hashtext('diet_data.inquire'));
     PERFORM diet_data.purge();
     IF (SELECT count(*) FROM diet_data.inquiries WHERE visitor = p_visitor AND created_at > since) >= ${INQUIRY_PER_VISITOR}
       OR (SELECT count(*) FROM diet_data.inquiries WHERE created_at > since) >= ${INQUIRY_TOTAL} THEN RETURN NULL; END IF;
     INSERT INTO diet_data.inquiries (visitor, message, contact, context, shot) VALUES (p_visitor, p_message, p_contact, p_context,
       CASE WHEN pg_total_relation_size('diet_data.inquiries') < ${INQUIRY_SHOT_STOP_BYTES} THEN decode(p_shot, 'base64') END) RETURNING id INTO rid;
     RETURN rid;
   END $$`,
  // 결과: ok / ok_no_photo(용량 때문에 사진 제외) / limit
  `CREATE OR REPLACE FUNCTION diet_data.save(p_person uuid, p_version int, p_meal text, p_input text, p_people int, p_ai jsonb, p_saved jsonb, p_photo text)
   RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
   DECLARE rid bigint; used bigint; since timestamptz := now() - interval '1 day';
   BEGIN
     PERFORM pg_advisory_xact_lock(hashtext('diet_data.save'));
     PERFORM diet_data.purge();
     used := pg_total_relation_size('diet_data.records') + pg_total_relation_size('diet_data.photos');
     IF used > ${PHOTO_STOP_BYTES * 2}
       OR (SELECT count(*) FROM diet_data.records WHERE person = p_person AND created_at > since) >= ${DAILY_PER_PERSON}
       OR (SELECT count(*) FROM diet_data.records WHERE created_at > since) >= ${DAILY_TOTAL} THEN RETURN 'limit'; END IF;
     INSERT INTO diet_data.records (person, consent_version, meal, input, people, ai, saved)
       VALUES (p_person, p_version, p_meal, p_input, p_people, p_ai, p_saved) RETURNING id INTO rid;
     IF p_photo IS NULL THEN RETURN 'ok'; END IF;
     IF used > ${PHOTO_STOP_BYTES} THEN RETURN 'ok_no_photo'; END IF;
     INSERT INTO diet_data.photos (record_id, jpeg) VALUES (rid, decode(p_photo, 'base64'));
     RETURN 'ok';
   END $$`,
  `CREATE OR REPLACE FUNCTION diet_data.forget(p_person uuid) RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
   DECLARE n int;
   BEGIN
     DELETE FROM diet_data.records WHERE person = p_person;
     GET DIAGNOSTICS n = ROW_COUNT;
     RETURN n;
   END $$`,
  `REVOKE ALL ON FUNCTION diet_data.purge(), diet_data.forget(uuid), diet_data.save(uuid, int, text, text, int, jsonb, jsonb, text), diet_data.inquire(text, text, text, jsonb, text) FROM PUBLIC`,
];
export const COLLECT_GRANTS = [
  `GRANT USAGE ON SCHEMA diet_data TO diet_app`,
  `GRANT EXECUTE ON FUNCTION diet_data.purge(), diet_data.forget(uuid), diet_data.save(uuid, int, text, text, int, jsonb, jsonb, text), diet_data.inquire(text, text, text, jsonb, text) TO diet_app`,
];
