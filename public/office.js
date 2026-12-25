// หน้าจอระบบรุ่น 0.4: ลา/สอนแทน · ใบลานักเรียน · เคสสาย/กักแถวซ้ำ · ชุมนุม · ข่าว/หนังสือราชการ/แจ้งเตือน
// ธนาคารขยะ · ครูเข้าแถว · พลังสมาธิ — หน้าตาและการใช้งานแบบเดียวกับแอป Actions เดิม (การ์ด แท็บ รายการ ป้ายสถานะ หน้าต่างล่าง)

const LEAVE_KIND = { personal: 'ลากิจ', sick: 'ลาป่วย', official: 'ไปราชการ', other: 'อื่น ๆ' };
const LEAVE_STATUS = {
  pending: ['รอหัวหน้ากลุ่มสาระ', 'warn'], acknowledged: ['รอรอง ผอ.', 'info'], endorsed: ['รอ ผอ.', 'warn'],
  approved: ['อนุมัติแล้ว', 'good'], rejected: ['ไม่อนุมัติ', 'bad'], cancelled: ['ยกเลิก', ''],
};
const SL_STATUS = { pending: ['รอครูประจำชั้น', 'warn'], approved: ['อนุมัติแล้ว', 'good'], rejected: ['ไม่อนุมัติ', 'bad'] };
const fullName = (s) => `${s.prefix || ''}${s.first_name || ''} ${s.last_name || ''}`.trim();

export function install(x) {
  const { pages, api, GET, $, esc, toast, onSubmit, state, todayTH, thaiDate, thaiTime, app, xbar, downloadCSV } = x;
  const roles = () => state.me?.user.roles || [];
  const has = (...r) => roles().includes('admin') || r.some((k) => roles().includes(k));
  const isStaff = () => state.me?.user.kind === 'staff';
  const pill = ([t, c]) => `<span class="pill ${c}">${esc(t)}</span>`;
  const tabs = (base, cur, list) => `<div class="tabs noprint">${list.filter((t) => t[2] !== false).map(([k, t, , n]) => `<a href="${base}?t=${k}" class="${k === cur ? 'on' : ''}">${t}${n ? ` <b>${n}</b>` : ''}</a>`).join('')}</div>`;
  const range = (a, b) => (a === b ? thaiDate(a) : `${thaiDate(a)} – ${thaiDate(b)}`);
  const sheet = (html) => {
    const bg = document.createElement('div');
    bg.className = 'sheet-bg';
    bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
    bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
    document.body.appendChild(bg);
    return bg;
  };
  // ปุ่มที่เรียก API แล้ววาดหน้าใหม่ (กันกดซ้ำ แสดงข้อผิดพลาดเป็น toast)
  const act = (el, fn) => el && el.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-id]');
    if (!b) return;
    b.disabled = true;
    try { await fn(b.dataset, b); } catch (err) { toast.err(err.message); b.disabled = false; }
  });
  const page = (html) => { app.innerHTML = `<div id="pg">${html}</div>`; return $('#pg'); };
  const reload = () => dispatchEvent(new HashChangeEvent('hashchange'));
  // ถามเหตุผล/หมายเหตุ ในหน้าต่างล่าง แล้วส่ง
  const askNote = (title, label, okText, cls, send) => {
    const s = sheet(`<h3>${esc(title)}</h3><form><label>${esc(label)}</label><textarea name="note" rows="2" maxlength="300"></textarea>
      <div class="actions"><button type="submit" class="${cls}">${esc(okText)}</button><button type="button" class="ghost" data-x>ปิด</button></div></form>`);
    s.querySelector('[data-x]').onclick = () => s.remove();
    onSubmit(s.querySelector('form'), async (f) => { await send(f.note || ''); s.remove(); reload(); });
  };

  // =====================================================================================
  // ลาและสอนแทน (ครู)
  // =====================================================================================
  pages.leave = async (params, id) => {
    if (id) return leaveCover(Number(id));
    const t = params.get('t') || 'mine';
    const [d, subs] = await Promise.all([GET('/api/leave'), GET('/api/substitutions/mine')]);
    const canQueue = has('director', 'deputy', 'subject_head');
    app.innerHTML = `<h1>ลาและสอนแทน</h1>
      ${tabs('#/leave', t, [['mine', 'ใบลาของฉัน'], ['new', 'ยื่นใบลา'], ['subs', 'คาบสอนแทนของฉัน', true, subs.rows.length], ['queue', 'รออนุมัติ', canQueue, d.queue.length], ['unchecked', 'คาบที่ยังไม่เช็ค', canQueue], ['stats', 'สถิติสอนแทน']])}
      <div id="pane"></div>`;
    const pane = $('#pane');
    if (t === 'mine') {
      const tot = Object.entries(d.totals);
      pane.innerHTML = `${tot.length ? `<div class="stats">${tot.map(([k, n]) => `<div class="stat"><div class="v">${n}</div><div class="k">${LEAVE_KIND[k]} (วัน)</div></div>`).join('')}</div>` : ''}
        <div class="card">${d.mine.length ? `<ul class="list">${d.mine.map((l) => `<li><span class="grow"><b>${LEAVE_KIND[l.kind]} · ${esc(l.subject)}</b><br>
          <span class="tiny muted">${esc(range(l.starts_on, l.ends_on))}${l.slot_from ? ` · คาบ ${l.slot_from}${l.slot_to > l.slot_from ? '–' + l.slot_to : ''}` : ''} · ${l.days} วัน</span></span>
          ${pill(LEAVE_STATUS[l.status] || [l.status, ''])}
          ${['pending', 'endorsed', 'approved'].includes(l.status) ? `<a class="btn soft" href="#/leave/${l.id}">คาบสอน</a>` : ''}
          ${['pending', 'endorsed'].includes(l.status) ? `<button class="ghost" data-id="${l.id}" data-a="cancel">ยกเลิก</button>` : ''}</li>`).join('')}</ul>` : '<p class="empty">ยังไม่มีใบลาในภาคเรียนนี้</p>'}</div>`;
      act(pane, async (b) => { if (b.a === 'cancel' && (await askBox('ยกเลิกใบลานี้ และยกเลิกครูสอนแทนที่จัดไว้'))) { await api('POST', `/api/leave/${b.id}/cancel`); toast('ยกเลิกแล้ว'); reload(); } });
    } else if (t === 'new') {
      const today = todayTH();
      pane.innerHTML = `<form class="card">
        <label>ประเภทการลา</label><select name="kind">${Object.entries(LEAVE_KIND).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <label>เรื่อง/เหตุผล</label><input name="subject" maxlength="300" required placeholder="เช่น ไปราชการอบรมที่เขตพื้นที่">
        <div class="row"><div><label>ตั้งแต่วันที่</label><input type="date" name="starts_on" value="${today}" required></div><div><label>ถึงวันที่</label><input type="date" name="ends_on" value="${today}" required></div></div>
        <div class="row"><div><label>ลาเป็นคาบ ตั้งแต่คาบ (ไม่บังคับ)</label><input type="number" name="slot_from" min="1" max="12"></div><div><label>ถึงคาบ</label><input type="number" name="slot_to" min="1" max="12"></div></div>
        <p class="tiny muted">ลาเป็นคาบได้เฉพาะวันเดียว · ลากิจและไปราชการ ครูที่สอนแทนต้องอยู่ต่างกลุ่มสาระ</p>
        <label>หมายเหตุ</label><textarea name="note" rows="2" maxlength="500"></textarea>
        <div class="actions"><button type="submit">ส่งใบลา</button></div></form>`;
      onSubmit(pane.querySelector('form'), async (f, out) => {
        const r = await api('POST', '/api/leave', { ...f, slot_from: f.slot_from || null, slot_to: f.slot_to || null });
        out.className = 'out ok';
        out.innerHTML = `ส่งใบลาแล้ว (${r.days} วัน) ระบบแจ้งหัวหน้ากลุ่มสาระให้แล้ว${r.need_cover.length ? `<br>มีคาบสอน ${r.need_cover.length} คาบที่ต้องหาครูสอนแทน <a class="btn soft" href="#/leave/${r.id}">จัดครูสอนแทน</a>` : ''}`;
      });
    } else if (t === 'subs') {
      const today = todayTH();
      pane.innerHTML = `<div class="card">${subs.rows.length ? `<ul class="list">${subs.rows.map((s) => `<li><span class="grow"><b>${esc(thaiDate(s.on_date))} · คาบ ${s.slot} · ${esc(s.classroom)}</b><br>
        <span class="tiny muted">${esc(s.code || '')} ${esc(s.name || '')} · แทน ${esc(s.owner)}</span></span>
        ${s.taken_at ? '<span class="pill good">เช็คชื่อแล้ว</span>' : s.on_date === today ? `<a class="btn" href="#/check?c=${s.classroom_id}&s=${s.slot}">เช็คชื่อ</a>` : '<span class="pill info">รอสอน</span>'}</li>`).join('')}</ul>` : '<p class="empty">ยังไม่มีคาบสอนแทน</p>'}</div>`;
    } else if (t === 'queue') {
      pane.innerHTML = `<div class="card">${d.queue.length ? `<ul class="list">${d.queue.map((l) => `<li><span class="grow"><b>${esc(l.display_name)} · ${LEAVE_KIND[l.kind]}</b><br>
        <span class="small">${esc(l.subject)}</span><br><span class="tiny muted">${esc(range(l.starts_on, l.ends_on))}${l.slot_from ? ` · คาบ ${l.slot_from}–${l.slot_to}` : ''}</span></span>
        ${pill(LEAVE_STATUS[l.status])}<a class="btn ghost" href="#/leave/${l.id}">คาบสอน</a>
        <button class="good" data-id="${l.id}" data-a="yes">${has('director') ? 'อนุมัติ' : 'เห็นชอบ'}</button><button class="danger" data-id="${l.id}" data-a="no">ไม่อนุมัติ</button></li>`).join('')}</ul>` : '<p class="empty">ไม่มีใบลารออนุมัติ</p>'}</div>`;
      act(pane, async (b, btn) => {
        btn.disabled = false;
        const yes = b.a === 'yes';
        askNote(yes ? 'อนุมัติใบลา' : 'ไม่อนุมัติใบลา', 'ความเห็น (ไม่บังคับ)', yes ? 'ยืนยันอนุมัติ' : 'ยืนยันไม่อนุมัติ', yes ? 'good' : 'danger', async (comment) => {
          const r = await api('POST', `/api/leave/${b.id}/decide`, { decision: b.a, comment });
          toast(r.status === 'endorsed' ? 'เห็นชอบแล้ว ส่งต่อผู้บริหาร' : r.status === 'approved' ? 'อนุมัติแล้ว' : 'บันทึกไม่อนุมัติแล้ว');
        });
      });
    } else if (t === 'unchecked') {
      const date = params.get('date') || todayTH();
      const u = await GET(`/api/periods/unchecked?date=${date}`);
      pane.innerHTML = `<div class="card"><label>วันที่</label><input type="date" id="ud" value="${esc(date)}">
        <p class="small" style="margin-top:10px">ยังไม่เช็คชื่อ <b class="${u.rows.length ? 'err' : 'ok'}">${u.rows.length}</b> คาบ</p>
        ${u.rows.length ? `<ul class="list">${u.rows.map((r) => `<li><span class="grow"><b>คาบ ${r.slot} · ${esc(r.classroom)}</b><br><span class="tiny muted">${esc(r.teacher || '-')}${r.subject_group ? ' · ' + esc(r.subject_group) : ''}${r.substitute ? ' · สอนแทน: ' + esc(r.substitute) : ''}</span></span></li>`).join('')}</ul>` : ''}</div>`;
      $('#ud').onchange = (e) => (location.hash = `#/leave?t=unchecked&date=${e.target.value}`);
    } else if (t === 'stats') {
      await subStats(pane, params);
    }
  };

  // สถิติครูสอนแทน: ผู้บริหาร/ตารางสอน/บุคคล/หัวหน้ากลุ่มสาระเห็นทั้งโรงเรียน ครูทั่วไปเห็นของตัวเอง
  const SUB_STATE = { taught: ['สอนแล้ว', 'good'], missed: ['ไม่พบการเช็คชื่อ', 'bad'], upcoming: ['รอสอน', 'info'] };
  async function subStats(pane, params) {
    const q = new URLSearchParams();
    if (params.get('from')) q.set('from', params.get('from'));
    if (params.get('to')) q.set('to', params.get('to'));
    const d = await GET(`/api/substitutions/stats?${q}`);
    const all = d.scope === 'all';
    const mon = (m) => { const [y, mm] = m.split('-'); return `${['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'][Number(mm)]} ${String(Number(y) + 543).slice(2)}`; };
    const table = (title, list, withGroup) => `<h3>${title}</h3>${list.length ? `<div class="scroll"><table><thead><tr><th>${withGroup ? 'ครู' : 'กลุ่มสาระ'}</th>${withGroup ? '<th>กลุ่มสาระ</th>' : ''}${d.months.map((m) => `<th>${mon(m)}</th>`).join('')}<th>รวม</th><th>สอนแล้ว</th><th>ไม่พบเช็คชื่อ</th></tr></thead>
      <tbody>${list.map((o) => `<tr><td>${esc(o.name || 'ไม่ระบุ')}</td>${withGroup ? `<td>${esc(o.group || '-')}</td>` : ''}${d.months.map((m) => `<td>${o.months[m] || ''}</td>`).join('')}<td><b>${o.total}</b></td><td>${o.taught}</td><td>${o.missed ? `<span class="err">${o.missed}</span>` : 0}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">ยังไม่มีข้อมูล</p>'}`;
    pane.innerHTML = `<div class="card noprint noexport"><div class="row"><div><label>ตั้งแต่</label><input type="date" id="sf" value="${esc(d.from)}"></div><div><label>ถึง</label><input type="date" id="st" value="${esc(d.to)}"></div></div>
        <p class="tiny muted">${all ? 'ทั้งโรงเรียน' : 'เฉพาะคาบที่คุณสอนแทน และคาบของคุณที่มีครูสอนแทน'} · สอนแล้ว = มีการเช็คชื่อคาบนั้นแล้ว</p></div>
      <div id="subCap">
        <div class="stats"><div class="stat"><div class="v">${d.sum.total}</div><div class="k">คาบสอนแทน</div></div><div class="stat good"><div class="v">${d.sum.taught}</div><div class="k">สอนแล้ว</div></div>
          <div class="stat ${d.sum.missed ? 'bad' : ''}"><div class="v">${d.sum.missed}</div><div class="k">ไม่พบการเช็คชื่อ</div></div><div class="stat"><div class="v">${d.sum.upcoming}</div><div class="k">รอสอน</div></div></div>
        <div class="card">${table(all ? 'ครูที่สอนแทน' : 'ที่ฉันสอนแทน', d.by_sub, true)}
          ${all ? table('ครูเจ้าของคาบ (ถูกสอนแทน)', d.by_owner, true) + table('รายกลุ่มสาระของครูที่สอนแทน', d.by_group, false) : ''}</div>
        <div class="card"><h3>รายการ ${d.rows.length} คาบ</h3>${d.rows.length ? `<ul class="list">${d.rows.map((r) => `<li><span class="grow"><b>${esc(thaiDate(r.on_date))} · คาบ ${r.slot} · ${esc(r.classroom)}</b><br>
          <span class="tiny muted">${esc(r.code || '')} · ${esc(r.substitute)} แทน ${esc(r.owner)}${r.leave_kind ? ' · ' + LEAVE_KIND[r.leave_kind] : ''}</span></span>${pill(SUB_STATE[r.state])}</li>`).join('')}</ul>` : '<p class="empty">ไม่มีคาบสอนแทนในช่วงนี้</p>'}</div>
      </div>
      <div class="actions noprint noexport"><button type="button" class="ghost" id="subCsv">ไฟล์ CSV</button></div>
      ${xbar('#subCap', 'สถิติสอนแทน')}`;
    const go = () => (location.hash = `#/leave?t=stats&from=${$('#sf').value}&to=${$('#st').value}`);
    $('#sf').onchange = go; $('#st').onchange = go;
    $('#subCsv').onclick = () => downloadCSV('สถิติสอนแทน', [['วันที่', 'คาบ', 'ห้อง', 'รหัสวิชา', 'วิชา', 'ครูสอนแทน', 'กลุ่มสาระครูสอนแทน', 'ครูเจ้าของคาบ', 'ประเภทลา', 'สถานะ'],
      ...d.rows.map((r) => [r.on_date, r.slot, r.classroom, r.code || '', r.subject || '', r.substitute, r.sub_group || '', r.owner, r.leave_kind ? LEAVE_KIND[r.leave_kind] : '', SUB_STATE[r.state][0]])]);
  }

  // คาบที่ต้องหาครูสอนแทนของใบลา + ครูที่ว่าง
  async function leaveCover(id) {
    const d = await GET(`/api/leave/${id}/cover`);
    const l = d.leave;
    const pg = page(`<h1>จัดครูสอนแทน</h1>
      <div class="card"><b>${LEAVE_KIND[l.kind]} · ${esc(l.subject)}</b><br><span class="small muted">${esc(range(l.starts_on, l.ends_on))}</span> ${pill(LEAVE_STATUS[l.status] || [l.status, ''])}
        ${d.other_group_only ? '<p class="tiny muted">ลากิจ/ไปราชการ: แสดงเฉพาะครูต่างกลุ่มสาระที่ว่างคาบนั้น</p>' : '<p class="tiny muted">แสดงครูที่ว่างคาบนั้น เรียงจากคนที่สอนแทนน้อยที่สุด</p>'}</div>
      <div class="card">${d.periods.length ? `<ul class="list">${d.periods.map((p, i) => `<li><span class="grow"><b>${esc(thaiDate(p.on_date))} · คาบ ${p.slot} · ${esc(p.classroom)}</b><br><span class="tiny muted">${esc(p.code || '')} ${esc(p.name || '')}</span></span>
        ${p.covered_by ? `<span class="pill good">สอนแทน: ${esc(p.covered_by)}</span>` : p.candidates.length
          ? `<select id="cand${i}" style="max-width:240px">${p.candidates.map((c) => `<option value="${c.id}">${esc(c.display_name)}${c.subject_group ? ' · ' + esc(c.subject_group) : ''} (แทนแล้ว ${c.subs_this_term})</option>`).join('')}</select><button data-id="${i}">มอบหมาย</button>`
          : '<span class="pill bad">ไม่มีครูว่าง</span>'}</li>`).join('')}</ul>` : '<p class="empty">ไม่มีคาบสอนในช่วงลานี้</p>'}</div>
      <a class="btn ghost" href="#/leave">กลับไปใบลา</a>`);
    act(pg, async (b) => {
      const p = d.periods[Number(b.id)];
      await api('POST', '/api/substitutions', { timetable_entry_id: p.entry_id, on_date: p.on_date, substitute_id: Number($('#cand' + b.id).value), leave_id: l.id });
      toast('มอบหมายแล้ว ระบบแจ้งครูที่สอนแทนให้แล้ว');
      leaveCover(id);
    });
  }

  // =====================================================================================
  // ใบลานักเรียน: ผู้ปกครอง/นักเรียนยื่น · ครูประจำชั้นอนุมัติ หรือบันทึกให้เอง
  // =====================================================================================
  pages.sleave = async (params) => {
    const d = await GET('/api/student-leave');
    const t = params.get('t') || (isStaff() ? 'list' : 'new');
    const pending = d.rows.filter((r) => r.status === 'pending').length;
    app.innerHTML = `<h1>ใบลานักเรียน</h1>${tabs('#/sleave', t, [['new', isStaff() ? 'บันทึกใบลาให้นักเรียน' : 'ยื่นใบลา'], ['list', isStaff() ? 'ใบลาในห้อง' : 'ประวัติการลา', true, isStaff() ? pending : 0]])}<div id="pane"></div>`;
    const pane = $('#pane');
    if (t === 'list') {
      pane.innerHTML = `<div class="card" id="slCap">${d.rows.length ? `<ul class="list">${d.rows.map((r) => `<li><span class="grow"><b>${esc(r.name)}</b>${r.classroom ? ` <span class="muted small">${esc(r.classroom)}</span>` : ''}<br>
        <span class="small">${r.kind === 'sick' ? 'ลาป่วย' : 'ลากิจ'} · ${esc(r.reason)}</span><br><span class="tiny muted">${esc(range(r.starts_on, r.ends_on))}</span></span>
        ${pill(SL_STATUS[r.status])}${isStaff() && r.status === 'pending' ? `<button class="good noexport" data-id="${r.id}" data-a="1">อนุมัติ</button><button class="danger noexport" data-id="${r.id}" data-a="0">ไม่อนุมัติ</button>` : ''}</li>`).join('')}</ul>` : '<p class="empty">ยังไม่มีใบลา</p>'}
        ${isStaff() ? '<p class="tiny muted noexport">อนุมัติแล้ว หน้าเช็คชื่อทุกคาบของวันนั้นจะขึ้น "ลา" ให้เอง</p>' : ''}</div>
        ${isStaff() && d.rows.length ? xbar('#slCap', 'ใบลานักเรียน') : ''}`;
      act(pane, async (b) => { await api('POST', `/api/student-leave/${b.id}/decide`, { approve: b.a === '1' }); toast(b.a === '1' ? 'อนุมัติแล้ว' : 'บันทึกไม่อนุมัติแล้ว'); reload(); });
      return;
    }
    // ฟอร์มยื่นลา: ผู้ปกครองเลือกบุตรหลาน · นักเรียนยื่นของตัวเอง · ครูเลือกห้องประจำชั้นแล้วเลือกนักเรียน
    let who = '';
    if (isStaff()) {
      const { classrooms } = await GET('/api/classrooms');
      const mine = classrooms.filter((c) => c.mine);
      who = `<label>ห้อง</label><select id="room">${(mine.length ? mine : classrooms).map((c) => `<option value="${c.id}">${esc(c.label)}</option>`).join('')}</select>
        <label>นักเรียน</label><select name="student_id" id="stu" required></select>`;
    } else {
      const h = await GET('/api/home');
      const kids = (h.children || []).filter(Boolean);
      if (!kids.length) return (pane.innerHTML = '<div class="card empty">ยังไม่ได้ผูกกับนักเรียน ติดต่อครูประจำชั้น</div>');
      who = kids.length > 1 ? `<label>นักเรียน</label><select name="student_id">${kids.map((k) => `<option value="${k.id}">${esc(k.name)}</option>`).join('')}</select>` : `<input type="hidden" name="student_id" value="${kids[0].id}"><p><b>${esc(kids[0].name)}</b>${kids[0].classroom ? ` · ${esc(kids[0].classroom.label)}` : ''}</p>`;
    }
    const today = todayTH();
    pane.innerHTML = `<form class="card">${who}
      <label>ประเภท</label><select name="kind"><option value="sick">ลาป่วย</option><option value="personal">ลากิจ</option></select>
      <div class="row"><div><label>ตั้งแต่วันที่</label><input type="date" name="starts_on" value="${today}" required></div><div><label>ถึงวันที่</label><input type="date" name="ends_on" value="${today}" required></div></div>
      <label>เหตุผล</label><input name="reason" maxlength="300" required placeholder="เช่น มีไข้ ไปพบแพทย์">
      <p class="tiny muted">ยื่นย้อนหลังได้ไม่เกิน 7 วัน${isStaff() ? ' · ครูบันทึกให้ถือว่าอนุมัติแล้ว' : ' · ครูประจำชั้นจะได้รับแจ้งทันที'}</p>
      <div class="actions"><button type="submit">${isStaff() ? 'บันทึกใบลา' : 'ส่งใบลา'}</button></div></form>`;
    if (isStaff()) {
      const fill = async () => { const r = await GET(`/api/roster?classroom_id=${$('#room').value}`); $('#stu').innerHTML = r.students.map((s) => `<option value="${s.id}">${esc(s.number ?? '-')}. ${esc(s.first_name)} ${esc(s.last_name)}</option>`).join(''); };
      $('#room').onchange = fill;
      await fill();
    }
    onSubmit(pane.querySelector('form'), async (f, out) => {
      const r = await api('POST', '/api/student-leave', f);
      out.className = 'out ok';
      out.textContent = r.status === 'approved' ? 'บันทึกแล้ว หน้าเช็คชื่อจะขึ้น "ลา" ให้เอง' : 'ส่งใบลาแล้ว รอครูประจำชั้นอนุมัติ';
    });
  };

  // =====================================================================================
  // เคสมาสาย/กักแถวซ้ำ (N22) — ฝ่ายวินัยตรวจก่อนหักคะแนน
  // =====================================================================================
  pages.cases = async (params) => {
    const month = params.get('m') || todayTH().slice(0, 7);
    const d = await GET(`/api/discipline/cases?month=${month}`);
    const open = d.rows.filter((r) => r.status === 'open');
    const CS = { open: ['รอตรวจ', 'warn'], approved: [`หักแล้ว ${d.points}`, 'bad'], dismissed: ['ไม่หัก', ''] };
    const pg = page(`<h1>เคสมาสาย/กักแถวซ้ำ</h1><div id="csCap">
      <div class="card"><div class="row"><div><label>เดือน</label><input type="month" id="m" value="${esc(month)}"></div></div>
        <p class="small muted">ครบ ${d.every} ครั้งต่อเดือน ระบบเปิดเคสให้ตรวจ ถ้ายืนยันจะหัก ${d.points} คะแนน (N22)</p></div>
      <div class="stats"><div class="stat ${open.length ? 'warn' : 'good'}"><div class="v">${open.length}</div><div class="k">รอตรวจ</div></div><div class="stat"><div class="v">${d.rows.length}</div><div class="k">เคสทั้งเดือน</div></div></div>
      <div class="card">${d.rows.length ? `<ul class="list">${d.rows.map((r) => `<li><span class="grow"><a href="#/student/${r.student_id}"><b>${esc(r.name)}</b></a> <span class="muted small">${esc(r.classroom || '')}</span><br>
        <span class="tiny muted">มาสาย ${r.late} · กักแถว ${r.detention} · รวม ${r.times} ครั้ง${r.note ? ' · ' + esc(r.note) : ''}</span></span>${pill(CS[r.status])}
        ${r.status === 'open' ? `<button class="danger noexport" data-id="${r.id}" data-a="1">ยืนยันหัก</button><button class="ghost noexport" data-id="${r.id}" data-a="0">ไม่หัก</button>` : ''}</li>`).join('')}</ul>` : '<p class="empty">ไม่มีเคสในเดือนนี้</p>'}</div></div>
      ${xbar('#csCap', `เคสมาสาย กักแถวซ้ำ ${month}`)}`);
    $('#m').onchange = (e) => (location.hash = `#/cases?m=${e.target.value}`);
    act(pg, async (b, btn) => {
      btn.disabled = false;
      const yes = b.a === '1';
      askNote(yes ? `ยืนยันหัก ${d.points} คะแนน` : 'ปิดเคสโดยไม่หักคะแนน', 'บันทึกเพิ่มเติม (ไม่บังคับ)', yes ? 'ยืนยันหัก' : 'ยืนยันไม่หัก', yes ? 'danger' : '', async (note) => {
        await api('POST', `/api/discipline/cases/${b.id}/decide`, { approve: yes, note });
        toast('บันทึกแล้ว');
      });
    });
  };

  // =====================================================================================
  // ชุมนุม
  // =====================================================================================
  pages.clubs = async (params) => {
    const d = await GET('/api/clubs');
    const t = params.get('t') || 'all';
    const student = state.me.user.kind === 'student';
    const admin = has('club_admin', 'director');
    const me = state.me.user.id;
    const mine = d.clubs.filter((k) => k.advisor_id === me);
    app.innerHTML = `<h1>ชุมนุม</h1>
      ${tabs('#/clubs', t, [['all', 'ชุมนุมทั้งหมด'], ['my', 'ชุมนุมที่ฉันดูแล', isStaff() && (mine.length || admin)], ['new', 'เปิดชุมนุม', isStaff()], ['moves', 'คำขอย้าย', admin, d.moves.length]])}
      ${student ? `<div class="card">${d.my_club_id ? `ชุมนุมของฉัน: <b>${esc(d.clubs.find((k) => k.id === d.my_club_id)?.name || '')}</b>` : '<b>ยังไม่ได้สมัครชุมนุม</b> เลือกชุมนุมด้านล่างได้เลย'}
        ${d.my_move ? `<br><span class="pill warn">ขอย้ายไป ${esc(d.my_move.to_name)} รออนุมัติ</span>` : ''}</div>` : ''}
      <div id="pane"></div>`;
    const pane = $('#pane');
    const row = (k) => {
      const full = k.members >= k.capacity;
      let btn = '';
      if (student && k.status === 'open' && k.id !== d.my_club_id && !full) btn = d.my_club_id ? (d.my_move ? '' : `<button class="soft" data-id="${k.id}" data-a="move">ขอย้ายมา</button>`) : `<button data-id="${k.id}" data-a="join">สมัคร</button>`;
      if (isStaff()) btn = `<button class="ghost" data-id="${k.id}" data-a="roster">รายชื่อ</button>${k.advisor_id === me || admin ? `<button class="ghost" data-id="${k.id}" data-a="edit">แก้ไข</button>` : ''}`;
      return `<li><span class="grow"><b>${esc(k.name)}</b>${k.id === d.my_club_id ? ' <span class="pill good">ชุมนุมของฉัน</span>' : ''}<br>
        <span class="tiny muted">ครูที่ปรึกษา ${esc(k.advisor)}${k.description ? ' · ' + esc(k.description) : ''}</span></span>
        <span class="pill ${full ? 'bad' : k.status === 'open' ? 'info' : ''}">${k.status === 'closed' ? 'ปิดรับ' : full ? 'เต็ม' : 'ว่าง'} ${k.members}/${k.capacity}</span>${btn}</li>`;
    };
    if (t === 'all' || t === 'my') {
      const list = t === 'my' && !admin ? mine : d.clubs;
      pane.innerHTML = `<div class="card">${list.length ? `<ul class="list">${list.map(row).join('')}</ul>` : '<p class="empty">ยังไม่มีชุมนุมในภาคเรียนนี้</p>'}</div>`;
    } else if (t === 'new') {
      pane.innerHTML = clubForm({});
      bindClubForm(pane);
    } else if (t === 'moves') {
      pane.innerHTML = `<div class="card">${d.moves.length ? `<ul class="list">${d.moves.map((m) => `<li><span class="grow"><b>${esc(m.name)}</b><br><span class="tiny muted">${esc(m.from_name || '-')} → ${esc(m.to_name)}</span></span>
        <button class="good" data-id="${m.id}" data-a="ok">อนุมัติ</button><button class="danger" data-id="${m.id}" data-a="no">ไม่อนุมัติ</button></li>`).join('')}</ul>` : '<p class="empty">ไม่มีคำขอย้าย</p>'}</div>`;
    }
    act(pane, async (b, btn) => {
      if (b.a === 'join') { if (!(await askBox('สมัครชุมนุมนี้ (ย้ายภายหลังต้องส่งคำขอ)'))) return (btn.disabled = false); await api('POST', `/api/clubs/${b.id}/join`, {}); toast('สมัครแล้ว'); reload(); }
      else if (b.a === 'move') { await api('POST', '/api/clubs/move', { to_club_id: Number(b.id) }); toast('ส่งคำขอย้ายแล้ว'); reload(); }
      else if (b.a === 'ok' || b.a === 'no') { await api('POST', `/api/clubs/moves/${b.id}/decide`, { approve: b.a === 'ok' }); toast('บันทึกแล้ว'); reload(); }
      else if (b.a === 'roster') { btn.disabled = false; location.hash = `#/club/${b.id}`; }
      else if (b.a === 'edit') {
        btn.disabled = false;
        const s = sheet(clubForm(d.clubs.find((c) => c.id === Number(b.id))));
        bindClubForm(s, () => s.remove());
      }
    });
  };
  const clubForm = (k) => `<form class="card flat">${k.id ? `<h3>แก้ไขชุมนุม</h3><input type="hidden" name="id" value="${k.id}">` : ''}
    <label>ชื่อชุมนุม</label><input name="name" value="${esc(k.name || '')}" required maxlength="80">
    <div class="row"><div><label>รับได้ (คน)</label><input type="number" name="capacity" min="1" max="200" value="${k.capacity || 25}"></div>
    <div><label>สถานะ</label><select name="status"><option value="open">เปิดรับสมัคร</option><option value="closed" ${k.status === 'closed' ? 'selected' : ''}>ปิดรับสมัคร</option></select></div></div>
    <label>รายละเอียด</label><textarea name="description" rows="2" maxlength="300">${esc(k.description || '')}</textarea>
    <div class="actions"><button type="submit">บันทึก</button></div></form>`;
  const bindClubForm = (root, done) => onSubmit(root.querySelector('form'), async (f) => {
    await api('PUT', '/api/clubs', { ...f, id: f.id ? Number(f.id) : undefined, capacity: Number(f.capacity) });
    toast('บันทึกแล้ว');
    done && done();
    location.hash = '#/clubs?t=my';
    reload();
  });

  // =====================================================================================
  // ข่าว / หนังสือราชการ / แจ้งเตือน
  // =====================================================================================
  pages.news = async (params) => {
    const t = params.get('t') || 'list';
    const poster = has('news', 'director');
    const webber = has('web', 'director');
    const [n, noti, wq] = await Promise.all([GET('/api/news'), GET('/api/notifications'), webber ? GET('/api/web/queue') : null]);
    const need = n.rows.filter((r) => r.to_me && r.must_ack && !r.my_ack).length;
    app.innerHTML = `<h1>ข่าวและหนังสือราชการ</h1>
      ${tabs('#/news', t, [['list', 'ข่าว/หนังสือ', true, need], ['noti', 'แจ้งเตือน', true, noti.unread], ['post', 'ลงข่าว/ส่งหนังสือ', poster], ['web', 'เว็บไซต์โรงเรียน', webber, wq?.pending.length]])}<div id="pane"></div>`;
    const pane = $('#pane');
    if (t === 'list') {
      pane.innerHTML = `<div class="card">${n.rows.length ? `<ul class="list">${n.rows.map((r) => `<li data-open="${r.id}" style="cursor:pointer"><span class="grow">${r.pinned ? '📌 ' : ''}<b>${esc(r.title)}</b><br>
        <span class="tiny muted">${esc(r.category)}${r.doc_no ? ' · ที่ ' + esc(r.doc_no) : ''} · ${esc(r.author || '')} · ${esc(thaiTime(r.created_at))}${poster && r.n_recipients ? ` · รับทราบ ${r.n_acked}/${r.n_recipients}` : ''}</span></span>
        ${r.recipients_only ? '<span class="pill bad">เฉพาะผู้รับ</span>' : ''}${(r.mine || webber) && WEB_STATUS[r.web_status] ? pill(WEB_STATUS[r.web_status]) : ''}${r.to_me && r.must_ack ? (r.my_ack ? '<span class="pill good">รับทราบแล้ว</span>' : '<span class="pill warn">ต้องรับทราบ</span>') : ''}</li>`).join('')}</ul>` : '<p class="empty">ยังไม่มีข่าว</p>'}</div>`;
      pane.addEventListener('click', async (e) => {
        const li = e.target.closest('[data-open]');
        if (!li) return;
        const r = n.rows.find((x) => x.id === Number(li.dataset.open));
        const full = await GET(`/api/news/${r.id}`).catch((err) => toast.err(err.message));
        if (!full) return;
        const canEdit = r.mine || has('director');
        const s = sheet(`<h3>${esc(full.title)}</h3><p class="tiny muted">${esc(full.category)}${full.doc_no ? ' · ที่ ' + esc(full.doc_no) : ''}${full.doc_date ? ' ลงวันที่ ' + esc(thaiDate(full.doc_date)) : ''} · ${esc(full.author || '')}</p>
          ${r.mine && r.web_status === 'returned' && r.web_note ? `<p class="out err">เจ้าหน้าที่เว็บไซต์ส่งกลับ: ${esc(r.web_note)} แก้แล้วกดบันทึกเพื่อส่งตรวจใหม่</p>` : ''}
          <div style="white-space:pre-wrap">${esc(full.body || '')}</div>
          <div class="actions">${r.to_me && r.must_ack && !r.my_ack ? `<button class="good" data-ack>รับทราบ</button>` : ''}${canEdit ? '<button class="soft" data-edit>แก้ไข</button>' : ''}<button class="ghost" data-x>ปิด</button></div>`);
        // ปุ่มรูปภาพ/PDF ของหนังสือ (วางหลังปุ่มปิด เพราะปุ่มปิดใช้ data-x เหมือนกัน)
        const cap = document.createElement('div');
        cap.id = 'newsCap';
        s.querySelector('.sheet .grab').after(cap);
        [...s.querySelector('.sheet').children].filter((n) => n !== cap && !n.classList.contains('grab') && !n.classList.contains('actions')).forEach((n) => cap.appendChild(n));
        s.querySelector('.sheet').insertAdjacentHTML('beforeend', xbar('#newsCap', full.title, { print: false }));
        s.querySelector('.actions [data-x]').onclick = () => s.remove();
        const ed = s.querySelector('[data-edit]');
        if (ed) ed.onclick = () => { s.remove(); newsEdit(full); };
        const a = s.querySelector('[data-ack]');
        if (a) a.onclick = async () => { a.disabled = true; try { await api('POST', `/api/news/${r.id}/ack`); toast('รับทราบแล้ว'); s.remove(); reload(); } catch (err) { toast.err(err.message); a.disabled = false; } };
      });
    } else if (t === 'noti') {
      pane.innerHTML = `<div class="card">${noti.rows.length ? `${noti.unread ? '<div class="actions" style="margin:0 0 10px"><button class="soft" data-id="all">อ่านทั้งหมดแล้ว</button></div>' : ''}
        <ul class="list">${noti.rows.map((r) => `<li><span class="grow">${r.read_at ? '' : '<span class="pill brand">ใหม่</span> '}<b>${esc(r.title)}</b>${r.body ? `<br><span class="small">${esc(r.body)}</span>` : ''}<br>
        <span class="tiny muted">${r.from_name ? esc(r.from_name) + ' · ' : ''}${esc(thaiTime(r.created_at))}</span></span>${notiLink(r)}</li>`).join('')}</ul>` : '<p class="empty">ยังไม่มีการแจ้งเตือน</p>'}</div>`;
      act(pane, async () => { await api('POST', '/api/notifications/read', {}); reload(); });
    } else if (t === 'web' && webber) {
      await webPane(pane, wq);
    } else if (t === 'post') {
      const staff = has('director') ? (await GET('/api/staff')).rows : [];
      pane.innerHTML = `<form class="card">
        <div class="row"><div><label>ประเภท</label><select name="category"><option>ข่าวประชาสัมพันธ์</option><option>หนังสือราชการ</option><option>คำสั่ง</option><option>ประกาศ</option></select></div>
        <div><label>ผู้อ่าน</label><select name="audience"><option value="staff">บุคลากรในโรงเรียน</option><option value="both">บุคลากรและเว็บไซต์โรงเรียน</option><option value="public">เว็บไซต์โรงเรียนเท่านั้น</option></select></div></div>
        <p class="tiny muted">ข่าวที่ขึ้นเว็บไซต์ เจ้าหน้าที่เว็บไซต์จะตรวจก่อน แล้วแจ้งผลกลับมา</p>
        <label>หัวข้อ</label><input name="title" maxlength="200" required>
        <div class="row"><div><label>เลขที่หนังสือ</label><input name="doc_no" maxlength="40"></div><div><label>ลงวันที่</label><input type="date" name="doc_date"></div></div>
        <label>เนื้อหา</label><textarea name="body" rows="6"></textarea>
        <label><input type="checkbox" name="must_ack" value="1"> ต้องกดรับทราบ (ส่งถึงบุคลากรทุกคน ถ้าไม่ได้เลือกผู้รับ)</label>
        <label><input type="checkbox" name="pinned" value="1"> ปักหมุดไว้บนสุด</label>
        ${staff.length ? `<label><input type="checkbox" name="recipients_only" value="1"> หนังสือเฉพาะผู้รับ (คนอื่นมองไม่เห็น)</label>
          <details><summary class="small">เลือกผู้รับ (${staff.length} คน)</summary><div class="grid" style="margin-top:8px">${staff.map((s) => `<label class="small" style="margin:0;font-weight:500"><input type="checkbox" class="rcp" value="${s.id}"> ${esc(s.display_name)}${s.subject_group ? ` <span class="tiny muted">${esc(s.subject_group)}</span>` : ''}</label>`).join('')}</div></details>` : ''}
        <div class="actions"><button type="submit">ลงข่าว</button></div></form>`;
      onSubmit(pane.querySelector('form'), async (f, out) => {
        const ids = [...pane.querySelectorAll('.rcp:checked')].map((c) => Number(c.value));
        const r = await api('POST', '/api/news', { ...f, must_ack: !!f.must_ack, pinned: !!f.pinned, recipients_only: !!f.recipients_only, recipient_ids: ids, doc_date: f.doc_date || null });
        out.className = 'out ok';
        out.textContent = `ลงข่าวแล้ว${r.recipients ? ` ส่งแจ้งเตือนถึง ${r.recipients} คน` : ''}${r.web ? ` · ${r.web}` : ''}`;
        pane.querySelector('form').reset();
      });
    }
  };
  const WEB_STATUS = { pending: ['รอตรวจขึ้นเว็บ', 'warn'], approved: ['ขึ้นเว็บแล้ว', 'good'], returned: ['ส่งกลับ', 'bad'] };
  // แก้ข่าว: ผู้ลงข่าวหรือผู้บริหาร · ข่าวที่ขึ้นเว็บแล้วแก้ทีหลัง ต้องตรวจใหม่ (บนเว็บยังเป็นฉบับเดิม)
  const newsEdit = (n) => {
    const s = sheet(`<h3>แก้ไขข่าว</h3><form>
      <div class="row"><div><label>ประเภท</label><select name="category">${['ข่าวประชาสัมพันธ์', 'หนังสือราชการ', 'คำสั่ง', 'ประกาศ'].map((c) => `<option ${c === n.category ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
      ${n.recipients_only ? '' : `<div><label>ผู้อ่าน</label><select name="audience">${[['staff', 'บุคลากรในโรงเรียน'], ['both', 'บุคลากรและเว็บไซต์โรงเรียน'], ['public', 'เว็บไซต์โรงเรียนเท่านั้น']].map(([v, l]) => `<option value="${v}" ${v === n.audience ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`}</div>
      <label>หัวข้อ</label><input name="title" maxlength="200" required value="${esc(n.title)}">
      <label>เนื้อหา</label><textarea name="body" rows="7">${esc(n.body || '')}</textarea>
      <label><input type="checkbox" name="pinned" value="1" ${n.pinned ? 'checked' : ''}> ปักหมุดไว้บนสุด</label>
      <div class="actions"><button type="submit">บันทึก</button><button type="button" class="bad" data-del>ลบข่าว</button><button type="button" class="ghost" data-x>ปิด</button></div></form>`);
    s.querySelector('[data-x]').onclick = () => s.remove();
    s.querySelector('[data-del]').onclick = async (e) => {
      if (!(await askBox('ลบข่าวนี้? ข่าวจะหายจากแอปและจากเว็บไซต์', 'ยืนยัน', { danger: true }))) return;
      e.target.disabled = true;
      try { await api('DELETE', `/api/news/${n.id}`); toast('ลบข่าวแล้ว'); s.remove(); reload(); } catch (err) { toast.err(err.message); e.target.disabled = false; }
    };
    onSubmit(s.querySelector('form'), async (f) => {
      const r = await api('PUT', `/api/news/${n.id}`, { ...f, pinned: !!f.pinned });
      toast(r.web ? `บันทึกแล้ว · ${r.web}` : 'บันทึกแล้ว');
      s.remove(); reload();
    });
  };
  // เจ้าหน้าที่เว็บไซต์: ตรวจข่าว (อนุมัติ/ส่งกลับ) และแก้ข้อมูลหน้าเว็บ
  const webPane = async (pane, wq) => {
    const { visits, messages, can_edit } = await GET('/api/web/settings');
    const item = (r, btns) => `<li><span class="grow"><b>${esc(r.title)}</b><br><span class="tiny muted">${esc(r.category)} · ${esc(r.author || '')} · ${esc(thaiTime(r.updated_at || r.created_at))}${r.web_status === 'approved' ? ` · ขึ้นเว็บ ${esc(thaiTime(r.web_at))} · เปิดอ่าน ${r.web_views}` : ''}</span>
      ${r.web_status === 'pending' ? `<br><span class="small" style="white-space:pre-wrap">${esc(String(r.body || '').slice(0, 400))}</span>` : ''}${r.web_note ? `<br><span class="small err">ส่งกลับ: ${esc(r.web_note)}</span>` : ''}
      ${r.web_status === 'pending' && r.web_title ? '<br><span class="tiny muted">แก้หลังขึ้นเว็บ ตอนนี้บนเว็บยังเป็นฉบับก่อนแก้</span>' : ''}</span>${btns}</li>`;
    const B = (r) => (can_edit ? `<button class="good" data-id="${r.id}" data-a="approve">อนุมัติขึ้นเว็บ</button><button class="ghost" data-id="${r.id}" data-a="return">ส่งกลับ</button>` : '');
    const newMsgs = messages.filter((m) => m.status === 'new').length;
    pane.innerHTML = `<div class="stats"><div class="stat"><div class="v">${visits.today}</div><div class="k">ผู้เข้าชมวันนี้</div></div><div class="stat"><div class="v">${visits.d30}</div><div class="k">30 วันล่าสุด</div></div>
        <div class="stat"><div class="v">${wq.approved.length}</div><div class="k">ข่าวบนเว็บ</div></div><div class="stat ${newMsgs ? 'bad' : ''}"><div class="v">${newMsgs}</div><div class="k">ข้อความใหม่</div></div></div>
      <div class="card"><div class="row" style="align-items:center"><div class="grow"><b>หน้าเว็บไซต์โรงเรียน</b><br><span class="tiny muted">ทุกคนเปิดได้โดยไม่ต้องเข้าระบบ · แก้เมนู หน้าเว็บ สไลด์ ข่าว ผลงาน บุคลากร เทมเพลต และตั้งค่า ได้บนหน้าเว็บจริงด้วยปุ่มดินสอ (เหมือนเว็บเดิม)</span></div>
        <a class="btn" href="/site" target="_blank" rel="noopener">${can_edit || has('director') ? 'เปิดหน้าเว็บเพื่อแก้ไข' : 'เปิดหน้าเว็บ'}</a></div></div>
      <div class="card"><h3>รอตรวจ ${wq.pending.length} ข่าว</h3>${wq.pending.length ? `<ul class="list">${wq.pending.map((r) => item(r, B(r))).join('')}</ul>` : '<p class="empty">ไม่มีข่าวรอตรวจ</p>'}</div>
      <div class="card"><h3>ข้อความติดต่อจากหน้าเว็บ ${messages.length}</h3>${messages.length ? `<ul class="list">${messages.map((m) => `<li><span class="grow">${m.status === 'new' ? '<span class="pill brand">ใหม่</span> ' : ''}<b>${esc(m.sender_name)}</b>${m.sender_contact ? ` · <span class="small">${esc(m.sender_contact)}</span>` : ''}<br>
        <span class="small" style="white-space:pre-wrap">${esc(m.body)}</span><br><span class="tiny muted">${esc(thaiTime(m.created_at))}</span></span>
        ${can_edit ? `${m.status === 'new' ? `<button class="soft" data-id="${m.id}" data-a="msg-read">อ่านแล้ว</button>` : ''}<button class="ghost" data-id="${m.id}" data-a="msg-closed">ปิดเรื่อง</button>` : ''}</li>`).join('')}</ul>` : '<p class="empty">ยังไม่มีข้อความ</p>'}</div>
      <div class="card"><h3>ขึ้นเว็บแล้ว ${wq.approved.length} ข่าว</h3>${wq.approved.length ? `<ul class="list">${wq.approved.map((r) => item(r, can_edit ? `<button class="ghost" data-id="${r.id}" data-a="return">เอาออก</button>` : '')).join('')}</ul>` : '<p class="empty">ยังไม่มีข่าวบนเว็บ</p>'}</div>
      ${wq.returned.length ? `<div class="card"><h3>ส่งกลับให้แก้ ${wq.returned.length} ข่าว</h3><ul class="list">${wq.returned.map((r) => item(r, '')).join('')}</ul></div>` : ''}`;
    act(pane, async (d) => {
      if (d.a === 'approve') { const r = await api('POST', `/api/news/${d.id}/web`, { action: 'approve' }); toast(r.message); reload(); }
      else if (d.a === 'return') askNote('ส่งกลับให้ผู้ลงข่าว', 'เหตุผล (ผู้ลงข่าวจะเห็น)', 'ส่งกลับ', 'bad', (reason) => api('POST', `/api/news/${d.id}/web`, { action: 'return', reason }));
      else if (d.a.startsWith('msg-')) { await api('POST', `/api/web/messages/${d.id}`, { status: d.a.slice(4) }); reload(); }
    });
  };
  const notiLink = (r) => {
    const go = { leave_requests: '#/leave?t=queue', substitutions: '#/leave?t=subs', student_leave_requests: '#/sleave?t=list', news: '#/news', update: '#/admin?t=health' }[r.entity];
    return go ? `<a class="btn ghost" href="${go}">เปิด</a>` : '';
  };

  // =====================================================================================
  // ธนาคารขยะ
  // =====================================================================================
  pages.waste = async (params) => {
    const staffer = has('waste', 'director');
    const t = params.get('t') || 'deposit';
    const [{ items }, { classrooms }, sum] = await Promise.all([GET('/api/waste/items'), GET('/api/classrooms'), staffer ? GET('/api/waste/summary') : null]);
    app.innerHTML = `<h1>ธนาคารขยะ</h1>
      ${tabs('#/waste', t, [['deposit', 'บันทึกฝาก'], ['pending', 'รอยืนยัน', staffer, sum?.pending.length], ['sum', 'สรุปภาคเรียน', staffer]])}<div id="pane"></div>`;
    const pane = $('#pane');
    if (t === 'deposit') {
      const mine = classrooms.find((c) => c.mine);
      pane.innerHTML = `<form class="card">
        <div class="row"><div><label>ห้อง</label><select id="room">${classrooms.map((c) => `<option value="${c.id}" ${mine && mine.id === c.id ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></div>
        <div><label>นักเรียน</label><select name="student_id" id="stu" required></select></div></div>
        <div class="section-t">จำนวนที่นำมาฝาก</div>
        <ul class="list">${items.map((i) => `<li><span class="grow"><b>${esc(i.label)}</b><br><span class="tiny muted">${i.points_per_unit} คะแนน/${esc(i.unit)}</span></span><input type="number" class="qty" data-code="${esc(i.code)}" data-p="${i.points_per_unit}" min="0" step="0.1" style="max-width:110px" placeholder="0"> <span class="small muted">${esc(i.unit)}</span></li>`).join('')}</ul>
        <p>คะแนนที่จะได้ <b id="pts">0</b></p>
        <label>หมายเหตุ</label><input name="note" maxlength="200">
        <div class="actions"><button type="submit">บันทึก</button></div>
        <p class="tiny muted">${has('waste') ? 'คุณเป็นผู้รับผิดชอบธนาคารขยะ บันทึกแล้วยืนยันและให้คะแนนทันที' : 'ผู้รับผิดชอบธนาคารขยะจะยืนยันก่อน แล้วคะแนนจึงเข้าธนาคารความดี'}</p></form>`;
      const fill = async () => { const r = await GET(`/api/roster?classroom_id=${$('#room').value}`); $('#stu').innerHTML = r.students.map((s) => `<option value="${s.id}">${esc(s.number ?? '-')}. ${esc(s.first_name)} ${esc(s.last_name)}</option>`).join(''); };
      $('#room').onchange = fill;
      if (classrooms.length) await fill();
      const calc = () => { $('#pts').textContent = Math.floor([...pane.querySelectorAll('.qty')].reduce((a, q) => a + (Number(q.value) || 0) * Number(q.dataset.p), 0)); };
      pane.addEventListener('input', calc);
      onSubmit(pane.querySelector('form'), async (f, out) => {
        const lines = [...pane.querySelectorAll('.qty')].filter((q) => Number(q.value) > 0).map((q) => ({ code: q.dataset.code, qty: Number(q.value) }));
        const r = await api('POST', '/api/waste/deposit', { student_id: Number(f.student_id), items: lines, note: f.note || null });
        out.className = 'out ok';
        out.textContent = r.status === 'confirmed' ? `บันทึกและให้ ${r.points} คะแนนแล้ว` : `บันทึกแล้ว ${r.points} คะแนน รอผู้รับผิดชอบยืนยัน`;
        pane.querySelectorAll('.qty').forEach((q) => (q.value = ''));
        calc();
      });
    } else if (t === 'pending') {
      pane.innerHTML = `<div class="card">${sum.pending.length ? `<ul class="list">${sum.pending.map((p) => `<li><span class="grow"><b>${esc(p.name)}</b><br><span class="tiny muted">${esc(thaiDate(p.on_date))}${p.note ? ' · ' + esc(p.note) : ''}</span></span><span class="pts plus">+${p.points_expected}</span>
        <button class="good" data-id="${p.id}" data-a="confirm">ยืนยัน</button><button class="danger" data-id="${p.id}" data-a="reject">ไม่รับ</button></li>`).join('')}</ul>` : '<p class="empty">ไม่มีรายการรอยืนยัน</p>'}</div>`;
      act(pane, async (b) => { await api('POST', b.a === 'confirm' ? `/api/waste/${b.id}/confirm` : `/api/waste/${b.id}/reject`, {}); toast(b.a === 'confirm' ? 'ยืนยันและให้คะแนนแล้ว' : 'บันทึกไม่รับแล้ว'); reload(); });
    } else {
      pane.innerHTML = `<div class="card"><h3>ขยะที่รับแล้วในภาคเรียนนี้</h3>${sum.by_item.length ? `<table><tr><th>ประเภท</th><th class="num">จำนวน</th></tr>${sum.by_item.map((i) => `<tr><td>${esc(i.label)}</td><td class="num">${i.qty} ${esc(i.unit)}</td></tr>`).join('')}</table>` : '<p class="empty">ยังไม่มีรายการ</p>'}</div>
        ${x.xbar ? x.xbar('#pane', 'สรุปธนาคารขยะ') : ''}`;
    }
  };

  // =====================================================================================
  // ครูเข้าแถว / การมาปฏิบัติราชการ (งานบุคคล)
  // =====================================================================================
  pages.staffatt = async (params) => {
    const date = params.get('date') || todayTH();
    const d = await GET(`/api/staff-attendance?date=${date}`);
    const S = { present: ['มา', 'good'], absent: ['ไม่มา', 'bad'], leave: ['ลา', 'info'], official: ['ไปราชการ', 'info'] };
    const n = (k) => d.rows.filter((r) => r.status === k).length;
    const pg = page(`<h1>ครูเข้าแถว</h1>
      <div class="card noexport"><label>วันที่</label><input type="date" id="d" value="${esc(date)}"></div><div id="saCap"><p class="small muted">ประจำวันที่ ${esc(thaiDate(date))}</p>
      <div class="stats"><div class="stat good"><div class="v">${n('present')}</div><div class="k">มา</div></div><div class="stat bad"><div class="v">${n('absent')}</div><div class="k">ไม่มา</div></div>
        <div class="stat"><div class="v">${n('leave') + n('official')}</div><div class="k">ลา/ราชการ</div></div><div class="stat warn"><div class="v">${d.rows.filter((r) => !r.status).length}</div><div class="k">ยังไม่บันทึก</div></div></div>
      <div class="card"><div class="actions noexport" style="margin:0 0 10px"><button class="soft" id="allp">ทุกคนที่ยังว่าง = มา</button></div>
        <ul class="list">${d.rows.map((r) => `<li><span class="grow"><b>${esc(r.display_name)}</b><br><span class="tiny muted">${esc([r.staff_code, r.subject_group].filter(Boolean).join(' · '))}</span></span>
          ${r.leave_id ? pill(S[r.status]) : `<span class="seg" data-u="${r.id}"><button type="button" class="${r.status === 'present' ? 'good' : 'ghost'}" data-s="present">มา</button><button type="button" class="${r.status === 'absent' ? 'danger' : 'ghost'}" data-s="absent">ไม่มา</button></span>`}</li>`).join('')}</ul>
        <div class="actions noexport"><button id="save">บันทึก</button></div><p class="out noexport" id="out"></p></div></div>
      ${xbar('#saCap', `ครูเข้าแถว ${date}`)}`);
    $('#d').onchange = (e) => (location.hash = `#/staffatt?date=${e.target.value}`);
    const pick = new Map(d.rows.filter((r) => !r.leave_id && r.status).map((r) => [r.id, r.status]));
    const paint = (seg) => seg.querySelectorAll('button').forEach((b) => { const on = pick.get(Number(seg.dataset.u)) === b.dataset.s; b.className = on ? (b.dataset.s === 'present' ? 'good' : 'danger') : 'ghost'; });
    pg.addEventListener('click', (e) => {
      const b = e.target.closest('.seg button');
      if (!b) return;
      pick.set(Number(b.parentElement.dataset.u), b.dataset.s);
      paint(b.parentElement);
    });
    $('#allp').onclick = () => pg.querySelectorAll('.seg').forEach((seg) => { const u = Number(seg.dataset.u); if (!pick.has(u)) pick.set(u, 'present'); paint(seg); });
    $('#save').onclick = async () => {
      const out = $('#out');
      try {
        const r = await api('POST', '/api/staff-attendance', { date, items: [...pick].map(([user_id, status]) => ({ user_id, status })) });
        out.className = 'out ok'; out.textContent = `บันทึกแล้ว ${r.saved} คน`;
      } catch (err) { out.className = 'out err'; out.textContent = err.message; }
    };
  };

  // =====================================================================================
  // พลังสมาธิ (ระบบเสริม)
  // =====================================================================================
  pages.samathi = async () => {
    const key = 'samathi';
    const kind = state.me.user.kind;
    if (kind !== 'staff') {
      const st = await GET(`/api/addons/${key}/status`);
      if (!st.active) return (app.innerHTML = '<h1>พลังสมาธิ</h1><div class="card empty">โรงเรียนยังไม่ได้เปิดใช้พลังสมาธิ</div>');
      const guardian = kind === 'guardian';
      const ROLE = { school: 'โรงเรียนเปิดเป็นกิจกรรม', guardian: 'ผู้ปกครองตั้งไว้', student: 'นักเรียนตั้งไว้' };
      const pg = page(`<h1>พลังสมาธิ</h1>
        <div class="card"><p class="small">นั่งสมาธิในแอปพลังสมาธิครบ 10 นาที ได้คะแนนความดีวันละครั้ง แอปพลังสมาธิเห็นเพียงชื่อเล่นและชั้นเรียน ไม่เห็นชื่อจริงหรือเลขประจำตัว</p>
          ${guardian ? '<p class="tiny muted">ผู้ปกครองปิดได้ทุกเมื่อ และเมื่อปิดแล้ว โรงเรียนเปิดทับไม่ได้</p>' : ''}</div>
        <div class="card"><ul class="list">${st.children.map((c) => `<li><span class="grow"><b>${esc(c.name)}</b><br><span class="tiny muted">${c.set_role ? ROLE[c.set_role] : 'ยังไม่ได้เปิด'}</span></span>
          <span class="pill ${c.state === 'on' ? 'good' : ''}">${c.state === 'on' ? 'เปิดอยู่' : 'ปิดอยู่'}</span>
          ${guardian || c.state === 'on' || st.minors_mode === 'school_activity' ? `<button class="${c.state === 'on' ? 'ghost' : ''}" data-id="${c.student_id}" data-s="${c.state === 'on' ? 'off' : 'on'}">${c.state === 'on' ? 'ปิด' : 'เปิด'}</button>` : ''}</li>`).join('')}</ul></div>
        <div id="lk"></div>`);
      act(pg, async (b) => { await api('POST', `/api/addons/${key}/consent`, { state: b.s, student_id: Number(b.id) }); toast(b.s === 'on' ? 'เปิดแล้ว' : 'ปิดแล้ว'); reload(); });
      if (kind === 'student' && st.children[0]?.state === 'on') {
        const l = await GET(`/api/addons/${key}/link`).catch(() => null);
        if (l) $('#lk').innerHTML = `<div class="card"><h3>รหัสเชื่อมบัญชี</h3><p class="small">ใส่รหัสนี้ในแอปพลังสมาธิ เพื่อให้คะแนนเข้าธนาคารความดี</p>
          <p style="font-size:22px;font-weight:700;letter-spacing:1px">${esc(l.pseudo_id)}</p><p class="tiny muted">ชื่อที่แอปเห็น: ${esc(l.nickname)}${l.grade ? ' · ' + esc(l.grade) : ''}</p>
          <button class="soft" id="cp">คัดลอกรหัส</button></div>`;
        const cp = $('#cp');
        if (cp) cp.onclick = () => navigator.clipboard?.writeText(l.pseudo_id).then(() => toast('คัดลอกแล้ว'));
      }
      return;
    }
    // ผู้บริหาร/ผู้ดูแล: สรุปผล + เปิดเป็นกิจกรรมทั้งห้อง + ติดตั้ง
    const h = await GET('/api/home');
    const installed = (h.badges?.addons || []).find((a) => a.key === key);
    const [rep, { classrooms }] = await Promise.all([installed ? GET(`/api/addons/${key}/report`) : null, GET('/api/classrooms')]);
    app.innerHTML = `<h1>พลังสมาธิ</h1>
      ${installed ? `<div class="stats"><div class="stat"><div class="v">${rep.enabled_students}</div><div class="k">นักเรียนที่เปิดใช้</div></div><div class="stat"><div class="v">${rep.students}</div><div class="k">นักเรียนที่นั่งสมาธิ</div></div>
        <div class="stat"><div class="v">${rep.sessions}</div><div class="k">ครั้ง</div></div><div class="stat good"><div class="v">${Math.round(rep.seconds / 60)}</div><div class="k">นาทีรวม</div></div></div>
      <form class="card" id="cf"><h3>เปิด/ปิดเป็นกิจกรรมของห้อง</h3>
        <div class="row"><div><label>ห้อง</label><select name="classroom_id">${classrooms.map((c) => `<option value="${c.id}">${esc(c.label)} (${c.students} คน)</option>`).join('')}</select></div>
        <div><label>สถานะ</label><select name="state"><option value="on">เปิด</option><option value="off">ปิด</option></select></div></div>
        <p class="tiny muted">${installed.minors_mode === 'guardian_consent' ? 'ตั้งไว้ให้ผู้ปกครองเปิดเอง โรงเรียนปิดได้อย่างเดียว' : 'นักเรียนที่ผู้ปกครองขอปิดไว้ จะไม่ถูกเปิดทับ'}</p>
        <div class="actions"><button type="submit">บันทึก</button></div></form>` : '<div class="card empty">ยังไม่ได้ติดตั้งพลังสมาธิ</div>'}
      ${has('admin') ? `<form class="card" id="inst"><h3>${installed ? 'ติดตั้งใหม่ (สร้างกุญแจใหม่)' : 'ติดตั้งพลังสมาธิ'}</h3>
        <label>นักเรียนต่ำกว่า 18 ปี</label><select name="minors_mode"><option value="school_activity">โรงเรียนเปิดเป็นกิจกรรม ผู้ปกครองขอปิดได้</option><option value="guardian_consent">ผู้ปกครองต้องเปิดเอง</option></select>
        <div class="actions"><button type="submit" class="${installed ? 'ghost' : ''}">${installed ? 'สร้างกุญแจใหม่' : 'ติดตั้ง'}</button></div></form>` : ''}`;
    const cf = $('#cf');
    if (cf) onSubmit(cf, async (f, out) => { const r = await api('POST', `/api/addons/${key}/consent`, { state: f.state, classroom_id: Number(f.classroom_id) }); out.className = 'out ok'; out.textContent = `บันทึกแล้ว ${r.count} คน`; });
    const inst = $('#inst');
    if (inst) onSubmit(inst, async (f, out) => {
      if (installed && !(await askBox('กุญแจเดิมจะใช้ไม่ได้ ต้องนำกุญแจใหม่ไปใส่ในแอปพลังสมาธิ ทำต่อหรือไม่'))) return;
      const r = await api('POST', '/api/admin/addons', { key, name: 'พลังสมาธิ', minors_mode: f.minors_mode });
      out.className = 'out ok';
      out.innerHTML = `ติดตั้งแล้ว นำค่าด้านล่างไปใส่ในแอปพลังสมาธิ (กุญแจแสดงครั้งเดียว)<pre class="box">ที่อยู่รับข้อมูล: ${esc(r.webhook_url)}\nกุญแจ: ${esc(r.webhook_secret)}</pre>`;
    });
  };
}
