-- 영양 문서 조각. grams: 띄어쓰기를 없앤 본문의 2글자 조각 (lib/foodDb.ts 검색과 같은 방식)
CREATE TABLE IF NOT EXISTS doc_chunks (
  doc    text    NOT NULL,
  page   integer NOT NULL CHECK (page > 0),
  chunk  integer NOT NULL CHECK (chunk > 0),
  title  text    NOT NULL,
  url    text    NOT NULL,
  body   text    NOT NULL CHECK (length(body) > 0),
  grams  text[]  NOT NULL,
  PRIMARY KEY (doc, page, chunk)
);
CREATE INDEX IF NOT EXISTS doc_chunks_grams ON doc_chunks USING gin (grams);
