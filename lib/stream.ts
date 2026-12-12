// NDJSON 스트림을 한 줄씩 읽어 콜백으로 넘김
export async function readNdjson<E>(res: Response, onEvent: (e: E) => void) {
  if (!res.body) throw new Error("응답이 비어 있습니다.");
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) if (line.trim()) onEvent(JSON.parse(line) as E);
  }
  if (buf.trim()) onEvent(JSON.parse(buf) as E);
}
