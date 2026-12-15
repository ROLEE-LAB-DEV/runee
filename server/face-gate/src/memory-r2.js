// 시험·이 PC 시험 문지기용 R2 흉내(메모리). 문지기(worker.js)가 쓰는 만큼만: head·get·put·delete·list.
// 올리는 문지기에는 들어가지 않는다(worker.js가 불러오지 않는다).
export function memoryR2() {
  const map = new Map();   // key → { bytes, customMetadata, httpMetadata, uploaded }
  const obj = (key, e) => ({ key, size: e.bytes.length, uploaded: e.uploaded, customMetadata: { ...e.customMetadata }, httpMetadata: { ...e.httpMetadata } });
  return {
    map,
    async head(key) { const e = map.get(key); return e ? obj(key, e) : null; },
    async get(key) {
      const e = map.get(key);
      if (!e) return null;
      const bytes = e.bytes;
      return { ...obj(key, e), body: new Blob([bytes]).stream(), arrayBuffer: async () => bytes.slice().buffer };
    },
    async put(key, body, { customMetadata = {}, httpMetadata = {} } = {}) {
      const bytes = body instanceof Uint8Array ? body.slice() : new Uint8Array(await new Response(body).arrayBuffer());
      map.set(key, { bytes, customMetadata, httpMetadata, uploaded: new Date() });
    },
    async delete(keys) { for (const k of [].concat(keys)) map.delete(k); },
    async list({ prefix = '', cursor, limit = 1000 } = {}) {
      const all = [...map.keys()].filter(k => k.startsWith(prefix)).sort();
      const start = cursor ? Number(cursor) : 0;
      const page = all.slice(start, start + limit);
      const truncated = start + limit < all.length;
      return { objects: page.map(k => obj(k, map.get(k))), truncated, cursor: truncated ? String(start + limit) : undefined };
    },
  };
}
