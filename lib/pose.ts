// 운동 자세 그림: 관절 각도로 옆모습 사람을 그림 (그림 파일·저작권 없음)
export type Limb = { arm: [number, number]; leg: [number, number]; foot?: number };
/** 각도: 0 오른쪽, 90 아래, 180 왼쪽, -90 위. torso는 골반→어깨, near는 보는 쪽 팔다리 */
export type Pose = { torso: number; head?: number; near: Limb; far: Limb; prop?: "wall" };
export type Pt = [number, number];

const LEN = { torso: 26, head: 10, arm: [12, 12], leg: [18, 18], foot: 7 } as const;
export const VIEW = { w: 110, h: 92, ground: 86 } as const;
const LINE = 2.5; // 선 두께의 반

const go = ([x, y]: Pt, deg: number, len: number): Pt => [
  x + Math.cos((deg * Math.PI) / 180) * len,
  y + Math.sin((deg * Math.PI) / 180) * len,
];

export type Figure = { head: Pt; torso: Pt[]; near: { arm: Pt[]; leg: Pt[] }; far: { arm: Pt[]; leg: Pt[] }; wall: number | null };

/** 가장 낮은 점이 바닥에 닿고 가로로 가운데 오게 맞춤 */
export function figure(p: Pose): Figure {
  const hip: Pt = [0, 0];
  const shoulder = go(hip, p.torso, LEN.torso);
  const limb = (l: Limb) => {
    const elbow = go(shoulder, l.arm[0], LEN.arm[0]);
    const knee = go(hip, l.leg[0], LEN.leg[0]);
    const ankle = go(knee, l.leg[1], LEN.leg[1]);
    return { arm: [shoulder, elbow, go(elbow, l.arm[1], LEN.arm[1])], leg: [hip, knee, ankle, go(ankle, l.foot ?? 0, LEN.foot)] };
  };
  const near = limb(p.near);
  const far = limb(p.far);
  const head = go(shoulder, p.head ?? p.torso, LEN.head);
  const all = [hip, shoulder, head, ...near.arm, ...near.leg, ...far.arm, ...far.leg];
  const xs = all.map(([x]) => x);
  const hand = Math.max(near.arm[2][0], far.arm[2][0]);
  const dx = VIEW.w / 2 - (Math.min(...xs) + Math.max(...xs)) / 2;
  const dy = VIEW.ground - LINE - Math.max(...all.filter((q) => q !== head).map(([, y]) => y));
  const mv = ([x, y]: Pt): Pt => [Math.round((x + dx) * 10) / 10, Math.round((y + dy) * 10) / 10];
  const mvs = (l: { arm: Pt[]; leg: Pt[] }) => ({ arm: l.arm.map(mv), leg: l.leg.map(mv) });
  return { head: mv(head), torso: [mv(hip), mv(shoulder)], near: mvs(near), far: mvs(far), wall: p.prop === "wall" ? mv([hand, 0])[0] + LINE + 1 : null };
}

/** 함께 보여 줄 자세들의 그림 윗선: 누운 자세는 위 빈칸을 잘라 냄 (크기 비율은 같게) */
export function figureTop(poses: Pose[]): number {
  const ys = poses.flatMap((p) => {
    const f = figure(p);
    return [f.head, ...f.torso, ...f.near.arm, ...f.near.leg, ...f.far.arm, ...f.far.leg].map(([, y]) => y);
  });
  return Math.max(0, Math.floor(Math.min(...ys) - 8));
}
