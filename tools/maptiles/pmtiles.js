// PMTiles v3 읽기(새 패키지 없이). 머리말·디렉터리·타일을 HTTP 바이트 구간(Range)이나 파일에서 부분만 읽는다.
// 규격: https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md
import { gunzipSync } from 'node:zlib';
import { open } from 'node:fs/promises';

const COMPRESSION = { 0: 'unknown', 1: 'none', 2: 'gzip', 3: 'brotli', 4: 'zstd' };

function readVarint(buf, state) {
  let result = 0;
  let shift = 1;
  for (;;) {
    const byte = buf[state.pos++];
    if (byte === undefined) throw new RangeError('varint가 잘렸어요');
    result += (byte & 0x7f) * shift;
    if (byte < 0x80) return result;
    shift *= 128;
  }
}

const u64 = (view, at) => Number(view.getBigUint64(at, true));

export function parseHeader(buf) {
  if (buf.length < 127 || Buffer.from(buf.subarray(0, 7)).toString('latin1') !== 'PMTiles') throw new Error('PMTiles 파일이 아니에요');
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  return {
    version: buf[7],
    rootOffset: u64(view, 8), rootLength: u64(view, 16),
    metadataOffset: u64(view, 24), metadataLength: u64(view, 32),
    leafOffset: u64(view, 40), leafLength: u64(view, 48),
    dataOffset: u64(view, 56), dataLength: u64(view, 64),
    addressedTiles: u64(view, 72), tileEntries: u64(view, 80), tileContents: u64(view, 88),
    clustered: buf[96] === 1,
    internalCompression: COMPRESSION[buf[97]], tileCompression: COMPRESSION[buf[98]], tileType: buf[99],
    minZoom: buf[100], maxZoom: buf[101],
    bounds: [view.getInt32(102, true) / 1e7, view.getInt32(106, true) / 1e7, view.getInt32(110, true) / 1e7, view.getInt32(114, true) / 1e7],
  };
}

export function parseDirectory(raw) {
  const state = { pos: 0 };
  const n = readVarint(raw, state);
  const entries = Array.from({ length: n }, () => ({ tileId: 0, offset: 0, length: 0, runLength: 0 }));
  let last = 0;
  for (const e of entries) { last += readVarint(raw, state); e.tileId = last; }
  for (const e of entries) e.runLength = readVarint(raw, state);
  for (const e of entries) e.length = readVarint(raw, state);
  entries.forEach((e, i) => {
    const v = readVarint(raw, state);
    e.offset = v === 0 && i > 0 ? entries[i - 1].offset + entries[i - 1].length : v - 1;
  });
  return entries;
}

function rotate(n, xy, rx, ry) {
  if (ry === 0) {
    if (rx === 1) { xy[0] = n - 1 - xy[0]; xy[1] = n - 1 - xy[1]; }
    [xy[0], xy[1]] = [xy[1], xy[0]];
  }
}

export function zxyToTileId(z, x, y) {
  let acc = (4 ** z - 1) / 3;
  const xy = [x, y];
  let d = 0;
  for (let s = 2 ** (z - 1); s >= 1; s /= 2) {
    const rx = (xy[0] & s) > 0 ? 1 : 0;
    const ry = (xy[1] & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    rotate(s, xy, rx, ry);
  }
  return acc + d;
}

function findEntry(entries, tileId) {
  let lo = 0;
  let hi = entries.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const c = entries[mid].tileId;
    if (tileId > c) lo = mid + 1;
    else if (tileId < c) hi = mid - 1;
    else return entries[mid];
  }
  if (hi >= 0) {
    const e = entries[hi];
    if (e.runLength === 0) return e;   // 잎 디렉터리를 가리킴
    if (tileId - e.tileId < e.runLength) return e;
  }
  return null;
}

/** 바이트 읽는 곳: url(HTTP Range) 또는 파일 경로. 받은 양·요청 수를 센다. */
export function rangeSource(where, { userAgent = 'runee-maptiles/0.1', fetchFn = globalThis.fetch } = {}) {
  const stats = { requests: 0, bytes: 0, ms: 0 };
  if (/^https?:/.test(where)) {
    return {
      stats,
      async read(offset, length) {
        const started = Date.now();
        const res = await fetchFn(where, { headers: { Range: `bytes=${offset}-${offset + length - 1}`, 'User-Agent': userAgent } });
        if (res.status !== 206) throw new Error(`바이트 구간 읽기가 안 돼요(${res.status})`);
        const buf = Buffer.from(await res.arrayBuffer());
        stats.requests++; stats.bytes += buf.length; stats.ms += Date.now() - started;
        return buf;
      },
    };
  }
  return {
    stats,
    async read(offset, length) {
      const fh = await open(where, 'r');
      try {
        const buf = Buffer.alloc(length);
        const { bytesRead } = await fh.read(buf, 0, length, offset);
        stats.requests++; stats.bytes += bytesRead;
        return buf.subarray(0, bytesRead);
      } finally { await fh.close(); }
    },
  };
}

export async function openPmtiles(source) {
  const head = await source.read(0, 16384);
  const header = parseHeader(head);
  if (header.version !== 3) throw new Error(`PMTiles 판 ${header.version}은 못 읽어요`);
  const inflate = buf => header.internalCompression === 'gzip' ? gunzipSync(buf) : buf;
  const root = parseDirectory(inflate(header.rootOffset + header.rootLength <= head.length
    ? head.subarray(header.rootOffset, header.rootOffset + header.rootLength)
    : await source.read(header.rootOffset, header.rootLength)));
  const leaves = new Map();

  async function leaf(entry) {
    const key = entry.offset;
    if (!leaves.has(key)) {
      leaves.set(key, source.read(header.leafOffset + entry.offset, entry.length).then(b => parseDirectory(inflate(b))));
    }
    return leaves.get(key);
  }

  /** 타일이 파일 안 어디 있는지: { offset, length } (data 구역 기준) 또는 null */
  async function locate(z, x, y) {
    const id = zxyToTileId(z, x, y);
    let entries = root;
    for (let depth = 0; depth < 4; depth++) {
      const e = findEntry(entries, id);
      if (!e) return null;
      if (e.runLength > 0) return { offset: e.offset, length: e.length };
      entries = await leaf(e);
    }
    return null;
  }

  async function metadata() {
    const raw = await source.read(header.metadataOffset, header.metadataLength);
    return JSON.parse(inflate(raw).toString('utf8'));
  }

  /** 여러 타일을 가까운 것끼리 묶어 한 번에 읽는다(사이 빈틈이 gap 바이트 이하이면 같이 읽음). */
  async function readTiles(list, { gap = 65536 } = {}) {
    const located = [];
    for (const t of list) {
      const at = await locate(t.z, t.x, t.y);
      if (at) located.push({ ...t, ...at });
    }
    located.sort((a, b) => a.offset - b.offset);
    const out = new Map();
    let i = 0;
    while (i < located.length) {
      let j = i;
      let end = located[i].offset + located[i].length;
      while (j + 1 < located.length && located[j + 1].offset - end <= gap) {
        j++;
        end = Math.max(end, located[j].offset + located[j].length);
      }
      const start = located[i].offset;
      const buf = await source.read(header.dataOffset + start, end - start);
      for (let k = i; k <= j; k++) {
        const t = located[k];
        out.set(`${t.z}/${t.x}/${t.y}`, buf.subarray(t.offset - start, t.offset - start + t.length));
      }
      i = j + 1;
    }
    return out;
  }

  return { header, locate, readTiles, metadata, stats: source.stats };
}
