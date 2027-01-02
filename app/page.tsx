"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ConsentCard } from "@/components/Consent";
import { CoachCard } from "@/components/CoachCard";
import { DocQaView } from "@/components/DocQaView";
import { DraftTable, EstimateNote, MANY_DISHES, ParseCheckNote, SharedMealNote, DbSourceNote } from "@/components/DraftTable";
import { EntryCard } from "@/components/EntryCard";
import { ExerciseView } from "@/components/ExerciseView";
import { GoalCalculator } from "@/components/GoalCalculator";
import { PlanCard } from "@/components/PlanCard";
import { StatsView } from "@/components/StatsView";
import { VoiceButton } from "@/components/VoiceButton";
import { WaterCard } from "@/components/WaterCard";
import { LabelButton, LabelPanel } from "@/components/LabelPanel";
import { useProducts } from "@/components/useProducts";
import { draftsFromParse, keepDraft, reshare, toItem, type DraftItem } from "@/lib/draft";
import { contribute, type Parsed } from "@/lib/collect";
import { dayExercise, type ExerciseLog, type Level } from "@/lib/exercise";
import { frequentFoods } from "@/lib/recent";
import { postJson, resizeImage } from "@/lib/image";
import { cachedAnswer, photoKey, rememberAnswer, type ParseAnswer } from "@/lib/photoCache";
import { mergeTranscript } from "@/lib/voice";
import { MEALS, sumNutrition, type FoodItem, type Meal, type MealEntry, type ParseCheck } from "@/lib/schema";
import { macroRange, macroTarget, targetsFor, type Profile } from "@/lib/goal";
import { addDays, loadEntries, loadExercise, loadGoal, loadLevel, loadProfile, saveEntries, saveExercise, saveGoal, saveLevel, saveProfile, todayStr } from "@/lib/storage";

type Tab = "기록" | "운동" | "통계" | "문서 Q&A";
const TAB_ICON: Record<Tab, string> = { 기록: "📝", 운동: "🏃", 통계: "📊", "문서 Q&A": "📚" };

export default function Home() {
  const [tab, setTab] = useState<Tab>("기록");
  const [entries, setEntries] = useState<MealEntry[]>([]);
  const [goal, setGoal] = useState(2000);
  const [goalText, setGoalText] = useState("2000");
  // 목표 계산기: 열림 여부, 마지막으로 쓴 신체 정보
  const [calcOpen, setCalcOpen] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [exercise, setExercise] = useState<ExerciseLog[]>([]);
  const [level, setLevel] = useState<Level>("처음");
  const [date, setDate] = useState("");
  const [today, setToday] = useState("");
  const [meal, setMeal] = useState<Meal>("아침");
  const [text, setText] = useState("");
  // 음성 입력: 말하는 중간 결과, 오류 안내
  const [heard, setHeard] = useState("");
  const [voiceError, setVoiceError] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftItem[] | null>(null);
  const [parseCheck, setParseCheck] = useState<ParseCheck | null>(null);
  // 사진이 여러 명 상차림일 때: AI 추정 인원, 현재 나눈 인원
  const [samePhoto, setSamePhoto] = useState(false); // 같은 사진이라 저장해 둔 결과를 보여 줌
  const [share, setShare] = useState<{ estimated: number; people: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // 고치기 전 AI 결과 (동의한 사람만, 저장할 때 고친 값과 함께 보냄)
  const parsed = useRef<Parsed | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // localStorage는 브라우저에만 있으므로 마운트 후 1회 로드 (서버 렌더와 hydration 불일치 방지)
  useEffect(() => {
    const g = loadGoal();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 외부 저장소에서 초기값을 한 번 불러오는 용도
    setEntries(loadEntries());
    setGoal(g);
    setGoalText(String(g));
    setProfile(loadProfile());
    setExercise(loadExercise());
    setLevel(loadLevel());
    const t = todayStr();
    setToday(t);
    setDate(t);
  }, []);

  const dayEntries = useMemo(
    () => entries.filter((e) => e.date === date).sort((a, b) => MEALS.indexOf(a.meal) - MEALS.indexOf(b.meal)),
    [entries, date],
  );
  // 내일 추천이 메뉴를 반복하지 않도록 최근 3일간 먹은 음식 이름
  const recentFoods = useMemo(() => {
    const from = date ? addDays(date, -2) : "";
    const names = entries.filter((e) => e.date >= from && e.date <= date).flatMap((e) => e.items.map((i) => i.name));
    return [...new Set(names)].slice(0, 50);
  }, [entries, date]);
  // 자주 먹은 음식 (최근 30일, 많이 먹은 순) — 누르면 AI 없이 바로 추가
  const frequent = useMemo(
    () => frequentFoods(entries, { from: today ? addDays(today, -30) : "", limit: 8 }),
    [entries, today],
  );
  const dayTotal = useMemo(() => sumNutrition(dayEntries.flatMap((e) => e.items)), [dayEntries]);
  // 목표 칼로리 기준 탄단지 범위(한국인 영양소 섭취기준)와 AI에 넘길 개인 목표
  const targets = useMemo(() => targetsFor(goal, profile), [goal, profile]);
  const range = useMemo(() => macroRange(goal), [goal]);
  const mine = useMemo(() => (profile ? macroTarget(goal, profile) : null), [goal, profile]);
  const isToday = date === today;
  const moved = useMemo(() => dayExercise(exercise, date), [exercise, date]);

  async function analyze() {
    if (loading) return; // Enter 연타로 중복 요청 방지
    setError("");
    // 직접 입력·자주 먹은 음식으로 넣은 줄은 남기고, 이전 분석 결과만 새 결과로 바꿈
    const kept = (draft ?? []).filter((d) => d.keep);
    setDraft(kept.length ? kept : null);
    setShare(null);
    setSamePhoto(false);
    parsed.current = null;
    if (!text.trim() && !photo) return setError("먹은 음식을 입력하거나 사진을 올려 주세요.");
    setLoading(true);
    try {
      const key = photo ? await photoKey(photo, text).catch(() => null) : null;
      const before = key ? cachedAnswer(key) : undefined;
      const data =
        before ??
        (await postJson<ParseAnswer>("/api/parse", { text: text.trim() || undefined, image: photo ?? undefined }));
      if (key && !before) rememberAnswer(key, data);
      setSamePhoto(!!before);
      const drafts = draftsFromParse(data.items, data.check);
      const people = data.people ?? 1;
      parsed.current = { input: text.trim(), photo, people, person: data.person !== false, items: data.items };
      // 여러 명 상차림이면 기본으로 1인분만 기록 (인원은 안내 상자에서 바꿀 수 있음)
      setDraft([...kept, ...(people > 1 ? reshare(drafts, 1, people) : drafts)]);
      // AI가 1명으로 봤어도 사진에 음식이 많으면 인원을 물어봄 (기본은 혼자, 나누지 않음)
      const many = !!photo && data.items.length >= MANY_DISHES;
      setShare(people > 1 || many ? { estimated: people, people } : null);
      setParseCheck(data.check ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "분석 실패");
    } finally {
      setLoading(false);
    }
  }

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    setError("");
    parsed.current = null;
    setDraft((d) => (d?.some((x) => x.keep) ? d.filter((x) => x.keep) : null));
    try {
      setPhoto(await resizeImage(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : "사진을 열 수 없습니다.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }


  function saveDraft() {
    const items = (draft ?? []).filter((it) => it.name.trim());
    if (items.length === 0) return;
    const entry: MealEntry = {
      id: crypto.randomUUID(),
      date,
      meal,
      input: text.trim() || (photo ? "📷 사진" : items.map((i) => i.name).join(", ")),
      items: items.map(toItem),
      createdAt: Date.now(),
    };
    const next = [...entries, entry];
    setEntries(next);
    saveEntries(next);
    if (parsed.current) void contribute(parsed.current, meal, items);
    parsed.current = null;
    setDraft(null);
    setShare(null);
    setText("");
    setPhoto(null);
  }

  // 라벨로 등록한 제품: 지금 고른 끼니에 바로 기록
  function addProductEntry(item: FoodItem) {
    const next: MealEntry[] = [
      ...entries,
      { id: crypto.randomUUID(), date, meal, input: item.original, items: [item], createdAt: Date.now() },
    ];
    setEntries(next);
    saveEntries(next);
  }

  const products = useProducts({ date, meal, onItem: addProductEntry });

  function updateEntry(next: MealEntry) {
    const list = entries.map((e) => (e.id === next.id ? next : e));
    setEntries(list);
    saveEntries(list);
  }

  function removeEntry(id: string) {
    if (!confirm("이 기록을 삭제할까요?")) return;
    const next = entries.filter((e) => e.id !== id);
    setEntries(next);
    saveEntries(next);
  }

  const pct = goal > 0 ? Math.min(100, Math.round((dayTotal.calories / goal) * 100)) : 0;
  const macroKcal = dayTotal.carbs_g * 4 + dayTotal.protein_g * 4 + dayTotal.fat_g * 9 || 1;

  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6 space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex items-center gap-3">
          <a href="https://imaorol.cloud" target="_blank" rel="noopener" className="shrink-0">
            <picture>
              <source srcSet="/logo-dark.svg" media="(prefers-color-scheme: dark)" />
              <img src="/logo.svg" alt="imaorol 홈페이지" width={111} height={38} />
            </picture>
          </a>
          <div>
            <h1 className="text-xl font-bold leading-tight">imaorol 식단 기록</h1>
            <p className="text-xs text-gray-500">한국인의 밥상을 이해하는 AI</p>
            <p lang="en" className="text-xs text-gray-500">AI that understands the Korean table</p>
          </div>
        </div>
        <input
          type="date"
          value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          className="rounded border px-2 py-1"
        />
      </header>

      <nav className="grid grid-cols-4 rounded-xl border p-1 text-xs sm:text-sm">
        {(Object.keys(TAB_ICON) as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-lg py-1.5 font-medium ${tab === t ? "brand-fill" : "text-gray-500"}`}
          >
            {TAB_ICON[t]} {t}
          </button>
        ))}
      </nav>

      {tab === "기록" && <ConsentCard />}
      {tab === "문서 Q&A" ? (
        <DocQaView />
      ) : tab === "운동" ? (
        date && (
          <ExerciseView
            key={date}
            date={date}
            isToday={isToday}
            logs={exercise}
            onChange={(next) => {
              setExercise(next);
              saveExercise(next);
            }}
            level={level}
            onLevel={(l) => {
              setLevel(l);
              saveLevel(l);
            }}
            profile={profile}
            intake={Math.round(dayTotal.calories)}
            goal={goal}
            onSetProfile={() => {
              setTab("기록");
              setCalcOpen(true);
            }}
          />
        )
      ) : tab === "통계" ? (
        date && (
          <StatsView
            entries={entries}
            goal={goal}
            endDate={date}
            onPickDate={(d) => {
              setDate(d);
              setTab("기록");
            }}
          />
        )
      ) : (
        <>
          {/* 하루 요약 */}
          <section className="rounded-xl border p-4 space-y-3">
            <div className="flex items-end justify-between">
              <div>
                <div className="text-sm text-gray-500">{isToday ? "오늘" : `${date.slice(5).replace("-", "/")}`} 섭취</div>
                <div className="text-3xl font-bold">
                  {dayTotal.calories.toLocaleString()} <span className="text-base font-normal">/ {goal} kcal</span>
                </div>
              </div>
              <label className="text-sm text-gray-500">
                목표{" "}
                <input
                  inputMode="numeric"
                  value={goalText}
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, "");
                    setGoalText(v);
                    const g = Number(v);
                    if (g > 0) {
                      setGoal(g);
                      saveGoal(g);
                    }
                  }}
                  onBlur={() => setGoalText(String(goal))}
                  className="w-20 rounded border px-1 py-0.5 text-right"
                />
                <button
                  onClick={() => setCalcOpen((o) => !o)}
                  className="ml-1 rounded border px-1.5 py-0.5 text-xs"
                  title="키·몸무게·활동량으로 목표 칼로리 계산"
                >
                  🎯 계산
                </button>
              </label>
            </div>
            {calcOpen && (
              <GoalCalculator
                initial={profile}
                onClose={() => setCalcOpen(false)}
                onApply={(g, p) => {
                  setGoal(g);
                  setGoalText(String(g));
                  saveGoal(g);
                  setProfile(p);
                  saveProfile(p);
                  setCalcOpen(false);
                }}
              />
            )}
            <div className="h-3 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800">
              <div
                className={`h-full ${dayTotal.calories > goal ? "bg-red-500" : "brand-bar"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="text-right text-xs text-gray-500">
              {dayTotal.calories > goal
                ? `목표보다 ${(dayTotal.calories - goal).toLocaleString()} kcal 초과`
                : `${(goal - dayTotal.calories).toLocaleString()} kcal 남음`}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-sm">
              {(
                [
                  ["탄수화물", dayTotal.carbs_g, dayTotal.carbs_g * 4, "carbs"],
                  ["단백질", dayTotal.protein_g, dayTotal.protein_g * 4, "protein"],
                  ["지방", dayTotal.fat_g, dayTotal.fat_g * 9, "fat"],
                ] as const
              ).map(([label, g, kcal, k]) => (
                <div key={label} className="rounded-lg bg-gray-100 p-2 dark:bg-gray-800">
                  <div className="text-gray-500">{label}</div>
                  <div className="font-semibold">{g}g</div>
                  <div className="text-xs text-gray-500">{Math.round((kcal / macroKcal) * 100)}%</div>
                  {mine ? (
                    <div className="text-[11px] text-gray-500" title={`적정 범위 ${range[k][0]}~${range[k][1]}g (한국인 영양소 섭취기준)`}>
                      내 기준
                      <br />
                      {mine.grams[k]}g · {mine.pct[k]}%
                    </div>
                  ) : (
                    <div className="text-[11px] text-gray-400" title="목표 칼로리 기준 권장 범위 (한국인 영양소 섭취기준)">
                      일반 {range[k][0]}~{range[k][1]}g
                    </div>
                  )}
                </div>
              ))}
            </div>
            {!mine && !calcOpen && (
              <button onClick={() => setCalcOpen(true)} className="w-full rounded-lg border border-emerald-400 py-2 text-sm">
                🎯 키·몸무게·나이로 내게 맞는 탄단지 기준 잡기
              </button>
            )}
          </section>

          {date && (
            <WaterCard date={date} profile={profile} dayEntries={dayEntries} products={products} onSetProfile={() => setCalcOpen(true)} />
          )}

          <button onClick={() => setTab("운동")} className="flex w-full items-center justify-between gap-2 rounded-xl border p-4 text-left text-sm">
            <span>
              🏃 운동{" "}
              {moved.list.length > 0 ? (
                <b>
                  {moved.minutes}분 · 약 {moved.kcal.toLocaleString()} kcal
                </b>
              ) : (
                <span className="text-gray-500">집에서 하는 맨몸 운동 보기</span>
              )}
            </span>
            <span aria-hidden>→</span>
          </button>

          {/* 입력 */}
          <section className="rounded-xl border p-4 space-y-3">
            <div className="flex gap-2">
              {MEALS.map((m) => (
                <button
                  key={m}
                  onClick={() => setMeal(m)}
                  className={`rounded-full px-3 py-1 text-sm border ${meal === m ? "brand-fill" : ""}`}
                >
                  {m}
                </button>
              ))}
            </div>

            {photo && (
              <div className="relative w-fit">
                {/* eslint-disable-next-line @next/next/no-img-element -- 로컬 data URL 미리보기 */}
                <img src={photo} alt="올린 식사 사진" className="max-h-48 rounded-lg border" />
                <button
                  onClick={() => {
                    setPhoto(null);
                    setDraft(null);
                    parsed.current = null;
                  }}
                  className="absolute right-1 top-1 rounded-full bg-black/60 px-2 text-sm text-white"
                  aria-label="사진 지우기"
                >
                  ✕
                </button>
              </div>
            )}

            <div className="flex gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => pickPhoto(e.target.files?.[0])}
              />
              <button
                onClick={() => fileRef.current?.click()}
                disabled={loading}
                className="rounded border px-3 py-2 disabled:opacity-50"
                title="사진으로 기록"
                aria-label="사진으로 기록"
              >
                📷
              </button>
              <VoiceButton
                disabled={loading}
                onText={(said) => setText((t) => mergeTranscript(t, said))}
                onInterim={setHeard}
                onError={setVoiceError}
              />
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && analyze()}
                placeholder={photo ? "메모 (선택): 예) 밥 반공기만 먹음" : "예: 간장1 특란5 버터1 밥1"}
                className="min-w-0 flex-1 rounded border px-3 py-2"
              />
              <button
                onClick={analyze}
                disabled={loading}
                className="rounded brand-fill px-4 py-2 font-medium disabled:opacity-50"
              >
                {loading ? "분석 중…" : "분석"}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500">
              <LabelButton products={products} from="food">
                🏷️ 포장 라벨 찍기
              </LabelButton>
              <span>편의점 도시락·삼각김밥·과자처럼 영양성분표가 있는 제품</span>
            </div>
            <LabelPanel products={products} place="food" />
            {heard && (
              <div role="status" className="text-sm text-gray-500">
                🎤 {heard}…
              </div>
            )}
            {voiceError && <div className="text-sm text-amber-600">{voiceError}</div>}
            {frequent.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 text-xs">
                <span className="text-gray-500">⭐ 자주 먹은 음식</span>
                {frequent.map((f) => (
                  <button
                    key={f.name}
                    onClick={() => {
                      // 새 목록을 시작하면 이전 분석의 안내는 지움
                      if (!draft) {
                        setParseCheck(null);
                        setShare(null);
                      }
                      setDraft((d) => [...(d ?? []), keepDraft(f.item)]);
                    }}
                    title={`${f.item.quantity}${f.item.unit} · ${Math.round(f.item.calories)}kcal · 최근 30일 ${f.count}번`}
                    className="rounded-full border px-2 py-0.5 hover:bg-gray-100 dark:hover:bg-gray-800"
                  >
                    {f.name} <span className="text-gray-400">{Math.round(f.item.calories)}</span>
                  </button>
                ))}
              </div>
            )}
            {error && <p className="text-sm text-red-600">{error}</p>}

            {draft && (
              <div className="space-y-2">
                {share && (
                  <SharedMealNote
                    estimated={share.estimated}
                    people={share.people}
                    count={draft.length}
                    onChange={(n) => {
                      setDraft((d) => d && reshare(d, share.people, n));
                      setShare({ ...share, people: n });
                    }}
                  />
                )}
                <DraftTable items={draft} onChange={setDraft} />
                <EstimateNote items={draft} />
                {samePhoto && (
                  <p className="text-xs text-gray-500">
                    📷 전에 분석한 사진과 같아서 그때 결과를 그대로 보여 드려요. 음식이 다르면 메모에 이름을 적고 다시 분석해 주세요.
                  </p>
                )}
                <DbSourceNote items={draft} />
                {parseCheck && <ParseCheckNote check={parseCheck} />}
                <div className="flex items-center justify-between">
                  <span className="text-sm">합계 {sumNutrition(draft).calories} kcal</span>
                  <button
                    onClick={saveDraft}
                    disabled={draft.length === 0}
                    className="rounded brand-fill px-4 py-2 font-medium disabled:opacity-50"
                  >
                    {meal}에 저장
                  </button>
                </div>
              </div>
            )}
          </section>

          {date && <CoachCard date={date} goal={goal} targets={targets} dayEntries={dayEntries} />}
          {date && (
            <PlanCard date={date} goal={goal} targets={targets} dayEntries={dayEntries} recentFoods={recentFoods} />
          )}

          {/* 기록 */}
          <section className="space-y-3">
            {dayEntries.length === 0 && <p className="text-center text-sm text-gray-500">이 날의 기록이 없습니다.</p>}
            {dayEntries.map((e) => (
              <EntryCard key={e.id} entry={e} onSave={updateEntry} onDelete={() => removeEntry(e.id)} />
            ))}
          </section>
        </>
      )}
    </main>
  );
}
