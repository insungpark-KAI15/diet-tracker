import type { Metadata } from "next";
import Link from "next/link";
import { ConsentControls } from "@/components/Consent";

export const metadata: Metadata = { title: "내 정보는 어떻게 쓰이나요 | imaorol 식단 기록" };

// 저장·전송 방식을 바꾸면 이 안내도 함께 고칠 것 (lib/storage.ts, lib/collect.ts, lib/collectSchema.ts, lib/limitSchema.ts, lib/trace.ts, app/api)
const SECTIONS: [string, string[]][] = [
  [
    "📱 이 기기에 저장",
    [
      "식사·물·운동 기록, 저장한 제품, 목표, 나이·키·체중, 받은 AI 코멘트와 추천, 최근 사진의 분석 결과(사진 제외)는 지금 쓰는 브라우저에 저장됩니다. 저희는 아래에서 동의하신 항목 말고는 볼 수 없습니다.",
      "다른 기기와 공유되지 않고, 브라우저의 사이트 데이터를 지우면 함께 사라져 되살릴 수 없습니다. 여럿이 쓰는 기기라면 다 쓴 뒤 지워 주세요.",
    ],
  ],
  [
    "🤖 AI 기능을 쓸 때 보내는 것",
    [
      "입력한 음식 글, 음식·라벨 사진, 문서 질문을 Anthropic(미국)의 AI인 Claude로 보냅니다. AI 코치와 내일 추천에는 그날의 식사 기록, 최근 먹은 음식, 목표 칼로리, 단백질 목표와 탄단지 비율(신체 정보를 넣었다면 그것으로 계산)과 감량·유지·증량 목표도 보냅니다.",
      "나이·키는 보내지 않습니다. Anthropic은 자체 정책에 따라 일정 기간 보관할 수 있습니다.",
      "얼굴, 이름, 연락처, 병력처럼 민감한 내용은 사진이나 글에 넣지 말아 주세요.",
    ],
  ],
  [
    "🎤 음성 입력",
    ["브라우저의 음성 인식 기능을 씁니다. 브라우저에 따라 음성이 구글이나 애플 등 브라우저 회사의 서버로 전송될 수 있습니다. 저희는 음성을 받지 않습니다."],
  ],
  [
    "💬 문의하기",
    [
      "문의하기를 눌러 보내면 적은 내용과 연락처(선택), 화면 사진(뺄 수 있음), 최근 오류 내용, 주소와 화면 크기, 브라우저 종류를 문의 처리에만 쓰려고 저장합니다. 화면에 식단이나 신체 정보가 보이면 사진에도 담기니 보내기 전에 확인해 주세요.",
      "하루 횟수를 제한하려고 접속 주소를 바꾼 값(해시)을 7일간 함께 두고, 문의는 미국에 있는 DB(Neon)에 6개월 보관한 뒤 지웁니다. 먼저 지우고 싶으면 접수번호를 적어 다시 문의해 주세요.",
    ],
  ],
  [
    "🔢 동의와 상관없이 저장하는 것",
    [
      "하루 사용 한도를 세기 위해 AI 사용 횟수를 저장합니다. 방문자는 접속 주소(IP)를 알아볼 수 없게 바꾼 값(해시)으로 구분하고, 7일이 지난 기록은 이후 AI 기능이 쓰일 때 자동으로 지웁니다. 하루 전체의 이용자 수, 기능별 사용 횟수·실패 횟수·걸린 시간, 비용 합계는 누구인지 알 수 없는 숫자로 계속 보관합니다.",
      "서버 로그에는 기능 이름, 걸린 시간, 비용, 오류 내용이 남습니다. 오류 내용에 입력한 글의 일부가 섞일 수 있습니다. 서버를 운영하는 Vercel에는 접속 IP 같은 기본 접속 기록이 남을 수 있습니다.",
      "광고나 방문 분석용 추적 도구는 쓰지 않습니다.",
    ],
  ],
];

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-5 p-4 sm:p-6">
      <Link href="/" className="text-sm underline">
        ← 식단 기록으로
      </Link>
      <h1 className="text-xl font-bold">내 정보는 어떻게 쓰이나요</h1>
      <section className="space-y-2 rounded-xl border-2 border-sky-400 p-4 text-sm">
        <h2 className="font-semibold">🙋 동의한 분만: 서비스 개선용 데이터</h2>
        <p>
          <b>모으는 것:</b> 음식 분석 후 저장할 때의 입력한 글, AI 분석 결과, 고쳐서 저장한 값, 끼니, 저장한 시각, 상차림 인원.
          사진까지 동의하면 분석에 쓴 음식 사진(크기를 줄이고 위치 같은 촬영 정보는 뺌)도 모읍니다.
        </p>
        <p>
          <b>모으지 않는 것:</b> 나이·키·체중, 목표, 물·운동 기록, 라벨 찍기로 등록한 제품과 그 사진, 문서 질문, 저장한 뒤에 다시 편집한 내용. AI가 사람 얼굴을 찾은 사진은 빼지만 놓칠 수 있습니다.
        </p>
        <p>
          <b>목적:</b> AI가 틀린 음식과 양을 찾아 정확도를 높이는 데 씁니다. 판매하거나 광고에 쓰지 않습니다.
        </p>
        <p>
          <b>보관:</b> 이름·연락처·IP 없이 무작위 번호로 구분해 Neon(미국 버지니아)의 DB에 전송·저장하고, 6개월이 지나면 자동으로 지웁니다.
        </p>
        <p>
          동의하지 않아도 모든 기능을 똑같이 쓸 수 있습니다. 만 14세 이상만 동의해 주세요. 번호가 이 브라우저에만 있으니, 사이트 데이터를
          지우기 전에 아래에서 먼저 삭제해 주세요. 그 뒤에는 어느 것이 본인 데이터인지 찾을 수 없어 6개월 뒤 자동 삭제됩니다.
        </p>
        <ConsentControls />
      </section>
      {SECTIONS.map(([title, lines]) => (
        <section key={title} className="space-y-2 rounded-xl border p-4 text-sm">
          <h2 className="font-semibold">{title}</h2>
          {lines.map((t) => (
            <p key={t}>{t}</p>
          ))}
        </section>
      ))}
      <p className="text-xs text-gray-500">
        2026년 12월 26일 기준 · 운영:{" "}
        <a href="https://imaorol.cloud" target="_blank" rel="noopener" className="underline">
          imaorol
        </a>
      </p>
    </main>
  );
}
