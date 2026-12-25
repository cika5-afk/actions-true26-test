// แก้ตารางสอนในระบบ (งานตารางสอน/ผู้ดูแล) — ตารางแบบเดียวกับหน้าตารางสอนเดิม แตะช่องเพื่อเพิ่ม แก้ ย้าย ลบคาบ
// เตือนเมื่อครูสอนสองห้องพร้อมกัน หรือห้องมีสองวิชาในคาบเดียว (ยืนยันได้ถ้าตั้งใจสอนรวม/แยกกลุ่ม)
// แท็บ: ห้องเรียน · ครู · ตารางชน · ภาระงานสอน · คัดลอกจากภาคก่อน

const DAY = { 1: 'จันทร์', 2: 'อังคาร', 3: 'พุธ', 4: 'พฤหัสบดี', 5: 'ศุกร์', 6: 'เสาร์', 7: 'อาทิตย์' };

export function install(x) {
  const { pages, api, GET, $, esc, toast, state, app, xbar, downloadCSV } = x;
  const roles = () => state.me?.user.roles || [];
  const canEdit = () => roles().includes('admin') || roles().includes('timetable');
  const reload = () => dispatchEvent(new HashChangeEvent('hashchange'));
  const sheet = (html) => {
    const bg = document.createElement('div');
    bg.className = 'sheet-bg';
    bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
    bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
    document.body.appendChild(bg);
    return bg;
  };

  pages.ttedit = async (params) => {
    if (!canEdit()) { app.innerHTML = '<div class="card"><p>หน้านี้สำหรับงานตารางสอนและผู้ดูแลระบบ ครูดูตารางของตัวเองได้ที่เมนูตารางสอน</p><a class="btn ghost" href="#/timetable">ตารางสอนของฉัน</a></div>'; return; }
    const d = await GET('/api/timetable/edit');
    const v = params.get('v') || (params.get('t') ? 'teacher' : 'room');
    const subj = new Map(d.subjects.map((s) => [s.id, s]));
    const room = new Map(d.classrooms.map((c) => [c.id, c]));
    const tch = new Map(d.teachers.map((t) => [t.id, t]));
    const nClash = d.clashes.teacher.length + d.clashes.room.length;
    const tabs = [['room', 'ห้องเรียน'], ['teacher', 'ครู'], ['clash', `ตารางชน${nClash ? ` <b>${nClash}</b>` : ''}`], ['load', 'ภาระงานสอน'], ['copy', 'คัดลอกจากภาคก่อน']];
    const head = `<h1>แก้ตารางสอน <small class="muted">ภาค ${esc(d.term.term_no)}/${esc(d.term.year_be)}</small></h1>
      <div class="tabs noprint">${tabs.map(([k, t]) => `<a href="#/ttedit?v=${k}" class="${k === v ? 'on' : ''}">${t}</a>`).join('')}</div>`;
    if (v === 'clash') return clashView(d, head, room);
    if (v === 'load') return loadView(d, head);
    if (v === 'copy') return copyView(d, head);

    // ---------- ตารางรายห้อง / รายครู ----------
    const byTeacher = v === 'teacher';
    const list = byTeacher ? d.teachers : d.classrooms;
    const want = Number(params.get(byTeacher ? 't' : 'c'));
    const cur = list.find((r) => r.id === want) || list[0];
    if (!cur) { app.innerHTML = `${head}<div class="card"><p class="muted">ยังไม่มี${byTeacher ? 'ครู' : 'ห้องเรียน'}ในภาคนี้ ตั้งค่าที่เมนูผู้ดูแลก่อน</p></div>`; return; }
    const mine = d.entries.filter((e) => (byTeacher ? e.t === cur.id : e.c === cur.id));
    const at = new Map();
    for (const e of mine) { const k = e.w + '|' + e.s; at.set(k, (at.get(k) || []).concat(e)); }
    const days = [1, 2, 3, 4, 5].concat(d.entries.some((e) => e.w > 5) ? [6, 7] : []);
    const clashKey = new Set([
      ...d.clashes.teacher.filter((c) => !byTeacher || c.teacher_id === cur.id).flatMap((c) => d.entries.filter((e) => e.w === c.weekday && e.s === c.slot && e.t === c.teacher_id).map((e) => `${e.c}|${e.w}|${e.s}`)),
      ...d.clashes.room.map((c) => `${c.classroom_id}|${c.weekday}|${c.slot}`),
    ]);
    const title = byTeacher ? `ตารางสอน ${cur.name}` : `ตารางเรียน ${cur.label}`;
    const cell = (w, s) => {
      const l = at.get(w + '|' + s) || [];
      const bad = l.some((e) => clashKey.has(`${e.c}|${e.w}|${e.s}`));
      const inner = l.map((e) => `<span class="ck-wc"><b>${esc(subj.get(e.sub)?.code || '-')}</b><small>${esc(byTeacher ? room.get(e.c)?.label || '' : tch.get(e.t)?.name || '')}${e.place ? ' · ' + esc(e.place) : ''}</small></span>`).join('');
      return `<td><button type="button" class="tte-cell ${bad ? 'clash' : ''} ${l.length ? '' : 'empty'}" data-w="${w}" data-s="${s}">${inner || '<span class="muted">+</span>'}</button></td>`;
    };
    app.innerHTML = `${head}
      <div class="card noprint noexport"><select id="pick">${list.map((r) => `<option value="${r.id}" ${r.id === cur.id ? 'selected' : ''}>${esc(byTeacher ? `${r.name}${r.code ? ' (' + r.code + ')' : ''}${r.grp ? ' · ' + r.grp : ''}` : r.label)}</option>`).join('')}</select>
        <p class="muted small" style="margin:8px 0 0">แตะช่องเพื่อเพิ่ม แก้ ย้าย หรือลบคาบ · ช่องสีแดงคือตารางชน · ${mine.length} คาบต่อสัปดาห์</p></div>
      <div id="tteCap"><section class="ck-week tt-page"><div class="ck-wh"><b>📅 ${esc(title)}</b></div>
        <div class="ck-wscroll"><table class="ck-wt">
          <thead><tr><th>วัน</th>${d.slots.map((s) => `<th>${s.slot}<small>${esc(s.starts)}-${esc(s.ends)}</small></th>`).join('')}</tr></thead>
          <tbody>${days.map((w) => `<tr><th class="d${w}">${DAY[w]}</th>${d.slots.map((s) => cell(w, s.slot)).join('')}</tr>`).join('')}</tbody>
        </table></div></section></div>
      ${xbar('#tteCap', title)}`;
    $('#pick').onchange = () => (location.hash = `#/ttedit?v=${v}&${byTeacher ? 't' : 'c'}=${$('#pick').value}`);
    app.querySelectorAll('.tte-cell').forEach((b) => (b.onclick = () => openCell(d, Number(b.dataset.w), Number(b.dataset.s), at.get(b.dataset.w + '|' + b.dataset.s) || [], byTeacher ? { t: cur.id } : { c: cur.id })));
  };

  // ---------- แผ่นแก้ไขช่องเดียว ----------
  function openCell(d, w, s, list, fix) {
    const subj = new Map(d.subjects.map((x) => [x.id, x]));
    const room = new Map(d.classrooms.map((c) => [c.id, c]));
    const tch = new Map(d.teachers.map((t) => [t.id, t]));
    const slot = d.slots.find((x) => x.slot === s);
    const row = (e) => `<li><div><b>${esc(subj.get(e.sub)?.code || '-')}</b> ${esc(subj.get(e.sub)?.name || '')}<br><small class="muted">${esc(room.get(e.c)?.label || '')} · ${esc(tch.get(e.t)?.name || '')}${e.place ? ' · ' + esc(e.place) : ''}${e.subs ? ` · มีประวัติสอนแทน ${e.subs} ครั้ง` : ''}</small></div><button type="button" class="ghost" data-edit="${e.id}">แก้</button></li>`;
    const sh = sheet(`<h3>${DAY[w]} คาบ ${s}${slot ? ` <small class="muted">${esc(slot.starts)}-${esc(slot.ends)}</small>` : ''}</h3>
      ${list.length ? `<ul class="list">${list.map(row).join('')}</ul>` : '<p class="muted">ช่องนี้ยังว่าง</p>'}
      <div id="tteForm"></div>
      <div class="actions"><button type="button" id="tteAdd">+ เพิ่มคาบในช่องนี้</button></div>`);
    const form = (e) => {
      const isNew = !e;
      e = e || { w, s, c: fix.c || d.classrooms[0]?.id, t: fix.t || null, sub: null, place: '' };
      const busyAt = (ww, ss, cc) => new Map(d.entries.filter((x) => x.w === ww && x.s === ss && x.c !== cc && x.id !== e.id).map((x) => [x.t, room.get(x.c)?.label || '']));
      const busy = busyAt(e.w, e.s, e.c);
      const groups = [...new Set(d.teachers.map((t) => t.grp || 'ไม่ระบุกลุ่มสาระ'))];
      const sv = subj.get(e.sub);
      const box = sh.querySelector('#tteForm');
      box.innerHTML = `<form class="card" id="tteF"><b>${isNew ? 'เพิ่มคาบ' : 'แก้คาบ'}</b>
        <label>วิชา (พิมพ์รหัสหรือชื่อ)</label><input name="subject" list="tteSubj" value="${sv ? esc(`${sv.code} ${sv.name}`) : ''}" placeholder="เช่น ค21101 คณิตศาสตร์" required>
        <datalist id="tteSubj">${d.subjects.map((x) => `<option value="${esc(`${x.code} ${x.name}`)}"></option>`).join('')}</datalist>
        <label>ครูผู้สอน</label><select name="teacher_id" required><option value="">เลือกครู</option>${groups.map((g) => `<optgroup label="${esc(g)}">${d.teachers.filter((t) => (t.grp || 'ไม่ระบุกลุ่มสาระ') === g).map((t) => `<option value="${t.id}" ${t.id === e.t ? 'selected' : ''}>${esc(t.name)}${busy.has(t.id) ? ` (ไม่ว่าง: ${esc(busy.get(t.id))})` : ''}</option>`).join('')}</optgroup>`).join('')}</select>
        <div class="grid"><div><label>วัน</label><select name="weekday">${[1, 2, 3, 4, 5, 6, 7].map((k) => `<option value="${k}" ${k === e.w ? 'selected' : ''}>${DAY[k]}</option>`).join('')}</select></div>
          <div><label>คาบ</label><select name="slot">${d.slots.map((x) => `<option value="${x.slot}" ${x.slot === e.s ? 'selected' : ''}>${x.slot}</option>`).join('')}</select></div></div>
        <label>ห้องเรียน</label><select name="classroom_id">${d.classrooms.map((c) => `<option value="${c.id}" ${c.id === e.c ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select>
        <label>สถานที่ (เว้นว่างได้)</label><input name="place" maxlength="60" value="${esc(e.place || '')}">
        ${e.subs ? '<p class="muted small">คาบนี้มีประวัติสอนแทน จึงย้ายวัน คาบ หรือห้องไม่ได้ เปลี่ยนครู วิชา สถานที่ได้</p>' : ''}
        <div id="tteMsg"></div>
        <div class="actions">${isNew ? '' : '<button type="button" class="danger ghost" id="tteDel">ลบคาบนี้</button>'}<button type="submit">บันทึก</button></div></form>`;
      const f = box.querySelector('#tteF');
      const send = async (force) => {
        const fd = Object.fromEntries(new FormData(f));
        const txt = String(fd.subject || '').trim();
        const hit = d.subjects.find((x) => txt === `${x.code} ${x.name}` || txt === x.code || txt === x.name);
        const [code, ...rest] = txt.split(/\s+/);
        const body = { weekday: Number(fd.weekday), slot: Number(fd.slot), classroom_id: Number(fd.classroom_id), teacher_id: Number(fd.teacher_id), place: fd.place, force: !!force,
          ...(hit ? { subject_id: hit.id } : { code, name: rest.join(' ') || code }) };
        const msg = box.querySelector('#tteMsg');
        try {
          const r = await api(isNew ? 'POST' : 'PUT', isNew ? '/api/timetable/entries' : `/api/timetable/entries/${e.id}`, body);
          if (!r.ok) {
            msg.innerHTML = `<div class="box warn"><b>ตารางชน</b><ul>${r.clashes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul><p class="small">ถ้าตั้งใจสอนรวมห้องหรือแยกกลุ่ม กดยืนยันได้</p><button type="button" id="tteForce">ยืนยันบันทึก</button></div>`;
            msg.querySelector('#tteForce').onclick = () => send(true);
            return;
          }
          toast('บันทึกแล้ว'); sh.remove(); reload();
        } catch (err) { msg.innerHTML = `<p class="err">${esc(err.message)}</p>`; }
      };
      f.onsubmit = (ev) => { ev.preventDefault(); send(false); };
      const del = box.querySelector('#tteDel');
      if (del) del.onclick = async () => {
        if (!(await askBox('ลบคาบนี้ออกจากตาราง?', 'ยืนยัน', { danger: true }))) return;
        try { await api('DELETE', `/api/timetable/entries/${e.id}`); toast('ลบแล้ว'); sh.remove(); reload(); } catch (err) { box.querySelector('#tteMsg').innerHTML = `<p class="err">${esc(err.message)}</p>`; }
      };
    };
    sh.querySelector('#tteAdd').onclick = () => form(null);
    sh.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => form(d.entries.find((x) => x.id === Number(b.dataset.edit)))));
    if (!list.length) form(null);
  }

  // ---------- ตารางชน ----------
  function clashView(d, head, room) {
    const { teacher, room: rc } = d.clashes;
    app.innerHTML = `${head}<div id="tteClash" class="card">
      ${!teacher.length && !rc.length ? '<p class="ok">ไม่มีตารางชน ครูไม่ได้สอนสองห้องพร้อมกัน และแต่ละห้องมีวิชาเดียวต่อคาบ</p>' : ''}
      ${teacher.length ? `<h3>ครูสอนสองห้องในคาบเดียว ${teacher.length} ช่อง</h3><ul class="list">${teacher.map((c) => `<li><div><b>${esc(c.teacher)}</b><br><small class="muted">${DAY[c.weekday]} คาบ ${c.slot} · ห้อง ${esc(c.rooms)}</small></div><a class="btn ghost" href="#/ttedit?v=teacher&t=${c.teacher_id}">แก้</a></li>`).join('')}</ul>` : ''}
      ${rc.length ? `<h3>ห้องมีหลายวิชาในคาบเดียว ${rc.length} ช่อง</h3><ul class="list">${rc.map((c) => `<li><div><b>${esc(c.classroom)}</b><br><small class="muted">${DAY[c.weekday]} คาบ ${c.slot} · วิชา ${esc(c.codes || '-')}</small></div><a class="btn ghost" href="#/ttedit?v=room&c=${c.classroom_id}">แก้</a></li>`).join('')}</ul>` : ''}
      <p class="muted small">ช่องที่ตั้งใจสอนรวมห้องหรือแยกกลุ่ม ปล่อยไว้ได้ ระบบแค่แสดงให้เห็น</p></div>
      ${xbar('#tteClash', 'ตารางชน')}`;
  }

  // ---------- ภาระงานสอน ----------
  function loadView(d, head) {
    const n = new Map();
    for (const e of d.entries) n.set(e.t, (n.get(e.t) || 0) + 1);
    const rows = d.teachers.map((t) => ({ ...t, n: n.get(t.id) || 0 }));
    app.innerHTML = `${head}<div id="tteLoad" class="card"><h3>ภาระงานสอน (คาบต่อสัปดาห์)</h3>
      <div class="scroll"><table><thead><tr><th>ครู</th><th>กลุ่มสาระ</th><th>คาบ</th><th class="noprint noexport"></th></tr></thead>
      <tbody>${rows.map((t) => `<tr><td>${esc(t.name)}${t.code ? ` <small class="muted">${esc(t.code)}</small>` : ''}</td><td>${esc(t.grp || '-')}</td><td><b>${t.n}</b></td><td class="noprint noexport"><a href="#/ttedit?v=teacher&t=${t.id}">ดูตาราง</a></td></tr>`).join('')}</tbody></table></div>
      <div class="actions noprint noexport"><button type="button" class="ghost" id="tteCsv">ไฟล์ CSV</button></div></div>
      ${xbar('#tteLoad', 'ภาระงานสอน')}`;
    $('#tteCsv').onclick = () => downloadCSV('ภาระงานสอน', [['ครู', 'รหัสครู', 'กลุ่มสาระ', 'คาบต่อสัปดาห์'], ...rows.map((t) => [t.name, t.code || '', t.grp || '', t.n])]);
  }

  // ---------- คัดลอกจากภาคก่อน ----------
  function copyView(d, head) {
    const have = d.entries.length;
    app.innerHTML = `${head}<div class="card"><h3>คัดลอกตารางจากภาคเรียนอื่น</h3>
      ${!d.other_terms.length ? '<p class="muted">ยังไม่มีภาคเรียนอื่นที่มีตารางสอน</p>' : `
      <p class="muted small">จับคู่ห้องด้วยชื่อห้อง (เช่น ม.1/1) วิชาด้วยรหัสวิชา ครูคนเดิม ครูที่ปิดบัญชีแล้วจะไม่ถูกคัดลอก เวลาคาบใช้ของภาคนี้</p>
      <label>จากภาคเรียน</label><select id="from">${d.other_terms.map((t) => `<option value="${t.id}">${esc(t.term_no)}/${esc(t.year_be)} (${t.n} คาบ)</option>`).join('')}</select>
      ${have ? `<label><input type="checkbox" id="rep"> แทนที่ตารางเดิมของภาคนี้ (${have} คาบ)</label>` : ''}
      <div class="actions"><button type="button" id="chk">ตรวจก่อนคัดลอก</button></div><div id="o"></div>`}</div>`;
    const chk = $('#chk');
    if (!d.other_terms.length || !chk) return;
    chk.onclick = async () => {
      const body = { from_term_id: Number($('#from').value), replace: !!(have && $('#rep').checked) };
      const o = $('#o');
      try {
        const r = await api('POST', '/api/timetable/copy', { ...body, dry_run: true });
        o.innerHTML = `<p>คัดลอกได้ ${r.copy} คาบ จากภาค ${esc(r.from)}</p>
          ${r.skipped_rooms.length ? `<p class="warn small">ไม่พบห้องในภาคนี้: ${esc(r.skipped_rooms.join(', '))}</p>` : ''}
          ${r.skipped_slots ? `<p class="warn small">ข้าม ${r.skipped_slots} คาบ เพราะภาคนี้มีจำนวนคาบน้อยกว่า</p>` : ''}
          <button type="button" id="go">คัดลอก</button>`;
        $('#go').onclick = async () => {
          try { const x2 = await api('POST', '/api/timetable/copy', body); o.innerHTML = `<p class="ok">คัดลอกแล้ว ภาคนี้มี ${x2.copied} คาบ</p><a class="btn ghost" href="#/ttedit?v=clash">ดูตารางชน</a>`; } catch (e) { o.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
        };
      } catch (e) { o.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
    };
  }
}
