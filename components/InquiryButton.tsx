"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { postJson, resizeImage } from "@/lib/image";
import { captureScreen, clearErrors, noteError, onErrors, recentErrors, type AppError, type Inquiry } from "@/lib/inquiry";

const NONE: AppError[] = [];
const btn = "rounded-lg border px-3 py-2 text-sm hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-gray-800";

// 모든 화면 오른쪽 위. 누르면 지금 화면을 찍어 붙이고, 확인한 뒤 보냄. 오류가 나면 빨갛게 바뀜
export function InquiryButton() {
  const errors = useSyncExternalStore(onErrors, recentErrors, () => NONE);
  const dialog = useRef<HTMLDialogElement>(null);
  const [capturing, setCapturing] = useState(false);
  const [shot, setShot] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState("");
  const [done, setDone] = useState<number | null>(null);

  // 화면에 안내되지 않은 프로그램 오류도 기억
  useEffect(() => {
    const a = (e: ErrorEvent) => noteError("화면", e.message);
    const b = (e: PromiseRejectionEvent) => noteError("화면", e.reason instanceof Error ? e.reason.message : String(e.reason));
    window.addEventListener("error", a);
    window.addEventListener("unhandledrejection", b);
    return () => {
      window.removeEventListener("error", a);
      window.removeEventListener("unhandledrejection", b);
    };
  }, []);

  async function open() {
    if (capturing) return;
    setCapturing(true);
    setFailed("");
    setDone(null);
    setShot(await captureScreen()); // 문의 창을 띄우기 전에 찍음
    setCapturing(false);
    dialog.current?.showModal();
  }

  const context = (): Inquiry["context"] => ({
    page: location.pathname,
    screen: `${window.innerWidth}x${window.innerHeight}`,
    browser: navigator.userAgent.slice(0, 300),
    errors,
  });

  async function send() {
    setSending(true);
    setFailed("");
    try {
      const { id } = await postJson<{ id: number }>("/api/inquiry", { message, contact, context: context(), shot: shot ?? undefined } satisfies Inquiry);
      setDone(id);
      setMessage("");
      setShot(null);
      clearErrors();
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "보내지 못했습니다.");
    } finally {
      setSending(false);
    }
  }

  const has = errors.length > 0;
  return (
    <div data-no-capture className="sticky top-0 z-40 flex h-0 justify-end">
      <button
        onClick={open}
        disabled={capturing}
        className={`mr-2 mt-2 h-8 shrink-0 rounded-full border px-3 text-xs font-medium shadow-sm ${
          has ? "border-red-600 bg-red-600 text-white" : "bg-white dark:bg-gray-900"
        }`}
      >
        {capturing ? "화면 찍는 중…" : has ? "⚠️ 오류 문의하기" : "💬 문의하기"}
      </button>
      <dialog
        ref={dialog}
        aria-label="문의하기"
        className="m-auto w-[min(28rem,calc(100vw-1.5rem))] rounded-xl border bg-white p-4 text-sm text-gray-900 backdrop:bg-black/50 dark:bg-gray-900 dark:text-gray-100"
      >
        {done !== null ? (
          <div className="space-y-3 text-center">
            <p className="text-base font-semibold">문의를 보냈어요. 고맙습니다!</p>
            <p>
              접수번호 <b>{done}</b>
            </p>
            <button onClick={() => dialog.current?.close()} className={btn}>
              닫기
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <h2 className="text-base font-semibold">문의하기</h2>
            {has && (
              <p className="rounded bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
                방금 난 오류를 함께 보냅니다: {errors.at(-1)!.message}
              </p>
            )}
            <textarea
              value={message}
              maxLength={1000}
              rows={3}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={has ? "무엇을 하다가 문제가 생겼나요? (안 적어도 돼요)" : "불편한 점이나 궁금한 점을 적어 주세요"}
              aria-label="문의 내용"
              className="w-full rounded border bg-transparent px-3 py-2"
            />
            {shot ? (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs text-gray-500">
                  <span>📸 지금 화면도 함께 보내요. 내용을 확인해 주세요.</span>
                  <button onClick={() => setShot(null)} className="shrink-0 text-red-600 underline">
                    화면 빼기
                  </button>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element -- 방금 찍은 화면 미리보기 */}
                <img src={shot} alt="함께 보낼 화면" className="mx-auto max-h-64 rounded border" />
              </div>
            ) : (
              <label className="block text-xs text-gray-500">
                화면 사진 넣기 (선택)
                <input
                  type="file"
                  accept="image/*"
                  className="mt-1 block w-full"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      setShot(await resizeImage(file, 1600, 0.8));
                    } catch (x) {
                      setFailed(x instanceof Error ? x.message : "사진을 열 수 없습니다.");
                    }
                  }}
                />
              </label>
            )}
            <input
              value={contact}
              maxLength={100}
              onChange={(e) => setContact(e.target.value)}
              placeholder="답변받을 이메일 (선택)"
              aria-label="답변받을 연락처"
              className="w-full rounded border bg-transparent px-3 py-2"
            />
            <p className="text-xs text-gray-500">
              적은 내용, 화면, 최근 오류, 브라우저 종류를 문의 처리에만 쓰고, 미국에 있는 DB에 6개월 보관한 뒤 지웁니다.
            </p>
            {failed && (
              <p role="alert" className="text-red-600">
                {failed}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button onClick={() => dialog.current?.close()} className={btn}>
                취소
              </button>
              <button
                onClick={send}
                disabled={sending || !(message.trim() || shot || has)}
                className="rounded-lg brand-fill px-4 py-2 font-medium disabled:opacity-50"
              >
                {sending ? "보내는 중…" : "보내기"}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
