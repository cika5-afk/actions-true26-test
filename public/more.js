// หน้าจอรุ่น 0.6 — ระบบที่ Actions เดิมมีและยังขาด: งานบุคคล · ปฏิทินผู้บริหาร · หน้าเสาธง · คำสั่งไปราชการ (พิมพ์ A4)
// ขอออกนอกโรงเรียน · เช็คแต่งกาย · งานทะเบียน/DMC · ดูแลช่วยเหลือนักเรียน · รูปนักเรียน · บัตร QR/สแกนให้ความดี
// เวรสภานักเรียน · ขอบคุณครู · เช็คชื่อชุมนุม/ผลประเมิน — หน้าตาแบบเดียวกับแอป Actions เดิม (การ์ด แท็บ รายการ ปุ่มล่าง)

const DAY = ['', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์'];
const DAY_S = ['', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];
const HR_ST = { active: ['ปฏิบัติงาน', 'good'], moved: ['ย้าย', 'info'], retired: ['เกษียณ', ''], left: ['ลาออก', 'bad'], died: ['ถึงแก่กรรม', ''] };
const EX_ST = { present: ['✓', 'อยู่', 'good'], absent: ['✗', 'ไม่อยู่', 'bad'], official: ['✈', 'ไปราชการ', 'info'], leave: ['ล', 'ลา', 'warn'] };
const RQ_ST = { pending: ['รออนุมัติ', 'warn'], approved: ['อนุมัติแล้ว', 'good'], rejected: ['ไม่อนุมัติ', 'bad'], cancelled: ['ยกเลิก', ''], out: ['ออกไปแล้ว', 'info'], returned: ['กลับแล้ว', 'good'] };
const ALLOW = { full: 'ตามสิทธิ์', '2of3': '2 ใน 3 ส่วน', '1of3': '1 ใน 3 ส่วน', none: 'ไม่เบิก' };
const VEH = { public: 'รถโดยสารประจำทาง', private: 'รถยนต์ส่วนตัว', school: 'รถยนต์ของโรงเรียน' };
const STU_ST = { active: ['กำลังศึกษา', 'good'], moved: ['ย้ายออก', 'info'], graduated: ['จบการศึกษา', ''], left: ['ออกกลางคัน', 'bad'] };
const weekdayOf = (d) => ((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1;
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const thaiDigits = (s) => String(s).replace(/\d/g, (c) => '๐๑๒๓๔๕๖๗๘๙'[c]);
const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const longDate = (d) => (d ? `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(0, 4)) + 543}` : '');
const opId = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

export function install(x) {
  const { pages, api, GET, $, esc, toast, onSubmit, state, todayTH, thaiDate, app, xbar, parseCSV, downloadCSV, templateBox } = x;
  const roles = () => state.me?.user.roles || [];
  const has = (...r) => roles().includes('admin') || r.some((k) => roles().includes(k));
  const isStaff = () => state.me?.user.kind === 'staff';
  const pill = ([t, c]) => `<span class="pill ${c || ''}">${esc(t)}</span>`;
  const tabs = (base, cur, list) => `<div class="tabs noprint">${list.filter((t) => t[2] !== false).map(([k, t, , n]) => `<a href="${base}?t=${k}" class="${k === cur ? 'on' : ''}">${t}${n ? ` <b>${n}</b>` : ''}</a>`).join('')}</div>`;
  const reload = () => dispatchEvent(new HashChangeEvent('hashchange'));
  const sheet = (html) => {
    const bg = document.createElement('div');
    bg.className = 'sheet-bg';
    bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
    bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
    document.body.appendChild(bg);
    return bg;
  };
  const act = (el, fn) => el && el.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-a]');
    if (!b) return;
    b.disabled = true;
    try { await fn(b.dataset, b); } catch (err) { toast.err(err.message); b.disabled = false; }
  });
  const askNote = (title, label, okText, cls, send) => {
    const s = sheet(`<h3>${esc(title)}</h3><form><label>${esc(label)}</label><textarea name="note" rows="2" maxlength="300"></textarea>
      <div class="actions"><button type="submit" class="${cls}">${esc(okText)}</button><button type="button" class="ghost" data-x>ปิด</button></div></form>`);
    s.querySelector('[data-x]').onclick = () => s.remove();
    onSubmit(s.querySelector('form'), async (f) => { await send(f.note || ''); s.remove(); reload(); });
  };
  const empty = (t) => `<p class="empty">${esc(t)}</p>`;
  const opts = (obj, cur) => Object.entries(obj).map(([k, v]) => `<option value="${esc(k)}"${k === cur ? ' selected' : ''}>${esc(Array.isArray(v) ? v[0] : v)}</option>`).join('');
  const myKids = async () => ((await GET('/api/home')).children || []).filter(Boolean);
  const school = () => state.settings?.school || {};

  // =====================================================================================
  // งานบุคคล
  // =====================================================================================
  pages.hr = async (params) => {
    const t = params.get('t') || 'staff';
    const showAll = params.get('all') === '1';
    const d = await GET('/api/hr/staff' + (showAll ? '?all=1' : ''));
    app.innerHTML = `<h1>งานบุคคล</h1>
      ${tabs('#/hr', t, [['staff', 'ทำเนียบบุคลากร'], ['summary', 'สรุปการมาปฏิบัติราชการ'], ['late', 'บันทึกครูมาสาย', has('hr', 'director')], ['groups', 'วันเวรหน้าเสาธง', has('hr', 'director')]])}
      <div id="pane"></div>`;
    const pane = $('#pane');
    if (t === 'staff') {
      const byG = new Map();
      for (const r of d.rows) { const g = r.group_label || 'ไม่ระบุกลุ่มสาระ/ฝ่าย'; if (!byG.has(g)) byG.set(g, []); byG.get(g).push(r); }
      pane.innerHTML = `<div id="hrCap"><div class="card noprint"><label class="chk"><input type="checkbox" id="hrAll"${showAll ? ' checked' : ''}> แสดงคนที่ย้าย/เกษียณ/ลาออกแล้วด้วย</label></div>
        <div class="stats"><div class="stat"><div class="v">${d.rows.filter((r) => r.hr_status === 'active').length}</div><div class="k">ปฏิบัติงานอยู่</div></div><div class="stat"><div class="v">${byG.size}</div><div class="k">กลุ่มสาระ/ฝ่าย</div></div></div>
        ${[...byG].map(([g, rows]) => `<div class="card"><h3>${esc(g)} <span class="muted small">${rows.length} คน</span></h3><ul class="list">${rows.map((r) => `<li><span class="grow"><b>${esc(r.display_name)}</b>${r.hr_status !== 'active' ? ' ' + pill(HR_ST[r.hr_status] || [r.hr_status]) : ''}<br>
          <span class="tiny muted">${esc([r.staff_code, r.position, r.academic_rank, r.employment, r.qualification && `${r.qualification}${r.major ? ' ' + r.major : ''}`, r.phone].filter(Boolean).join(' · ') || '-')}</span></span>
          ${d.can_edit ? `<button type="button" class="ghost noexport" data-a="edit" data-id="${r.id}">แก้ไข</button>` : ''}</li>`).join('')}</ul></div>`).join('') || `<div class="card">${empty('ยังไม่มีบุคลากร')}</div>`}
        ${xbar('#hrCap', 'ทำเนียบบุคลากร')}</div>
        ${d.rows.length ? '<div class="actions noprint"><button type="button" class="soft" id="hrCsv">ส่งออก Excel (CSV)</button></div>' : ''}`;
      $('#hrAll').onchange = (e) => (location.hash = `#/hr?t=staff${e.target.checked ? '&all=1' : ''}`);
      const csv = $('#hrCsv');
      if (csv) csv.onclick = () => downloadCSV('ทำเนียบบุคลากร', [['รหัส', 'ชื่อ-สกุล', 'ตำแหน่ง', 'วิทยฐานะ', 'ประเภท', 'เลขที่ตำแหน่ง', 'วุฒิ', 'วิชาเอก', 'กลุ่มสาระ/ฝ่าย', 'งาน', 'โทร', 'สถานะ', 'วันที่มีผล'],
        ...d.rows.map((r) => [r.staff_code, r.display_name, r.position, r.academic_rank, r.employment, r.position_no, r.qualification, r.major, r.group_label, r.division, r.phone, (HR_ST[r.hr_status] || [r.hr_status])[0], r.hr_effective_on])]);
      act(pane, async (b) => {
        const r = d.rows.find((x) => x.id === Number(b.id));
        b.disabled = false;
        const f = (k, l, extra = '') => `<label>${l}</label><input name="${k}" value="${esc(r[k] || '')}" maxlength="120" ${extra}>`;
        const s = sheet(`<h3>${esc(r.display_name)}</h3><form>
          <div class="row"><div>${f('position', 'ตำแหน่ง')}</div><div>${f('academic_rank', 'วิทยฐานะ')}</div></div>
          <div class="row"><div>${f('employment', 'ประเภท (ข้าราชการ/พนักงานราชการ/ครูอัตราจ้าง)')}</div><div>${f('position_no', 'เลขที่ตำแหน่ง')}</div></div>
          <div class="row"><div>${f('qualification', 'วุฒิการศึกษา')}</div><div>${f('major', 'วิชาเอก')}</div></div>
          <div class="row"><div><label>กลุ่มสาระ/ฝ่าย</label><select name="group_code"><option value="">-</option>${d.groups.map((g) => `<option value="${esc(g.code)}"${g.code === r.group_code ? ' selected' : ''}>${esc(g.label)}</option>`).join('')}</select></div><div>${f('division', 'งานที่รับผิดชอบ')}</div></div>
          ${f('phone', 'โทร', 'inputmode="tel"')}
          <div class="row"><div><label>สถานะ</label><select name="hr_status">${opts(HR_ST, r.hr_status)}</select></div><div><label>วันที่มีผล (ย้าย/เกษียณ/ลาออก)</label><input type="date" name="hr_effective_on" value="${esc(r.hr_effective_on || '')}"></div></div>
          <p class="tiny muted">ถึงวันที่มีผลแล้ว ระบบปิดการเข้าระบบและซ่อนจากทำเนียบให้เอง ข้อมูลเดิมยังอยู่ครบ</p>
          <div class="actions"><button type="submit">บันทึก</button><button type="button" class="ghost" data-x>ปิด</button></div><p class="out"></p></form>`);
        s.querySelector('[data-x]').onclick = () => s.remove();
        onSubmit(s.querySelector('form'), async (v) => { await api('PUT', `/api/hr/staff/${r.id}`, v); s.remove(); toast('บันทึกแล้ว'); reload(); });
      });
    } else if (t === 'summary') {
      const from = params.get('from') || '', to = params.get('to') || '';
      const s = await GET(`/api/hr/summary${from && to ? `?from=${from}&to=${to}` : ''}`);
      const FL = { straddle: 'ลาค่อมวันหยุด', long: 'ลาติดวันหยุดยาว' };
      pane.innerHTML = `<div class="card noprint"><div class="row"><div><label>ตั้งแต่</label><input type="date" id="sf" value="${esc(s.from)}"></div><div><label>ถึง</label><input type="date" id="st" value="${esc(s.to)}"></div>
        <div style="align-self:end"><button type="button" id="sgo">ดูรายงาน</button></div></div><p class="tiny muted">รอบประเมิน 1 ต.ค.–31 มี.ค. และ 1 เม.ย.–30 ก.ย. · ลาป่วยนับวันปฏิทิน ลากิจ/ราชการนับเฉพาะวันทำการ</p></div>
        <div id="sumCap"><div class="card"><h3>สรุปการลาและมาสาย ${esc(longDate(s.from))} – ${esc(longDate(s.to))}</h3>
        ${s.rows.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>ชื่อ-สกุล</th><th>ลาป่วย</th><th>ลากิจ</th><th>ไปราชการ</th><th>ครั้งที่ลา</th><th>มาสาย</th><th>หมายเหตุ</th></tr></thead><tbody>
        ${s.rows.map((r) => `<tr><td>${esc(r.display_name)}<br><span class="tiny muted">${esc(r.group_label || '')}</span></td><td>${r.sick}</td><td>${r.personal}</td><td>${r.official}</td><td>${r.times}</td><td class="${r.late ? 'err' : ''}">${r.late}</td>
          <td>${r.flags.map((f) => `<span class="pill warn">${FL[f.kind]} ${esc(thaiDate(f.on))}</span>`).join(' ')}</td></tr>`).join('')}</tbody></table></div>` : empty('ไม่มีข้อมูล')}</div>
        ${xbar('#sumCap', `สรุปการมาปฏิบัติราชการ ${s.from} ถึง ${s.to}`)}</div>
        <div class="actions noprint"><button type="button" class="soft" id="sumCsv">ส่งออก Excel (CSV)</button></div>`;
      $('#sgo').onclick = () => (location.hash = `#/hr?t=summary&from=${$('#sf').value}&to=${$('#st').value}`);
      $('#sumCsv').onclick = () => downloadCSV(`สรุปการมาปฏิบัติราชการ ${s.from}`, [['ชื่อ-สกุล', 'กลุ่มสาระ', 'ลาป่วย', 'ลากิจ', 'ไปราชการ', 'ครั้งที่ลา', 'มาสาย', 'หมายเหตุ'],
        ...s.rows.map((r) => [r.display_name, r.group_label, r.sick, r.personal, r.official, r.times, r.late, r.flags.map((f) => `${FL[f.kind]} ${f.on}`).join('; ')])]);
    } else if (t === 'late') {
      const people = d.rows.filter((r) => r.hr_status === 'active');
      pane.innerHTML = `<div class="card"><form id="lf"><label>ครู/บุคลากร</label><select name="user_id" required>${people.map((r) => `<option value="${r.id}">${esc(r.display_name)}</option>`).join('')}</select>
        <div class="row"><div><label>วันที่</label><input type="date" name="on_date" value="${esc(todayTH())}" max="${esc(todayTH())}"></div><div><label>เวลามาถึง</label><input type="time" name="at_time" required></div></div>
        <label>หมายเหตุ</label><input name="note" maxlength="200">
        <div class="actions"><button type="submit">บันทึกมาสาย</button></div><p class="out"></p></form>
        <p class="tiny muted">วันที่มีใบลาหรือไปราชการแล้ว บันทึกมาสายไม่ได้ · ดูรายวันทั้งหมดที่เมนูครูเข้าแถว</p></div>`;
      onSubmit($('#lf'), async (v, out) => { await api('POST', '/api/hr/late', { ...v, user_id: Number(v.user_id) }); out.textContent = 'บันทึกแล้ว'; toast('บันทึกแล้ว'); });
    } else if (t === 'groups') {
      pane.innerHTML = `<div class="card"><h3>วันเวรกิจกรรมหน้าเสาธง</h3><p class="small muted">กลุ่มที่เป็นเวรวันนั้นได้ขึ้นก่อน และจองได้แม้วันนั้นมีการจองครบแล้ว</p>
        <ul class="list">${d.groups.map((g) => `<li><span class="grow"><b>${esc(g.label)}</b></span><select data-g="${esc(g.code)}"><option value="">ไม่มีเวร</option>${[1, 2, 3, 4, 5].map((n) => `<option value="${n}"${g.flag_day === n ? ' selected' : ''}>${DAY[n]}</option>`).join('')}</select></li>`).join('') || '<li>ยังไม่มีกลุ่มสาระ</li>'}</ul>
        <div class="actions"><button type="button" id="gsave">บันทึก</button></div></div>`;
      $('#gsave').onclick = async () => {
        const groups = [...document.querySelectorAll('[data-g]')].map((s) => ({ code: s.dataset.g, flag_day: s.value ? Number(s.value) : null }));
        await api('PUT', '/api/hr/groups', { groups }); toast('บันทึกแล้ว');
      };
    }
  };

  // =====================================================================================
  // ปฏิทินผู้บริหาร อยู่/ไม่อยู่ (ธุรการลงรายเดือน · ครูทุกคนดู)
  // =====================================================================================
  pages.exec = async (params) => {
    const month = params.get('m') || todayTH().slice(0, 7);
    const d = await GET(`/api/exec-calendar?month=${month}`);
    const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
    const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const days = Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
    const mark = new Map(d.marks.map((r) => [`${r.user_id}|${r.on_date}`, r]));
    const edits = new Map();
    const today = todayTH();
    const cell = (e, day) => {
      const r = edits.has(`${e.id}|${day}`) ? { status: edits.get(`${e.id}|${day}`) } : mark.get(`${e.id}|${day}`);
      const st = r && EX_ST[r.status];
      const off = weekdayOf(day) > 5;
      return `<td class="ex ${off ? 'off' : ''} ${day === today ? 'today' : ''}" data-u="${e.id}" data-d="${day}" title="${esc(r?.note || '')}">${st ? `<span class="pill ${st[2]}">${st[0]}</span>` : ''}</td>`;
    };
    const draw = () => {
      $('#exT').innerHTML = `<thead><tr><th>ผู้บริหาร</th>${days.map((dd) => `<th class="${weekdayOf(dd) > 5 ? 'off' : ''}">${Number(dd.slice(8))}<br><span class="tiny">${DAY_S[weekdayOf(dd)]}</span></th>`).join('')}</tr></thead>
        <tbody>${d.execs.map((e) => `<tr><td><b>${esc(e.display_name)}</b><br><span class="tiny muted">${esc(e.position || '')}</span></td>${days.map((dd) => cell(e, dd)).join('')}</tr>`).join('')}</tbody>`;
      const sv = $('#exSave'); if (sv) sv.textContent = edits.size ? `บันทึก ${edits.size} ช่อง` : 'บันทึก';
    };
    const todayLine = d.execs.map((e) => { const r = mark.get(`${e.id}|${today}`); return `<li><span class="grow"><b>${esc(e.display_name)}</b> <span class="tiny muted">${esc(e.position || '')}</span></span>${r ? pill([EX_ST[r.status][1], EX_ST[r.status][2]]) : '<span class="muted small">ยังไม่ได้ลง</span>'}</li>`; }).join('');
    const prev = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7), next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
    app.innerHTML = `<h1>ปฏิทินผู้บริหาร</h1>
      ${month === today.slice(0, 7) ? `<div class="card"><h3>วันนี้ ${esc(thaiDate(today))}</h3>${d.execs.length ? `<ul class="list">${todayLine}</ul>` : empty('ยังไม่มีผู้บริหารในระบบ (บทบาทผู้บริหาร/รองผู้อำนวยการ)')}</div>` : ''}
      <div class="card noprint"><div class="row"><a class="btn ghost" href="#/exec?m=${prev}">‹ เดือนก่อน</a><input type="month" id="exM" value="${esc(month)}"><a class="btn ghost" href="#/exec?m=${next}">เดือนถัดไป ›</a></div>
        <p class="tiny muted">${Object.values(EX_ST).map(([s, l]) => `${s} = ${l}`).join(' · ')}${d.can_edit ? ' · แตะช่องเพื่อเปลี่ยน แล้วกดบันทึกครั้งเดียว' : ''}</p></div>
      <div id="exCap"><div class="card"><h3>ผู้บริหารอยู่/ไม่อยู่ เดือน${esc(MONTHS[m - 1])} ${y + 543}</h3><div class="scroll"><table class="tbl cal" id="exT"></table></div></div>
      ${xbar('#exCap', `ปฏิทินผู้บริหาร ${month}`)}</div>
      ${d.can_edit ? '<div class="actions noprint"><button type="button" id="exSave">บันทึก</button></div>' : ''}`;
    draw();
    $('#exM').onchange = (e) => (location.hash = `#/exec?m=${e.target.value}`);
    if (!d.can_edit) return;
    const ORDER = ['', 'present', 'absent', 'official', 'leave'];
    $('#exT').addEventListener('click', (e) => {
      const td = e.target.closest('td.ex');
      if (!td) return;
      const k = `${td.dataset.u}|${td.dataset.d}`;
      const cur = edits.has(k) ? edits.get(k) : mark.get(k)?.status || '';
      if (mark.get(k)?.request_id) return toast('วันนี้มีใบลา/คำสั่งไปราชการในระบบแล้ว');
      edits.set(k, ORDER[(ORDER.indexOf(cur) + 1) % ORDER.length]);
      draw();
    });
    $('#exSave').onclick = async () => {
      if (!edits.size) return toast('ยังไม่มีช่องที่เปลี่ยน');
      const items = [...edits].map(([k, status]) => { const [u, dd] = k.split('|'); return { user_id: Number(u), on_date: dd, status }; });
      await api('PUT', '/api/exec-calendar', { items });
      toast(`บันทึกแล้ว ${items.length} ช่อง`); reload();
    };
  };

  // =====================================================================================
  // จองกิจกรรมหน้าเสาธง (08.00–08.30)
  // =====================================================================================
  pages.flag = async (params) => {
    const d = await GET('/api/flag');
    const staff = isStaff();
    const t = staff ? params.get('t') || 'board' : 'board';
    const pending = d.rows.filter((r) => r.status === 'pending');
    const me = state.me.user.id;
    const myG = d.groups.find((g) => g.code === d.my_group);
    app.innerHTML = `<h1>กิจกรรมหน้าเสาธง</h1><p class="muted small">ทุกวัน 08.00–08.30 น. · วันละไม่เกิน ${d.max_per_day} กิจกรรม · ฝ่ายกิจการนักเรียนอนุมัติ</p>
      ${staff ? tabs('#/flag', t, [['board', 'ตารางกิจกรรม'], ['book', 'จองหน้าเสาธง'], ['duty', 'เวรกลุ่มสาระ'], ['queue', 'รออนุมัติ', d.can_decide, pending.length]]) : ''}
      <div id="pane"></div>`;
    const pane = $('#pane');
    if (t === 'board') {
      const byDay = new Map();
      for (const r of d.rows.filter((r) => r.status !== 'rejected' && (r.on_date >= todayTH()))) { if (!byDay.has(r.on_date)) byDay.set(r.on_date, []); byDay.get(r.on_date).push(r); }
      pane.innerHTML = `<div id="flCap">${[...byDay].map(([day, rows]) => `<div class="card"><h3>${esc(thaiDate(day))}${day === todayTH() ? ' <span class="pill good">วันนี้</span>' : ''}</h3>
        <ul class="list">${rows.map((r, i) => `<li><span class="grow"><b>${i + 1}. ${esc(r.title)}</b>${r.duty ? ' <span class="pill info">กลุ่มเวรวันนี้</span>' : ''}<br>
          <span class="tiny muted">${esc(r.group_label || '-')}${staff ? ' · ' + esc(r.booked_by) : ''}${r.n_teachers != null || r.n_students != null ? ` · ครู ${r.n_teachers ?? '-'} คน นักเรียน ${r.n_students ?? '-'} คน` : ''}</span></span>${staff ? pill(RQ_ST[r.status]) : ''}
          ${staff && (r.user_id === me || d.can_decide) && r.on_date > todayTH() ? `<button type="button" class="ghost noexport" data-a="cancel" data-id="${r.id}">ยกเลิก</button>` : ''}</li>`).join('')}</ul></div>`).join('') || `<div class="card">${empty('ยังไม่มีกิจกรรมที่จองไว้')}</div>`}
        ${byDay.size ? xbar('#flCap', 'กิจกรรมหน้าเสาธง') : ''}</div>`;
    } else if (t === 'book') {
      const min = addDays(todayTH(), 1);
      pane.innerHTML = `<div class="card"><form id="fb"><p class="small">กลุ่มสาระของท่าน: <b>${esc(myG?.label || 'ยังไม่ได้ตั้ง (แจ้งงานบุคคล)')}</b>${myG?.flag_day ? ` · เวรประจำวัน${DAY[myG.flag_day]}` : ''}</p>
        <label>วันที่</label><input type="date" name="on_date" min="${min}" value="${min}" required>
        <label>กิจกรรมที่จะทำ</label><input name="title" maxlength="200" required placeholder="เช่น ตอบคำถามวันวิทยาศาสตร์">
        <div class="row"><div><label>ครูที่ร่วมกิจกรรม (คน)</label><input type="number" name="n_teachers" min="0" max="300" inputmode="numeric"></div>
        <div><label>นักเรียนที่ร่วมกิจกรรม (คน)</label><input type="number" name="n_students" min="0" max="5000" inputmode="numeric"></div></div>
        <label>รายละเอียด/สิ่งที่ต้องเตรียม</label><textarea name="note" rows="2" maxlength="300"></textarea>
        <div class="actions"><button type="submit">จองหน้าเสาธง</button></div><p class="out"></p></form>
        <p class="tiny muted">จองได้ตั้งแต่พรุ่งนี้ ไม่เกินวันละ ${d.max_per_day} กิจกรรม กลุ่มละ 1 กิจกรรมต่อวัน ระบบเตือนผู้จองก่อนถึงวันจริง</p></div>`;
      onSubmit($('#fb'), async (v) => { const r = await api('POST', '/api/flag', v); toast(r.duty ? 'จองแล้ว (กลุ่มเวรวันนี้)' : 'จองแล้ว รออนุมัติ'); location.hash = '#/flag?t=board'; });
    } else if (t === 'duty') {
      pane.innerHTML = `<div class="card" id="dtCap"><h3>เวรกลุ่มสาระหน้าเสาธง</h3><ul class="list">${[1, 2, 3, 4, 5].map((n) => `<li><span class="grow"><b>วัน${DAY[n]}</b></span><span>${esc(d.groups.filter((g) => g.flag_day === n).map((g) => g.label).join(', ') || '-')}</span></li>`).join('')}</ul>
        ${xbar('#dtCap', 'เวรกลุ่มสาระหน้าเสาธง')}</div>`;
    } else if (t === 'queue') {
      pane.innerHTML = `<div class="card">${pending.length ? `<ul class="list">${pending.map((r) => `<li><span class="grow"><b>${esc(thaiDate(r.on_date))} · ${esc(r.title)}</b>${r.duty ? ' <span class="pill info">กลุ่มเวร</span>' : ''}<br>
        <span class="tiny muted">${esc(r.group_label || '-')} · ${esc(r.booked_by)}${r.n_teachers != null || r.n_students != null ? ` · ครู ${r.n_teachers ?? '-'} นักเรียน ${r.n_students ?? '-'}` : ''}${r.note ? ' · ' + esc(r.note) : ''}</span></span>
        <button type="button" class="good" data-a="ok" data-id="${r.id}">อนุมัติ</button><button type="button" class="danger" data-a="no" data-id="${r.id}">ไม่อนุมัติ</button></li>`).join('')}</ul>` : empty('ไม่มีรายการรออนุมัติ')}</div>`;
    }
    act(pane, async (b, btn) => {
      if (b.a === 'cancel') { if (!(await window.askBox('ยกเลิกการจองนี้', 'ยกเลิกการจอง', { danger: true }))) return (btn.disabled = false); await api('POST', `/api/flag/${b.id}/cancel`, {}); toast('ยกเลิกแล้ว'); reload(); }
      else if (b.a === 'ok') { await api('POST', `/api/flag/${b.id}/decide`, { approve: true }); toast('อนุมัติแล้ว'); reload(); }
      else if (b.a === 'no') { btn.disabled = false; askNote('ไม่อนุมัติกิจกรรมนี้', 'เหตุผล (แจ้งผู้จอง)', 'ไม่อนุมัติ', 'danger', (note) => api('POST', `/api/flag/${b.id}/decide`, { approve: false, note })); }
    });
  };

  // =====================================================================================
  // คำสั่งไปราชการ
  // =====================================================================================
  const expenseText = (e = {}) => {
    if (e.no_budget) return ['ไม่ผูกพันงบประมาณของโรงเรียน'];
    const out = [];
    if (e.allowance && e.allowance !== 'none') out.push(`ค่าเบี้ยเลี้ยง${ALLOW[e.allowance] === 'ตามสิทธิ์' ? 'ตามสิทธิ์' : ' ' + ALLOW[e.allowance]}${e.travel_days_only ? ' (เฉพาะวันเดินทางไป-กลับ)' : ''}`);
    if (e.vehicle) out.push(`ค่าพาหนะ (${VEH[e.vehicle]}${e.driver ? ' พร้อมพนักงานขับรถ' : ''})`);
    if (e.lodging) out.push('ค่าที่พัก');
    if (e.organizer) out.push(`ผู้จัดเป็นผู้ออกค่าใช้จ่าย (${e.organizer})`);
    return out.length ? out : ['ไม่เบิกค่าใช้จ่าย'];
  };
  pages.travel = async (params, id) => {
    if (id) return travelPrint(Number(id), params.get('th') === '1');
    const t = params.get('t') || 'list';
    const d = await GET('/api/travel');
    app.innerHTML = `<h1>คำสั่งไปราชการ</h1>${tabs('#/travel', t, [['list', d.can_issue ? 'คำสั่งทั้งหมด' : 'คำสั่งของฉัน'], ['new', 'ออกคำสั่ง', d.can_issue]])}<div id="pane"></div>`;
    const pane = $('#pane');
    if (t === 'list') {
      pane.innerHTML = `<div class="card">${d.rows.length ? `<ul class="list">${d.rows.map((r) => `<li><span class="grow"><b>ที่ ${esc(r.data.order_no || '-')} · ${esc(r.title)}</b><br>
        <span class="tiny muted">${esc(thaiDate(r.starts_on))}${r.ends_on !== r.starts_on ? ' – ' + esc(thaiDate(r.ends_on)) : ''}${r.data.place ? ' · ' + esc(r.data.place) : ''} · ${esc(r.people || '')}</span></span>
        ${pill(RQ_ST[r.status] || [r.status])}<a class="btn ghost" href="#/travel/${r.id}">ดูคำสั่ง</a>
        ${d.can_issue && r.status === 'approved' ? `<button type="button" class="danger" data-a="cancel" data-id="${r.id}">ยกเลิก</button>` : ''}</li>`).join('')}</ul>` : empty('ยังไม่มีคำสั่งไปราชการ')}</div>`;
      act(pane, async (b, btn) => {
        if (!(await window.askBox('ยกเลิกคำสั่งนี้ วันไปราชการของทุกคนในคำสั่งจะถูกลบ', 'ยกเลิกคำสั่ง', { danger: true }))) return (btn.disabled = false);
        await api('POST', `/api/travel/${b.id}/cancel`, {}); toast('ยกเลิกแล้ว'); reload();
      });
    } else if (t === 'new') {
      const { rows: staff } = await GET('/api/staff');
      pane.innerHTML = `<div class="card"><form id="tf">
        <label>เรื่อง</label><input name="title" maxlength="300" required placeholder="เช่น เข้ารับการอบรม…">
        <label>สถานที่</label><input name="place" maxlength="200">
        <div class="row"><div><label>ตั้งแต่วันที่</label><input type="date" name="starts_on" required></div><div><label>ถึงวันที่</label><input type="date" name="ends_on" required></div></div>
        <label>ผู้ไปราชการ</label><input id="tq" placeholder="พิมพ์ชื่อเพื่อค้น"><div class="pick" id="tp">${staff.map((s) => `<label class="chk" data-n="${esc(s.display_name)}"><input type="checkbox" value="${s.id}"> ${esc(s.display_name)} <span class="tiny muted">${esc(s.subject_group || '')}</span></label>`).join('')}</div>
        <h3 style="margin-top:14px">ค่าใช้จ่าย</h3>
        <div class="row"><div><label>1. เบี้ยเลี้ยง</label><select name="allowance">${opts(ALLOW, 'full')}</select></div><div><label class="chk" style="margin-top:28px"><input type="checkbox" name="travel_days_only"> เฉพาะวันเดินทางไป-กลับ</label></div></div>
        <div class="row"><div><label>2. ค่าพาหนะ</label><select name="vehicle"><option value="">ไม่เบิก</option>${opts(VEH)}</select></div><div><label class="chk" style="margin-top:28px"><input type="checkbox" name="driver"> มีพนักงานขับรถ</label></div></div>
        <label class="chk"><input type="checkbox" name="lodging"> 3. ค่าที่พัก</label>
        <label>4. ผู้จัดออกค่าใช้จ่ายให้ (ชื่อหน่วยงาน)</label><input name="organizer" maxlength="200">
        <label class="chk"><input type="checkbox" name="no_budget"> 5. ไม่ผูกพันงบประมาณของโรงเรียน (เลือกแล้วห้ามมีข้อ 1–4)</label>
        <label class="chk"><input type="checkbox" name="thai_digits"> พิมพ์คำสั่งด้วยเลขไทย</label>
        <div class="actions"><button type="submit">ออกคำสั่ง</button></div><p class="out"></p></form>
        <p class="tiny muted">ออกคำสั่งแล้ว ระบบลงวันไปราชการให้ทุกคน และส่งเข้า E-Office ให้กดรับทราบ</p></div>`;
      $('#tq').oninput = (e) => { const q = e.target.value.trim(); document.querySelectorAll('#tp [data-n]').forEach((l) => (l.hidden = q && !l.dataset.n.includes(q))); };
      onSubmit($('#tf'), async (v) => {
        const people = [...document.querySelectorAll('#tp input:checked')].map((c) => ({ user_id: Number(c.value) }));
        if (!people.length) throw new Error('เลือกผู้ไปราชการอย่างน้อย 1 คน');
        const on = (k) => v[k] === 'on';
        const r = await api('POST', '/api/travel', { title: v.title, place: v.place, starts_on: v.starts_on, ends_on: v.ends_on, people, thai_digits: on('thai_digits'),
          expenses: { allowance: v.no_budget === 'on' ? 'none' : v.allowance, travel_days_only: on('travel_days_only'), vehicle: v.vehicle || null, driver: on('driver'), lodging: on('lodging'), organizer: v.organizer, no_budget: on('no_budget'), from_organizer: !!v.organizer } });
        toast(`ออกคำสั่งที่ ${r.order_no} แล้ว`);
        location.hash = `#/travel/${r.id}`;
      });
    }
  };
  async function travelPrint(id) {
    const r = await GET(`/api/travel/${id}`);
    const th = r.data.thai_digits ? thaiDigits : (s) => String(s);
    const sc = school();
    const days = r.starts_on === r.ends_on ? `ในวันที่ ${longDate(r.starts_on)}` : `ระหว่างวันที่ ${longDate(r.starts_on)} ถึงวันที่ ${longDate(r.ends_on)}`;
    const exp = expenseText(r.data.expenses);
    app.innerHTML = `<div class="noprint" style="margin-bottom:8px"><a class="btn ghost" href="#/travel">‹ คำสั่งทั้งหมด</a></div>
      <div id="a4" class="a4">
        <div class="a4-emblem">${sc.garuda_url ? `<img src="${esc(sc.garuda_url)}" alt="ตราครุฑ" referrerpolicy="no-referrer">` : '<span class="a4-emblem-ph">ตราครุฑ</span>'}</div>
        <p class="a4-c"><b>คำสั่ง${esc(sc.name || 'โรงเรียน')}</b></p>
        <p class="a4-c">ที่ ${esc(th(r.data.order_no || ''))}</p>
        <p class="a4-c">เรื่อง ให้ข้าราชการครูและบุคลากรทางการศึกษาไปราชการ</p>
        <p class="a4-c">-----------------------------------</p>
        <p class="a4-p">ด้วย${esc(sc.name || 'โรงเรียน')} ได้รับแจ้งเรื่อง ${esc(r.title)}${r.data.place ? ` ณ ${esc(r.data.place)}` : ''} ${esc(th(days))} เพื่อให้การดำเนินงานเป็นไปด้วยความเรียบร้อย จึงให้บุคลากรดังต่อไปนี้ไปราชการ</p>
        <ol class="a4-ol">${r.people.map((p) => `<li>${esc(p.display_name)}<span class="a4-pos">ตำแหน่ง ${esc([p.position, p.academic_rank].filter(Boolean).join(' วิทยฐานะ') || 'ครู')}${p.duty ? ` (${esc(p.duty)})` : ''}</span></li>`).join('')}</ol>
        <p class="a4-p">ทั้งนี้ ให้เบิกค่าใช้จ่ายดังนี้ ${exp.map((e, i) => `${th(i + 1)}) ${esc(e)}`).join(' ')} และให้ผู้ไปราชการรายงานผลการไปราชการต่อผู้บริหารภายใน ${th(7)} วันหลังกลับ</p>
        <p class="a4-p">สั่ง ณ วันที่ ${esc(th(longDate(r.created_at.slice(0, 10))))}</p>
        <div class="a4-sign"><p>(${esc(r.signer?.display_name || '..............................')})</p><p>${esc(r.signer?.position || 'ผู้อำนวยการ')}${esc(sc.name || '')}</p></div>
        ${r.status === 'cancelled' ? '<p class="a4-c err"><b>คำสั่งนี้ถูกยกเลิกแล้ว</b></p>' : ''}
      </div>
      ${xbar('#a4', `คำสั่งไปราชการ ที่ ${r.data.order_no || r.id}`)}
      ${sc.garuda_url ? '' : '<p class="tiny muted noprint">ใส่รูปตราครุฑได้ที่ ผู้ดูแลระบบ → ข้อมูลโรงเรียน → ลิงก์รูปตราครุฑ</p>'}`;
  }

  // =====================================================================================
  // ขอออกนอกโรงเรียน
  // =====================================================================================
  pages.exit = async (params) => {
    const staff = isStaff();
    const d = await GET('/api/exit');
    const t = params.get('t') || (staff ? (d.can_gate ? 'gate' : 'queue') : 'mine');
    const today = todayTH();
    const pend = d.rows.filter((r) => r.status === 'pending');
    const gateRows = d.rows.filter((r) => r.starts_on === today && ['approved', 'out', 'returned'].includes(r.status));
    const row = (r, btns = '') => `<li><span class="grow"><b>${esc(r.name)}</b> <span class="muted small">${esc(r.classroom || '')}</span><br>
      <span class="tiny muted">${esc(thaiDate(r.starts_on))} ออก ${esc(r.data?.out_at || '-')}${r.data?.back_at ? ` กลับ ${esc(r.data.back_at)}` : ''} · ${esc(r.reason)}${r.data?.pickup ? ' · ผู้รับ ' + esc(r.data.pickup) : ''}</span></span>${pill(RQ_ST[r.status] || [r.status])}${btns}</li>`;
    app.innerHTML = `<h1>ขอออกนอกโรงเรียน</h1>
      ${tabs('#/exit', t, staff ? [['queue', 'รอครูประจำชั้น', true, pend.length], ['gate', 'ประตูวันนี้', d.can_gate, gateRows.filter((r) => r.status !== 'returned').length], ['all', 'ทั้งหมด']] : [['mine', 'คำขอของฉัน'], ['new', 'ขอออกนอกโรงเรียน']])}
      <div id="pane"></div>`;
    const pane = $('#pane');
    if (t === 'new') {
      const kids = await myKids();
      pane.innerHTML = `<div class="card"><form id="xf"><label>นักเรียน</label><select name="student_id">${kids.map((k) => `<option value="${k.id}">${esc(k.name)}</option>`).join('')}</select>
        <div class="row"><div><label>วันที่</label><input type="date" name="on_date" value="${today}" min="${today}" max="${addDays(today, 14)}"></div><div><label>เวลาออก</label><input type="time" name="out_at" required></div><div><label>เวลากลับ (ถ้ากลับ)</label><input type="time" name="back_at"></div></div>
        <label>เหตุผล</label><textarea name="reason" rows="2" maxlength="300" required></textarea>
        <label>ผู้มารับ</label><input name="pickup" maxlength="120" placeholder="เช่น มารดา">
        <div class="actions"><button type="submit">ส่งคำขอ</button></div><p class="out"></p></form>
        <p class="tiny muted">ครูประจำชั้นอนุมัติก่อน แล้วแสดงคำขอที่ประตู ผู้ปกครองได้แจ้งเตือนเมื่อออกและกลับ</p></div>`;
      onSubmit($('#xf'), async (v) => { await api('POST', '/api/exit', { ...v, student_id: Number(v.student_id) }); toast('ส่งคำขอแล้ว'); location.hash = '#/exit?t=mine'; });
      return;
    }
    let list = d.rows, btn = () => '';
    if (t === 'queue') { list = pend; btn = (r) => `<button type="button" class="good" data-a="ok" data-id="${r.id}">อนุมัติ</button><button type="button" class="danger" data-a="no" data-id="${r.id}">ไม่อนุมัติ</button>`; }
    if (t === 'gate') { list = gateRows; btn = (r) => (r.status === 'approved' ? `<button type="button" data-a="out" data-id="${r.id}">ออกแล้ว</button>` : r.status === 'out' ? `<button type="button" class="good" data-a="returned" data-id="${r.id}">กลับแล้ว</button>` : ''); }
    pane.innerHTML = `<div id="xCap"><div class="card">${list.length ? `<ul class="list">${list.map((r) => row(r, btn(r))).join('')}</ul>` : empty(t === 'gate' ? 'วันนี้ยังไม่มีนักเรียนขอออก' : 'ไม่มีรายการ')}</div>
      ${list.length ? xbar('#xCap', `ขอออกนอกโรงเรียน ${today}`) : ''}</div>`;
    act(pane, async (b) => {
      if (b.a === 'ok' || b.a === 'no') await api('POST', `/api/exit/${b.id}/decide`, { approve: b.a === 'ok' });
      else await api('POST', `/api/exit/${b.id}/gate`, { action: b.a });
      toast('บันทึกแล้ว'); reload();
    });
  };

  // =====================================================================================
  // เช็คแต่งกาย — แบบหน้าสาย/กักแถว: พิมพ์เลขประจำตัว → OK → เลือกรายการ → เข้ารายการรอบันทึก → บันทึกทีเดียว
  // =====================================================================================
  pages.dress = async () => {
    const d = await GET('/api/dress/init');
    const key = `dr_pending_${state.me?.user.id || ''}_${todayTH()}`;
    let pending = []; try { pending = JSON.parse(localStorage.getItem(key) || '[]'); } catch {}
    const persist = () => { try { localStorage.setItem(key, JSON.stringify(pending)); } catch {} };
    let cur = null, chosen = new Set();
    app.innerHTML = `<h1>เช็คแต่งกาย</h1>
      <div class="card"><label>เลขประจำตัวนักเรียน</label><div class="row"><input id="dc" inputmode="numeric" pattern="[0-9]*" maxlength="10" autocomplete="off" style="font-size:1.6em;letter-spacing:2px"><button type="button" id="dok">OK</button></div>
        <div class="gt-pad noprint" id="dpad" style="margin-top:10px">${['1', '2', '3', '4', '5', '6', '7', '8', '9', 'ลบ', '0', 'OK'].map((k) => `<button type="button" class="${k === 'OK' ? 'ok' : k === 'ลบ' ? 'fn' : ''}" data-k="${k}">${k}</button>`).join('')}</div>
        <div id="dcur"></div></div>
      <div class="card"><h3>รายการรอบันทึก <span class="muted small" id="dn"></span></h3><ul class="list" id="dpend"></ul><div class="actions"><button type="button" id="dsave">บันทึก</button></div></div>
      <div id="drCap"><div class="card"><h3>บันทึกแล้ววันนี้ (${d.today.length})</h3>${d.today.length ? `<ul class="list">${d.today.map((r) => `<li><span class="grow"><b>${esc(r.name)}</b> <span class="muted small">${esc(r.classroom || '')}</span><br><span class="tiny muted">${esc(r.label)}</span></span><span class="pts minus">${r.points}</span></li>`).join('')}</ul>` : empty('ยังไม่มี')}</div>
      ${d.today.length ? xbar('#drCap', `เช็คแต่งกาย ${todayTH()}`) : ''}</div>`;
    const drawPend = () => {
      $('#dpend').innerHTML = pending.map((p, i) => `<li><span class="grow"><b>${esc(p.name)}</b> <span class="muted small">${esc(p.classroom || '')}</span><br><span class="tiny muted">${esc(p.labels.join(', '))}</span></span><button type="button" class="ghost" data-del="${i}">ลบ</button></li>`).join('') || '<li class="muted">ยังไม่มี</li>';
      $('#dn').textContent = pending.length ? `${pending.length} คน` : '';
      $('#dsave').textContent = pending.length ? `บันทึก ${pending.length} คน` : 'บันทึก';
    };
    const drawCur = () => {
      $('#dcur').innerHTML = cur ? `<div class="hello" style="margin-top:12px"><div class="who"><b>${esc(cur.name)}</b><span class="muted small">${esc(cur.student_code)} · ${esc(cur.classroom)} เลขที่ ${esc(cur.number ?? '-')}</span></div></div>
        <div class="chips">${d.items.map((it) => `<button type="button" class="chip ${chosen.has(it.id) ? 'on' : ''}" data-it="${it.id}">${esc(it.label)} (${it.points})</button>`).join('')}</div>
        <div class="actions"><button type="button" id="dadd">เพิ่มเข้ารายการ</button><button type="button" class="ghost" id="dclr">ล้าง</button></div>` : '';
    };
    const look = async () => {
      const code = $('#dc').value.trim();
      if (!code) return;
      cur = await GET(`/api/students/lookup?code=${encodeURIComponent(code)}`); chosen = new Set(); drawCur();
    };
    drawPend();
    $('#dok').onclick = () => look().catch((e) => toast.err(e.message));
    $('#dc').onkeydown = (e) => { if (e.key === 'Enter') look().catch((er) => toast.err(er.message)); };
    $('#dpad').onclick = (e) => { const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return; const el = $('#dc'); if (k === 'ลบ') el.value = el.value.slice(0, -1); else if (k === 'OK') look().catch((er) => toast.err(er.message)); else el.value += k; };
    $('#dcur').onclick = (e) => {
      const it = e.target.closest('[data-it]');
      if (it) { const id = Number(it.dataset.it); chosen.has(id) ? chosen.delete(id) : chosen.add(id); return drawCur(); }
      if (e.target.id === 'dclr') { cur = null; $('#dc').value = ''; return drawCur(); }
      if (e.target.id === 'dadd') {
        if (!chosen.size) return toast('เลือกรายการที่ผิดระเบียบก่อน');
        pending = pending.filter((p) => p.student_id !== cur.id);
        pending.push({ student_id: cur.id, name: cur.name, classroom: cur.classroom, item_ids: [...chosen], labels: d.items.filter((i) => chosen.has(i.id)).map((i) => i.label) });
        persist(); cur = null; $('#dc').value = ''; drawCur(); drawPend(); $('#dc').focus();
      }
    };
    $('#dpend').onclick = (e) => { const i = e.target.closest('[data-del]')?.dataset.del; if (i == null) return; pending.splice(Number(i), 1); persist(); drawPend(); };
    $('#dsave').onclick = async () => {
      if (!pending.length) return toast('ยังไม่มีรายการ');
      const r = await api('POST', '/api/dress/save', { op_id: opId(), rows: pending.map((p) => ({ student_id: p.student_id, item_ids: p.item_ids })) });
      pending = []; persist(); toast(`บันทึกแล้ว ${r.saved || 0} รายการ`); reload();
    };
  };

  // =====================================================================================
  // งานทะเบียน + DMC
  // =====================================================================================
  pages.registrar = async (params) => {
    const t = params.get('t') || 'list';
    app.innerHTML = `<h1>งานทะเบียน</h1>${tabs('#/registrar', t, [['list', 'ค้นหา/สถานะนักเรียน'], ['dmc', 'นำเข้าข้อมูล DMC', has('registrar')], ['sum', 'ภาพรวม']])}<div id="pane"></div>`;
    const pane = $('#pane');
    if (t === 'list') {
      const q = params.get('q') || '', st = params.get('s') || '';
      const d = await GET(`/api/registrar/students?q=${encodeURIComponent(q)}&status=${encodeURIComponent(st)}`);
      const cnt = Object.fromEntries(d.counts.map((c) => [c.status, c.n]));
      pane.innerHTML = `<div class="stats">${Object.entries(STU_ST).map(([k, [l, c]]) => `<div class="stat ${c}"><div class="v">${cnt[k] || 0}</div><div class="k">${l}</div></div>`).join('')}</div>
        <div class="card noprint"><div class="row"><input id="rq" value="${esc(q)}" placeholder="เลขประจำตัว ชื่อ นามสกุล ชื่อเล่น"><select id="rs"><option value="">ทุกสถานะ</option>${opts(STU_ST, st)}</select><button type="button" id="rgo">ค้นหา</button></div></div>
        <div id="rgCap"><div class="card">${d.rows.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>เลขประจำตัว</th><th>ชื่อ-สกุล</th><th>ห้อง</th><th>เลขที่</th><th>DMC</th><th>สถานะ</th></tr></thead><tbody>
          ${d.rows.map((r) => `<tr><td>${esc(r.student_code)}</td><td><a href="#/student/${r.id}">${esc(r.name)}</a></td><td>${esc(r.classroom || '-')}</td><td>${esc(r.number ?? '-')}</td><td>${r.has_dmc ? '✓' : ''}</td>
          <td>${has('registrar') ? `<select class="noexport" data-sid="${r.id}">${opts(STU_ST, r.status)}</select>` : pill(STU_ST[r.status])}</td></tr>`).join('')}</tbody></table></div>` : empty('ไม่พบนักเรียน')}</div>
        ${d.rows.length ? xbar('#rgCap', 'รายชื่อนักเรียน งานทะเบียน') : ''}</div>`;
      const go = () => (location.hash = `#/registrar?t=list&q=${encodeURIComponent($('#rq').value)}&s=${$('#rs').value}`);
      $('#rgo').onclick = go; $('#rq').onkeydown = (e) => e.key === 'Enter' && go();
      pane.addEventListener('change', async (e) => {
        const sel = e.target.closest('[data-sid]'); if (!sel) return;
        const r = d.rows.find((x) => x.id === Number(sel.dataset.sid));
        if (!(await window.askBox(`เปลี่ยนสถานะ ${r.name} เป็น "${STU_ST[sel.value][0]}"${sel.value === 'active' ? '' : '\nนักเรียนจะเข้าระบบไม่ได้ ข้อมูลเดิมยังอยู่ครบ'}`, 'เปลี่ยนสถานะ'))) { sel.value = r.status; return; }
        try { await api('POST', `/api/registrar/students/${r.id}/status`, { status: sel.value }); toast('บันทึกแล้ว'); r.status = sel.value; } catch (er) { toast.err(er.message); sel.value = r.status; }
      });
    } else if (t === 'dmc') {
      pane.innerHTML = `<div class="card"><h3>นำเข้าไฟล์จาก DMC</h3>${templateBox('dmc')}
        <label>ไฟล์ CSV (ส่งออกจาก DMC แล้วบันทึกเป็น CSV UTF-8)</label><input type="file" id="df" accept=".csv,text/csv">
        <div id="dout"></div>
        <p class="tiny muted">ข้อมูล DMC เข้ารหัสก่อนเก็บ · เลขบัตรประชาชนเต็มเห็นเฉพาะงานทะเบียนและผู้บริหาร · ครูที่ปรึกษาและแนะแนวเห็นเลข 4 ตัวท้าย · ครูอื่นเห็นเฉพาะตัวเลขรวม</p></div>`;
      let rows = null;
      $('#df').onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        const csv = parseCSV(await f.text());
        if (csv.length < 2) return toast.err('ไฟล์ไม่มีข้อมูล');
        const head = csv[0].map((h) => h.trim());
        rows = csv.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
        const dry = await api('POST', '/api/registrar/dmc', { rows, dry_run: true });
        $('#dout').innerHTML = `<p>ตรงกับนักเรียนในระบบ <b>${dry.matched}</b> คน${dry.missing.length ? ` · ไม่พบ ${dry.missing.length} รหัส: ${esc(dry.missing.slice(0, 10).join(', '))}` : ''}</p>
          <div class="actions"><button type="button" id="dgo">นำเข้า ${dry.matched} คน</button></div>`;
        $('#dgo').onclick = async () => { const r = await api('POST', '/api/registrar/dmc', { rows }); toast(`นำเข้าแล้ว ${r.matched} คน`); $('#dout').innerHTML = `<p class="ok">นำเข้าแล้ว ${r.matched} คน</p>`; };
      };
    } else {
      const s = await GET('/api/dmc/summary');
      pane.innerHTML = `<div id="dsCap"><div class="stats"><div class="stat"><div class="v">${s.students}</div><div class="k">นักเรียนทั้งหมด</div></div><div class="stat"><div class="v">${s.male || 0}</div><div class="k">ชาย</div></div>
        <div class="stat"><div class="v">${s.female || 0}</div><div class="k">หญิง</div></div><div class="stat"><div class="v">${s.with_dmc}</div><div class="k">มีข้อมูล DMC</div></div></div>
        <div class="card"><h3>จำนวนนักเรียนตามระดับชั้น</h3><ul class="list">${s.by_grade.map((g) => `<li><span class="grow">${esc(g.label)}</span><b>${g.n}</b></li>`).join('') || '<li>-</li>'}</ul></div>
        ${xbar('#dsCap', 'ภาพรวมนักเรียน')}</div>`;
    }
  };

  // =====================================================================================
  // ดูแลช่วยเหลือนักเรียน: บันทึก/เยี่ยมบ้าน · DMC · รูป (ครูที่ปรึกษา แนะแนว ผู้บริหาร)
  // =====================================================================================
  pages.care = async (params, id) => {
    const sid = Number(id);
    const t = params.get('t') || 'notes';
    const sum = await GET(`/api/students/${sid}/summary`);
    const s = sum.student;
    app.innerHTML = `<h1>ดูแลช่วยเหลือ: ${esc(s.name)}</h1><p class="muted small">เลขประจำตัว ${esc(s.student_code)}${s.classroom ? ` · ${esc(s.classroom.label)}` : ''} · <a href="#/student/${sid}">ข้อมูลนักเรียน</a></p>
      ${tabs(`#/care/${sid}`, t, [['notes', 'บันทึกดูแล/เยี่ยมบ้าน'], ['dmc', 'ข้อมูล DMC'], ['photo', 'รูปนักเรียน']])}<div id="pane"></div>`;
    const pane = $('#pane');
    if (t === 'notes') {
      const d = await GET(`/api/students/${sid}/notes`);
      pane.innerHTML = `<div class="card"><form id="nf"><div class="row"><div><label>ประเภท</label><select name="kind"><option value="note">บันทึกการดูแล</option><option value="visit">เยี่ยมบ้าน</option></select></div>
        <div><label>วันที่</label><input type="date" name="on_date" value="${todayTH()}" max="${todayTH()}"></div><div><label>วิธีการ</label><input name="method" maxlength="120" placeholder="พูดคุย โทรศัพท์ เยี่ยมบ้าน"></div></div>
        <label>รายละเอียด</label><textarea name="detail" rows="3" maxlength="2000" required></textarea><label>ผล/การช่วยเหลือ</label><textarea name="result" rows="2" maxlength="1000"></textarea>
        <div class="actions"><button type="submit">บันทึก</button></div><p class="out"></p></form></div>
        <div id="ncCap"><div class="card"><h3>ประวัติ (${d.rows.length})</h3>${d.rows.length ? `<ul class="list">${d.rows.map((n) => `<li><span class="grow"><b>${esc(thaiDate(n.on_date))} · ${n.kind === 'visit' ? 'เยี่ยมบ้าน' : 'บันทึกการดูแล'}</b>${n.method ? ` · ${esc(n.method)}` : ''}<br>
          <span class="small">${esc(n.detail || '')}</span>${n.result ? `<br><span class="tiny muted">ผล: ${esc(n.result)}</span>` : ''}<br><span class="tiny muted">${esc(n.teacher)}</span></span>
          ${n.status === 'open' ? `<button type="button" class="ghost noexport" data-a="close" data-id="${n.id}">ปิดเรื่อง</button>` : pill(['ปิดแล้ว', ''])}</li>`).join('')}</ul>` : empty('ยังไม่มีบันทึก')}</div>
        ${d.rows.length ? xbar('#ncCap', `บันทึกดูแลช่วยเหลือ ${s.name}`) : ''}</div>`;
      onSubmit($('#nf'), async (v) => { await api('POST', `/api/students/${sid}/notes`, v); toast('บันทึกแล้ว'); reload(); });
      act(pane, async (b) => { await api('POST', `/api/student-notes/${b.id}/close`, {}); toast('ปิดเรื่องแล้ว'); reload(); });
    } else if (t === 'dmc') {
      const d = await GET(`/api/students/${sid}/dmc`);
      pane.innerHTML = d.found ? `<div id="dmCap"><div class="card"><h3>ข้อมูลจาก DMC</h3><ul class="list">
        <li><span class="grow">เลขประจำตัวประชาชน</span><b>${esc(d.national_id || '-')}</b></li><li><span class="grow">วันเกิด</span><b>${esc(d.birth_date ? longDate(d.birth_date) : '-')}</b></li>
        ${Object.entries(d.data).map(([k, v]) => `<li><span class="grow">${esc(k)}</span><span>${esc(v)}</span></li>`).join('')}</ul>
        <p class="tiny muted">นำเข้าเมื่อ ${esc(thaiDate(d.imported_at.slice(0, 10)))}${d.scope === 'masked' ? ' · แสดงเลขบัตร 4 ตัวท้าย' : ''}</p></div>${xbar('#dmCap', `ข้อมูล DMC ${s.name}`)}</div>` : `<div class="card">${empty('ยังไม่มีข้อมูล DMC ของนักเรียนคนนี้ (งานทะเบียนนำเข้า)')}</div>`;
    } else {
      pane.innerHTML = `<div class="card"><div class="hello"><span class="avatar xl">${s.photo_url ? `<img src="${esc(s.photo_url)}" alt="">` : esc(s.first_name.slice(0, 1))}</span>
        <div class="who"><b>${s.photo_url ? (s.photo_ok_at ? 'รูปผ่านการตรวจแล้ว' : 'รอครูที่ปรึกษาตรวจ') : 'ยังไม่มีรูป'}</b><span class="muted small">รูปผ่านการตรวจ นักเรียนได้ความดี +10 ครั้งเดียว และเปลี่ยนรูปเองไม่ได้</span></div></div>
        <div class="actions">${s.photo_url && !s.photo_ok_at ? '<button type="button" class="good" id="pok">รูปถูกต้อง ผ่านการตรวจ</button>' : ''}<label class="btn ghost">เปลี่ยนรูปให้นักเรียน<input type="file" id="pf" accept="image/*" hidden></label></div></div>`;
      const ok = $('#pok'); if (ok) ok.onclick = async () => { const r = await api('POST', `/api/students/${sid}/photo/approve`, {}); toast(`ผ่านการตรวจแล้ว นักเรียนได้ +${r.points}`); reload(); };
      $('#pf').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; await api('POST', `/api/students/${sid}/photo`, await shrink(f)); toast('อัปโหลดแล้ว'); reload(); };
    }
  };
  // ย่อรูปในเครื่องก่อนส่ง (ด้านยาวไม่เกิน 640px, JPEG) ให้ประหยัดเน็ตและพื้นที่
  async function shrink(file) {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 640 / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = ''; for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192));
    return { mime: 'image/jpeg', b64: btoa(bin) };
  }
  // นักเรียนส่งรูปของตัวเอง
  pages.photo = async () => {
    const [k] = await myKids();
    if (!k) return (app.innerHTML = `<h1>รูปของฉัน</h1><div class="card">${empty('ไม่พบข้อมูลนักเรียน')}</div>`);
    app.innerHTML = `<h1>รูปของฉัน</h1><div class="card"><div class="hello"><span class="avatar xl">${k.photo_url ? `<img src="${esc(k.photo_url)}" alt="">` : esc(k.first_name.slice(0, 1))}</span>
      <div class="who"><b>${k.photo_ok_at ? 'รูปผ่านการตรวจแล้ว' : k.photo_url ? 'ส่งแล้ว รอครูที่ปรึกษาตรวจ' : 'ยังไม่ได้ส่งรูป'}</b><span class="muted small">ใช้รูปหน้าตรง ชุดนักเรียน ไม่ใส่หมวก/แว่นดำ · ผ่านการตรวจได้ความดี +10</span></div></div>
      ${k.photo_ok_at ? '<p class="small muted">ถ้าต้องการเปลี่ยนรูป แจ้งครูที่ปรึกษา</p>' : '<div class="actions"><label class="btn">เลือกรูป / ถ่ายรูป<input type="file" id="pf" accept="image/*" capture="user" hidden></label></div>'}</div>
      <details class="card" open><summary><b>ตัวอย่างรูปที่ถูกต้อง</b></summary>
        <div class="row" style="align-items:center"><svg viewBox="0 0 90 110" width="90" height="110" aria-label="ตัวอย่างรูปหน้าตรง"><rect width="90" height="110" rx="8" fill="#eef2ff"/><circle cx="45" cy="42" r="18" fill="#f2c9a5"/><path d="M27 38q18-24 36 0" fill="#3b2a1a"/><circle cx="38" cy="42" r="2" fill="#333"/><circle cx="52" cy="42" r="2" fill="#333"/><path d="M40 51q5 4 10 0" stroke="#a0522d" fill="none" stroke-width="2"/><path d="M12 110q4-38 33-38t33 38z" fill="#fff" stroke="#cbd5e1"/><path d="M38 74l7 10 7-10" fill="none" stroke="#1e3a8a" stroke-width="3"/></svg>
        <ul class="small" style="margin:0;padding-left:18px"><li>หน้าตรง มองกล้อง เห็นถึงไหล่</li><li>ชุดนักเรียนถูกระเบียบ</li><li>พื้นหลังเรียบ สีอ่อน แสงพอ</li><li>ไม่ใส่หมวก แว่นดำ หรือหน้ากาก</li><li>ไม่แต่งรูป ไม่ใช้ฟิลเตอร์</li></ul></div></details>`;
    const pf = $('#pf'); if (pf) pf.onchange = async (e) => { const f = e.target.files[0]; if (!f) return; await api('POST', `/api/students/${k.id}/photo`, await shrink(f)); toast('ส่งรูปแล้ว รอครูตรวจ'); reload(); };
  };

  // =====================================================================================
  // บัตร QR ของนักเรียน · ครูสแกนให้ความดี
  // =====================================================================================
  const qrSvg = async (text) => {
    try {
      const { default: qrcode } = await import('./vendor/qrcode.mjs');
      const q = qrcode(0, 'M'); q.addData(text); q.make();
      return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
    } catch { return `<p class="big">${esc(text)}</p>`; }
  };
  pages.qr = async () => {
    if (!isStaff()) {
      const kids = await myKids();
      const cards = await Promise.all(kids.map(async (k) => { const q = await GET(`/api/students/${k.id}/qr`); return `<div class="card qrcard"><b>${esc(q.name)}</b><span class="muted small">เลขประจำตัว ${esc(q.student_code)}</span><div class="qr">${await qrSvg(q.text)}</div></div>`; }));
      app.innerHTML = `<h1>บัตร QR ของฉัน</h1><p class="muted small">ให้ครูสแกนบัตรนี้เพื่อบันทึกความดี</p><div id="qrCap">${cards.join('') || `<div class="card">${empty('ไม่พบข้อมูลนักเรียน')}</div>`}${kids.length ? xbar('#qrCap', 'บัตร QR') : ''}</div>`;
      return;
    }
    const { items } = await GET('/api/good/items');
    const good = (items || []).filter((i) => i.kind === 'P' && i.enabled !== 0 && (!i.category || i.category === 'general'));
    app.innerHTML = `<h1>สแกน QR ให้ความดี</h1>
      <div class="card"><div class="qr-video"><video id="qv" playsinline muted></video></div>
        <div class="actions"><button type="button" id="qstart">เปิดกล้องสแกน</button><button type="button" class="ghost" id="qstop">ปิดกล้อง</button></div>
        <label>หรือพิมพ์เลขประจำตัว</label><div class="row"><input id="qc" inputmode="numeric" maxlength="10"><button type="button" id="qgo">ค้นหา</button></div></div>
      <div id="qout"></div>`;
    let stream = null, timer = null, busy = false, jsqr = null;
    const stop = () => { clearInterval(timer); timer = null; if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; };
    globalThis.addEventListener?.('hashchange', stop, { once: true });
    const show = async (code) => {
      const s = await GET(`/api/students/lookup?code=${encodeURIComponent(code)}`);
      $('#qout').innerHTML = `<div class="card"><div class="hello"><div class="who"><b>${esc(s.name)}</b><span class="muted small">${esc(s.student_code)} · ${esc(s.classroom)}</span></div></div>
        <div class="chips">${good.map((i) => `<button type="button" class="chip" data-a="give" data-id="${i.id}">${esc(i.label)} +${i.points}</button>`).join('') || empty('ยังไม่มีรายการความดี')}</div></div>`;
      act($('#qout'), async (b) => { const r = await api('POST', '/api/good/give', { student_ids: [s.id], item_id: Number(b.id), op_id: opId(), source: 'qr' }); toast(`บันทึกแล้ว ${r.label} +${r.points}`); $('#qout').innerHTML = ''; busy = false; });
    };
    const onText = (txt) => { const m = /^AT26:(\d{3,10})$/.exec(String(txt || '').trim()); if (!m || busy) return; busy = true; show(m[1]).catch((e) => { toast.err(e.message); busy = false; }); };
    $('#qgo').onclick = () => show($('#qc').value.trim()).catch((e) => toast.err(e.message));
    $('#qstop').onclick = stop;
    $('#qstart').onclick = async () => {
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); } catch { return toast.err('เปิดกล้องไม่ได้ อนุญาตการใช้กล้องในเบราว์เซอร์ก่อน'); }
      const v = $('#qv'); v.srcObject = stream; await v.play();
      const det = 'BarcodeDetector' in globalThis ? new BarcodeDetector({ formats: ['qr_code'] }) : null;
      if (!det && !jsqr) await new Promise((ok, no) => { const sc = Object.assign(document.createElement('script'), { src: '/vendor/jsQR.js', onload: ok, onerror: no }); document.head.appendChild(sc); }).then(() => (jsqr = globalThis.jsQR)).catch(() => toast.err('โหลดตัวอ่าน QR ไม่ได้ พิมพ์เลขประจำตัวแทน'));
      const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
      timer = setInterval(async () => {
        if (busy || !v.videoWidth) return;
        if (det) { const r = await det.detect(v).catch(() => []); if (r[0]) onText(r[0].rawValue); return; }
        if (!jsqr) return;
        c.width = v.videoWidth; c.height = v.videoHeight; g.drawImage(v, 0, 0);
        const r = jsqr(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height); if (r) onText(r.data);
      }, 350);
    };
  };

  // =====================================================================================
  // เวรสภานักเรียนที่ประตู (กิจการนักเรียน)
  // =====================================================================================
  pages.council = async () => {
    const d = await GET('/api/gate/council');
    app.innerHTML = `<h1>เวรสภานักเรียน (เช็คสาย/กักแถว)</h1><div class="card"><p class="small muted">ใส่เลขประจำตัวนักเรียนสภาที่เป็นเวรแต่ละวัน คั่นด้วยเว้นวรรคหรือจุลภาค นักเรียนในเวรใช้หน้าเช็คสาย/กักแถวได้เฉพาะวันของตัวเอง บันทึกย้อนหลังไม่ได้</p>
      <form id="cf">${[1, 2, 3, 4, 5].map((n) => `<label>วัน${DAY[n]}</label><input name="d${n}" value="${esc((d.duty[n] || []).join(' '))}"><p class="tiny muted">${esc((d.duty[n] || []).map((c) => d.names[c] || c).join(', '))}</p>`).join('')}
      <div class="actions"><button type="submit">บันทึก</button></div><p class="out"></p></form></div>`;
    onSubmit($('#cf'), async (v) => {
      const duty = {}; for (let n = 1; n <= 5; n++) duty[n] = String(v['d' + n] || '').split(/[\s,]+/).filter(Boolean);
      await api('PUT', '/api/gate/council', { duty }); toast('บันทึกแล้ว'); reload();
    });
  };

  // =====================================================================================
  // ขอบคุณครู (นักเรียน)
  // =====================================================================================
  pages.thanks = async () => {
    const d = await GET('/api/thanks/teachers');
    app.innerHTML = `<h1>ขอบคุณครู</h1><p class="muted small">ส่งคำขอบคุณถึงครูที่สอนเรา วันละครั้งต่อครู 1 ท่าน</p>
      <div class="card">${d.rows.length ? `<ul class="list" id="tl">${d.rows.map((r) => `<li><span class="grow"><b>${esc(r.display_name)}</b><br><span class="tiny muted">${esc(r.subjects || '')}</span></span>
        ${r.thanked_today ? pill(['ขอบคุณแล้ววันนี้', 'good']) : `<button type="button" data-a="thank" data-id="${r.id}">ขอบคุณครู</button>`}</li>`).join('')}</ul>` : empty('ยังไม่พบครูที่สอน')}</div>`;
    act($('#tl'), async (b, btn) => {
      btn.disabled = false;
      const s = sheet(`<h3>ขอบคุณครู</h3><form><label>ข้อความ (ไม่บังคับ)</label><input name="message" maxlength="200" placeholder="ขอบคุณที่สอนสนุกครับ/ค่ะ">
        <div class="actions"><button type="submit">ส่ง</button><button type="button" class="ghost" data-x>ปิด</button></div><p class="out"></p></form>`);
      s.querySelector('[data-x]').onclick = () => s.remove();
      onSubmit(s.querySelector('form'), async (v) => { await api('POST', '/api/thanks', { teacher_id: Number(b.id), message: v.message }); s.remove(); toast('ส่งคำขอบคุณแล้ว'); reload(); });
    });
  };

  // =====================================================================================
  // ชุมนุม: รายชื่อ เช็คชื่อ ผลประเมิน ผ/มผ
  // =====================================================================================
  pages.club = async (params, id) => {
    const cid = Number(id);
    const t = params.get('t') || 'roster';
    const [list, r] = await Promise.all([GET('/api/clubs'), GET(`/api/clubs/${cid}/roster`)]);
    const k = list.clubs.find((c) => c.id === cid) || { name: 'ชุมนุม', capacity: 0, advisor: '' };
    app.innerHTML = `<h1>${esc(k.name)}</h1><p class="muted small">ครูที่ปรึกษา ${esc(k.advisor || '-')} · สมาชิก ${r.rows.length}/${k.capacity} · เช็คชื่อแล้ว ${r.sessions.length} ครั้ง · <a href="#/clubs">ชุมนุมทั้งหมด</a></p>
      ${tabs(`#/club/${cid}`, t, [['roster', 'รายชื่อและร้อยละการมา'], ['check', 'เช็คชื่อ', r.can_edit], ['result', 'ผลประเมิน ผ/มผ', r.can_edit]])}<div id="pane"></div>`;
    const pane = $('#pane');
    const RS = { pass: ['ผ', 'good'], fail: ['มผ', 'bad'] };
    if (t === 'roster') {
      pane.innerHTML = `<div id="clCap"><div class="card"><h3>สมาชิกชุมนุม ${esc(k.name)}</h3>${r.rows.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>#</th><th>ชื่อ-สกุล</th><th>ห้อง</th><th>มา</th><th>ร้อยละ</th><th>ผล</th></tr></thead><tbody>
        ${r.rows.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.name)}</td><td>${esc(s.classroom || '')}</td><td>${s.present}/${r.sessions.length}</td><td class="${s.pct != null && s.pct < r.pass_pct ? 'err' : ''}">${s.pct ?? '-'}</td><td>${s.result ? pill(RS[s.result]) : ''}</td></tr>`).join('')}</tbody></table></div>` : empty('ยังไม่มีสมาชิก')}
        ${r.sessions.length ? `<h3 style="margin-top:12px">ครั้งที่เช็คชื่อ</h3><ul class="list">${r.sessions.map((x, i) => `<li><span class="grow">${i + 1}. ${esc(thaiDate(x.on_date))}${x.topic ? ' · ' + esc(x.topic) : ''}</span><span class="small">มา ${x.present} คน</span>${r.can_edit ? `<button type="button" class="ghost noexport" data-a="del" data-id="${x.id}">ลบ</button>` : ''}</li>`).join('')}</ul>` : ''}</div>
        ${xbar('#clCap', `ชุมนุม ${k.name}`)}</div>`;
      act(pane, async (b, btn) => { if (!(await window.askBox('ลบการเช็คชื่อครั้งนี้', 'ลบ', { danger: true }))) return (btn.disabled = false); await api('DELETE', `/api/clubs/${cid}/sessions/${b.id}`); toast('ลบแล้ว'); reload(); });
    } else if (t === 'check') {
      pane.innerHTML = `<div class="card"><div class="row"><div><label>วันที่</label><input type="date" id="cd" value="${todayTH()}" max="${todayTH()}"></div><div><label>เรื่อง/กิจกรรม</label><input id="ct" maxlength="120"></div></div>
        <p class="tiny muted">ติ๊กออก = ไม่มา · เช็ควันเดิมซ้ำจะแก้ทับของเดิม</p>
        <ul class="list">${r.rows.map((s) => `<li><label class="chk grow"><input type="checkbox" data-s="${s.id}" checked> ${esc(s.name)} <span class="tiny muted">${esc(s.classroom || '')}</span></label></li>`).join('') || '<li>ยังไม่มีสมาชิก</li>'}</ul>
        <div class="actions"><button type="button" id="csave">บันทึกเช็คชื่อ</button></div></div>`;
      $('#csave').onclick = async () => {
        const marks = [...document.querySelectorAll('[data-s]')].map((c) => ({ student_id: Number(c.dataset.s), present: c.checked }));
        if (!marks.length) return toast('ยังไม่มีสมาชิก');
        await api('POST', `/api/clubs/${cid}/check`, { date: $('#cd').value, topic: $('#ct').value, marks }); toast('บันทึกแล้ว'); location.hash = `#/club/${cid}?t=roster`;
      };
    } else {
      pane.innerHTML = `<div class="card"><p class="small muted">ค่าเริ่มต้นคิดจากการมาอย่างน้อยร้อยละ ${r.pass_pct} ตรวจแล้วกดบันทึกครั้งเดียว</p>
        <ul class="list">${r.rows.map((s) => { const def = s.result || (s.pct == null ? '' : s.pct >= r.pass_pct ? 'pass' : 'fail'); return `<li><span class="grow">${esc(s.name)} <span class="tiny muted">มา ${s.pct ?? '-'}%</span></span><select data-r="${s.id}"><option value="">-</option><option value="pass"${def === 'pass' ? ' selected' : ''}>ผ</option><option value="fail"${def === 'fail' ? ' selected' : ''}>มผ</option></select></li>`; }).join('') || '<li>ยังไม่มีสมาชิก</li>'}</ul>
        <div class="actions"><button type="button" id="rsave">บันทึกผลประเมิน</button></div></div>`;
      $('#rsave').onclick = async () => {
        const items = [...document.querySelectorAll('[data-r]')].map((s) => ({ student_id: Number(s.dataset.r), result: s.value || null }));
        if (!items.length) return toast('ยังไม่มีสมาชิก');
        await api('POST', `/api/clubs/${cid}/results`, { items }); toast('บันทึกแล้ว'); location.hash = `#/club/${cid}?t=roster`;
      };
    }
  };
}
