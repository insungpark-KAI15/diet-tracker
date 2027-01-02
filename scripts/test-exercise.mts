// 맨몸 운동 테스트 (API 키·비용 없음)
// 실행: npx tsx scripts/test-exercise.mts
import assert from "node:assert/strict";
import {
  burned, dayExercise, EXERCISES, exerciseById, intakeNote, LEVELS, putLog, ROUTINES, setLog, setSeconds, suggestRoutine, WALK, walkLog, type ExerciseLog,
} from "../lib/exercise";
import { figure, figureTop, VIEW } from "../lib/pose";

// 1) 칼로리·시간: 65kg, 3.0 MET, 10분 = 32.5kcal
assert.equal(burned("02056", 65, 600), 32.5);
const squat = exerciseById("squat")!;
assert.equal(setSeconds(squat, squat.dose["보통"]), 3 * (12 * 3 + 60));
const lunge = exerciseById("lunge")!;
assert.equal(setSeconds(lunge, lunge.dose["처음"], 1), 6 * 3 * 2 + 60); // 좌우 각각
const plank = exerciseById("plank")!;
assert.equal(setSeconds(plank, plank.dose["처음"]), 2 * (15 + 45));

// 2) 자료: 묶음의 운동이 모두 있고, 수준이 오를수록 양이 줄지 않고, 설명이 빠지지 않음
assert.equal(new Set(EXERCISES.map((e) => e.id)).size, EXERCISES.length);
for (const r of ROUTINES) for (const id of r.ids) assert.ok(exerciseById(id), id);
for (const e of EXERCISES) {
  const work = LEVELS.map((l) => e.dose[l].sets * e.dose[l].n);
  assert.ok(work[0] < work[1] && work[1] < work[2], e.id);
  assert.ok(e.steps.length >= 3 && e.mistake && e.easier, e.id);
}

// 3) 그림: 화면을 벗어나지 않고 바닥에 닿음
for (const [id, p] of [...EXERCISES.flatMap((e) => e.poses.map((p) => [e.id, p] as const)), ...WALK.poses.map((p) => ["walk", p] as const)]) {
  const f = figure(p);
  const all = [f.head, ...f.torso, ...f.near.arm, ...f.near.leg, ...f.far.arm, ...f.far.leg];
  for (const [x, y] of all) assert.ok(x >= 2 && x <= VIEW.w - 2 && y >= 2 && y <= VIEW.ground, `${id} ${x},${y}`);
  assert.ok(Math.abs(Math.max(...all.filter((q) => q !== f.head).map(([, y]) => y)) - (VIEW.ground - 2.5)) < 0.2, id);
}

// 윗선을 잘라도 머리(반지름 5.5)와 팔다리가 남음
for (const e of EXERCISES) for (const p of e.poses) {
  const f = figure(p);
  const top = figureTop(e.poses);
  assert.ok(f.head[1] - 5.5 >= top, e.id);
  for (const [, y] of [...f.near.arm, ...f.near.leg, ...f.far.arm, ...f.far.leg]) assert.ok(y - 2.5 >= top, e.id);
}
assert.ok(figureTop(squat.poses) < 10);
assert.ok(figureTop(plank.poses) > 40);

// 4) 기록: 같은 날 같은 운동은 바꿔 넣고, 다른 날은 그대로, 0세트면 지움
const log = (date: string, id: string, sets = 1) => setLog(date, exerciseById(id)!, "보통", sets, 60);
let logs: ExerciseLog[] = [log("2027-01-01", "squat", 3)];
logs = putLog(logs, "2027-01-02", "squat", log("2027-01-02", "squat", 1));
logs = putLog(logs, "2027-01-02", "squat", log("2027-01-02", "squat", 2));
assert.deepEqual(logs.map((l) => [l.date, l.sets]), [["2027-01-01", 3], ["2027-01-02", 2]]);
logs = putLog(logs, "2027-01-02", "walk", walkLog("2027-01-02", 20, 60));
assert.deepEqual([dayExercise(logs, "2027-01-02").minutes, dayExercise(logs, "2027-01-02").kcal], [23, 86]); // 3.2분 9.6kcal + 20분 76kcal
assert.equal(putLog(logs, "2027-01-02", "squat", null).length, 2);

// 5) 추천: 처음은 하체, 다음 날은 다음 묶음, 오늘 시작한 묶음은 유지, 걷기·준비 운동만 한 날은 세지 않음
const D = "2027-01-02";
assert.equal(suggestRoutine([], D), 0);
assert.equal(suggestRoutine([log("2027-01-01", "squat"), log("2027-01-01", "lunge")], D), 1);
assert.equal(suggestRoutine([log("2027-01-01", "pushup"), log("2027-01-01", "plank")], D), 2);
assert.equal(suggestRoutine([log("2027-01-01", "crunch"), log("2027-01-01", "squat")], D), 0);
assert.equal(suggestRoutine([log("2027-01-01", "lunge"), log(D, "plank")], D), 1);
assert.equal(suggestRoutine([log("2026-12-30", "lunge"), log("2027-01-01", "march"), walkLog("2027-01-01", 10, 60)], D), 1);
assert.equal(suggestRoutine([log("2027-01-05", "lunge")], D), 0); // 나중 날짜는 보지 않음

// 6) 먹은 양 안내: 많이 넘겼을 때 몇 시간씩 걸으라고 하지 않음
assert.match(intakeNote(0, 2000, 60, true), /기록하면/);
assert.match(intakeNote(500, 2000, 60, true), /적게/);
assert.doesNotMatch(intakeNote(500, 2000, 60, false), /적게/);
assert.match(intakeNote(1800, 2000, 60, true), /목표 안/);
assert.match(intakeNote(2100, 2000, 60, true), /100kcal 더.*약 30분/);
assert.doesNotMatch(intakeNote(3000, 2000, 60, true), /\d+분/);
console.log("맨몸 운동 테스트 통과");
