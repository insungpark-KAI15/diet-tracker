// 맨몸 운동: 운동 자료, 오늘의 묶음, 시간·칼로리 계산 (AI 호출 없음)
import type { Pose } from "./pose";

/*
 * 칼로리 = MET × 몸무게(kg) × 시간(h). MET는 2024 Adult Compendium of Physical Activities 값을 그대로 씀
 *   Herrmann SD 외, J Sport Health Sci 2024;13(1):6-12, https://pacompendium.com (상업적 이용 가능, 출처 표시, 값 변경 금지)
 *   19~59세 기준이고 쉬는 시간을 포함한 대략치임
 */
export const MET = {
  "02056": 3.0, // Body weight resistance exercises (e.g., squat, lunge, push-up, crunch), general
  "02024": 2.8, // Calisthenics (e.g., curl ups, abdominal crunches, plank), light effort
  "02022": 3.8, // Calisthenics, moderate effort
  "17190": 3.8, // Walking, 2.8 to 3.4 mph, level, moderate pace, firm surface
} as const;

export const LEVELS = ["처음", "보통", "익숙함"] as const;
export type Level = (typeof LEVELS)[number];

/** 한 세트의 양. side면 좌우 각각 */
export type Dose = { sets: number; n: number; rest: number };
export type Exercise = {
  id: string;
  name: string;
  part: string;
  met: keyof typeof MET;
  unit: "회" | "초";
  side?: true;
  dose: Record<Level, Dose>;
  poses: [Pose, Pose];
  labels: [string, string];
  steps: string[];
  mistake: string;
  easier: string;
};

const dose = (a: [number, number, number], b: [number, number, number], c: [number, number, number]): Record<Level, Dose> => {
  const d = ([sets, n, rest]: [number, number, number]) => ({ sets, n, rest });
  return { 처음: d(a), 보통: d(b), 익숙함: d(c) };
};

// 각도: 0 오른쪽, 90 아래, 180 왼쪽, -90 위. 팔다리는 [윗마디, 아랫마디]
const stand: Pose = { torso: -90, near: { arm: [95, 85], leg: [90, 90] }, far: { arm: [85, 80], leg: [90, 90] } };
const lying = { torso: 180, head: 200 };
const bent: [number, number] = [-50, 50];

export const EXERCISES: Exercise[] = [
  {
    id: "march", name: "제자리 걷기", part: "준비 운동", met: "02022", unit: "초",
    dose: dose([1, 60, 20], [2, 60, 20], [3, 60, 20]),
    poses: [
      { torso: -90, near: { arm: [130, 50], leg: [0, 90] }, far: { arm: [50, -40], leg: [90, 90] } },
      { torso: -90, near: { arm: [50, -40], leg: [90, 90] }, far: { arm: [130, 50], leg: [0, 90] } },
    ],
    labels: ["한쪽 무릎 들기", "반대쪽 무릎 들기"],
    steps: ["허리를 펴고 섭니다.", "무릎을 골반 높이까지 번갈아 듭니다.", "팔을 앞뒤로 함께 흔듭니다.", "옆 사람과 말할 수 있을 정도의 빠르기로 합니다."],
    mistake: "상체가 뒤로 젖혀집니다. 배에 힘을 주고 무릎을 덜 올리세요.",
    easier: "무릎을 낮게 들고, 한 손으로 벽이나 의자를 짚습니다.",
  },
  {
    id: "squat", name: "스쿼트", part: "허벅지·엉덩이", met: "02056", unit: "회",
    dose: dose([2, 8, 60], [3, 12, 60], [4, 15, 60]),
    poses: [stand, { torso: -58, near: { arm: [5, 0], leg: [12, 108] }, far: { arm: [0, -4], leg: [16, 106] } }],
    labels: ["시작", "앉기"],
    steps: ["발을 어깨너비로 벌리고 발끝을 살짝 바깥으로 둡니다.", "의자에 앉듯이 엉덩이를 뒤로 빼며 내려갑니다.", "허벅지가 바닥과 비슷해질 만큼만, 편한 깊이까지 내려갑니다.", "발바닥 전체로 바닥을 밀며 일어섭니다."],
    mistake: "무릎이 안쪽으로 모입니다. 무릎이 발끝과 같은 방향을 보게 하세요.",
    easier: "뒤에 의자를 두고 살짝 앉았다가 일어섭니다.",
  },
  {
    id: "lunge", name: "뒤로 런지", part: "허벅지·엉덩이", met: "02056", unit: "회", side: true,
    dose: dose([2, 6, 60], [3, 8, 60], [3, 12, 60]),
    poses: [stand, { torso: -88, near: { arm: [130, 20], leg: [8, 90] }, far: { arm: [126, 20], leg: [102, 172], foot: 85 } }],
    labels: ["시작", "한 발 뒤로"],
    steps: ["두 발을 골반 너비로 두고 섭니다.", "한 발을 뒤로 크게 딛고 천천히 내려갑니다.", "뒤쪽 무릎이 바닥에 닿기 직전에 멈춥니다.", "앞발로 바닥을 밀며 처음 자세로 돌아옵니다."],
    mistake: "두 발이 한 줄에 놓여 흔들립니다. 발 사이를 골반 너비로 벌리세요.",
    easier: "벽이나 의자를 잡고, 반만 내려갑니다.",
  },
  {
    id: "bridge", name: "엉덩이 들기(브리지)", part: "엉덩이·허벅지 뒤", met: "02056", unit: "회",
    dose: dose([2, 10, 45], [3, 12, 45], [4, 15, 45]),
    poses: [
      { ...lying, near: { arm: [0, 0], leg: bent }, far: { arm: [0, 0], leg: bent } },
      { torso: 157, head: 190, near: { arm: [2, 0], leg: [-23, 73] }, far: { arm: [2, 0], leg: [-23, 73] } },
    ],
    labels: ["눕기", "엉덩이 들기"],
    steps: ["등을 대고 누워 무릎을 세웁니다.", "발뒤꿈치로 바닥을 밀며 엉덩이를 듭니다.", "어깨부터 무릎까지 일직선이 되면 1~2초 멈춥니다.", "천천히 내려옵니다."],
    mistake: "허리를 꺾어 높이 올립니다. 엉덩이에 힘을 주고 일직선에서 멈추세요.",
    easier: "엉덩이를 절반만 들어 올립니다.",
  },
  {
    id: "calf", name: "뒤꿈치 들기", part: "종아리", met: "02056", unit: "회",
    dose: dose([2, 10, 30], [3, 15, 30], [4, 20, 30]),
    poses: [
      { torso: -90, prop: "wall", near: { arm: [25, -25], leg: [90, 90] }, far: { arm: [25, -25], leg: [90, 90] } },
      { torso: -90, prop: "wall", near: { arm: [35, -15], leg: [90, 90], foot: 50 }, far: { arm: [35, -15], leg: [90, 90], foot: 50 } },
    ],
    labels: ["시작", "뒤꿈치 들기"],
    steps: ["벽을 가볍게 짚고 섭니다.", "뒤꿈치를 천천히 최대한 들어 올립니다.", "위에서 1초 멈춥니다.", "쿵 떨어뜨리지 말고 천천히 내립니다."],
    mistake: "반동으로 빠르게 튕깁니다. 올라갈 때와 내려올 때 모두 천천히 하세요.",
    easier: "의자에 앉아서 뒤꿈치를 듭니다.",
  },
  {
    id: "pushup", name: "푸시업", part: "가슴·팔", met: "02056", unit: "회",
    dose: dose([2, 5, 60], [3, 8, 60], [4, 12, 60]),
    poses: [
      { torso: -18, head: -18, near: { arm: [90, 90], leg: [162, 162], foot: 80 }, far: { arm: [90, 90], leg: [162, 162], foot: 80 } },
      { torso: -5, head: -8, near: { arm: [182, 90], leg: [175, 175], foot: 80 }, far: { arm: [182, 90], leg: [175, 175], foot: 80 } },
    ],
    labels: ["시작", "내려가기"],
    steps: ["손을 어깨보다 조금 넓게 짚고 몸을 일직선으로 만듭니다.", "팔꿈치를 몸에서 45도 정도 벌려 천천히 내려갑니다.", "가슴이 바닥에 가까워지면 멈춥니다.", "몸을 일직선으로 유지하며 밀어 올립니다."],
    mistake: "허리가 아래로 처집니다. 배와 엉덩이에 힘을 주세요.",
    easier: "무릎을 바닥에 대거나, 서서 벽을 짚고 합니다.",
  },
  {
    id: "superman", name: "엎드려 팔다리 들기(슈퍼맨)", part: "등·허리", met: "02024", unit: "회",
    dose: dose([2, 6, 45], [3, 10, 45], [3, 15, 45]),
    poses: [
      { torso: 0, head: -18, near: { arm: [0, 0], leg: [180, 180], foot: 180 }, far: { arm: [0, 0], leg: [180, 180], foot: 180 } },
      { torso: -12, head: -20, near: { arm: [-18, -18], leg: [194, 194], foot: 194 }, far: { arm: [-16, -16], leg: [192, 192], foot: 192 } },
    ],
    labels: ["엎드리기", "팔다리 들기"],
    steps: ["엎드려 팔을 앞으로 뻗습니다.", "팔과 다리를 바닥에서 조금만 듭니다.", "1~2초 멈춥니다.", "천천히 내립니다."],
    mistake: "고개를 뒤로 젖힙니다. 시선은 바닥을 보세요.",
    easier: "팔만 들거나 다리만 듭니다. 허리가 아프면 하지 마세요.",
  },
  {
    id: "plank", name: "플랭크", part: "배·몸통", met: "02024", unit: "초",
    dose: dose([2, 15, 45], [3, 30, 45], [3, 45, 45]),
    poses: [
      { torso: -6, head: -8, near: { arm: [90, 0], leg: [174, 174], foot: 80 }, far: { arm: [90, 0], leg: [174, 174], foot: 80 } },
      { torso: -16, head: -14, near: { arm: [90, 0], leg: [164, 196], foot: 196 }, far: { arm: [90, 0], leg: [164, 196], foot: 196 } },
    ],
    labels: ["버티기", "쉬운 자세: 무릎 대기"],
    steps: ["팔꿈치를 어깨 바로 아래에 둡니다.", "발끝으로 버티며 몸을 일직선으로 만듭니다.", "배에 힘을 주고 숨을 계속 쉽니다.", "자세가 무너지면 시간이 남아도 멈춥니다."],
    mistake: "엉덩이가 솟거나 허리가 처집니다. 머리부터 발뒤꿈치까지 일직선으로 만드세요.",
    easier: "무릎을 바닥에 대고 버팁니다.",
  },
  {
    id: "birddog", name: "네발 자세 팔다리 뻗기(버드독)", part: "몸통·등", met: "02024", unit: "회", side: true,
    dose: dose([2, 5, 30], [3, 8, 30], [3, 12, 30]),
    poses: [
      { torso: -13, head: -10, near: { arm: [90, 90], leg: [90, 180], foot: 180 }, far: { arm: [90, 90], leg: [90, 180], foot: 180 } },
      { torso: -13, head: -10, near: { arm: [90, 90], leg: [186, 186], foot: 100 }, far: { arm: [-8, -8], leg: [90, 180], foot: 180 } },
    ],
    labels: ["네발 자세", "반대쪽 팔다리 뻗기"],
    steps: ["손은 어깨 아래, 무릎은 골반 아래에 둡니다.", "한쪽 팔과 반대쪽 다리를 길게 뻗습니다.", "몸이 흔들리지 않게 2초 멈춥니다.", "돌아와 반대쪽도 합니다."],
    mistake: "다리를 높이 들어 허리가 꺾입니다. 다리는 몸통 높이까지만 드세요.",
    easier: "다리만 뻗고 두 손은 바닥에 둡니다.",
  },
  {
    id: "deadbug", name: "누워 팔다리 내리기(데드버그)", part: "배·몸통", met: "02024", unit: "회", side: true,
    dose: dose([2, 5, 45], [3, 8, 45], [3, 12, 45]),
    poses: [
      { ...lying, near: { arm: [-88, -88], leg: [-90, 0], foot: -80 }, far: { arm: [-94, -94], leg: [-86, 2], foot: -80 } },
      { ...lying, near: { arm: [-88, -88], leg: [-14, -10], foot: -80 }, far: { arm: [212, 205], leg: [-90, 0], foot: -80 } },
    ],
    labels: ["시작", "반대쪽 팔다리 내리기"],
    steps: ["누워서 팔을 천장으로 뻗고 무릎을 90도로 듭니다.", "허리를 바닥에 붙인 채 한쪽 팔과 반대쪽 다리를 내립니다.", "바닥에 닿기 전에 멈춥니다.", "돌아와 반대쪽도 합니다."],
    mistake: "허리가 바닥에서 뜹니다. 뜨기 직전까지만 내리세요.",
    easier: "팔은 그대로 두고 발끝만 바닥에 살짝 댔다가 돌아옵니다.",
  },
  {
    id: "crunch", name: "크런치", part: "배", met: "02056", unit: "회",
    dose: dose([2, 8, 45], [3, 12, 45], [4, 15, 45]),
    poses: [
      { ...lying, near: { arm: [-35, 190], leg: bent }, far: { arm: [-35, 190], leg: bent } },
      { torso: 208, head: 222, near: { arm: [5, 225], leg: bent }, far: { arm: [5, 225], leg: bent } },
    ],
    labels: ["눕기", "어깨 들기"],
    steps: ["누워 무릎을 세우고 손을 가슴에 모읍니다.", "숨을 내쉬며 어깨뼈가 뜰 만큼만 상체를 말아 올립니다.", "허리는 바닥에 붙여 둡니다.", "천천히 내려옵니다."],
    mistake: "목을 잡아당깁니다. 턱과 가슴 사이에 주먹 하나 공간을 두세요.",
    easier: "고개와 어깨만 살짝 듭니다. 목이 아프면 데드버그로 바꾸세요.",
  },
];

/** 걷기는 세트가 아니라 분으로 기록 */
export const WALK = {
  id: "walk", name: "걷기", met: "17190" as const,
  poses: [
    { torso: -87, near: { arm: [115, 80], leg: [62, 84], foot: -12 }, far: { arm: [65, 20], leg: [112, 128], foot: 40 } },
  ] as Pose[],
  tip: "시속 5km 정도, 조금 숨이 차지만 말은 할 수 있는 빠르기입니다. 시선은 앞을 보고 팔을 자연스럽게 흔드세요.",
};
export const WALK_MINUTES = [10, 20, 30];

export const exerciseById = (id: string) => EXERCISES.find((e) => e.id === id);

export const ROUTINES = [
  { name: "하체", ids: ["march", "squat", "lunge", "bridge", "calf"] },
  { name: "상체·몸통", ids: ["march", "pushup", "superman", "plank", "birddog"] },
  { name: "온몸", ids: ["march", "squat", "pushup", "deadbug", "crunch"] },
] as const;

export const DEFAULT_KG = 60;
const SEC_PER_REP = 3;

/** n세트 걸리는 시간(초). 쉬는 시간 포함 */
export function setSeconds(e: Pick<Exercise, "unit" | "side">, d: Dose, sets = d.sets): number {
  const work = (e.unit === "초" ? d.n : d.n * SEC_PER_REP) * (e.side ? 2 : 1);
  return sets * (work + d.rest);
}

export const burned = (met: keyof typeof MET, kg: number, seconds: number) => (MET[met] * kg * seconds) / 3600;

/** 운동 기록 한 줄: 하루에 운동마다 하나. kcal은 기록할 때의 몸무게로 계산해 둠 */
export type ExerciseLog = { date: string; id: string; name: string; sets?: number; amount?: string; minutes: number; kcal: number };

const r1 = (n: number) => Math.round(n * 10) / 10;

export function setLog(date: string, e: Exercise, level: Level, sets: number, kg: number): ExerciseLog {
  const d = e.dose[level];
  const sec = setSeconds(e, d, sets);
  return { date, id: e.id, name: e.name, sets, amount: amountText(e, d), minutes: r1(sec / 60), kcal: r1(burned(e.met, kg, sec)) };
}

export const MAX_WALK = 600;
export function walkLog(date: string, minutes: number, kg: number): ExerciseLog {
  return { date, id: WALK.id, name: WALK.name, minutes, kcal: r1(burned(WALK.met, kg, minutes * 60)) };
}

export const amountText = (e: Pick<Exercise, "unit" | "side">, d: Dose) => `${e.side ? "좌우 " : ""}${d.n}${e.unit}`;

/** 같은 날 같은 운동은 바꿔 넣음. next가 null이면 지움 */
export function putLog(logs: ExerciseLog[], date: string, id: string, next: ExerciseLog | null): ExerciseLog[] {
  const rest = logs.filter((l) => !(l.date === date && l.id === id));
  return next ? [...rest, next] : rest;
}

export function dayExercise(logs: ExerciseLog[], date: string) {
  const list = logs.filter((l) => l.date === date);
  const sum = (k: "minutes" | "kcal") => Math.round(list.reduce((s, l) => s + l[k], 0));
  return { list, minutes: sum("minutes"), kcal: sum("kcal") };
}

/** 오늘 한 묶음이 있으면 그것을, 없으면 마지막으로 한 묶음의 다음 것을 추천 */
export function suggestRoutine(logs: ExerciseLog[], date: string): number {
  // 두 묶음에 함께 든 운동(스쿼트 등)이 있어, 가장 많이 겹치는 묶음으로 봄
  const match = (d: string) => {
    const done = new Set(logs.filter((l) => l.date === d && l.id !== "march" && l.id !== WALK.id).map((l) => l.id));
    const hits = ROUTINES.map((r) => r.ids.filter((id) => done.has(id)).length);
    const best = Math.max(...hits);
    return best ? hits.indexOf(best) : -1;
  };
  const now = match(date);
  if (now >= 0) return now;
  const days = [...new Set(logs.filter((l) => l.date < date).map((l) => l.date))].sort().reverse();
  for (const d of days) {
    const i = match(d);
    if (i >= 0) return (i + 1) % ROUTINES.length;
  }
  return 0;
}

const TOO_LONG = 60; // 이보다 오래 걸어야 하면 몇 분인지 말하지 않음 (먹은 것을 운동으로 다 빼려 하지 않게)

/** 먹은 양에 맞춘 한마디. 운동으로 먹은 것을 지우라고 권하지 않음 */
export function intakeNote(kcal: number, goal: number, kg: number, isToday: boolean): string {
  if (kcal <= 0) return "식사를 기록하면 먹은 양과 함께 보여 드려요.";
  const over = Math.round(kcal - goal);
  if (over > 0) {
    const min = Math.ceil(over / burned(WALK.met, kg, 60) / 5) * 5;
    const walk = min <= TOO_LONG ? `걷기로 치면 약 ${min}분이에요.` : "하루 운동으로 다 쓰기는 어려운 양이에요.";
    return `목표보다 ${over.toLocaleString()}kcal 더 드셨어요. ${walk} 하루 넘긴 것은 괜찮으니 무리하지 말고 평소만큼만 하세요.`;
  }
  if (isToday && kcal < goal * 0.4) return "아직 적게 드셨어요. 기운이 없으면 먼저 가볍게 드시고 운동하세요.";
  return "목표 안에서 드셨어요. 오늘의 운동을 가볍게 해 보세요.";
}
