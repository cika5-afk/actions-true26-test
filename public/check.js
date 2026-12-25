// หน้าเช็คชื่อ — ยึดหน้าตาและการใช้งานของ Actions2026 เดิม:
// หัวห้องสีน้ำเงิน (ห้อง/คาบ/วิชา/ผู้สอน) · แถบนับสถานะ · วงกลมเลขที่แตะวนสถานะ (ข→ม→ย→ล→ป→ส) · มุมมองรายการ
// · ปุ่มทั้งห้องด้านล่าง (ข ม ย ล ป ส) · ย้อน/ทำซ้ำ · ร่างไม่หายเมื่อปิดแท็บ · ตารางสอนรายสัปดาห์พร้อมสถานะเช็กแล้ว
// · บันทึกต่อเนื่องหลายคาบ · ใบสรุป · กักแถว (ก) ล็อกไว้ แก้ได้ที่จุดเช็คสายเท่านั้น

const LOOK = {
  1: ['ม', 'blue'], 2: ['ข', 'rose'], 3: ['ส', 'amber'], 4: ['ล', 'purple'],
  5: ['ป', 'cyan'], 6: ['ย', 'emerald'], 7: ['ก', 'orange'],
};
const CYCLE = [2, 1, 6, 4, 5, 3];
const DAYS = ['', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์'];
const DAY_HUE = ['', 'd1', 'd2', 'd3', 'd4', 'd5'];
const noPrefix = (n) => String(n || '').replace(/^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นาย|นางสาว|น\.ส\.)\s*/, '');
const nowHM = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(11, 16);
const shortDate = (d) => new Date(d + 'T00:00:00+07:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
const dayMonth = (d) => new Date(d + 'T00:00:00+07:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
const weekdayOf = (d) => new Date(d + 'T00:00:00Z').getUTCDay() || 7;
const addDays = (d, n) => new Date(new Date(d + 'T00:00:00Z').getTime() + n * 86400e3).toISOString().slice(0, 10);
const I = {
  users: '<path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M17 11a3 3 0 1 0 0-6M21.5 20a5.5 5.5 0 0 0-4-5.3"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 21H20"/>',
  tie: '<circle cx="12" cy="7" r="3.5"/><path d="M5 21a7 7 0 0 1 14 0M12 12l-1.2 3 1.2 3 1.2-3z"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  grid: '<circle cx="6" cy="6" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="6" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="18" cy="12" r="2"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01"/>',
  cam: '<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>',
  ok: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
};
const ic = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;

export function install(x) {
  const { pages, GET, $, esc, toast, state, todayTH, thaiTime, app, loadQ, saveQ, opId, flushQueue, xbar, api } = x;
  const sheet = (html) => {
    const bg = document.createElement('div');
    bg.className = 'sheet-bg';
    bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
    bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) bg.remove(); });
    document.body.appendChild(bg);
    return bg;
  };
  let view = (() => { try { return localStorage.getItem('ck_view') || 'grid'; } catch { return 'grid'; } })();
  let weekOpen = (() => { try { return localStorage.getItem('ck_week') !== '0'; } catch { return true; } })();
  const setWeek = (v) => { weekOpen = v; try { localStorage.setItem('ck_week', v ? '1' : '0'); } catch {} };
  let leaveGuard = null;
  // เลื่อนจอแบบระบบเดิม: เลือกคาบในตาราง → เลื่อนลงไปที่รายชื่อ · บันทึกเสร็จ → เลื่อนขึ้นไปที่ตารางสอนเพื่อเช็คคาบต่อไป
  let scrollTo_ = '';
  const scrollToEl = (el) => {
    if (!el) return;
    const top = el.getBoundingClientRect().top + scrollY - ((document.querySelector('.top')?.offsetHeight || 56) + 8);
    scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  };

  pages.check = async (params) => {
    if (leaveGuard) { removeEventListener('hashchange', leaveGuard); leaveGuard = null; }
    const [{ classrooms, slots, term }, wk] = await Promise.all([GET('/api/classrooms'), GET(`/api/attendance/week?date=${params.get('d') || todayTH()}`)]);
    if (!term) return (app.innerHTML = '<p class="err">ยังไม่มีภาคเรียนปัจจุบัน</p>');
    const d = params.get('d') || todayTH();
    let c = Number(params.get('c')) || 0;
    let s = params.has('s') ? Number(params.get('s')) : null;
    // ไม่ได้ระบุห้อง: ผูกกับตารางสอนของตัวเองเหมือนระบบเดิม
    // คาบที่กำลังสอน → ก่อนเข้าแถวจบ = เข้าแถวห้องประจำชั้น → คาบสอนถัดไปของวันนี้ → คาบสอนล่าสุดของวันนี้ → เข้าแถวห้องประจำชั้น
    let auto = '';
    if (!c) {
      const now = d === todayTH() ? nowHM() : '00:00';
      const end = (sl) => slots.find((x) => x.slot === sl)?.ends || '99';
      const start = (sl) => slots.find((x) => x.slot === sl)?.starts || '99';
      const mineToday = wk.entries.filter((e) => e.weekday === weekdayOf(d)).sort((a, b) => a.slot - b.slot);
      const cur = mineToday.find((e) => start(e.slot) <= now && now < end(e.slot));
      const next = mineToday.find((e) => start(e.slot) > now);
      const last = [...mineToday].reverse().find((e) => end(e.slot) <= now);
      const pick = cur || (wk.lineup[0] && now < end(0) ? null : next || last);
      if (pick) { c = pick.classroom_id; s = pick.slot; auto = cur ? 'คาบที่กำลังสอน' : pick === next ? 'คาบสอนถัดไปของท่าน' : 'คาบสอนล่าสุดของวันนี้'; }
      else if (wk.lineup[0]) { c = wk.lineup[0].classroom_id; s = 0; auto = 'เข้าแถวห้องประจำชั้น'; }
    }
    if (s == null) s = 0;
    const room = classrooms.find((r) => r.id === c);

    app.innerHTML = `
      <div class="ck">
        <section class="ck-head">
          <div class="ck-h1">
            <div class="ck-room">
              <span class="ck-ri">${ic('users')}</span>
              <button type="button" class="ck-rt" id="ckPick">${room ? `ห้อง ${esc(room.label)}` : 'รอเลือกห้องเรียน'}</button>
              <button type="button" class="ck-ib main" id="ckPick2" title="เลือกห้อง / คาบ" aria-label="เลือกห้อง / คาบ">${ic('search')}</button>
              <button type="button" class="ck-ib" id="ckWeekBtn" title="ตารางสอนของฉัน" aria-label="ตารางสอนของฉัน">${ic('cal')}</button>
            </div>
            <div class="ck-when"><span class="ck-slot" id="ckSlot">-</span><span class="ck-date">${esc(shortDate(d))}</span></div>
          </div>
          <div class="ck-h2"><span>${ic('book')} วิชา: <b id="ckSubj">-</b></span><span>${ic('tie')} ผู้สอน: <b id="ckTeacher">-</b></span></div>
        </section>
        <section class="ck-week" id="ckWeek" hidden></section>
        <div id="ckBody">${room ? '<p class="muted ck-load">กำลังโหลดรายชื่อ…</p>' : `
          <div class="ck-empty">${ic('search')}<p>${wk.entries.length ? 'วันนี้ไม่มีคาบสอนของท่าน — แตะช่องในตารางสอนด้านบน หรือกดแว่นขยายเพื่อเลือกห้อง' : 'กดไอคอนแว่นขยาย หรือ ตารางสอน เพื่อเลือกห้องเรียน'}</p></div>`}</div>
      </div>`;

    const openPicker = () => picker({ classrooms, slots, wk, d, c, s });
    $('#ckPick').onclick = $('#ckPick2').onclick = openPicker;
    const hasMine = wk.entries.length || wk.lineup.length;
    const showWeek = weekOpen && hasMine;
    $('#ckWeek').hidden = !showWeek;
    $('#ckWeekBtn').onclick = () => { setWeek($('#ckWeek').hidden); $('#ckWeek').hidden = !weekOpen; if (weekOpen) renderWeek(wk, d, c, s); };
    if (showWeek) renderWeek(wk, d, c, s);
    const slotRow = room ? slots.find((x) => x.slot === s) : null;
    $('#ckSlot').textContent = slotRow ? `${slotRow.slot === 0 ? 'เข้าแถว' : `คาบ ${slotRow.slot}`} (${slotRow.starts}-${slotRow.ends})` : '-';
    if (!room) { if (!wk.lineup.length && !wk.entries.length) openPicker(); return; }

    const sh = await GET(`/api/attendance/sheet?classroom_id=${c}&date=${d}&slot=${s}`);
    $('#ckSubj').textContent = sh.info?.subject || (s === 0 ? 'เข้าแถว' : 'ไม่พบรายวิชาในตาราง');
    $('#ckTeacher').textContent = sh.info?.teacher || state.me?.user.display_name || '-';
    const label = Object.fromEntries(sh.codes.map((k) => [k.code, k.label]));
    const enabled = new Set(sh.codes.filter((k) => k.enabled).map((k) => k.code));
    const cycle = CYCLE.filter((k) => enabled.has(k));
    const footCodes = cycle;
    const saved = new Map(sh.marks.map((m) => [m.student_id, m.code]));
    const notes = new Map(sh.marks.filter((m) => m.note).map((m) => [m.student_id, m.note]));
    for (const p of loadQ()) if (p.classroom_id === c && p.date === d && p.slot === s) saved.set(p.student_id, p.code); // ที่ยังไม่ส่งถือเป็นค่าล่าสุด
    let work = new Map(saved);
    // ใบลาที่ครูประจำชั้นอนุมัติแล้ว: ขึ้น "ลา" ให้เองเฉพาะคนที่ยังไม่ได้เช็ค (ยังต้องกดบันทึก)
    let preLeave = 0;
    for (const [sid, code] of Object.entries(sh.leave || {})) if (!work.has(Number(sid)) && enabled.has(code)) { work.set(Number(sid), code); preLeave++; }
    const hist = [];
    const redo = [];
    const dkey = `ck_draft_${state.me?.user.id}_${c}_${d}_${s}`;
    const dirty = () => sh.students.some((st) => work.get(st.id) !== saved.get(st.id));
    const draftSave = () => { try { dirty() ? localStorage.setItem(dkey, JSON.stringify({ t: Date.now(), w: [...work] })) : localStorage.removeItem(dkey); } catch {} };
    // กู้ร่างที่ยังไม่บันทึก (ภายใน 12 ชั่วโมง)
    try {
      const dr = JSON.parse(localStorage.getItem(dkey) || 'null');
      if (dr && Date.now() - dr.t < 12 * 3600e3) {
        let n = 0;
        for (const [id, v] of dr.w) if (v != null && work.get(id) !== v && saved.get(id) !== 7) { work.set(id, v); n++; }
        if (n) toast(`กู้คืนสถานะที่ยังไม่บันทึก ${n} คน — กดบันทึกเพื่อยืนยัน`);
      } else if (dr) localStorage.removeItem(dkey);
    } catch {}

    const ro = !sh.can_mark || !!sh.holiday;
    const body = $('#ckBody');
    if (sh.holiday) {
      body.innerHTML = `<div class="ck-holiday">🏖️<b>วันหยุด: ${esc(sh.holiday)}</b><span>ปิดการเช็คชื่อและไม่นำมาคำนวณสถิติ</span></div>`;
      return;
    }
    body.innerHTML = `
      <section class="ck-count">
        <div class="ck-chips" id="ckChips"></div>
        <button type="button" class="ck-help" id="ckHelp">${ic('help')} วิธีเช็ค</button>
        <div class="ck-bar"><i id="ckBar"></i></div>
      </section>
      ${sh.can_mark ? '' : '<p class="ck-note warn">ดูได้อย่างเดียว — เข้าแถวเช็คได้เฉพาะครูประจำชั้น/งานกิจการนักเรียน คาบเรียนเช็คได้เฉพาะครูผู้สอนตามตารางหรือครูสอนแทนวันนั้น</p>'}
      ${preLeave ? `<p class="ck-note">มีใบลาที่อนุมัติแล้ว ${preLeave} คน ขึ้นสถานะลาให้แล้ว ตรวจแล้วกดบันทึก</p>` : ''}
      ${auto ? `<p class="ck-note">เปิดให้อัตโนมัติจากตารางสอน: ${esc(auto)} · แตะช่องในตารางสอนเพื่อเปลี่ยนคาบ</p>` : ''}
      ${sh.session ? `<p class="ck-note">บันทึกล่าสุด ${esc(thaiTime(sh.session.taken_at))}</p>` : ''}
      <div class="ck-tools">
        <div class="ck-seg"><button type="button" id="ckUndo" title="ย้อนกลับ" aria-label="ย้อนกลับ">${ic('undo')}</button><button type="button" id="ckRedo" title="ทำซ้ำ" aria-label="ทำซ้ำ">${ic('redo')}</button></div>
        <div class="ck-seg grow"><button type="button" data-view="grid">${ic('grid')} วงกลม</button><button type="button" data-view="list">${ic('list')} รายการ</button></div>
      </div>
      <div id="ckList"></div>
      ${ro ? '' : `<footer class="ck-foot">
        <div class="ck-all">${footCodes.map((k) => `<button type="button" class="c-${LOOK[k][1]}" data-all="${k}" title="ทั้งห้อง: ${esc(label[k])}">${LOOK[k][0]}</button>`).join('')}</div>
        <div class="ck-act"><button type="button" class="dark" id="ckSlip" title="ใบสรุป" aria-label="ใบสรุป">${ic('cam')}</button><button type="button" class="blue" id="ckSave" title="บันทึก" aria-label="บันทึก">${ic('save')}</button></div>
      </footer>`}`;

    const list = $('#ckList');
    const push = () => { hist.push(new Map(work)); if (hist.length > 50) hist.shift(); redo.length = 0; };
    const locked = (id) => { if (saved.get(id) === 7) { toast('กักแถว (ก) บันทึกที่จุดเช็คสาย/กักแถว แก้ที่นี่ไม่ได้'); return true; } return false; };
    const paint = () => {
      const n = sh.students.length;
      const cnt = {};
      let done = 0;
      for (const st of sh.students) { const v = work.get(st.id); if (v) { done++; cnt[v] = (cnt[v] || 0) + 1; } }
      $('#ckChips').innerHTML = `<b class="ck-done">เช็คแล้ว ${done}/${n}</b>` + [1, 2, 3, 4, 5, 6, 7]
        .filter((k) => enabled.has(k) || cnt[k] || k === 7)
        .map((k) => `<span class="ck-chip"><i class="c-${LOOK[k][1]}">${LOOK[k][0]}</i>${esc(label[k] || '')} <b>${cnt[k] || 0}</b></span>`).join('');
      $('#ckBar').style.width = n ? `${(done * 100) / n}%` : '0';
      $('#ckUndo').disabled = !hist.length;
      $('#ckRedo').disabled = !redo.length;
      list.querySelectorAll('[data-view]').forEach(() => {});
      body.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
      if (!n) { list.innerHTML = '<div class="ck-empty"><p>ห้องนี้ยังไม่มีนักเรียน</p></div>'; return; }
      if (view === 'list') {
        list.className = 'ck-rows';
        list.innerHTML = sh.students.map((st) => {
          const v = work.get(st.id);
          return `<div class="ck-row ${v ? 'b-' + LOOK[v][1] : ''}" data-id="${st.id}">
            <span class="ck-no ${v ? 'c-' + LOOK[v][1] : ''}">${esc(st.number ?? '')}</span>
            <span class="ck-nm" data-cycle>${esc(noPrefix(`${st.first_name} ${st.last_name}`))}${notes.get(st.id) ? `<small>${esc(notes.get(st.id))}</small>` : ''}</span>
            <span class="ck-bs">${(v === 7 ? [7] : cycle).map((k) => `<button type="button" class="${v === k ? 'on c-' + LOOK[k][1] : ''}" data-set="${k}" ${ro ? 'disabled' : ''} title="${esc(label[k])}">${LOOK[k][0]}</button>`).join('')}</span>
          </div>`;
        }).join('');
      } else {
        list.className = 'ck-grid';
        list.innerHTML = sh.students.map((st) => {
          const v = work.get(st.id);
          return `<button type="button" class="ck-cell" data-id="${st.id}" data-cycle ${ro ? 'disabled' : ''}>
            <span class="ck-ball ${v ? 'c-' + LOOK[v][1] : ''}">${esc(st.number ?? '')}${v ? `<i>${LOOK[v][0]}</i>` : ''}</span>
            <span class="ck-cn">${esc(noPrefix(`${st.first_name} ${st.last_name}`))}</span>
          </button>`;
        }).join('');
      }
      draftSave();
    };
    list.onclick = (ev) => {
      if (ro) return;
      const row = ev.target.closest('[data-id]');
      if (!row) return;
      const id = Number(row.dataset.id);
      const setB = ev.target.closest('[data-set]');
      if (locked(id)) return;
      push();
      if (setB) work.set(id, Number(setB.dataset.set));
      else if (ev.target.closest('[data-cycle]')) {
        const i = cycle.indexOf(work.get(id));
        work.set(id, i === -1 ? cycle[0] : cycle[(i + 1) % cycle.length]);
      } else { hist.pop(); return; }
      paint();
    };
    body.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => { view = b.dataset.view; try { localStorage.setItem('ck_view', view); } catch {} paint(); }));
    $('#ckUndo').onclick = () => { if (!hist.length) return; redo.push(new Map(work)); work = hist.pop(); paint(); };
    $('#ckRedo').onclick = () => { if (!redo.length) return; hist.push(new Map(work)); work = redo.pop(); paint(); };
    $('#ckHelp').onclick = () => sheet(`
      <h3>วิธีเช็คชื่อ</h3>
      <ol class="ck-howto">
        <li>กดปุ่มด้านล่างเพื่อตั้งทั้งห้องก่อน เช่น <b class="c-blue ck-k">ม</b> = มาทั้งห้อง</li>
        <li>แตะวงกลมของคนที่ต่างไป แตะซ้ำเพื่อวนสถานะ: ${cycle.map((k) => `<b class="c-${LOOK[k][1]} ck-k">${LOOK[k][0]}</b>`).join(' → ')}</li>
        <li>กด <b>บันทึก</b> (ปุ่มน้ำเงิน) — ไม่มีเน็ตก็บันทึกได้ ระบบจะส่งให้เองเมื่อมีสัญญาณ</li>
        <li>ปิดแอปก่อนบันทึก สถานะที่แตะไว้จะกู้คืนให้อัตโนมัติ</li>
        <li><b class="c-orange ck-k">ก</b> กักแถว บันทึกโดยจุดเช็คสาย/กักแถว แก้ในหน้านี้ไม่ได้</li>
      </ol>
      <div class="actions"><button type="button" data-close>เข้าใจแล้ว</button></div>`);
    body.querySelectorAll('[data-all]').forEach((b) => (b.onclick = () => {
      push();
      const k = Number(b.dataset.all);
      for (const st of sh.students) if (saved.get(st.id) !== 7) work.set(st.id, k);
      paint();
    }));

    // ===== บันทึก (แบบระบบเดิม: ตรวจคาบ → เลือกจำนวนคาบต่อเนื่อง → ถามคาบแฝดจากตารางสอน → หน้าสรุปพร้อมสถิติสะสม) =====
    const lessons = slots.filter((x) => x.slot > 0).map((x) => x.slot);
    const slotName = (sl) => (sl === 0 ? 'เช็คแถว' : `คาบ ${sl}`);
    // ช่วงคาบติดกัน n คาบที่มีคาบนี้อยู่: ใช้คาบวิชา+ห้องเดียวกันในตารางสอนก่อน (เดินหน้าก่อน แล้วถอยหลัง) · strict = ต้องพบในตารางสอนจริง
    const periodWindow = (sl, n, strict) => {
      const idx = lessons.indexOf(sl);
      if (idx < 0 || !(n > 1)) return [sl];
      const mine = (p) => wk.entries.find((e) => e.weekday === weekdayOf(d) && e.slot === p);
      const cur = mine(sl);
      const same = (p) => { const e = mine(p); return !!(cur && e && e.classroom_id === cur.classroom_id && e.subject_code === cur.subject_code); };
      for (let st = idx; st >= Math.max(0, idx - n + 1); st--) {
        if (st + n > lessons.length) continue;
        const w = lessons.slice(st, st + n);
        if (w.every((p) => p === sl || same(p))) return w;
      }
      if (strict) return [sl];
      const st = Math.max(0, Math.min(idx, lessons.length - n));
      return lessons.slice(st, st + n);
    };
    const askTwin = (other, w) => new Promise((res) => {
      const bg = sheet(`
        <div class="ck-modal">
          <div class="ck-mi blue">${ic('cal')}</div>
          <h3>พบคาบแฝด</h3>
          <p>ระบบพบว่า <b>${slotName(other)}</b> เป็นวิชาและห้องเดียวกัน<br>ต้องการบันทึกเป็นคาบแฝด (คาบ ${w.join(' และ ')}) เลยหรือไม่?</p>
          <div class="ck-mbtns"><button type="button" class="ghost" id="tw1">เฉพาะคาบนี้</button><button type="button" id="tw2">บันทึก 2 คาบ</button></div>
        </div>`);
      bg.querySelector('#tw1').onclick = () => { bg.remove(); res(false); };
      bg.querySelector('#tw2').onclick = () => { bg.remove(); res(true); };
      bg.addEventListener('click', (e) => { if (e.target === bg) res(false); });
    });
    const commit = async (periodSel, n) => {
      let list = periodSel === 0 ? [0] : periodWindow(periodSel, n);
      if (periodSel > 0 && n === 1) {
        const tw = periodWindow(periodSel, 2, true);
        if (tw.length === 2 && (await askTwin(tw[0] === periodSel ? tw[1] : tw[0], tw))) list = tw;
      }
      const rows = sh.students.filter((st) => work.get(st.id) && work.get(st.id) !== 7);
      if (!rows.length) return toast('ไม่มีข้อมูลสถานะที่จะบันทึก');
      const prev = new Map(saved);
      const q = loadQ();
      const ts = Date.now(); // เวลากดบันทึก: เซิร์ฟเวอร์ใช้กันค่าเก่าที่ส่งช้าทับค่าใหม่
      for (const sl of list) for (const st of rows) q.push({ op_id: opId(), classroom_id: c, date: d, slot: sl, student_id: st.id, code: work.get(st.id), ts });
      saveQ(q);
      if (list.includes(s)) for (const st of rows) saved.set(st.id, work.get(st.id));
      try { localStorage.removeItem(dkey); } catch {}
      hist.length = 0; redo.length = 0;
      paint();
      await flushQueue();
      const sent = navigator.onLine && !loadQ().some((o) => o.classroom_id === c && o.date === d && list.includes(o.slot));
      // สถิติสะสม: ส่งถึงแล้วดึงค่าจริงจากเซิร์ฟเวอร์ · ยังไม่ถึง (ออฟไลน์) คำนวณในเครื่อง
      let stats = null;
      if (sent) try { stats = (await GET(`/api/attendance/sheet?classroom_id=${c}&date=${d}&slot=${list[0]}`)).stats; } catch {}
      if (!stats) {
        stats = JSON.parse(JSON.stringify(sh.stats || {}));
        for (const st of rows) {
          const m = (stats[st.id] ||= {});
          for (const sl of list) {
            if (sl === s && prev.get(st.id) && m[prev.get(st.id)] > 0) m[prev.get(st.id)]--;
            m[work.get(st.id)] = (m[work.get(st.id)] || 0) + 1;
          }
        }
      }
      summary(list, stats, sent);
    };
    const summary = (list, stats, sent) => {
      const names = { 6: 'ยอดเยี่ยม', 1: 'มา', 2: 'ขาด', 3: 'สาย', 4: 'ลากิจ', 5: 'ป่วย', 7: 'กักแถว' };
      const cnt = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
      const rows = [];
      for (const st of sh.students) {
        const v = work.get(st.id);
        if (!v) continue;
        cnt[v]++;
        const m = stats[st.id] || {};
        const arr = [(m[1] || 0) + (m[6] || 0), m[2] || 0, m[3] || 0, m[4] || 0, m[5] || 0, m[7] || 0];
        rows.push({ no: st.number ?? '', name: `${st.prefix || ''}${st.first_name} ${st.last_name}`, v, arr, ex: m[6] || 0 });
      }
      const total = rows.length;
      const pText = list.map(slotName).join(', ');
      const dateLong = new Date(d + 'T00:00:00+07:00').toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' });
      const scope = list[0] === 0 ? 'เข้าแถว' : 'คาบเรียนทุกวิชา';
      const chipN = ['มา', 'ขาด', 'สาย', 'ลา', 'ป่วย', 'กัก'];
      const chipC = ['blue', 'rose', 'amber', 'purple', 'cyan', 'orange'];
      const statText = (r) => (r.ex ? `⭐ยอดเยี่ยม ${r.ex} ` : '') + r.arr.map((v, i) => (i < 5 || v ? `${chipN[i]} ${v}` : '')).filter(Boolean).join(' ');
      let mode = 'all';
      const bg = sheet(`
        <div class="ck-modal">
          <div class="ck-mi green">${ic('ok')}</div>
          <h3>${sent ? 'บันทึกข้อมูลสำเร็จ!' : 'บันทึกไว้ในเครื่องแล้ว'}</h3>
          <p class="ck-msub">ห้อง ${esc(room.label)} | ${esc(pText)}<br><span>📅 วันที่เช็ก: ${esc(dateLong)}</span>${sent ? '' : '<br><b class="warn">ยังไม่มีเน็ต ระบบจะส่งให้เองเมื่อเชื่อมต่อได้</b>'}</p>
          <div class="ck-sumhd">สถิติสะสมทั้งภาคเรียน (${scope} · รวมครั้งนี้)</div>
          <div class="ck-sumlist">${rows.map((r) => `<div class="ck-sumrow"><div><span>${esc(r.no)}) ${esc(r.name)}</span><b class="t-${LOOK[r.v][1]}">(${names[r.v]})</b></div>
            <div class="ck-schips">${r.ex ? `<i class="c-emerald">⭐ ${r.ex}</i>` : ''}${r.arr.map((v, i) => (i === 0 || v ? `<i class="c-${chipC[i]}">${chipN[i]} ${v}</i>` : '')).join('')}</div></div>`).join('')}</div>
          <div class="ck-sumtot">ทั้งหมด(${total}) ยอดเยี่ยม(${cnt[6]}) มา(${cnt[1]}) ขาด(${cnt[2]})<br>สาย(${cnt[3]}) ลากิจ(${cnt[4]}) ป่วย(${cnt[5]})${cnt[7] ? ` กักแถว(${cnt[7]})` : ''}</div>
          <div class="ck-sumopt">
            <label><input type="checkbox" id="sumStats" checked> แนบสถิติสะสมรายคน (มา ขาด สาย ลา ป่วย)</label>
            <div class="ck-seg grow"><button type="button" class="on" data-m="all">ทั้งห้อง (ทั่วไป)</button><button type="button" data-m="abs">เฉพาะคนไม่มา (ผู้ปกครอง)</button></div>
          </div>
          ${list[0] !== 0 && sent && api ? `<div class="ck-clean" id="ckClean"><b>ความสะอาดห้อง ${esc(room.label)}</b><div class="ck-seg grow"><button type="button" data-cl="0">😟 ไม่สะอาด</button><button type="button" data-cl="1">🙂 สะอาด</button><button type="button" data-cl="2">✨ สะอาดมาก</button></div><p class="tiny muted" id="ckCleanOut">นักเรียนที่มาเรียนได้ความดี +1/+2 (เช้า 1 ครั้ง บ่าย 1 ครั้ง)</p></div>` : ''}
          ${cnt[6] || cnt[1] ? `<a class="btn soft" style="width:100%;margin:8px 0 0" href="#/good?c=${c}">💖 ชมนักเรียนที่ตั้งใจวันนี้ให้ความดีเลย${cnt[6] ? ` (ยอดเยี่ยม ${cnt[6]} คน)` : ''}</a>` : ''}
          <div class="ck-mbtns"><button type="button" class="ghost" id="sumCopy">คัดลอก</button><button type="button" id="sumOk">ตกลง</button></div>
        </div>`);
      const text = () => {
        const withStats = bg.querySelector('#sumStats').checked;
        const list2 = rows.filter((r) => mode === 'all' || (r.v !== 1 && r.v !== 6));
        const body = list2.map((r) => `${r.no}) ${r.name} (${names[r.v]})` + (withStats ? `\n     สะสม: ${statText(r)}` : '')).join('\n');
        const t = term ? ` (${term.term_no}/${term.year_be})` : '';
        return `🏫 ${state.settings?.school?.name || ''}${t}\n👩‍🏫 ครู: ${state.me?.user.display_name || ''}\n📝 ห้องเรียน: ${room.label}\n📅 วันที่: ${dateLong}\n⏰ คาบ: ${pText}`
          + (mode === 'abs' ? '\n📌 รายชื่อนักเรียนที่ไม่ได้มาเรียน/มาสาย' : '')
          + (withStats ? `\n📈 สถิติสะสมทั้งภาคเรียน (${scope} นับเป็นครั้ง รวมครั้งนี้)` : '')
          + `\n----------------\n${body || (mode === 'abs' ? '✅ วันนี้มาครบทุกคน' : '-')}\n----------------\n`
          + `📊 สรุป ทั้งหมด(${total}) ยอดเยี่ยม(${cnt[6]}) มา(${cnt[1]}) ขาด(${cnt[2]}) สาย(${cnt[3]}) ลากิจ(${cnt[4]}) ป่วย(${cnt[5]})${cnt[7] ? ` กักแถว(${cnt[7]})` : ''}`;
      };
      const cl = bg.querySelector('#ckClean');
      if (cl) cl.onclick = async (e) => {
        const b = e.target.closest('[data-cl]'); if (!b) return;
        cl.querySelectorAll('[data-cl]').forEach((x) => { x.disabled = true; x.classList.toggle('on', x === b); });
        try {
          const r = await api('POST', '/api/clean/check', { classroom_id: c, date: d, slot: list[list.length - 1], level: Number(b.dataset.cl) });
          cl.querySelector('#ckCleanOut').textContent = r.points ? `บันทึกแล้ว นักเรียน ${r.students} คนได้ +${r.points}` : r.already_paid && r.level ? 'บันทึกแล้ว (ช่วงนี้ห้องนี้ได้คะแนนห้องสะอาดไปแล้ว)' : 'บันทึกระดับความสะอาดแล้ว';
        } catch (err) { toast.err(err.message); }
        cl.querySelectorAll('[data-cl]').forEach((x) => (x.disabled = false));
      };
      bg.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { mode = b.dataset.m; bg.querySelectorAll('[data-m]').forEach((x) => x.classList.toggle('on', x === b)); }));
      bg.querySelector('#sumCopy').onclick = async () => {
        const t = text();
        try { await navigator.clipboard.writeText(t); } catch { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch {} ta.remove(); }
        toast('คัดลอกข้อความสรุปเรียบร้อย');
      };
      // ตกลง → กลับหน้าตารางสอน เห็น ✓ ทันที
      const back = () => { bg.remove(); setWeek(true); scrollTo_ = 'week'; location.hash = `#/check?c=${c}&s=${list[0]}&d=${d}&t=${Date.now() % 1e6}`; };
      bg.querySelector('#sumOk').onclick = back;
    };
    $('#ckSave') && ($('#ckSave').onclick = () => {
      if (!sh.students.some((st) => work.get(st.id))) return toast('กรุณากดเลือกสถานะก่อนครับ');
      const bg = sheet(`
        <div class="ck-modal">
          <h3 class="ck-mh">${ic('save')} บันทึกข้อมูลเข้าเรียน</h3>
          <div class="ck-mperiod"><label>ตรวจสอบคาบที่จะบันทึก:</label>
            <select id="mP">${slots.map((x) => `<option value="${x.slot}" ${x.slot === s ? 'selected' : ''}>${slotName(x.slot)} (${esc(x.starts)}-${esc(x.ends)})</option>`).join('')}</select></div>
          <p class="ck-mlab">เลือกจำนวนคาบต่อเนื่อง:</p>
          <div class="ck-consec" id="mC"></div>
          <button type="button" class="ck-mcancel" data-close>ยกเลิก</button>
        </div>`);
      const sel = bg.querySelector('#mP');
      const draw = () => {
        const p = Number(sel.value);
        const box = bg.querySelector('#mC');
        if (p === 0) { box.innerHTML = `<button type="button" class="k1 wide" data-n="1">บันทึกกิจกรรม<small>(เช็คแถว)</small></button>`; }
        else box.innerHTML = [[1, '1 คาบ (ปกติ)'], [2, '2 คาบ (แฝด)'], [3, '3 คาบรวด'], [4, '4 คาบยาวๆ']]
          .map(([n, t]) => `<button type="button" class="k${n}" data-n="${n}">${t}<small>(คาบ ${periodWindow(p, n).join(',')})</small></button>`).join('');
      };
      sel.onchange = draw;
      draw();
      bg.querySelector('#mC').onclick = (e) => {
        const b = e.target.closest('[data-n]');
        if (!b) return;
        const p = Number(sel.value);
        bg.remove();
        commit(p, Number(b.dataset.n));
      };
    });
    $('#ckSlip') && ($('#ckSlip').onclick = () => {
      const by = {};
      for (const st of sh.students) { const v = work.get(st.id); if (v && v !== 1 && v !== 6) (by[v] ||= []).push(st); }
      const total = sh.students.length;
      const present = sh.students.filter((st) => [1, 6].includes(work.get(st.id))).length;
      const text = [`รายงานการเข้าเรียน ห้อง ${room.label}`, `${$('#ckSubj').textContent} · ${$('#ckSlot').textContent} · ${shortDate(d)}`,
        `มา ${present}/${total} คน`, ...Object.entries(by).map(([k, arr]) => `${label[k]} ${arr.length}: ${arr.map((st) => `${st.number ?? ''}.${st.first_name}`).join(', ')}`),
        `ผู้บันทึก: ${state.me?.user.display_name || ''}`].join('\n');
      const bg = sheet(`
        <div class="ck-slip">
          <h3>รายงานการเข้าเรียน</h3>
          <p class="muted small">ห้อง ${esc(room.label)} · ${esc($('#ckSubj').textContent)}<br>${esc($('#ckSlot').textContent)} · ${esc(shortDate(d))}</p>
          <div class="ck-chips">${[1, 6, 2, 3, 4, 5, 7].filter((k) => enabled.has(k) || k === 7).map((k) => `<span class="ck-chip"><i class="c-${LOOK[k][1]}">${LOOK[k][0]}</i>${esc(label[k])} <b>${sh.students.filter((st) => work.get(st.id) === k).length}</b></span>`).join('')}</div>
          ${Object.entries(by).map(([k, arr]) => `<p class="small"><b>${esc(label[k])}</b> ${arr.map((st) => `${esc(st.number ?? '')}. ${esc(noPrefix(st.first_name + ' ' + st.last_name))}`).join(' · ')}</p>`).join('') || '<p class="small">มาครบทุกคน 🎉</p>'}
          <p class="tiny muted">ผู้บันทึก ${esc(state.me?.user.display_name || '')}</p>
        </div>
        ${xbar('.sheet .ck-slip', `รายงานการเข้าเรียน ${room.label} ${d}`)}
        <div class="actions"><button type="button" class="ghost" data-close>ปิด</button><button type="button" id="ckCopy">คัดลอกข้อความ</button></div>`);
      bg.querySelector('#ckCopy').onclick = async () => { try { await navigator.clipboard.writeText(text); toast('คัดลอกแล้ว ส่งต่อทางไลน์ได้เลย'); } catch { toast('คัดลอกไม่ได้ในเครื่องนี้'); } };
    });
    leaveGuard = () => { draftSave(); };
    addEventListener('hashchange', leaveGuard, { once: true });
    paint();
    const want = scrollTo_;
    scrollTo_ = '';
    if (want === 'list') setTimeout(() => scrollToEl($('#ckBody')), 60);
    if (want === 'week') setTimeout(() => scrollToEl($('#ckWeek').hidden ? $('.ck-head') : $('#ckWeek')), 60);
  };

  // ตารางสอนของฉันรายสัปดาห์ (เข้าแถว + คาบสอน) พร้อมสถานะเช็กแล้ว/ยัง
  function renderWeek(wk, d, c, s) {
    const box = $('#ckWeek');
    const taken = new Set(wk.taken);
    const hol = Object.fromEntries((wk.holidays || []).map((h) => [h.on_date, h.label]));
    const used = wk.slots.filter((x) => x.slot === 0 ? wk.lineup.length : true);
    const now = nowHM();
    const past = (date, sl) => date < wk.today || (date === wk.today && (wk.slots.find((x) => x.slot === sl)?.ends || '99') <= now);
    const cell = (date, sl, cid, top, sub) => {
      const k = `${cid}|${date}|${sl}`;
      const st = taken.has(k) ? 'ok' : past(date, sl) ? 'miss' : '';
      const cur = cid === c && sl === s && date === d ? 'cur' : '';
      return `<a class="ck-wc ${cur}" href="#/check?c=${cid}&s=${sl}&d=${date}"><b>${esc(top)}</b><small>${esc(sub)}</small>${st ? `<i class="${st}">${ic(st === 'ok' ? 'ok' : 'x')}</i>` : ''}</a>`;
    };
    const monday = wk.days[0];
    const weekSel = [-1, 0, 1].map((n) => addDays(monday, n * 7));
    box.innerHTML = `
      <div class="ck-wh">
        <b>${ic('cal')} ตารางสอน <span>(${esc(state.me?.user.display_name || '')})</span></b>
        <select id="ckWk">${weekSel.map((m) => `<option value="${m}" ${m === monday ? 'selected' : ''}>สัปดาห์ ${esc(dayMonth(m))} - ${esc(dayMonth(addDays(m, 4)))}</option>`).join('')}</select>
        <button type="button" class="ck-ib" id="ckWkClose" aria-label="ซ่อนตาราง">${ic('up')}</button>
      </div>
      <div class="ck-wscroll"><table class="ck-wt">
        <thead><tr><th>วัน</th>${used.map((x) => `<th>${x.slot === 0 ? 'เข้าแถว' : x.slot}<small>${esc(x.starts)}${x.slot ? '-' + esc(x.ends) : ''}</small></th>`).join('')}</tr></thead>
        <tbody>${wk.days.map((date, i) => `<tr>
          <th class="${DAY_HUE[i + 1]}">${DAYS[i + 1]}<small>(${esc(dayMonth(date))})</small></th>
          ${hol[date] ? `<td colspan="${used.length}" class="ck-whol">วันหยุด: ${esc(hol[date])}</td>` : used.map((x) => {
            if (x.slot === 0) return `<td>${wk.lineup.map((r) => cell(date, 0, r.classroom_id, 'เข้าแถว', r.label)).join('')}</td>`;
            const e = wk.entries.filter((t) => t.weekday === i + 1 && t.slot === x.slot);
            return `<td>${e.map((t) => cell(date, t.slot, t.classroom_id, t.subject_code || 'คาบสอน', t.label)).join('')}</td>`;
          }).join('')}</tr>`).join('')}</tbody>
      </table></div>
      ${!wk.entries.length ? '<p class="muted small" style="margin:8px 4px 0">ยังไม่มีตารางสอนของท่านในระบบ (ผู้ดูแลนำเข้าได้ที่ ผู้ดูแลระบบ → ตารางสอน)</p>' : ''}`;
    $('#ckWkClose').onclick = () => { setWeek(false); box.hidden = true; };
    box.querySelectorAll('.ck-wc').forEach((a) => a.addEventListener('click', () => {
      scrollTo_ = 'list';
      if (a.getAttribute('href') === location.hash) { scrollTo_ = ''; scrollToEl($('#ckBody')); }
    }));
    $('#ckWk').onchange = (e) => {
      const m = e.target.value;
      const wd = Math.min(weekdayOf(d), 5);
      location.hash = `#/check?c=${c}&s=${s}&d=${addDays(m, wd - 1)}`;
    };
  }

  // ตัวเลือก วันที่ → ช่วง → ห้อง (แตะห้องแล้วโหลดรายชื่อทันที) แบบระบบเดิม
  function picker({ classrooms, slots, wk, d, c, s }) {
    let pd = d;
    let ps = s;
    let grade = '';
    let q = '';
    const bg = sheet('<div id="qp"></div>');
    const draw = () => {
      const now = nowHM();
      const wd = weekdayOf(pd);
      const teachNow = wk.entries.filter((e) => e.weekday === wd && e.slot === ps).map((e) => e.classroom_id);
      const homes = ps === 0 ? wk.lineup.map((r) => r.classroom_id) : [];
      const minePrio = new Set([...teachNow, ...homes]);
      const grades = [...new Set(classrooms.map((r) => r.label.split('/')[0]))];
      const shown = classrooms.filter((r) => (!grade || r.label.startsWith(grade + '/')) && (!q || r.label.replace(/\s/g, '').includes(q.replace(/\s/g, ''))));
      bg.querySelector('#qp').innerHTML = `
        <div class="qp-top"><b>เลือกห้อง / คาบ</b><button type="button" class="ck-ib" data-close aria-label="ปิด">${ic('x')}</button></div>
        <div class="qp-step"><div class="qp-sh"><span class="qp-n ok">1</span>วันที่</div>
          <div class="qp-dates">
            <button type="button" class="qp-dc ${pd === todayTH() ? 'on' : ''}" data-d="${todayTH()}">วันนี้</button>
            <button type="button" class="qp-dc ${pd === addDays(todayTH(), -1) ? 'on' : ''}" data-d="${addDays(todayTH(), -1)}">เมื่อวาน</button>
            <input type="date" id="qpD" value="${esc(pd)}" max="${todayTH()}">
          </div></div>
        <div class="qp-step"><div class="qp-sh"><span class="qp-n ok">2</span>ช่วง/คาบ</div>
          <div class="qp-pg">${slots.map((x) => `<button type="button" class="qp-p ${x.slot === ps ? 'on' : ''}" data-s="${x.slot}">
            ${pd === todayTH() && x.starts <= now && now < x.ends ? '<span class="qp-now">ตอนนี้</span>' : ''}
            <b>${x.slot === 0 ? 'เข้าแถว' : 'คาบ ' + x.slot}</b><small>${esc(x.starts)}-${esc(x.ends)}</small></button>`).join('')}</div></div>
        <div class="qp-step"><div class="qp-sh"><span class="qp-n">3</span>ห้อง <small>แตะห้องเพื่อเริ่มเช็ค</small></div>
          ${minePrio.size ? `<div class="qp-mine">${classrooms.filter((r) => minePrio.has(r.id)).map((r) => {
            const e = wk.entries.find((t) => t.weekday === wd && t.slot === ps && t.classroom_id === r.id);
            return `<button type="button" class="qp-r mine" data-c="${r.id}"><b>${esc(r.label)}</b><small>${ps === 0 ? 'เข้าแถว · ห้องประจำชั้น' : esc(e?.subject_code || 'คาบสอนของฉัน')}</small></button>`;
          }).join('')}</div>` : ''}
          <div class="qp-in">${ic('search')}<input id="qpQ" placeholder="พิมพ์ห้อง เช่น 2/3" value="${esc(q)}" inputmode="decimal"></div>
          <div class="qp-gt"><button type="button" class="qp-g ${grade ? '' : 'on'}" data-g="">ทั้งหมด</button>${grades.map((g) => `<button type="button" class="qp-g ${g === grade ? 'on' : ''}" data-g="${esc(g)}">${esc(g)}</button>`).join('')}</div>
          <div class="qp-rooms">${shown.map((r) => `<button type="button" class="qp-r ${r.id === c ? 'on' : ''}" data-c="${r.id}"><b>${esc(r.label)}</b><small>${r.students} คน</small></button>`).join('') || '<p class="muted small">ไม่พบห้อง</p>'}</div>
        </div>`;
      const qi = bg.querySelector('#qpQ');
      qi.oninput = () => { q = qi.value; const pos = qi.selectionStart; draw(); const n = bg.querySelector('#qpQ'); n.focus(); n.setSelectionRange(pos, pos); };
      bg.querySelector('#qpD').onchange = (e) => { if (e.target.value) { pd = e.target.value; draw(); } };
    };
    bg.querySelector('#qp').addEventListener('click', (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.dataset.d) { pd = t.dataset.d; draw(); }
      else if (t.dataset.s != null && t.dataset.s !== undefined && t.classList.contains('qp-p')) { ps = Number(t.dataset.s); draw(); }
      else if (t.dataset.g !== undefined && t.classList.contains('qp-g')) { grade = t.dataset.g; draw(); }
      else if (t.dataset.c) { bg.remove(); scrollTo_ = 'list'; location.hash = `#/check?c=${t.dataset.c}&s=${ps}&d=${pd}`; }
    });
    draw();
  }
}
