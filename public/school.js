// ระบบรวม: หน้าแรกแบบแอป Actions ตามบทบาท + ตารางสอน ธนาคารความดี เช็คสาย/กักแถว ห้องประจำชั้น ข้อมูลนักเรียน ภาพรวมผู้บริหาร
// ใช้ร่วมกับ app.js (ส่งตัวช่วยมาทาง install)

// ไอคอนเส้น 24x24 (วาดเอง ไม่โหลดจากภายนอก ใช้ได้ตอนออฟไลน์)
const P = {
  check: '<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4.5h6v2.5H9z"/><path d="m8.5 13.5 2.5 2.5 4.5-5"/>',
  chart: '<path d="M4 20h16"/><rect x="6" y="11" width="3" height="7" rx="1"/><rect x="11" y="6" width="3" height="12" rx="1"/><rect x="16" y="13" width="3" height="5" rx="1"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8 14h3M13 14h3M8 17h3"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.2 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.2-3.6-8.5s1.2-6.2 3.6-8.5z"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M16 14.5h2"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  run: '<circle cx="14" cy="4.5" r="1.8"/><path d="m7 21 3-6 3 2v5M10 15l1.5-6 3.5 2 3 1M11.5 9 8 10l-2 3"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9" r="2.5"/><path d="M15.5 14.2A4.5 4.5 0 0 1 21 18.5"/>',
  gauge: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="m12 17 4-6"/><circle cx="12" cy="17" r="1.3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M21.5 12h-3M5.5 12h-3M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1M18.7 18.7l-2.1-2.1M7.4 7.4 5.3 5.3"/>',
  user: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8.5-8.5M16 7l2.5 2.5M14 9l2 2"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 21H20"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  shield: '<path d="M12 3 5 6v5c0 4.6 3 8.3 7 10 4-1.7 7-5.4 7-10V6z"/><path d="m9 12 2 2 4-4"/>',
  door: '<path d="M6 21V4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21"/><path d="M4 21h16"/><circle cx="14.5" cy="12.5" r="1"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  swap: '<path d="M7 4 4 7l3 3"/><path d="M4 7h12a4 4 0 0 1 4 4"/><path d="m17 20 3-3-3-3"/><path d="M20 17H8a4 4 0 0 1-4-4"/>',
  note: '<path d="M6 3h9l4 4v14H6z"/><path d="M14.5 3v4.5H19M9 12h6M9 16h6"/>',
  recycle: '<path d="m7.5 10.5-2.6 4.6A2 2 0 0 0 6.6 18H10"/><path d="m14 18h3.4a2 2 0 0 0 1.7-3l-1.6-2.8"/><path d="m9.5 6.8 1-1.8a2 2 0 0 1 3.5 0l1.7 3"/><path d="m12 16 -2 2 2 2M17.6 9.5l-1.9-1.3.3 2.4M5.6 9.6l2-1 .9 2.3"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
  lotus: '<path d="M12 19c-4 0-8-2-9-6 3-.5 6 .5 9 3 3-2.5 6-3.5 9-3-1 4-5 6-9 6z"/><path d="M12 16c-2-2-2.5-6 0-10 2.5 4 2 8 0 10z"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 16l-4-4 4-4M6 12h10"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[k] || P.star}</svg>`;
const ITEM_EMOJI = { broom: '🧹', hand: '🤝', shirt: '👕', leaf: '🌿', book: '📘', flag: '🚩', gift: '🎁', trophy: '🏆', medal: '🏅', phone: '📵', run: '🏃', alert: '⚠️', star: '⭐' };

const DAY = ['', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์'];
const DAY_SHORT = ['', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];
const hue = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return 'hue-' + (h % 8); };
const initials = (name) => String(name || '?').replace(/^(นาย|นางสาว|นาง|เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|ดร\.)/, '').trim().slice(0, 1) || '?';
const nowHM = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(11, 16);
const weekdayOf = (d) => ((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1;

export function install(x) {
  const { pages, api, GET, $, esc, toast, onSubmit, state, todayTH, thaiDate, thaiTime, app, xbar } = x;
  const avatar = (name, url, cls = '') => `<span class="avatar ${cls}">${url ? `<img src="${esc(url)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : esc(initials(name))}</span>`;
  const roles = () => state.me?.user.roles || [];
  const has = (...r) => roles().includes('admin') || r.some((k) => roles().includes(k));
  const isStaff = () => state.me?.user.kind === 'staff';
  const pts = (n) => `<span class="pts ${n >= 0 ? 'plus' : 'minus'}">${n > 0 ? '+' : ''}${n}</span>`;
  const pct = (a, b) => (b ? Math.round((a * 1000) / b) / 10 : 0);
  const sheet = (html) => {
    const bg = document.createElement('div');
    bg.className = 'sheet-bg';
    bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
    bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
    document.body.appendChild(bg);
    return bg;
  };

  // ---------- หน้าแรก ----------
  pages.home = async () => {
    const h = await GET('/api/home');
    const u = h.user;
    const b = h.badges || {};
    if (!isStaff()) return homeFamily(h);
    // ลำดับตามปุ่มที่ปักหมุดในระบบเดิม แล้วตามด้วยแอปอื่น
    const apps = [
      ['#/check', 'check', 'g-green', 'เช็คชื่อ', true],
      ['#/staffatt', 'users', 'g-indigo', 'ครูเข้าแถว', has('hr', 'director')],
      ['#/good', 'heart', 'g-pink', 'ธนาคารความดี', true],
      ['#/timetable', 'calendar', 'g-blue', 'ตารางสอน', true],
      ['#/leave' + (b.leave_queue ? '?t=queue' : b.subs_new ? '?t=subs' : ''), 'swap', 'g-blue', 'ลา/สอนแทน', true, (b.leave_queue || 0) + (b.subs_new || 0)],
      ['#/report?t=ms', 'note', 'g-orange', 'เช็ค มส.', true],
      ['#/grades' + (b.grades_review ? '?t=review' : ''), 'book', 'g-indigo', 'คะแนน ปพ.5', true, (b.grades_review || 0) + (b.grades_returned || 0)],
      ['#/news', 'bell', 'g-amber', 'ข่าว/หนังสือ', true, (b.news_unacked || 0) + (b.unread || 0) + (b.web_pending || 0)],
      ['#/chat', 'chat', 'g-teal', 'แชท', true, b.chat_unread],
      ['/site', 'globe', 'g-cyan', 'เว็บไซต์โรงเรียน', true],
      ['#/heart', 'heart', 'g-red', 'หัวใจครู', true, b.cheers_new],
      ['#/quest', 'star', 'g-amber', 'ภารกิจครูพิเศษ', true],
      ['#/clean', 'star', 'g-green', 'ห้องเรียนสะอาด', true],
      ['#/traits', 'book', 'g-violet', 'ประเมินคุณลักษณะ', h.homerooms?.length || has('director', 'registrar', 'measurement')],
      ['#/submitstats', 'chart', 'g-cyan', 'สถิติส่งข้อมูลนักเรียน', true],
      ['#/visit', 'door', 'g-teal', 'เยี่ยมบ้าน', h.homerooms?.length],
      ['#/myclass?t=hr', 'users', 'g-teal', 'ห้องประจำชั้น', h.homerooms?.length],
      ['#/myclass?t=ov', 'chart', 'g-cyan', 'รายงานของฉัน', true],
      ['#/gate', 'run', 'g-orange', 'เช็คสาย/กักแถว', has('gate', 'discipline', 'director')],
      ['#/report', 'chart', 'g-indigo', 'สรุปเช็คชื่อ', true],
      ['#/find', 'user', 'g-violet', 'ค้นหานักเรียน', true],
      ['#/dashboard', 'gauge', 'g-amber', 'ภาพรวมโรงเรียน', has('director', 'registrar', 'discipline')],
      ['#/good?t=pending', 'shield', 'g-red', 'อนุมัติความดี', has('director', 'goodness_approver'), h.pending_goodness],
      ['#/sleave?t=list', 'note', 'g-cyan', 'ใบลานักเรียน', h.homerooms?.length || has('director', 'registrar'), b.student_leave],
      ['#/clubs', 'flag', 'g-violet', 'ชุมนุม', true, b.club_moves],
      ['#/cases', 'door', 'g-red', 'เคสสาย/กักแถวซ้ำ', has('discipline', 'director'), b.cases_open],
      ['#/waste', 'recycle', 'g-green', 'ธนาคารขยะ', true, b.waste_pending],
      ['#/slip', 'wallet', 'g-green', 'สลิปเงินเดือน', has('admin') || (b.addons || []).some((a) => a.key === 'slip')],
      ['#/samathi', 'lotus', 'g-teal', 'พลังสมาธิ', has('admin', 'director')],
      ['#/hr', 'users', 'g-indigo', 'งานบุคคล', has('hr', 'director', 'subject_head')],
      ['#/exec', 'calendar', 'g-amber', 'ปฏิทินผู้บริหาร', true],
      ['#/flag' + (b.flag_pending ? '?t=queue' : ''), 'flag', 'g-red', 'กิจกรรมหน้าเสาธง', true, b.flag_pending],
      ['#/travel', 'note', 'g-blue', 'คำสั่งไปราชการ', true],
      ['#/exit', 'door', 'g-orange', 'ขอออกนอกโรงเรียน', h.homerooms?.length || has('gate', 'discipline', 'registrar', 'director')],
      ['#/dress', 'shield', 'g-violet', 'เช็คแต่งกาย', has('dress', 'discipline', 'director')],
      ['#/qr', 'star', 'g-pink', 'สแกน QR ให้ความดี', true],
      ['#/registrar', 'book', 'g-teal', 'งานทะเบียน', has('registrar', 'director')],
      ['#/council', 'run', 'g-cyan', 'เวรสภานักเรียน', has('discipline', 'director')],
      ['#/admin' + (h.update ? '?t=health' : ''), 'gear', 'g-slate', 'ผู้ดูแลระบบ', has('admin'), h.update ? 1 : 0],
      ['#/account', 'key', 'g-slate', 'บัญชีของฉัน', true],
    ].filter((a) => a[4]);
    const periods = h.today_periods || [];
    const now = nowHM();
    app.innerHTML = `
      <div class="clock"><div class="t" id="clk">${now}</div><div class="d">${esc(thaiDate(h.today))}${h.term ? ` · ภาคเรียน ${h.term.term_no}/${h.term.year_be}` : ''}</div></div>
      <div class="card hello">${avatar(u.display_name, h.profile?.photo_url)}
        <div class="who"><b>สวัสดี ${esc(u.display_name)}</b><span class="muted small">${esc([h.profile?.staff_code, h.profile?.position, h.profile?.subject_group].filter(Boolean).join(' · ') || 'เลือกเมนูที่ต้องการใช้งาน')}</span></div></div>
      ${h.update ? `<div class="card" style="border-color:var(--brand)"><b>มีรุ่นใหม่ ${esc(h.update.version)}</b> (ตอนนี้ ${esc(h.update.current)})${h.update.notes ? `<p class="small">${esc(h.update.notes)}</p>` : ''}
        <div class="actions"><a class="btn" href="#/admin?t=health">ดูและอัปเดต</a></div></div>` : ''}
      ${!h.term ? `<div class="card"><p class="err">ยังไม่มีภาคเรียนปัจจุบัน</p>${has('admin') ? '<a class="btn" href="#/setup">ไปตั้งค่าภาคเรียน</a>' : '<p class="muted">แจ้งผู้ดูแลระบบ</p>'}</div>` : ''}
      ${h.term && (h.homerooms?.length || periods.length) ? `<div class="section-t">งานวันนี้</div><div class="today">
        ${(h.homerooms || []).map((r) => `<a href="#/check?c=${r.id}&s=0" class="${r.lineup_taken_at ? 'done' : 'due'}"><b>เข้าแถว ${esc(r.label)}</b><small>${r.lineup_taken_at ? 'เช็คแล้ว ' + esc(thaiTime(r.lineup_taken_at)) : 'ยังไม่เช็ค · ' + r.students + ' คน'}</small></a>`).join('')}
        ${periods.map((p) => `<a href="#/check?c=${p.classroom_id}&s=${p.slot}" class="${p.taken_at ? 'done' : p.starts && p.starts <= now ? 'due' : ''}"><b>คาบ ${p.slot} · ${esc(p.classroom)}</b><small>${esc(p.code || '')} ${esc(p.name || '')}<br>${esc(p.starts || '')}–${esc(p.ends || '')} ${p.taken_at ? '✓ เช็คแล้ว' : ''}</small></a>`).join('')}
      </div>` : ''}
      <div class="section-t">แอปทั้งหมด</div>
      <div class="apps">${apps.map(([href, ic, g, lb, , badge]) => `<a class="app" href="${href}"><span class="ic ${g}">${icon(ic)}</span><span class="lb">${lb}</span>${badge ? `<span class="badge">${badge}</span>` : ''}</a>`).join('')}</div>`;
    const t = setInterval(() => { const el = $('#clk'); if (!el) return clearInterval(t); el.textContent = nowHM(); }, 15000);
  };

  // นักเรียน / ผู้ปกครอง
  async function homeFamily(h) {
    const kids = (h.children || []).filter(Boolean);
    const guardian = h.user.kind === 'guardian';
    app.innerHTML = `
      <div class="clock"><div class="t" id="clk">${nowHM()}</div><div class="d">${esc(thaiDate(h.today))}${h.term ? ` · ภาคเรียน ${h.term.term_no}/${h.term.year_be}` : ''}</div></div>
      ${!kids.length ? `<div class="card empty">${guardian ? 'ยังไม่ได้ผูกกับนักเรียน ติดต่อครูประจำชั้น' : 'ยังไม่พบข้อมูลนักเรียนของบัญชีนี้'}</div>` : ''}
      ${kids.map((k) => `
        <div class="card">
          <div class="hello">${avatar(k.name, k.photo_url, 'lg')}
            <div class="who"><b>${esc(k.name)}${k.nickname ? ` (${esc(k.nickname)})` : ''}</b>
              <span class="muted small">เลขประจำตัว ${esc(k.student_code)}${k.classroom ? ` · ${esc(k.classroom.label)} เลขที่ ${esc(k.classroom.number ?? '-')}` : ''}</span></div>
            <span class="pill ${k.good_net >= 0 ? 'good' : 'bad'}">ความดี ${k.good_net > 0 ? '+' : ''}${k.good_net}</span></div>
          <div class="apps" style="margin-top:16px">
            <a class="app" href="#/student/${k.id}"><span class="ic g-violet">${icon('user')}</span><span class="lb">${guardian ? 'ข้อมูลบุตรหลาน' : 'ข้อมูลของฉัน'}</span></a>
            ${k.classroom ? `<a class="app" href="#/timetable?c=${k.classroom.id}"><span class="ic g-blue">${icon('calendar')}</span><span class="lb">ตารางเรียน</span></a>` : ''}
            <a class="app" href="#/student/${k.id}?t=good"><span class="ic g-pink">${icon('heart')}</span><span class="lb">ความดี</span></a>
            <a class="app" href="#/student/${k.id}?t=att"><span class="ic g-green">${icon('check')}</span><span class="lb">การมาเรียน</span></a>
            <a class="app" href="#/history?s=${k.id}"><span class="ic g-indigo">${icon('calendar')}</span><span class="lb">ภาคเรียนก่อน</span></a>
            <a class="app" href="#/visit?s=${k.id}"><span class="ic g-teal">${icon('door')}</span><span class="lb">พิกัดบ้าน</span></a>
          </div>
        </div>`).join('')}
      <div class="apps">
        ${kids.length ? `<a class="app" href="#/sleave"><span class="ic g-cyan">${icon('note')}</span><span class="lb">${guardian ? 'ลาให้บุตรหลาน' : 'ยื่นใบลา'}</span></a>` : ''}
        ${kids.length ? `<a class="app" href="#/results"><span class="ic g-indigo">${icon('book')}</span><span class="lb">ผลการเรียน</span></a>` : ''}
        ${!guardian && kids.length ? `<a class="app" href="#/clubs"><span class="ic g-violet">${icon('flag')}</span><span class="lb">ชุมนุม</span></a>` : ''}
        ${kids.length && (h.badges?.addons || []).some((a) => a.key === 'samathi') ? `<a class="app" href="#/samathi"><span class="ic g-teal">${icon('lotus')}</span><span class="lb">พลังสมาธิ</span></a>` : ''}
        ${kids.length ? `<a class="app" href="#/exit"><span class="ic g-orange">${icon('door')}</span><span class="lb">ขอออกนอกโรงเรียน</span></a>` : ''}
        ${kids.length ? `<a class="app" href="#/flag"><span class="ic g-red">${icon('flag')}</span><span class="lb">กิจกรรมหน้าเสาธง</span></a>` : ''}
        ${!guardian && kids.length ? `<a class="app" href="#/qr"><span class="ic g-pink">${icon('star')}</span><span class="lb">บัตร QR</span></a>` : ''}
        ${!guardian && kids.length ? `<a class="app" href="#/clean"><span class="ic g-green">${icon('star')}</span><span class="lb">ห้องเรียนสะอาด</span></a>` : ''}
        ${!guardian && kids.length ? `<a class="app" href="#/thanks"><span class="ic g-red">${icon('heart')}</span><span class="lb">ขอบคุณครู</span></a>` : ''}
        ${!guardian && kids.length ? `<a class="app" href="#/photo"><span class="ic g-violet">${icon('user')}</span><span class="lb">รูปของฉัน</span></a>` : ''}
        ${!guardian && h.council_today ? `<a class="app" href="#/gate"><span class="ic g-orange">${icon('run')}</span><span class="lb">เวรสภา เช็คสาย</span></a>` : ''}
        ${kids.length && guardian ? `<a class="app" href="#/chat"><span class="ic g-teal">${icon('chat')}</span><span class="lb">แชทกับครู</span>${h.badges?.chat_unread ? `<span class="badge">${h.badges.chat_unread}</span>` : ''}</a>` : ''}
        <a class="app" href="#/news"><span class="ic g-amber">${icon('bell')}</span><span class="lb">ข่าว/แจ้งเตือน</span>${h.badges?.unread ? `<span class="badge">${h.badges.unread}</span>` : ''}</a>
        <a class="app" href="#/account"><span class="ic g-slate">${icon('key')}</span><span class="lb">บัญชีของฉัน</span></a></div>`;
  }

  // ---------- ข้อมูลนักเรียนรายคน ----------
  pages.student = async (params, id) => {
    const d = await GET(`/api/students/${Number(id)}/summary`);
    const s = d.student;
    const tab = params.get('t') || 'all';
    if (!d.term) return (app.innerHTML = `<h1>${esc(s.name)}</h1><p class="muted">ยังไม่มีภาคเรียนปัจจุบัน</p>`);
    const L = d.attendance.lineup, Pd = d.attendance.period;
    const attBar = (a) => { const t = a.present + a.late + a.absent + a.leave || 1; return `<div class="bar"><i class="p" style="width:${(a.present / t) * 100}%"></i><i class="l" style="width:${(a.late / t) * 100}%"></i><i class="v" style="width:${(a.leave / t) * 100}%"></i><i class="a" style="width:${(a.absent / t) * 100}%"></i></div>`;
    };
    const attRow = (t, a) => `<div style="margin:10px 0"><div class="row" style="align-items:baseline"><b style="flex:1 1 auto">${t}</b><span class="small muted">มา ${a.present} · สาย ${a.late} · ลา ${a.leave} · ขาด <b class="${a.absent ? 'err' : ''}">${a.absent}</b></span></div>${attBar(a)}</div>`;
    const slotName = (n) => (n === 0 ? 'เข้าแถว' : `คาบ ${n}`);
    app.innerHTML = `
      <div class="card hello">${avatar(s.name, s.photo_url, 'lg')}
        <div class="who"><b>${esc(s.name)}${s.nickname ? ` (${esc(s.nickname)})` : ''}</b>
          ${s.motto ? `<span class="small">“${esc(s.motto)}”</span>` : ''}${s.uniform_activity ? `<span class="pill">${esc(s.uniform_activity)}</span>` : ''}
          <span class="muted small">เลขประจำตัว ${esc(s.student_code)}${s.classroom ? ` · ${esc(s.classroom.label)} เลขที่ ${esc(s.classroom.number ?? '-')}` : ''}<br>
          ${s.contact && (s.contact.phone || s.contact.email) ? `ติดต่อนักเรียน: ${s.contact.phone ? `<a href="tel:${esc(s.contact.phone)}">${esc(s.contact.phone)}</a>` : ''}${s.contact.phone && s.contact.email ? ' · ' : ''}${s.contact.email ? `<a href="mailto:${esc(s.contact.email)}">${esc(s.contact.email)}</a>` : ''}<br>` : ''}
          ครูประจำชั้น: ${d.homeroom_teachers.map((t) => esc(t.name) + (t.phone ? ` <a href="tel:${esc(t.phone)}">${esc(t.phone)}</a>` : '')).join(', ') || '-'}</span></div></div>
      ${state.me?.user.kind === 'student' ? '<div class="noprint" style="margin:-4px 0 10px"><button type="button" class="soft" id="stEdit">✏️ แก้ข้อมูลของฉัน</button></div>' : ''}
      ${isStaff() ? `<div class="noprint" style="margin:-4px 0 10px"><a class="btn soft" href="#/care/${s.id}">ดูแลช่วยเหลือ · DMC · รูป</a></div>` : ''}
      <div class="tabs noprint">${[['all', 'ภาพรวม'], ['att', 'การมาเรียน'], ['good', 'ความดี'], ['gate', 'สาย/กักแถว']].map(([k, t]) => `<a href="#/student/${s.id}?t=${k}" class="${k === tab ? 'on' : ''}">${t}</a>`).join('')}</div>
      ${tab === 'all' ? `<div class="stats">
        <div class="stat ${L.pct == null ? '' : L.pct >= 80 ? 'good' : 'bad'}"><div class="v">${L.pct == null ? '-' : L.pct + '%'}</div><div class="k">มาเข้าแถว</div></div>
        <div class="stat ${Pd.pct == null ? '' : Pd.pct >= 80 ? 'good' : 'bad'}"><div class="v">${Pd.pct == null ? '-' : Pd.pct + '%'}</div><div class="k">เข้าเรียนรายคาบ</div></div>
        <div class="stat ${d.goodness.net >= 0 ? 'good' : 'bad'}"><div class="v">${d.goodness.net > 0 ? '+' : ''}${d.goodness.net}</div><div class="k">คะแนนความดีสุทธิ</div></div>
        <div class="stat ${d.gate.late + d.gate.detention ? 'warn' : ''}"><div class="v">${d.gate.late} / ${d.gate.detention}</div><div class="k">มาสาย / กักแถว</div></div>
      </div>` : ''}
      ${tab === 'all' || tab === 'att' ? `<div class="card"><h3>การมาเรียน ภาคเรียน ${d.term.term_no}/${d.term.year_be}</h3>${attRow('เข้าแถว', L)}${attRow('เข้าเรียนรายคาบ', Pd)}
        <p class="tiny muted">เขียว = มา · เหลือง = สาย · น้ำเงิน = ลา · แดง = ขาด</p>
        ${d.attendance.recent.length ? `<h3 style="margin-top:12px">ขาด/สาย/ลา ล่าสุด</h3><ul class="list">${d.attendance.recent.slice(0, tab === 'att' ? 20 : 5).map((r) => `<li><span class="grow">${esc(thaiDate(r.on_date))} · ${slotName(r.slot)}</span><span class="pill ${r.counts_as === 'absent' ? 'bad' : r.counts_as === 'late' ? 'warn' : 'info'}">${esc(r.label)}</span></li>`).join('')}</ul>` : '<p class="ok small">ยังไม่เคยขาด สาย หรือลา</p>'}</div>` : ''}
      ${tab === 'all' || tab === 'good' ? `<div class="card"><h3>ธนาคารความดี</h3>
        <p class="small">ความดี <b class="ok">+${d.goodness.plus}</b> · หัก <b class="err">${d.goodness.minus}</b> · สุทธิ <b>${d.goodness.net}</b></p>
        ${d.goodness.logs.length ? `<ul class="list">${d.goodness.logs.slice(0, tab === 'good' ? 50 : 6).map((g) => `<li><span class="grow"><b>${esc(g.label)}</b>${g.status === 'pending' ? ' <span class="pill warn">รออนุมัติ</span>' : ''}<br><span class="tiny muted">${esc(thaiDate(g.on_date))}${g.given_by ? ' · ' + esc(g.given_by) : ''}${g.note ? ' · ' + esc(g.note) : ''}</span></span>${pts(g.points)}</li>`).join('')}</ul>` : '<p class="muted small">ยังไม่มีรายการ</p>'}</div>` : ''}
      ${tab === 'gate' ? `<div class="card"><h3>มาสาย / กักแถว</h3>${d.gate.recent.length ? `<ul class="list">${d.gate.recent.map((g) => `<li><span class="grow">${esc(thaiDate(g.on_date))} · ${esc(g.at_time)}</span><span class="pill ${g.kind === 'late' ? 'warn' : 'bad'}">${g.kind === 'late' ? 'มาสาย' : 'กักแถว'}</span></li>`).join('')}</ul>` : '<p class="ok small">ไม่มีประวัติมาสาย</p>'}</div>` : ''}
      ${xbar('#app', 'ข้อมูลนักเรียน ' + s.name)}`;
    const eb = $('#stEdit');
    if (eb) eb.onclick = () => {
      const UA = ['ลูกเสือ', 'เนตรนารี', 'บำเพ็ญประโยชน์', 'รักษาดินแดน', 'ยุวกาชาด'];
      const sh = sheet(`<h3>แก้ข้อมูลของฉัน</h3><form><label>ชื่อเล่น</label><input name="nickname" maxlength="30" value="${esc(s.nickname || '')}">
        <label>คติประจำใจ</label><input name="motto" maxlength="120" value="${esc(s.motto || '')}">
        <label>กิจกรรมเครื่องแบบ</label><select name="uniform_activity"><option value="">ยังไม่เลือก</option>${UA.map((u) => `<option${u === s.uniform_activity ? ' selected' : ''}>${u}</option>`).join('')}</select>
        <label>เบอร์โทรของฉัน</label><input name="phone" type="tel" inputmode="numeric" maxlength="12" placeholder="0812345678" value="${esc(s.contact?.phone || '')}">
        <label>อีเมลของฉัน</label><input name="email" type="email" maxlength="100" value="${esc(s.contact?.email || '')}">
        <p class="tiny muted">เบอร์และอีเมลเห็นได้เฉพาะตัวเธอ ผู้ปกครอง ครูประจำชั้น และงานทะเบียน</p>
        <p class="tiny muted">ชื่อ-สกุล เลขประจำตัว และห้องเรียน แก้ได้ที่งานทะเบียน รหัสผ่านเปลี่ยนได้ที่บัญชีของฉัน</p>
        <div class="actions"><button type="submit">บันทึก</button><button type="button" class="ghost" data-x>ปิด</button></div><p class="out"></p></form>`);
      sh.querySelector('[data-x]').onclick = () => sh.remove();
      onSubmit(sh.querySelector('form'), async (f) => { await api('PUT', '/api/students/me/profile', { nickname: f.nickname, motto: f.motto, uniform_activity: f.uniform_activity, phone: f.phone, email: f.email }); sh.remove(); toast('บันทึกแล้ว'); dispatchEvent(new HashChangeEvent('hashchange')); });
    };
  };

  // ค้นหานักเรียน (ครู) → หน้าข้อมูลรายคน
  pages.find = async () => {
    const { classrooms } = await GET('/api/classrooms');
    app.innerHTML = `<h1>ค้นหานักเรียน</h1>
      <div class="card"><label>เลือกห้อง</label><select id="c"><option value="">— เลือกห้อง —</option>${classrooms.map((c) => `<option value="${c.id}">${esc(c.label)}${c.mine ? ' ★' : ''} (${c.students} คน)</option>`).join('')}</select></div>
      <div id="out"></div>`;
    $('#c').onchange = async () => {
      const id = $('#c').value;
      if (!id) return ($('#out').innerHTML = '');
      const r = await GET(`/api/roster?classroom_id=${id}`);
      if (!$('#out')) return; // ออกจากหน้านี้ไปแล้ว
      $('#out').innerHTML = `<div class="cards">${r.students.map((s) => `<a class="scard" style="text-decoration:none;color:inherit" href="#/student/${s.id}">${avatar(s.name, s.photo_url)}<b>${esc(s.first_name)} ${esc(s.last_name)}</b><small>เลขที่ ${esc(s.number ?? '-')} · ${esc(s.student_code)}</small><span class="net ${s.good_net < 0 ? 'neg' : ''}">${s.good_net}</span></a>`).join('')}</div>`;
    };
    const mine = classrooms.find((c) => c.mine);
    if (mine) { $('#c').value = mine.id; $('#c').onchange(); }
  };

  // ---------- ตารางสอน / ตารางเรียน ----------
  pages.timetable = async (params) => {
    const c = params.get('c');
    const t = params.get('t');
    const d = await GET(`/api/timetable?${c ? 'classroom_id=' + Number(c) : 'teacher_id=' + (t || 'me')}`);
    const slots = d.slots.filter((s) => s.slot > 0);
    const days = [1, 2, 3, 4, 5].concat(d.entries.some((e) => e.weekday > 5) ? [6, 7] : []);
    const at = new Map();
    for (const e of d.entries) { const k = e.weekday + '|' + e.slot; at.set(k, (at.get(k) || []).concat(e)); }
    const today = weekdayOf(todayTH()), now = nowHM();
    const nowSlot = slots.find((s) => s.starts <= now && now < s.ends)?.slot;
    const sel = Number(params.get('d')) || (today <= days.length ? today : 1);
    const { classrooms } = isStaff() ? await GET('/api/classrooms') : { classrooms: [] };
    const mine = !c && (!t || t === 'me');
    // ช่องในตาราง แบบเดียวกับตารางสอนในหน้าเช็คชื่อของระบบเดิม (แตะเพื่อไปเช็คชื่อคาบนั้นได้)
    const cellHtml = (list, w, isNow) => (list ? list.map((e) => {
      const sub = c ? e.teacher : e.classroom;
      const inner = `<b>${esc(e.code || e.name || '')}</b><small>${esc(sub || '')}${e.place ? ' · ' + esc(e.place) : ''}</small>`;
      const go = mine && isStaff() && w === today && e.classroom_id ? `#/check?c=${e.classroom_id}&s=${e.slot}` : '';
      return go ? `<a class="ck-wc ${isNow ? 'cur' : ''}" href="${go}" title="${esc(e.name || '')}">${inner}</a>` : `<span class="ck-wc ${isNow ? 'cur' : ''}" title="${esc(e.name || '')}">${inner}</span>`;
    }).join('') : '');
    app.innerHTML = `<div id="ttCap">
      <section class="ck-week tt-page">
        <div class="ck-wh">
          <b>📅 ${esc(d.title)}</b>
          ${isStaff() && (state.me?.user.roles || []).some((r) => r === 'admin' || r === 'timetable') ? `<a class="btn ghost noprint noexport" href="#/ttedit${c ? '?c=' + Number(c) : ''}">แก้ตาราง</a>` : ''}
          ${isStaff() ? `<select id="pick" class="noexport"><option value="t:me">ตารางสอนของฉัน</option>${classrooms.map((r) => `<option value="c:${r.id}" ${String(r.id) === c ? 'selected' : ''}>ตารางเรียน ${esc(r.label)}</option>`).join('')}</select>` : ''}
        </div>
        ${!d.entries.length ? '<p class="muted" style="padding:16px">ยังไม่มีตาราง (งานตารางสอนนำเข้าได้ที่เมนูผู้ดูแล → ตารางสอน)</p>' : `
        <div class="ck-wscroll"><table class="ck-wt">
          <thead><tr><th>วัน</th>${slots.map((s) => `<th>${s.slot}<small>${esc(s.starts)}-${esc(s.ends)}</small></th>`).join('')}</tr></thead>
          <tbody>${days.map((w) => `<tr class="${w === today ? 'is-today' : ''}"><th class="d${w}">${DAY[w]}${w === today ? '<small>(วันนี้)</small>' : ''}</th>${slots.map((s) => `<td>${cellHtml(at.get(w + '|' + s.slot), w, w === today && s.slot === nowSlot)}</td>`).join('')}</tr>`).join('')}</tbody>
        </table></div>`}
      </section>
      ${d.entries.length ? `<div class="tabs noprint noexport tt-days">${days.map((w) => `<a href="#/timetable?${c ? 'c=' + c : 't=' + (t || 'me')}&d=${w}" class="${w === sel ? 'on' : ''}">${DAY_SHORT[w]}${w === today ? ' (วันนี้)' : ''}</a>`).join('')}</div>
      <div class="daylist noprint noexport">${slots.map((s) => { const l = at.get(sel + '|' + s.slot); return `<div class="slot"><div class="tm">คาบ ${s.slot}<br>${esc(s.starts)}</div>${l ? `<div class="cell ${hue(l[0].code || l[0].name)} ${sel === today && s.slot === nowSlot ? 'now' : ''}"><b>${esc(l[0].code || '')}</b> ${esc(l[0].name || '')}<br><span class="tiny muted">${c ? esc(l.map((e) => e.teacher).join(', ')) : esc(l.map((e) => e.classroom).join(', '))}${l[0].place ? ' · ' + esc(l[0].place) : ''}</span></div>` : '<div class="cell free"></div>'}</div>`; }).join('')}</div>` : ''}
      </div>
      ${xbar('#ttCap', d.title)}`;
    $('#pick') && ($('#pick').onchange = () => { const [k, v] = $('#pick').value.split(':'); location.hash = `#/timetable?${k}=${v}`; });
  };

  // ---------- ธนาคารความดี ----------
  pages.good = async (params) => {
    if (params.get('t') === 'pending') return goodPending();
    const { classrooms } = await GET('/api/classrooms');
    const c = Number(params.get('c')) || classrooms.find((x) => x.mine)?.id || classrooms[0]?.id;
    const [{ items }, r] = await Promise.all([GET('/api/good/items'), c ? GET(`/api/roster?classroom_id=${c}`) : { students: [] }]);
    const sel = new Set();
    app.innerHTML = `<h1>ธนาคารความดี</h1>
      <div class="card row">
        <div><label>ห้อง</label><select id="c">${classrooms.map((x) => `<option value="${x.id}" ${x.id === c ? 'selected' : ''}>${esc(x.label)}${x.mine ? ' ★' : ''}</option>`).join('')}</select></div>
        <div><label>ค้นหาในห้อง</label><input id="q" placeholder="ชื่อ / เลขที่ / เลขประจำตัว"></div>
      </div>
      <div class="row" style="align-items:center;margin-bottom:10px"><span class="muted small" style="flex:1 1 auto">แตะการ์ดเพื่อเลือกนักเรียน แล้วกด "ให้คะแนน"</span><button class="soft" id="all" style="flex:0 0 auto">เลือกทั้งห้อง</button></div>
      <div class="cards" id="cards">${r.students.map((s) => `<div class="scard" data-id="${s.id}" data-q="${esc([s.number, s.student_code, s.first_name, s.last_name, s.nickname].join(' '))}"><span class="tick"></span><span class="net ${s.good_net < 0 ? 'neg' : ''}">${s.good_net}</span>${avatar(s.name, s.photo_url)}<b>${esc(s.first_name)} ${esc(s.last_name)}</b><small>เลขที่ ${esc(s.number ?? '-')}</small></div>`).join('') || '<p class="muted">ห้องนี้ยังไม่มีนักเรียน</p>'}</div>
      <div class="savebar"><span class="muted" id="sum">ยังไม่ได้เลือก</span><button id="give" disabled>ให้คะแนน</button></div>`;
    const paint = () => {
      document.querySelectorAll('.scard').forEach((el) => el.classList.toggle('sel', sel.has(Number(el.dataset.id))));
      $('#sum').textContent = sel.size ? `เลือก ${sel.size} คน` : 'ยังไม่ได้เลือก';
      $('#give').disabled = !sel.size;
      $('#all').textContent = sel.size === r.students.length && sel.size ? 'ยกเลิกทั้งหมด' : 'เลือกทั้งห้อง';
    };
    $('#c').onchange = () => (location.hash = `#/good?c=${$('#c').value}`);
    $('#q').oninput = () => { const q = $('#q').value.trim().toLowerCase(); document.querySelectorAll('.scard').forEach((el) => (el.hidden = q && !el.dataset.q.toLowerCase().includes(q))); };
    $('#cards').onclick = (e) => {
      const card = e.target.closest('.scard');
      if (!card) return;
      const id = Number(card.dataset.id);
      sel.has(id) ? sel.delete(id) : sel.add(id);
      paint();
    };
    $('#all').onclick = () => { if (sel.size === r.students.length) sel.clear(); else r.students.forEach((s) => sel.add(s.id)); paint(); };
    $('#give').onclick = () => {
      let chosen = null;
      const grp = (k) => items.filter((i) => i.kind === k).map((i) => `<button type="button" class="item" data-id="${i.id}">${ITEM_EMOJI[i.icon] || '⭐'} ${esc(i.label)} ${pts(i.points)}${i.needs_approval ? '<br><span class="tiny muted">ต้องให้ผู้บริหารอนุมัติ</span>' : ''}</button>`).join('');
      const bg = sheet(`<h2 style="margin-top:0">ให้คะแนน ${sel.size} คน</h2>
        <div class="section-t">ความดี</div><div class="items">${grp('P')}</div>
        <div class="section-t">หักคะแนน</div><div class="items">${grp('N')}</div>
        <label>หมายเหตุ <span class="muted small" id="nreq"></span></label><input id="note" maxlength="200" placeholder="เช่น ช่วยครูจัดห้องหลังเลิกเรียน">
        <label>วันที่</label><input id="gd" type="date" value="${todayTH()}" max="${todayTH()}">
        <div class="actions"><button id="ok" disabled>บันทึก</button><button class="ghost" id="cancel">ยกเลิก</button></div>`);
      bg.querySelector('.items') && bg.addEventListener('click', (e) => {
        const b = e.target.closest('.item');
        if (!b) return;
        chosen = items.find((i) => i.id === Number(b.dataset.id));
        bg.querySelectorAll('.item').forEach((x) => x.classList.toggle('on', x === b));
        bg.querySelector('#ok').disabled = false;
        bg.querySelector('#nreq').textContent = chosen.kind === 'N' ? '(จำเป็นเมื่อหักคะแนน)' : '';
      });
      bg.querySelector('#cancel').onclick = () => bg.remove();
      bg.querySelector('#ok').onclick = async (ev) => {
        ev.target.disabled = true;
        try {
          const res = await api('POST', '/api/good/give', { student_ids: [...sel], item_id: chosen.id, note: bg.querySelector('#note').value, date: bg.querySelector('#gd').value, op_id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random() });
          bg.remove();
          toast(res.status === 'pending' ? `ส่งให้ผู้บริหารอนุมัติ ${res.count} คน` : `บันทึก ${res.label} ${res.points > 0 ? '+' : ''}${res.points} ให้ ${res.count} คนแล้ว`);
          pages.good(params);
        } catch (e) { ev.target.disabled = false; toast.err(e.message); }
      };
    };
    paint();
  };

  async function goodPending() {
    const r = await GET('/api/good/pending');
    const sel = new Set();
    app.innerHTML = `<h1>อนุมัติคะแนนความดี</h1>
      ${r.rows.length ? `<div class="card"><ul class="list">${r.rows.map((g) => `<li><input type="checkbox" data-id="${g.id}"><span class="grow"><b>${esc(g.name)}</b> <span class="muted small">${esc(g.classroom || '')}</span><br><span class="small">${esc(g.label)}${g.note ? ' · ' + esc(g.note) : ''}</span><br><span class="tiny muted">${esc(g.given_by || '')} · ${esc(thaiDate(g.on_date))}</span></span>${pts(g.points)}</li>`).join('')}</ul></div>
      <div class="savebar"><span class="muted" id="sum">เลือกรายการ</span><button class="ghost" id="no">ไม่อนุมัติ</button><button class="good" id="yes">อนุมัติ</button></div>` : '<div class="card empty">ไม่มีรายการรออนุมัติ</div>'}`;
    app.querySelectorAll('input[data-id]').forEach((cb) => (cb.onchange = () => { cb.checked ? sel.add(Number(cb.dataset.id)) : sel.delete(Number(cb.dataset.id)); $('#sum').textContent = `เลือก ${sel.size} รายการ`; }));
    const go = (approve) => async () => {
      if (!sel.size) return toast('เลือกรายการก่อน');
      await api('POST', '/api/good/review', { ids: [...sel], approve });
      toast(approve ? 'อนุมัติแล้ว' : 'ไม่อนุมัติแล้ว');
      goodPending();
    };
    $('#yes') && ($('#yes').onclick = go(true));
    $('#no') && ($('#no').onclick = go(false));
  }

  // ---------- เช็คสาย / กักแถว (ประตูโรงเรียน) ----------
  pages.gate = async () => {
    const today = await GET('/api/gate/today');
    const list = () => today.rows.map((g) => `<li><span class="grow"><b>${esc(g.name)}</b> <span class="muted small">${esc(g.classroom || '')}</span><br><span class="tiny muted">${esc(g.at_time)} · ${esc(g.recorded_by || '')}</span></span><span class="pill ${g.kind === 'late' ? 'warn' : 'bad'}">${g.kind === 'late' ? 'มาสาย' : 'กักแถว'}</span>${today.can_mark ? `<button class="link" data-undo="${g.id}">ยกเลิก</button>` : ''}</li>`).join('');
    app.innerHTML = `<h1>เช็คสาย / กักแถว</h1>
      ${today.can_mark ? `<div class="card"><input id="q" class="gate-in" inputmode="numeric" autocomplete="off" placeholder="เลขประจำตัว หรือชื่อ"><div id="hits" style="margin-top:10px"></div></div>` : '<div class="card"><p class="muted">ท่านดูรายชื่อได้อย่างเดียว ผู้ดูแลเพิ่มสิทธิ์ "เช็คสาย/กักแถว" ให้ได้ที่เมนูผู้ดูแล → ผู้ใช้</p></div>'}
      <div class="stats"><div class="stat warn"><div class="v">${today.rows.filter((g) => g.kind === 'late').length}</div><div class="k">มาสายวันนี้</div></div><div class="stat bad"><div class="v">${today.rows.filter((g) => g.kind === 'detention').length}</div><div class="k">กักแถววันนี้</div></div></div>
      <div class="card" style="margin-top:14px"><h3>บันทึกวันนี้</h3>${today.rows.length ? `<ul class="list" id="list">${list()}</ul>` : '<p class="muted small">ยังไม่มี</p>'}</div>`;
    const q = $('#q');
    let tmr;
    if (q) {
      q.focus();
      q.oninput = () => {
        clearTimeout(tmr);
        const v = q.value.trim();
        if (v.length < 2) return ($('#hits').innerHTML = '');
        tmr = setTimeout(async () => {
          const r = await GET(`/api/gate/lookup?q=${encodeURIComponent(v)}`);
          $('#hits').innerHTML = r.rows.map((s) => `<div class="hit">${avatar(s.name, s.photo_url)}<div class="grow"><b>${esc(s.name)}</b><br><span class="small muted">${esc(s.student_code)} · ${esc(s.classroom)}</span></div><div class="gb"><button class="warn" data-k="late" data-id="${s.id}">มาสาย</button><button class="danger" data-k="detention" data-id="${s.id}">กักแถว</button></div></div>`).join('') || '<p class="muted small">ไม่พบ</p>';
        }, 250);
      };
      $('#hits').onclick = async (e) => {
        const b = e.target.closest('button[data-k]');
        if (!b) return;
        b.disabled = true;
        const r = await api('POST', '/api/gate/mark', { student_id: Number(b.dataset.id), kind: b.dataset.k });
        toast(r.duplicate ? 'บันทึกไว้แล้ววันนี้' : `บันทึก${b.dataset.k === 'late' ? 'มาสาย' : 'กักแถว'} ${r.at}`);
        pages.gate();
      };
    }
    $('#list') && ($('#list').onclick = async (e) => {
      const b = e.target.closest('button[data-undo]');
      if (!b || !(await askBox('ยกเลิกรายการนี้?', 'ยืนยัน', { danger: true }))) return;
      await api('POST', `/api/gate/${b.dataset.undo}/undo`);
      toast('ยกเลิกแล้ว');
      pages.gate();
    });
  };

  // ---------- ห้องประจำชั้น ----------
  pages.myclass = async (params) => {
    const h = await GET('/api/home');
    const rooms = h.homerooms || [];
    const c = Number(params.get('c')) || rooms[0]?.id;
    if (!c) return (app.innerHTML = '<h1>ห้องประจำชั้น</h1><div class="card empty">ท่านยังไม่ได้เป็นครูประจำชั้น</div>');
    const r = await GET(`/api/roster?classroom_id=${c}`);
    app.innerHTML = `<h1>ห้องประจำชั้น ${esc(r.classroom.label)}</h1>
      ${rooms.length > 1 ? `<div class="tabs">${rooms.map((x) => `<a href="#/myclass?c=${x.id}" class="${x.id === c ? 'on' : ''}">${esc(x.label)}</a>`).join('')}</div>` : ''}
      <div class="actions noprint" style="margin-top:0;margin-bottom:12px">
        <a class="btn" href="#/check?c=${c}&s=0">เช็คเข้าแถว</a><a class="btn soft" href="#/good?c=${c}">ให้คะแนนความดี</a><a class="btn soft" href="#/timetable?c=${c}">ตารางเรียน</a>
      </div>
      <div class="card" id="roster"><ul class="list">${r.students.map((s) => `<li style="flex-wrap:wrap">
          <span class="muted" style="width:26px;text-align:right">${esc(s.number ?? '')}</span>
          <span class="grow" style="flex:1 1 180px"><a href="#/student/${s.id}"><b>${esc(s.name)}</b></a><br><span class="tiny muted">${esc(s.student_code)}</span></span>
          <span style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            <span class="pill ${s.good_net >= 0 ? 'good' : 'bad'}">ความดี ${s.good_net > 0 ? '+' : ''}${s.good_net}</span>
            ${s.absent ? `<span class="pill ${s.absent >= 3 ? 'bad' : ''}">ขาด ${s.absent}</span>` : ''}
            ${s.gate_n ? `<span class="pill warn">สาย/กัก ${s.gate_n}</span>` : ''}
            <span class="pill ${s.has_login ? 'info' : ''}">${s.has_login ? 'มีบัญชี' : 'ยังไม่มีบัญชี'}</span>
            ${s.guardians ? `<span class="pill good">ผู้ปกครอง ${s.guardians}</span>` : ''}
            <button class="soft noprint" style="min-height:34px;padding:4px 12px;font-size:13px" data-inv="${s.id}">เชิญผู้ปกครอง</button>
          </span></li>`).join('')}</ul></div>
      <div class="card noprint"><h3>บัญชีนักเรียน</h3>
        <p class="small muted">นักเรียนเข้าระบบด้วยเลขประจำตัว + รหัสผ่านเริ่มต้น (ระบบสุ่มให้ แสดงครั้งเดียว พิมพ์แจกได้) แล้วเปลี่ยนรหัสเองได้ที่ "บัญชีของฉัน"</p>
        <div class="actions"><button id="mk">สร้างบัญชีให้คนที่ยังไม่มี</button><button class="ghost" id="reset">ตั้งรหัสใหม่ทั้งห้อง</button></div><div id="pw"></div></div>`;
    const mk = (reset) => async () => {
      if (reset && !(await askBox('ตั้งรหัสผ่านใหม่ให้ทุกคนในห้อง รหัสเดิมจะใช้ไม่ได้ ดำเนินการต่อ?'))) return;
      const res = await api('POST', '/api/student-logins', { classroom_id: c, reset });
      if (!res.created.length) return toast('ทุกคนมีบัญชีแล้ว');
      $('#pw').innerHTML = `<p class="ok">สร้างแล้ว ${res.created.length} คน (จดหรือพิมพ์ไว้ ปิดหน้านี้แล้วจะไม่แสดงอีก)</p>
        <div class="scroll"><table><thead><tr><th>เลขที่</th><th>ชื่อ</th><th>เข้าระบบด้วย</th><th>รหัสผ่านเริ่มต้น</th></tr></thead><tbody>
        ${res.created.map((x) => `<tr><td>${esc(x.number ?? '')}</td><td>${esc(x.name)}</td><td><b>${esc(x.student_code)}</b></td><td><code style="font-size:16px">${esc(x.password)}</code></td></tr>`).join('')}</tbody></table></div>
        ${xbar('#pw', 'บัญชีนักเรียน')}`;
    };
    $('#mk').onclick = mk(false);
    $('#reset').onclick = mk(true);
    $('#roster').onclick = async (e) => {
      const b = e.target.closest('button[data-inv]');
      if (!b) return;
      const res = await api('POST', `/api/students/${b.dataset.inv}/guardian-invite`);
      const text = `ลิงก์สำหรับผู้ปกครองของ ${res.student} (ใช้ได้ 14 วัน): ${res.invite_url}`;
      const bg = sheet(`<h2 style="margin-top:0">ลิงก์เชิญผู้ปกครอง</h2><p class="small">${esc(res.student)}</p><pre class="box">${esc(res.invite_url)}</pre>
        <p class="tiny muted">ผู้ปกครองเปิดลิงก์ แล้วตั้งเบอร์มือถือ + รหัสผ่าน ใช้ได้ครั้งเดียว ถ้ามีบุตรหลานหลายคน ใช้เบอร์เดิมได้</p>
        <div class="actions"><button id="cp">คัดลอกข้อความ</button>${navigator.share ? '<button class="ghost" id="sh">ส่งต่อ (LINE ฯลฯ)</button>' : ''}<button class="ghost" id="close">ปิด</button></div>`);
      $('#cp').onclick = async () => { try { await navigator.clipboard.writeText(text); toast('คัดลอกแล้ว'); } catch { toast('คัดลอกไม่ได้ ให้กดค้างที่ลิงก์'); } };
      $('#sh') && ($('#sh').onclick = () => navigator.share({ text }).catch(() => {}));
      $('#close').onclick = () => bg.remove();
    };
  };

  // ---------- ภาพรวมโรงเรียน (ผู้บริหาร) ----------
  pages.dashboard = async (params) => {
    const date = params.get('d') || todayTH();
    const d = await GET(`/api/dashboard?date=${date}`);
    const tot = d.by_grade.reduce((a, g) => ({ students: a.students + g.students, rooms: a.rooms + g.rooms, done: a.done + g.rooms_done, present: a.present + (g.present || 0), late: a.late + (g.late || 0), absent: a.absent + (g.absent || 0), leave: a.leave + (g.leave || 0) }), { students: 0, rooms: 0, done: 0, present: 0, late: 0, absent: 0, leave: 0 });
    const marked = tot.present + tot.late + tot.absent + tot.leave;
    const maxW = Math.max(1, ...d.week.map((w) => w.total));
    const spark = d.week.length ? `<svg viewBox="0 0 ${d.week.length * 22} 80" style="width:100%;height:90px" role="img" aria-label="อัตรามาเข้าแถว 14 วัน">${d.week.map((w, i) => { const p = w.total ? w.came / w.total : 0; const hgt = Math.max(2, p * 64); return `<rect x="${i * 22 + 4}" y="${70 - hgt}" width="14" height="${hgt}" rx="3" fill="${p >= 0.9 ? '#059669' : p >= 0.8 ? '#d97706' : '#dc2626'}"><title>${w.on_date}: ${Math.round(p * 100)}% (${w.came}/${w.total})</title></rect>`; }).join('')}</svg>` : '<p class="muted small">ยังไม่มีข้อมูล</p>';
    app.innerHTML = `<h1>ภาพรวมโรงเรียน</h1>
      <div class="card row noprint"><div><label>วันที่</label><input type="date" id="d" value="${esc(date)}"></div></div>
      <div class="stats">
        <div class="stat ${pct(tot.present + tot.late, marked) >= 90 ? 'good' : 'warn'}"><div class="v">${marked ? pct(tot.present + tot.late, marked) + '%' : '-'}</div><div class="k">มาเข้าแถว (จากที่เช็คแล้ว)</div></div>
        <div class="stat indigo"><div class="v">${tot.done}/${tot.rooms}</div><div class="k">ห้องที่เช็คเข้าแถวแล้ว</div></div>
        <div class="stat bad"><div class="v">${tot.absent}</div><div class="k">ขาดวันนี้</div></div>
        <div class="stat warn"><div class="v">${d.gate.late} / ${d.gate.detention}</div><div class="k">มาสาย / กักแถว</div></div>
        <div class="stat good"><div class="v">+${d.good.plus}</div><div class="k">ความดีวันนี้ (${d.good.n} รายการ)</div></div>
        <div class="stat"><div class="v">${tot.students}</div><div class="k">นักเรียนทั้งหมด</div></div>
      </div>
      ${d.pending_goodness ? `<p><a class="btn soft" href="#/good?t=pending">มีคะแนนรออนุมัติ ${d.pending_goodness} รายการ</a></p>` : ''}
      <div class="card" style="margin-top:14px"><h3>เข้าแถวรายระดับชั้น</h3><div class="scroll"><table><thead><tr><th>ชั้น</th><th class="num">ห้องเช็คแล้ว</th><th class="num">มา</th><th class="num">สาย</th><th class="num">ลา</th><th class="num">ขาด</th><th style="width:30%"></th></tr></thead>
        <tbody>${d.by_grade.map((g) => { const t = (g.present || 0) + (g.late || 0) + (g.leave || 0) + (g.absent || 0) || 1; return `<tr><td><b>${esc(g.label)}</b></td><td class="num">${g.rooms_done}/${g.rooms}</td><td class="num">${g.present || 0}</td><td class="num">${g.late || 0}</td><td class="num">${g.leave || 0}</td><td class="num ${g.absent ? 'err' : ''}">${g.absent || 0}</td><td><div class="bar"><i class="p" style="width:${((g.present || 0) / t) * 100}%"></i><i class="l" style="width:${((g.late || 0) / t) * 100}%"></i><i class="v" style="width:${((g.leave || 0) / t) * 100}%"></i><i class="a" style="width:${((g.absent || 0) / t) * 100}%"></i></div></td></tr>`; }).join('')}</tbody></table></div>
        <p class="small"><a href="#/report?d=${esc(date)}">ดูรายห้อง →</a></p></div>
      <div class="row">
        <div class="card"><h3>มาเข้าแถว 14 วันล่าสุด</h3>${spark}<p class="tiny muted">เขียว ≥ 90% · เหลือง ≥ 80% · แดง &lt; 80%</p></div>
        <div class="card"><h3>ห้องความดีสูงสุด (ภาคเรียนนี้)</h3>${d.top_rooms.length ? `<ul class="list">${d.top_rooms.map((t, i) => `<li><span class="grow">${i + 1}. ${esc(t.label)}</span>${pts(t.net)}</li>`).join('')}</ul>` : '<p class="muted small">ยังไม่มีข้อมูล</p>'}</div>
      </div>
      <div class="card"><h3>นักเรียนที่ควรติดตาม (ขาดเข้าแถว 3 ครั้งขึ้นไปใน 30 วัน)</h3>${d.watch.length ? `<ul class="list">${d.watch.map((w) => `<li><span class="grow"><a href="#/student/${w.id}">${esc(w.name)}</a> <span class="muted small">${esc(w.classroom || '')}</span></span><span class="pill bad">ขาด ${w.absent}</span></li>`).join('')}</ul>` : '<p class="ok small">ไม่มี</p>'}</div>
      ${xbar('#app', 'ภาพรวมโรงเรียน ' + date)}`;
    $('#d').onchange = () => (location.hash = `#/dashboard?d=${$('#d').value}`);
    void maxW;
  };

  // ---------- บัญชีของฉัน ----------
  pages.account = async () => {
    const u = state.me.user;
    const label = { staff: 'ครู/บุคลากร', student: 'นักเรียน', guardian: 'ผู้ปกครอง' }[u.kind];
    app.innerHTML = `<h1>บัญชีของฉัน</h1>
      <div class="card hello">${avatar(u.display_name)}<div class="who"><b>${esc(u.display_name)}</b><span class="muted small">${esc(label)}${u.email ? ' · ' + esc(u.email) : ''}${u.roles.length ? ' · ' + esc(u.roles.join(', ')) : ''}</span></div></div>
      ${u.must_change ? '<div class="card"><p class="err"><b>ตั้งรหัสผ่านใหม่ก่อนใช้งาน</b> รหัสที่ครูแจกเป็นรหัสเริ่มต้น เปลี่ยนเป็นรหัสที่จำได้เองแล้วจึงใช้งานส่วนอื่นได้</p></div>' : ''}
      <div class="card"><h3>เปลี่ยนรหัสผ่าน</h3><form id="f">
        <label>รหัสผ่านเดิม</label><input name="current" type="password" required autocomplete="current-password">
        <label>รหัสผ่านใหม่ (${u.kind === 'student' ? 'อย่างน้อย 8 ตัว' : 'อย่างน้อย 10 ตัว'})</label><input name="password" type="password" minlength="${u.kind === 'student' ? 8 : 10}" required autocomplete="new-password">
        <div class="actions"><button type="submit">บันทึก</button></div></form></div>
      ${isStaff() ? '<div class="card"><label style="font-weight:400"><input type="checkbox" id="catOn" style="width:auto"> แสดงน้องส้ม (แมวส้มชวนชมนักเรียน) ที่หน้าแรก</label></div>' : ''}
      <div class="actions"><button class="danger" id="out">${icon('logout').replace('<svg', '<svg width="18" height="18"')} ออกจากระบบ</button></div>`;
    const co = document.getElementById('catOn');
    if (co) { try { co.checked = localStorage.getItem('cat_off') !== '1'; } catch {} co.onchange = () => (co.checked ? window.nongsom?.show() : window.nongsom?.hide()); }
    onSubmit($('#f'), async (d, out) => {
      await api('POST', '/api/auth/password', d);
      out.className = 'out ok';
      out.textContent = 'เปลี่ยนรหัสผ่านแล้ว';
      $('#f').reset();
      if (u.must_change) { u.must_change = false; setTimeout(() => (location.hash = '#/home'), 800); }
    });
    $('#out').onclick = () => x.logout();
  };

  // ---------- ผู้ดูแล: ตารางสอน + รายการความดี ----------
  x.adminTabs.push(['timetable', 'ตารางสอน', adminTimetable], ['good', 'รายการความดี', adminGood]);

  async function adminTimetable(el) {
    el.innerHTML = `<div class="card"><h2 style="margin-top:0">นำเข้าตารางสอน</h2>
      <p class="muted small">ไฟล์ CSV หัวตาราง: <b>ภาคเรียน, วัน, คาบ, รหัสครู, ชื่อครู, รหัสวิชา, ชื่อวิชา, กลุ่มสาระ, ชั้นเรียน, ห้องเรียน/สถานที่, ประเภทคาบ, หมายเหตุ</b> (ไฟล์แบบเดิม 7 ช่องก็ใช้ได้)<br>
      ครู = รหัสครู (เช่น T001) หรืออีเมล หรือชื่อ-สกุล · วัน = จันทร์–ศุกร์ หรือ 1–5 · ห้อง = ม.4/2 · สถานที่เว้นว่างได้</p>
      <p><a class="btn ghost" href="#/ttedit">แก้ทีละคาบ / ดูตารางชน / คัดลอกจากภาคก่อน</a></p>
      ${x.templateBox('timetable')}
      <label><input type="checkbox" id="rep" checked> แทนที่ตารางเดิมของภาคเรียนนี้ทั้งหมด</label>
      <input type="file" id="f" accept=".csv,text/csv"><div id="o"></div></div>`;
    $('#f').onchange = async (ev) => {
      const file = ev.target.files[0];
      if (!file) return;
      // รับได้ทั้งแม่แบบ 7 ช่องในแอป และแม่แบบ 12 ช่องใน Google Sheets (ภาคเรียน วัน คาบ รหัสครู ชื่อครู รหัสวิชา ชื่อวิชา กลุ่มสาระ ชั้นเรียน ห้องเรียน/สถานที่ ประเภทคาบ หมายเหตุ)
      const rows = x.mapRows(x.parseCSV(await file.text()), { teacher: ['ครู', 'รหัสครู', 'teacher'], teacher_name: ['ชื่อครู'], day: ['วัน', 'day'], slot: ['คาบ', 'slot', 'period'], classroom: ['ห้อง', 'ชั้น/ห้อง', 'ชั้นเรียน', 'classroom'], code: ['รหัสวิชา', 'code'], name: ['ชื่อวิชา', 'วิชา', 'name'], place: ['สถานที่', 'ห้องเรียน/สถานที่', 'place'], term: ['ภาคเรียน', 'term'] })
        .filter((r) => Object.values(r).some((v) => v))
        .map(({ teacher_name, ...r }) => ({ ...r, teacher: r.teacher || teacher_name || '', classroom: r.classroom ? x.normGrade(r.classroom.split('/')[0]) + '/' + (r.classroom.split('/')[1] || '').trim() : '' }));
      const o = $('#o');
      try {
        const chk = await api('POST', '/api/admin/import/timetable', { rows, dry_run: true });
        if (!chk.ok) return (o.innerHTML = `<p class="err">พบปัญหา ${chk.errors.length} แถว</p><pre class="box">${chk.errors.map((e) => `แถว ${e.line}: ${esc(e.error)}`).join('\n')}</pre>`);
        o.innerHTML = `<p>ถูกต้อง ${chk.valid} คาบ</p><button id="go">นำเข้า</button>`;
        $('#go').onclick = async () => { const r = await api('POST', '/api/admin/import/timetable', { rows, replace: $('#rep').checked }); o.innerHTML = `<p class="ok">นำเข้าแล้ว ${r.imported} คาบ ${r.subjects} วิชา</p><a class="btn ghost" href="#/timetable">ดูตาราง</a>`; };
      } catch (e) { o.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
    };
  }

  async function adminGood(el) {
    const { items } = await GET('/api/good/items');
    const row = (i) => `<tr><td><select data-f="kind"><option value="P" ${i.kind === 'P' ? 'selected' : ''}>ความดี</option><option value="N" ${i.kind === 'N' ? 'selected' : ''}>หัก</option></select></td>
      <td><input data-f="label" value="${esc(i.label)}"></td><td style="width:90px"><input data-f="points" type="number" value="${esc(i.points)}"></td>
      <td><select data-f="icon">${Object.keys(ITEM_EMOJI).map((k) => `<option value="${k}" ${k === i.icon ? 'selected' : ''}>${ITEM_EMOJI[k]}</option>`).join('')}</select></td>
      <td><input type="checkbox" data-f="needs_approval" ${i.needs_approval ? 'checked' : ''}></td><td><input type="checkbox" data-f="enabled" ${i.enabled !== 0 ? 'checked' : ''}></td><input type="hidden" data-f="id" value="${i.id || ''}"></tr>`;
    el.innerHTML = `<div class="card"><h2 style="margin-top:0">รายการคะแนนความดี</h2><p class="muted small">ความดีเป็นคะแนนบวก หักคะแนนเป็นลบ · ติ๊ก "อนุมัติ" = ครูให้แล้วต้องรอผู้บริหารอนุมัติ · ปิดรายการที่ไม่ใช้แทนการลบ</p>
      <div class="scroll"><table id="t"><thead><tr><th>ประเภท</th><th>รายการ</th><th>คะแนน</th><th>ไอคอน</th><th>อนุมัติ</th><th>ใช้</th></tr></thead><tbody>${items.map(row).join('')}</tbody></table></div>
      <div class="actions"><button class="ghost" id="add">+ เพิ่มรายการ</button><button id="save">บันทึก</button></div></div>`;
    $('#add').onclick = () => $('#t tbody').insertAdjacentHTML('beforeend', row({ kind: 'P', label: '', points: 5, icon: 'star', enabled: 1 }));
    $('#save').onclick = async () => {
      const list = [...$('#t tbody').rows].map((tr) => { const o = {}; tr.querySelectorAll('[data-f]').forEach((f) => (o[f.dataset.f] = f.type === 'checkbox' ? f.checked : f.value)); o.id = Number(o.id) || undefined; o.points = Number(o.points); return o; }).filter((o) => o.label.trim());
      try { await api('PUT', '/api/admin/good-items', { items: list }); toast('บันทึกแล้ว'); adminGood(el); } catch (e) { toast.err(e.message); }
    };
  }
}
