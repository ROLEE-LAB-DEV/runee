// 벡터 타일(Mapbox Vector Tile 2.x, protobuf) 해독. 새 패키지 없이 필요한 만큼만 푼다.
// 쓰지 않는 층(poi, housenumber 등)은 이름만 보고 건너뛰어 지물을 풀지 않는다.
import { gunzipSync } from 'node:zlib';

function reader(buf) {
  let pos = 0;
  const varint = () => {
    let result = 0;
    let shift = 1;
    for (;;) {
      const b = buf[pos++];
      result += (b & 0x7f) * shift;
      if (b < 0x80) return result;
      shift *= 128;
    }
  };
  return {
    get pos() { return pos; },
    done: () => pos >= buf.length,
    varint,
    key() { const k = varint(); return [Math.floor(k / 8), k & 7]; },
    bytes() { const n = varint(); const out = buf.subarray(pos, pos + n); pos += n; return out; },
    skip(type) {
      if (type === 0) varint();
      else if (type === 1) pos += 8;
      else if (type === 2) pos += varint();
      else if (type === 5) pos += 4;
      else throw new Error(`알 수 없는 protobuf 형 ${type}`);
    },
    double() { const v = buf.readDoubleLE(pos); pos += 8; return v; },
    float() { const v = buf.readFloatLE(pos); pos += 4; return v; },
  };
}

const zigzag = n => (n % 2 ? -(n + 1) / 2 : n / 2);

function packed(bytes) {
  const r = reader(bytes);
  const out = [];
  while (!r.done()) out.push(r.varint());
  return out;
}

function value(bytes) {
  const r = reader(bytes);
  let v = null;
  while (!r.done()) {
    const [f, t] = r.key();
    if (f === 1) v = r.bytes().toString('utf8');
    else if (f === 2) v = r.float();
    else if (f === 3) v = r.double();
    else if (f === 4 || f === 5) v = r.varint();
    else if (f === 6) v = zigzag(r.varint());
    else if (f === 7) v = r.varint() === 1;
    else r.skip(t);
  }
  return v;
}

/** 도형 명령을 고리·선 목록으로: [[x,y],...] 배열의 배열 */
export function decodeGeometry(cmds, type) {
  const parts = [];
  let x = 0;
  let y = 0;
  let current = null;
  for (let i = 0; i < cmds.length;) {
    const c = cmds[i++];
    const id = c & 7;
    const count = c >> 3;
    if (id === 7) {
      if (current?.length) current.push([current[0][0], current[0][1]]);
      continue;
    }
    for (let k = 0; k < count; k++) {
      x += zigzag(cmds[i++]);
      y += zigzag(cmds[i++]);
      if (id === 1) {
        current = [[x, y]];
        parts.push(current);
      } else current.push([x, y]);
    }
  }
  return type === 1 ? parts.flat().map(p => [p]) : parts;
}

/** tile 바이트(gzip이어도 됨) → { 층이름: { extent, features: [{ type, props, parts }] } } (wanted에 든 층만) */
export function decodeTile(buf, wanted) {
  const data = buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf) : buf;
  const top = reader(data);
  const out = {};
  while (!top.done()) {
    const [f, t] = top.key();
    if (f !== 3 || t !== 2) { top.skip(t); continue; }
    const layerBytes = top.bytes();
    const r = reader(layerBytes);
    let name = null;
    let extent = 4096;
    const keys = [];
    const values = [];
    const raw = [];
    while (!r.done()) {
      const [lf, lt] = r.key();
      if (lf === 1) {
        name = r.bytes().toString('utf8');
        if (wanted && !wanted.has(name)) break;   // 쓰지 않는 층: 지물을 풀지 않는다
      } else if (lf === 2) raw.push(r.bytes());
      else if (lf === 3) keys.push(r.bytes().toString('utf8'));
      else if (lf === 4) values.push(value(r.bytes()));
      else if (lf === 5) extent = r.varint();
      else r.skip(lt);
    }
    if (!name || (wanted && !wanted.has(name))) continue;
    const features = raw.map(bytes => {
      const fr = reader(bytes);
      let tags = [];
      let type = 0;
      let geom = [];
      while (!fr.done()) {
        const [ff, ft] = fr.key();
        if (ff === 2) tags = packed(fr.bytes());
        else if (ff === 3) type = fr.varint();
        else if (ff === 4) geom = packed(fr.bytes());
        else fr.skip(ft);
      }
      const props = {};
      for (let i = 0; i + 1 < tags.length; i += 2) props[keys[tags[i]]] = values[tags[i + 1]];
      return { type, props, parts: decodeGeometry(geom, type) };
    });
    out[name] = { extent, features };
  }
  return out;
}
