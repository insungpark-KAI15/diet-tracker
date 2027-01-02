import { figure, VIEW, type Pose, type Pt } from "@/lib/pose";

const pts = (p: Pt[]) => p.map((q) => q.join(",")).join(" ");

export function PoseFigure({ pose, label, top = 0 }: { pose: Pose; label: string; top?: number }) {
  const f = figure(pose);
  const limbs = (l: { arm: Pt[]; leg: Pt[] }) => (
    <>
      <polyline points={pts(l.leg)} />
      <polyline points={pts(l.arm)} />
    </>
  );
  return (
    <figure className="min-w-0 flex-1 text-center">
      <svg viewBox={`0 ${top} ${VIEW.w} ${VIEW.h - top}`} role="img" aria-label={label} className="mx-auto w-full max-w-44">
        <line x1={4} x2={VIEW.w - 4} y1={VIEW.ground} y2={VIEW.ground} className="stroke-gray-300 dark:stroke-gray-600" strokeWidth={1.5} />
        {f.wall !== null && (
          <line x1={f.wall} x2={f.wall} y1={4} y2={VIEW.ground} className="stroke-gray-300 dark:stroke-gray-600" strokeWidth={1.5} />
        )}
        <g fill="none" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round">
          <g className="stroke-emerald-300 dark:stroke-emerald-800">{limbs(f.far)}</g>
          <g className="stroke-emerald-600 dark:stroke-emerald-400">
            <polyline points={pts(f.torso)} strokeWidth={7} />
            {limbs(f.near)}
          </g>
        </g>
        <circle cx={f.head[0]} cy={f.head[1]} r={5.5} className="fill-emerald-600 dark:fill-emerald-400" />
      </svg>
      <figcaption className="text-xs text-gray-500">{label}</figcaption>
    </figure>
  );
}
