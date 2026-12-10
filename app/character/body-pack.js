// "몸 꾸러미" 파일 꼴 (개발 방, 2026-12-10, briefs/개발-run2넣기-몸꾸러미.md).
//   몸 꾸러미 = 한 인물의 기본 반팔 그림 L4~L9(서기·달리기 세 컷, 본·작은 그림·칠할 자리·안경 겹 그림)을 파일 하나로 묶은 것(약 2.2~2.8MB, 파일 144개).
//   낱장으로 올리면 저장소 파일 수 한도(무료 2만 개)를 넘으므로, 옷 꾸러미와 달리 파일 하나로 올린다. 옷 꾸러미(낱장) 형식은 바꾸지 않는다.
//
// 파일 꼴 (모두 이어 붙인다)
//   8바이트  'RNBODY1\n'
//   4바이트  머리 글의 길이 N (작은 끝 순서 부호 없는 정수)
//   N바이트  머리 글: UTF-8 JSON { "format": 1, "id": "<인물>.body", "v": "<판>", "files": [{ "n": "whole/<이름>.webp", "b": 바이트, "h": SHA-256(16진수) }, …] }
//   나머지   그림 파일 바이트를 files 차례대로 이어 붙인 것(바이트 수는 b)
//   파일 전체의 SHA-256은 저장소 목록(packs.json)의 list 칸에 적는다. 앱은 이것을 먼저 맞추고, 풀 때 그림마다 h를 다시 맞춘다.
// DOM·저장소에 기대지 않는다(node의 꾸러미 만들기 스크립트와 앱이 같이 쓴다).
export const BODY_MAGIC = 'RNBODY1\n';
export const BODY_FORMAT = 1;
export const BODY_FILE = 'pack.body';   // 저장소에서의 파일 이름: <저장소>/<인물>.body/<판>/pack.body
const MAX_HEADER = 1 << 20;   // 머리 글은 1MiB 안쪽(그림 144개 목록은 약 20KB)

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });

/** 파일 하나로 묶는다. files = [{ n, h, bytes: Uint8Array }] (h = SHA-256 16진수) → Uint8Array */
export function encodeBody(id, v, files) {
  const head = enc.encode(JSON.stringify({ format: BODY_FORMAT, id, v, files: files.map(f => ({ n: f.n, b: f.bytes.length, h: f.h })) }));
  const magic = enc.encode(BODY_MAGIC);
  const total = magic.length + 4 + head.length + files.reduce((s, f) => s + f.bytes.length, 0);
  const out = new Uint8Array(total);
  out.set(magic, 0);
  new DataView(out.buffer).setUint32(magic.length, head.length, true);
  out.set(head, magic.length + 4);
  let at = magic.length + 4 + head.length;
  for (const f of files) { out.set(f.bytes, at); at += f.bytes.length; }
  return out;
}

/** 머리 글을 읽어 그림 목록과 자리를 돌려준다. 꼴이 틀리면 던진다. → { id, v, files: [{ n, b, h, start }] } (start = 파일 안 시작 자리) */
export function decodeBody(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const magic = enc.encode(BODY_MAGIC);
  if (u8.length < magic.length + 4) throw new Error('body pack: too short');
  for (let i = 0; i < magic.length; i++) if (u8[i] !== magic[i]) throw new Error('body pack: bad magic');
  const headLen = new DataView(u8.buffer, u8.byteOffset, u8.byteLength).getUint32(magic.length, true);
  const headStart = magic.length + 4;
  if (headLen < 2 || headLen > MAX_HEADER || headStart + headLen > u8.length) throw new Error('body pack: bad header length');
  let head;
  try { head = JSON.parse(dec.decode(u8.subarray(headStart, headStart + headLen))); } catch { throw new Error('body pack: bad header'); }
  if (!head || head.format !== BODY_FORMAT || typeof head.id !== 'string' || typeof head.v !== 'string' || !Array.isArray(head.files)) throw new Error('body pack: bad header');
  let at = headStart + headLen;
  const files = head.files.map(f => {
    if (!f || typeof f.n !== 'string' || !Number.isInteger(f.b) || f.b < 0 || !/^[a-f0-9]{64}$/.test(String(f.h))) throw new Error('body pack: bad file entry');
    const entry = { n: f.n, b: f.b, h: f.h, start: at };
    at += f.b;
    return entry;
  });
  if (at !== u8.length) throw new Error('body pack: size mismatch');
  return { id: head.id, v: head.v, files };
}
