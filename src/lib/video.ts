/** Bildrate aus dem Dateikopf (MP4 und MOV). Browser verraten sie nicht. */
export async function fileFps(f: Blob): Promise<number | null> {
  const read = async (at: number, n: number) => new DataView(await f.slice(at, at + n).arrayBuffer());
  const name = (v: DataView, o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  type Box = { type: string; at: number; end: number };
  const boxes = async (at: number, end: number) => {
    const out: Box[] = [];
    while (at + 8 <= end && out.length < 200) {
      const v = await read(at, 16); if (v.byteLength < 8) break; let size = v.getUint32(0); let head = 8;
      if (size === 1 && v.byteLength >= 16) { size = Number(v.getBigUint64(8)); head = 16; } if (size === 0) size = end - at; if (size < head) break;
      out.push({ type: name(v, 4), at: at + head, end: Math.min(at + size, end) }); at += size;
    }
    return out;
  };
  const inside = async (b: Box | undefined, ...path: string[]): Promise<Box | undefined> => { for (const t of path) { if (!b) return; b = (await boxes(b.at, b.end)).find((x) => x.type === t); } return b; };
  try {
    const moov = (await boxes(0, f.size)).find((b) => b.type === 'moov'); if (!moov) return null;
    for (const trak of (await boxes(moov.at, moov.end)).filter((b) => b.type === 'trak')) {
      const mdia = await inside(trak, 'mdia'); const hdlr = await inside(mdia, 'hdlr'); if (!hdlr || name(await read(hdlr.at + 8, 4), 0) !== 'vide') continue;
      const mdhd = await inside(mdia, 'mdhd'); const stts = await inside(mdia, 'minf', 'stbl', 'stts'); if (!mdhd || !stts) return null;
      const h = await read(mdhd.at, 32); const scale = h.getUint32(h.getUint8(0) === 1 ? 20 : 12);
      const s = await read(stts.at, Math.min(stts.end - stts.at, 80_000)); const count = Math.min(s.getUint32(4), Math.floor((s.byteLength - 8) / 8));
      let frames = 0; let ticks = 0; for (let i = 0; i < count; i++) { const c = s.getUint32(8 + i * 8); frames += c; ticks += c * s.getUint32(12 + i * 8); }
      const fps = (frames * scale) / ticks; return fps >= 5 && fps <= 1000 ? fps : null;
    }
  } catch { /* unbekanntes Format */ }
  return null;
}
