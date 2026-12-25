// ที่เก็บไฟล์ฟรีด้วย Workers KV แทน R2 (R2 ต้องผูกบัตรกับ Cloudflare)
// ใช้เมื่อผูก KV ไว้ชื่อ KV และไม่ได้ผูก FILES/BACKUP · หน้าตาเหมือน R2 เท่าที่ระบบใช้
// ข้อจำกัดแผนฟรีของ KV: ไฟล์ละไม่เกิน 25 MB, เขียนได้ 1,000 ครั้งต่อวัน, รวม 1 GB
const KV_MAX = 25 * 1024 * 1024 - 1024;

const toBytes = async (v) => {
  if (v == null) return new Uint8Array(0);
  if (typeof v === 'string') return new TextEncoder().encode(v);
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (ArrayBuffer.isView(v)) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  return new Uint8Array(await new Response(v).arrayBuffer());
};
const tooBig = (n) => new Error(`ไฟล์ใหญ่ ${Math.ceil(n / 1048576)} MB เกินขนาดที่ KV เก็บได้ (25 MB) ผูก R2 แทนถ้าต้องการไฟล์ใหญ่`);

export function kvBucket(kv) {
  const put = async (key, value, opts = {}) => {
    const bytes = await toBytes(value);
    if (bytes.length > KV_MAX) throw tooBig(bytes.length);
    const metadata = { size: bytes.length, type: opts.httpMetadata?.contentType || null, at: new Date().toISOString() };
    await kv.put(key, bytes, { metadata });
    return { key, size: bytes.length };
  };
  const get = async (key) => {
    const r = await kv.getWithMetadata(key, { type: 'arrayBuffer' });
    if (!r || r.value == null) return null;
    const buf = r.value;
    return {
      key, size: buf.byteLength, httpMetadata: { contentType: r.metadata?.type || undefined },
      get body() { return new Response(buf).body; },
      arrayBuffer: async () => buf,
      text: async () => new TextDecoder().decode(buf),
    };
  };
  const list = async ({ prefix = '' } = {}) => {
    const objects = [];
    let cursor;
    do {
      const r = await kv.list({ prefix, cursor });
      for (const k of r.keys) objects.push({ key: k.name, size: k.metadata?.size || 0, uploaded: k.metadata?.at ? new Date(k.metadata.at) : null });
      cursor = r.list_complete ? null : r.cursor;
    } while (cursor);
    return { objects, truncated: false };
  };
  const del = async (keys) => { for (const k of [].concat(keys)) await kv.delete(k); };
  const createMultipartUpload = async (key, opts) => {
    const parts = [];
    let size = 0;
    return {
      uploadPart: async (n, chunk) => {
        const b = await toBytes(chunk);
        size += b.length;
        if (size > KV_MAX) throw tooBig(size);
        parts[n - 1] = b;
        return { partNumber: n, etag: String(n) };
      },
      complete: async () => {
        const all = new Uint8Array(size); let p = 0;
        for (const b of parts) { if (b) { all.set(b, p); p += b.length; } }
        return put(key, all, opts);
      },
      abort: async () => { parts.length = 0; },
    };
  };
  return { put, get, head: async (k) => (await kv.getWithMetadata(k)).metadata ? { key: k } : null, list, delete: del, createMultipartUpload, isKV: true };
}

// ใช้ KV แทน R2 เฉพาะเมื่อไม่มี R2 ผูกไว้
export function withStorage(env) {
  if (env.FILES || env.BACKUP || !env.KV) return env;
  const b = kvBucket(env.KV);
  return new Proxy(env, { get: (t, p) => (p === 'BACKUP' || p === 'FILES' ? b : t[p]) });
}
