// สลิปเงินเดือน (ระบบเสริม): ข้อมูลเงินเดือนอยู่ในฐานของระบบสลิปเอง หน้านี้เปิดระบบสลิปด้วยตั๋วอายุสั้น
// และให้ผู้ดูแลเชื่อมระบบสลิปของโรงเรียน (ระบบสลิปสร้างกุญแจแล้วส่งกลับมาทางหน้าต่างของผู้ดูแล ไม่ต้องคัดลอกกุญแจเอง)
export function install(x) {
  const { pages, api, GET, $, esc, toast, state, app } = x;
  const roles = () => state.me?.user.roles || [];
  const isAdmin = () => roles().includes('admin');
  const reload = () => dispatchEvent(new HashChangeEvent('hashchange'));

  const openSlip = async (btn) => {
    // เปิดหน้าต่างก่อน (กันเบราว์เซอร์บล็อก) แล้วจึงใส่ที่อยู่พร้อมตั๋ว
    const w = window.open('about:blank', '_blank');
    try {
      const r = await api('GET', '/api/addons/slip/ticket');
      if (w && !w.closed) { w.opener = null; w.location.href = r.url; } else location.href = r.url;
    } catch (e) { if (w) w.close(); toast.err(e.message); }
    btn.disabled = false;
  };

  pages.slip = async () => {
    if (state.me?.user.kind !== 'staff') return (app.innerHTML = '<h1>สลิปเงินเดือน</h1><div class="card empty">หน้านี้สำหรับครูและบุคลากร</div>');
    const d = await GET('/api/addons/slip/staff');
    const a = d.addon;
    app.innerHTML = `<div id="pg"><h1>สลิปเงินเดือน</h1>
      ${d.installed ? `<div class="card"><p class="small">สลิปเงินเดือนเก็บในระบบแยกของโรงเรียน เฉพาะเจ้าของสลิปและงานการเงินเท่านั้นที่เห็น ผู้ดูแลระบบและผู้บริหารไม่เห็นเงินเดือนของใคร</p>
          ${d.finance ? '<p class="small"><span class="pill info">งานการเงิน</span> คุณนำเข้า ตรวจ และเผยแพร่สลิปได้ในระบบสลิป</p>' : ''}
          <div class="actions"><button type="button" id="open">เปิดสลิปเงินเดือน</button></div>
          <p class="tiny muted">ระบบจะเปิดในแท็บใหม่ ลิงก์ใช้ได้ครั้งเดียวภายใน 2 นาที</p></div>`
        : '<div class="card empty">โรงเรียนยังไม่ได้เปิดใช้สลิปเงินเดือน</div>'}
      ${isAdmin() ? `<div class="card"><h3>เชื่อมระบบสลิปเงินเดือน (ผู้ดูแล)</h3>
          ${a ? `<p class="small">เชื่อมกับ <b>${esc(a.app_url || '')}</b> ${a.status === 'active' ? '<span class="pill good">ใช้งาน</span>' : '<span class="pill">ปิดอยู่</span>'}</p>` : ''}
          <label>ที่อยู่ระบบสลิปของโรงเรียน</label><input type="url" id="url" placeholder="https://slip.โรงเรียน.workers.dev" value="${esc(a?.app_url || '')}">
          <div class="actions"><button type="button" id="link" class="soft">${a ? 'เชื่อมใหม่' : 'เชื่อม'}</button>${a?.status === 'active' ? '<button type="button" id="off" class="danger">ปิดการเชื่อม</button>' : ''}</div>
          <p class="out" id="out"></p>
          <p class="tiny muted">ระบบสลิปจะเปิดหน้าต่างให้กดยืนยัน แล้วส่งกุญแจกลับมาเอง กำหนดผู้ที่เป็นงานการเงินได้ที่หน้าผู้ดูแล รายชื่อบุคลากร</p></div>` : ''}</div>`;
    const ob = $('#open');
    if (ob) ob.onclick = () => { ob.disabled = true; openSlip(ob); };
    const lb = $('#link');
    if (lb) lb.onclick = () => {
      const out = $('#out');
      let origin;
      try { const u = new URL($('#url').value.trim()); if (u.protocol !== 'https:') throw 0; origin = u.origin; } catch { out.className = 'out err'; out.textContent = 'ที่อยู่ต้องขึ้นต้นด้วย https://'; return; }
      const w = window.open(`${origin}/#connect=${encodeURIComponent(location.origin)}`, 'slipconnect', 'width=520,height=640');
      if (!w) { out.className = 'out err'; out.textContent = 'เบราว์เซอร์บล็อกหน้าต่าง อนุญาตป๊อปอัปแล้วลองใหม่'; return; }
      lb.disabled = true; out.className = 'out'; out.textContent = 'รอยืนยันในหน้าต่างระบบสลิป...';
      const onMsg = async (ev) => {
        if (ev.origin !== origin || ev.source !== w || ev.data?.type !== 'at26.connect' || ev.data?.key !== 'slip') return;
        removeEventListener('message', onMsg);
        try {
          await api('POST', '/api/admin/addons', { key: 'slip', name: 'สลิปเงินเดือน', audience: 'staff', app_url: origin, secret: ev.data.secret });
          w.postMessage({ type: 'at26.connected' }, origin);
          toast('เชื่อมระบบสลิปแล้ว'); reload();
        } catch (e) { out.className = 'out err'; out.textContent = e.message; lb.disabled = false; }
      };
      addEventListener('message', onMsg);
      const t = setInterval(() => { if (w.closed) { clearInterval(t); removeEventListener('message', onMsg); if (lb.disabled && out.textContent.startsWith('รอ')) { lb.disabled = false; out.textContent = 'ปิดหน้าต่างก่อนยืนยัน'; } } }, 800);
    };
    const offb = $('#off');
    if (offb) offb.onclick = async () => {
      if (!(await askBox('ปิดการเชื่อมระบบสลิป? ครูจะเปิดสลิปจากที่นี่ไม่ได้จนกว่าจะเชื่อมใหม่'))) return;
      offb.disabled = true;
      try { await api('POST', '/api/admin/addons/slip/disable', {}); toast('ปิดการเชื่อมแล้ว'); reload(); } catch (e) { toast.err(e.message); offb.disabled = false; }
    };
  };
}
