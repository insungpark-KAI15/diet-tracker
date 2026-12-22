import { z } from "zod";
import { DEFAULT_PROTEIN_MIN, targetsSchema, targetsText } from "@/lib/goal";
import { openGate } from "@/lib/limit";
import { missingKeyResponse } from "@/lib/llm";
import { initialState, MAX_ATTEMPTS, planGraph } from "@/lib/planGraph";
import { traced } from "@/lib/trace";
import {
  dayMealsSchema,
  formatDayReport,
  type CheckLog,
  type PlanEvent,
  type PlanResult,
  type PlanTotal,
} from "@/lib/schema";

// 생성→검증 루프가 최대 3번 돌 수 있어서 넉넉하게
export const maxDuration = 120;

const requestSchema = z.object({
  date: z.string().max(10),
  goal: z.number().positive().max(10000),
  meals: dayMealsSchema,
  recentFoods: z.array(z.string().max(60)).max(50).default([]),
  targets: targetsSchema.optional(),
});

// 진행 상황은 NDJSON(한 줄에 JSON 하나)으로 스트리밍 — 이벤트 형식은 PlanEvent
export async function POST(req: Request) {
  const body = requestSchema.safeParse(await req.json().catch(() => ({})));
  if (!body.success) {
    return Response.json({ error: body.error.issues[0]?.message ?? "잘못된 요청입니다." }, { status: 400 });
  }
  const missing = missingKeyResponse();
  if (missing) return missing;
  const gate = await openGate(req, "plan", body.data);
  if (gate.blocked) return gate.blocked;

  const { date, goal, meals, recentFoods, targets } = body.data;
  const report = `${formatDayReport(date, goal, meals)}
최근 먹은 음식: ${recentFoods.join(", ") || "없음"}
내일 목표: ${goal} kcal
${targetsText(goal, targets ?? { proteinMinG: DEFAULT_PROTEIN_MIN })}`;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: PlanEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      // 식단을 짜는 20~40초 동안 아무것도 안 보내면 연결이 끊길 수 있어 빈 줄을 보냄 (화면은 빈 줄을 건너뜀)
      const ping = () => {
        try {
          controller.enqueue(encoder.encode("\n"));
        } catch {
          clearInterval(timer); // 사용자가 이미 닫은 연결
        }
      };
      const timer = setInterval(ping, 5000);
      ping();
      const log: CheckLog[] = [];
      try {
        const { result, trace } = await traced("plan", async () => {
          let plan: PlanResult | null = null;
          let total: PlanTotal | null = null;
          // streamMode "updates": 노드가 끝날 때마다 { 노드이름: 바뀐 상태 } 를 받음
          for await (const update of await planGraph.stream(initialState(report, goal, targets), {
            streamMode: "updates",
            signal: req.signal,
          })) {
            if (update.generate) {
              plan = update.generate.plan ?? plan;
              send({ type: "generated", attempt: update.generate.attempt ?? log.length + 1 });
            }
            if (update.validate) {
              const entry = update.validate.log![0];
              total = update.validate.total ?? total;
              log.push(entry);
              send({
                type: "validated",
                attempt: entry.attempt,
                total: entry.total,
                issues: entry.issues,
                willRetry: entry.issues.length > 0 && entry.attempt < MAX_ATTEMPTS,
              });
            }
          }
          if (!plan || !total) throw new Error("빈 결과");
          return { plan, total };
        }, gate.settle);
        const last = log[log.length - 1];
        send({
          type: "done",
          result: {
            ...result.plan,
            total: result.total,
            check: { attempts: log.length, passed: last.issues.length === 0, log, trace },
          },
        });
      } catch (e) {
        console.error(e);
        send({ type: "error", error: "추천 식단을 만들지 못했습니다. 다시 시도해 주세요." });
      } finally {
        clearInterval(timer);
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache" },
  });
}
