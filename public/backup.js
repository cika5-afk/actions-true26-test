// แท็บสำรอง/ส่งออกของผู้ดูแลระบบ แยกไฟล์เพื่อให้ทดสอบหน้าจอได้
export function makeAdminBackup({ GET, api, esc, toast, onSubmit, thaiTime }) {
  return async function adminBackup(el) {
  const b = await GET('/api/admin/backup');
  const kb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const last = b.last;
  const big = b.tables.filter((t) => t.rows > b.xlsx_max_rows);
  el.innerHTML = `
    <div class="card"><h2 style="margin-top:0">สำรองฐานข้อมูลทุกคืน</h2>
      ${b.bound ? `<p class="small">ระบบสำรองเองทุกคืนเวลา 02.00 น. ลง${b.storage === 'kv' ? ' Workers KV (ฟรี ไฟล์ละไม่เกิน 25 MB)' : 'ที่เก็บไฟล์ (R2)'} ในบัญชี Cloudflare ของโรงเรียน</p>
        <table><tr><th>สำรองล่าสุด</th><td>${last ? (last.ok ? `<span class="pill good">สำเร็จ</span> ${esc(thaiTime(last.at))} · ${last.rows} แถว · ${kb(last.bytes)}` : `<span class="pill bad">ไม่สำเร็จ</span> ${esc(thaiTime(last.at))} ${esc(last.error || '')}`) : 'ยังไม่เคยสำรอง'}</td></tr></table>
        <form id="keepf" class="row" style="align-items:flex-end;margin-top:10px"><div><label>เก็บย้อนหลัง (วัน)</label><input name="keep_days" type="number" min="3" max="365" value="${b.keep_days}"></div>
          <div class="actions"><button type="submit" class="ghost">บันทึก</button><button type="button" id="runb">สำรองตอนนี้</button></div></form>
        ${b.files.length ? `<ul class="list">${b.files.map((f) => `<li><span class="grow">${esc(f.key.slice(8, 18))}</span><span class="small muted">${kb(f.size)}</span><a class="btn ghost" href="/api/admin/backup/files/${esc(f.key.slice(8))}">ดาวน์โหลด</a></li>`).join('')}</ul>` : ''}
        <p class="tiny muted">กู้คืน: แปลงไฟล์เป็น SQL ด้วย scripts/backup-to-sql.mjs แล้วใช้ wrangler d1 execute (ดูคู่มือ) หรือย้อนเวลาฐานข้อมูลด้วย D1 Time Travel ได้ 30 วัน</p>`
      : `<p class="small">ยังไม่ได้ผูกที่เก็บไฟล์สำรอง แบบฟรีให้สร้าง KV namespace แล้วเพิ่ม binding ชื่อ <code>KV</code> หรือสร้าง R2 bucket (ต้องผูกบัตร) ในบัญชี Cloudflare ของโรงเรียน แล้วเพิ่ม binding ชื่อ <code>BACKUP</code> และ cron <code>0 19 * * *</code> ใน wrangler (ดูคู่มือติดตั้ง) ระหว่างนี้ฐานข้อมูลยังย้อนเวลาได้ 30 วันด้วย D1 Time Travel</p>`}</div>
    <div class="card"><h2 style="margin-top:0">ส่งออกข้อมูลทั้งโรงเรียน</h2>
      <p class="small">ไฟล์ Excel หนึ่งแท็บต่อหนึ่งตาราง เปิดด้วย Google Sheets ได้ ไม่มีรหัสผ่าน โทเคน และกุญแจลับ แต่มีข้อมูลส่วนบุคคลของนักเรียนและบุคลากร เก็บไฟล์ให้ปลอดภัย</p>
      <a class="btn" href="/api/admin/export/school.xlsx" download>ดาวน์โหลดไฟล์ Excel</a>
      ${big.length ? `<p class="small" style="margin-top:12px">ตารางที่มีข้อมูลมากเกิน ${b.xlsx_max_rows.toLocaleString()} แถว ส่งออกเป็น CSV แยก</p><ul class="list">${big.map((t) => `<li><span class="grow">${esc(t.label || t.name)} <span class="tiny muted">${esc(t.name)}</span></span><span class="small muted">${t.rows.toLocaleString()} แถว</span><a class="btn ghost" href="/api/admin/export/table.csv?table=${encodeURIComponent(t.name)}" download>CSV</a></li>`).join('')}</ul>` : ''}
      <details style="margin-top:10px"><summary class="small">ตารางทั้งหมด ${b.tables.length} ตาราง</summary><ul class="list">${b.tables.map((t) => `<li><span class="grow">${esc(t.label || t.name)} <span class="tiny muted">${esc(t.name)}</span></span><span class="small muted">${t.rows.toLocaleString()}</span><a class="btn ghost" href="/api/admin/export/table.csv?table=${encodeURIComponent(t.name)}" download>CSV</a></li>`).join('')}</ul></details></div>`;
  const kf = el.querySelector('#keepf');
  if (kf) onSubmit(kf, async (d, out) => { await api('PUT', '/api/admin/backup', { keep_days: Number(d.keep_days) }); out.className = 'out ok'; out.textContent = 'บันทึกแล้ว'; });
  const rb = el.querySelector('#runb');
  if (rb) rb.addEventListener('click', async () => {
    rb.disabled = true; rb.textContent = 'กำลังสำรอง...';
    try { const r = await api('POST', '/api/admin/backup/run'); toast(`สำรองแล้ว ${r.rows} แถว`); adminBackup(el); } catch (e) { toast.err(e.message); rb.disabled = false; rb.textContent = 'สำรองตอนนี้'; }
  });
  };
}
