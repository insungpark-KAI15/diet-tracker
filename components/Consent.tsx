"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { choose, forgetMe, loadConsent, type Choice, type Consent } from "@/lib/collect";

const btn = "rounded-lg border px-3 py-2 text-sm hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-gray-800";
const LABEL: Record<Choice, string> = { all: "음식 기록과 사진", records: "음식 기록만", none: "모으지 않음" };

/** undefined: 아직 확인 전, null: 아직 고르지 않음 */
function useConsent() {
  const [consent, setConsent] = useState<Consent | null | undefined>(undefined);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 외부 저장소에서 초기값을 한 번 불러오는 용도
    setConsent(loadConsent());
  }, []);
  return [consent, setConsent] as const;
}

// 처음 들어왔을 때 한 번 묻는 카드. 거절해도 기능 차이 없음
export function ConsentCard() {
  const [consent, setConsent] = useConsent();
  if (consent !== null) return null;
  return (
    <section aria-label="데이터 수집 동의" className="space-y-3 rounded-xl border-2 border-sky-400 p-4 text-sm">
      <h2 className="font-semibold">서비스 개선을 위해 음식 기록을 모아도 될까요?</h2>
      <ul className="list-disc space-y-1 pl-5 text-gray-600 dark:text-gray-300">
        <li>
          <b>목적:</b> AI가 틀린 음식과 양을 찾아 정확도를 높이는 데 씁니다.
        </li>
        <li>
          <b>음식 기록:</b> 입력한 글, AI 분석 결과, 고쳐서 저장한 값, 끼니
        </li>
        <li>
          <b>음식 사진(선택):</b> 분석에 쓴 음식 사진. AI가 사람 얼굴을 찾은 사진은 빼지만 놓칠 수 있으니 얼굴이 나오지 않게 찍어 주세요.
        </li>
        <li>
          <b>보관:</b> 이름·연락처 없이 무작위 번호로 구분해 미국에 있는 DB(Neon)에 6개월 보관한 뒤 지웁니다.
        </li>
        <li>
          동의하지 않아도 <b>모든 기능을 똑같이</b> 쓸 수 있고, 언제든 멈추거나 지울 수 있습니다. 만 14세 이상만 동의해 주세요.
        </li>
      </ul>
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["all", "기록과 사진 동의"],
            ["records", "기록만 동의"],
            ["none", "동의 안 함"],
          ] as const
        ).map(([c, t]) => (
          <button key={c} onClick={() => setConsent(choose(c))} className={btn}>
            {t}
          </button>
        ))}
      </div>
      <Link href="/privacy" className="text-xs text-gray-500 underline">
        자세히 보기
      </Link>
    </section>
  );
}

// 안내 페이지: 동의 바꾸기, 저장된 내 데이터 삭제
export function ConsentControls() {
  const [consent, setConsent] = useConsent();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  if (consent === undefined) return null;
  const now = consent?.choice ?? "none";

  async function remove() {
    if (!confirm("서비스 개선용으로 저장된 내 데이터를 모두 지울까요? 되돌릴 수 없습니다. 이 기기의 식단 기록은 그대로 남습니다.")) return;
    setBusy(true);
    try {
      const n = await forgetMe();
      setConsent(loadConsent());
      setMessage(n ? `${n}건을 지웠고, 더 이상 모으지 않습니다.` : "저장된 데이터가 없습니다. 더 이상 모으지 않습니다.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "지우지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <p>
        지금 설정: <b>{consent ? LABEL[now] : "아직 고르지 않음 (모으지 않음)"}</b>
      </p>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(LABEL) as Choice[]).map((c) => (
          <button
            key={c}
            disabled={busy || consent?.choice === c}
            onClick={() => {
              setConsent(choose(c));
              setMessage(c === "none" ? "이제 모으지 않습니다. 이미 저장된 데이터는 아래 버튼으로 지울 수 있어요." : "바꿨습니다.");
            }}
            className={btn}
          >
            {c === "none" ? "그만 모으기" : `${LABEL[c]} 동의`}
          </button>
        ))}
        <button disabled={busy} onClick={remove} className={`${btn} text-red-600`}>
          {busy ? "지우는 중…" : "저장된 내 데이터 삭제"}
        </button>
      </div>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
