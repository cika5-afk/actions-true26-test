// รายงานของฉัน / ห้องประจำชั้น — ยึดหน้า "รายงานของฉัน" (dashProfile1) ของระบบเดิม Actions2026:
// แท็บ ภาพรวม · การสอนของฉัน · นักเรียนที่ปรึกษา · รายงาน / ผู้ปกครอง
// ส่วนที่ทำให้ดีขึ้น: คาบที่ยังไม่เช็คแตะแล้วไปเช็คได้ทันที · ข้อความถึงผู้ปกครองคัดลอกได้ทีละคน · บัญชีนักเรียน/เชิญผู้ปกครองอยู่ในแท็บเดียวกัน

const M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
const thDate = (d) => { const [y, m, dd] = d.split('-').map(Number); return `${dd} ${M[m - 1]} ${String((y + 543) % 100).padStart(2, '0')}`; };
const wdOf = (d) => { const x = new Date(d + 'T00:00:00Z').getUTCDay(); return x === 0 ? 7 : x; };
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const sum = (o, ks) => ks.reduce((a, k) => a + (o?.[k] || 0), 0);
const allOf = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
const pcls = (p) => (p == null ? 'mut' : p >= 95 ? 'g' : p >= 85 ? 'a' : 'r');
const PREFIX = /^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นางสาว|นาย|นาง)\s*/;
const LET = { 1: 'ม', 2: 'ข', 3: 'ส', 4: 'ล', 5: 'ป', 6: 'ย', 7: 'ก' };
const LBL = { 1: 'มา', 2: 'ขาด', 3: 'สาย', 4: 'ลากิจ', 5: 'ป่วย', 6: 'ยอดเยี่ยม', 7: 'กักแถว' };

export function install(x) {
  const { pages, GET, api, $, esc, toast, state, app, xbar, todayTH } = x;
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  const sheet = (html) => {
    const bg = document.createElement('div');
    bg.className = 'sheet-bg';
    bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
    bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
    document.body.appendChild(bg);
    return bg;
  };
  const copy = async (t) => { try { await navigator.clipboard.writeText(t); toast('คัดลอกแล้ว'); } catch { toast('คัดลอกไม่ได้ ให้กดค้างที่ข้อความ'); } };
  const thr = () => { try { const t = JSON.parse(store.get('st_thr') || 'null'); if (Array.isArray(t) && t.length === 3) return t; } catch {} return [3, 5, 10]; };
  const TIER = [['ปกติ', 'g'], ['เฝ้าระวัง', 'a'], ['ติดตาม', 'r'], ['เร่งช่วยเหลือ', 'rr']];
  const tierB = (t) => `<span class="st-pill ${TIER[t][1]}">${TIER[t][0]}</span>`;
  const av = (s, px = 44) => `<span class="st-av" style="width:${px}px;height:${px}px;font-size:${Math.round(px * 0.42)}px">${s.photo ? `<img src="${esc(s.photo)}" alt="" referrerpolicy="no-referrer">` : esc(String(s.name).replace(PREFIX, '').slice(0, 1))}</span>`;

  pages.myclass = async (params) => {
    const today = todayTH();
    let tab = params.get('t') || store.get('mc_tab') || 'ov';
    app.innerHTML = '<p class="muted">กำลังโหลดรายงาน…</p>';
    const [me, home] = await Promise.all([GET(`/api/stats/mine?to=${today}`), GET('/api/home')]);
    if (!me.term) { app.innerHTML = '<div class="card empty">ยังไม่มีภาคเรียนปัจจุบัน</div>'; return; }
    const u = state.me.user;
    const rooms = me.homerooms;
    let cid = Number(params.get('c')) || Number(store.get('mc_c')) || rooms[0]?.id;
    if (!rooms.some((r) => r.id === cid)) cid = rooms[0]?.id;
    const school = state.settings?.school?.name || '';
    const termTxt = `ภาคเรียนที่ ${me.term.term_no}/${me.term.year_be}`;
    const TABS = [['ov', '📊', 'ภาพรวม'], ['teach', '📚', 'การสอนของฉัน'], ['hr', '👨‍👩‍👧', 'นักเรียนที่ปรึกษา'], ['par', '💬', 'รายงาน / ผู้ปกครอง']];

    // ---------- คาบที่ต้องเช็ค (ตามตารางสอน × วันเรียนจริง) ----------
    const done = new Set(me.sessions.map((s) => `${s.cid}|${s.d}|${s.slot}`));
    const due = [];
    for (const d of me.days) for (const t of me.timetable) if (t.w === wdOf(d)) due.push({ ...t, d, ok: done.has(`${t.cid}|${d}|${t.slot}`) });
    // วันนี้ (อาจยังไม่มีการเช็คเข้าแถว จึงไม่อยู่ใน days)
    if (!me.days.includes(today)) for (const t of me.timetable) if (t.w === wdOf(today)) due.push({ ...t, d: today, ok: done.has(`${t.cid}|${today}|${t.slot}`), todayOnly: true });
    const past = due.filter((x) => !x.todayOnly);
    const okN = past.filter((x) => x.ok).length;
    const miss = due.filter((x) => !x.ok).sort((a, b) => (b.d + b.slot).localeCompare(a.d + a.slot));
    const hrDone = new Set(me.hrSessions.map((s) => `${s.cid}|${s.d}`));

    app.innerHTML = `<div class="st mc">
      <header class="st-hero">
        <div class="st-hl"><span class="st-logo">🧑‍🏫</span><div><small>MY REPORT</small><b>รายงานของฉัน <span>· ${esc(u.display_name)}</span></b><p>${esc(school)} · ${termTxt}</p></div></div>
        ${rooms.length ? `<div class="st-hr"><label class="st-date">🏫 <select id="mcRoom">${rooms.map((r) => `<option value="${r.id}" ${r.id === cid ? 'selected' : ''}>ที่ปรึกษา ${esc(r.label)}</option>`).join('')}</select></label></div>` : ''}
      </header>
      <nav class="st-tabs" id="mcTabs">${TABS.map(([k, i, t]) => `<button type="button" data-t="${k}" class="${k === tab ? 'on' : ''}"><span>${i}</span>${t}</button>`).join('')}</nav>
      <div id="mcBody"></div></div>`;
    $('#mcRoom') && ($('#mcRoom').onchange = (e) => { cid = Number(e.target.value); store.set('mc_c', cid); R = null; show(); });
    $('#mcTabs').onclick = (e) => {
      const b = e.target.closest('[data-t]');
      if (!b) return;
      tab = b.dataset.t; store.set('mc_tab', tab);
      $('#mcTabs').querySelectorAll('button').forEach((y) => y.classList.toggle('on', y === b));
      history.replaceState(null, '', `#/myclass?t=${tab}`);
      show();
    };
    const body = () => $('#mcBody');

    // ข้อมูลห้องที่ปรึกษา (โหลดเมื่อจำเป็น)
    let R = null;
    async function room() {
      if (R && R.cid === cid) return R;
      const [roster, rng, wk] = await Promise.all([
        GET(`/api/roster?classroom_id=${cid}`),
        GET(`/api/stats/range?from=${me.term.starts_on}&to=${today}`),
        GET(`/api/stats/week?classroom_id=${cid}&from=${today}&to=${today}`),
      ]);
      const T = thr();
      const st = new Map(rng.students.filter((s) => s.cid === cid).map((s) => [s.id, s]));
      const tod = new Map(wk.line.map((l) => [l.sid, l.code]));
      const list = roster.students.map((s) => {
        const a = st.get(s.id) || { c: {}, pa: 0, ad: [] };
        const absent = a.c[2] || 0, late = a.c[3] || 0, det = a.c[7] || 0, leave = (a.c[4] || 0) + (a.c[5] || 0);
        const n = allOf(a.c), p = pct(sum(a.c, [1, 6]) + leave, n);
        const k = Math.max(absent, late + det);
        return { ...s, name: s.name || `${s.prefix || ''}${s.first_name} ${s.last_name}`, photo: s.photo_url, c: a.c, absent, late, det, leave, pa: a.pa, ad: a.ad, p, tier: k >= T[2] ? 3 : k >= T[1] ? 2 : k >= T[0] ? 1 : 0, today: tod.get(s.id) || 0 };
      });
      R = { cid, label: roster.classroom.label, list, roster, days: rng.days };
      return R;
    }

    // ---------- ภาพรวม ----------
    function ov() {
      const hrNeed = rooms.length * me.days.length, hrOk = me.hrSessions.length;
      const short = [
        ['#/check', '✅', 'เช็คชื่อ', 'g-green'], ['#/timetable', '📅', 'ตารางสอน', 'g-blue'], ['#/good', '💗', 'ธนาคารความดี', 'g-pink'],
        ['#/report', '📊', 'สรุปเช็คชื่อ', 'g-indigo'], ...(rooms.length ? [[`#/check?c=${cid}&s=0`, '🚩', 'เช็คเข้าแถว', 'g-amber']] : []), ['#/account', '👤', 'บัญชีของฉัน', 'g-slate'],
      ];
      body().innerHTML = `<div id="stCap">
        <div class="st-g3w">
          <div class="st-card"><div class="st-ch">ข้อมูลของฉัน</div><div class="mc-me">${av({ name: u.display_name, photo: home.profile?.photo_url }, 64)}<div><b>${esc(u.display_name)}</b><small>${esc((home.profile?.position || '') || 'ครู / บุคลากร')}${home.profile?.subject_group ? ' · ' + esc(home.profile.subject_group) : ''}</small><small>${rooms.length ? 'ครูที่ปรึกษา ' + rooms.map((r) => esc(r.label)).join(', ') : 'ไม่ได้เป็นครูที่ปรึกษา'}</small></div></div>
            <div class="mc-short">${short.map(([h, i, l]) => `<a href="${h}"><span>${i}</span>${l}</a>`).join('')}</div></div>
          <div class="st-card span2"><div class="st-ch">สถิติการปฏิบัติงานของฉัน · ${thDate(me.term.starts_on)} – ${thDate(today)}</div>
            <div class="st-kpis" style="padding:12px;margin:0">
              <div class="st-kpi" style="border-left-color:#2563eb"><small>เช็คชื่อคาบสอน</small><b style="color:#2563eb">${pct(okN, past.length) ?? '-'}%</b><span>${okN}/${past.length} คาบตามตารางสอน</span></div>
              <div class="st-kpi" style="border-left-color:#e11d48"><small>คาบที่ยังไม่ได้เช็ค</small><b style="color:#e11d48">${miss.length}</b><span>รวมวันนี้</span></div>
              ${rooms.length ? `<div class="st-kpi" style="border-left-color:#0d9488"><small>เช็คเข้าแถวห้องที่ปรึกษา</small><b style="color:#0d9488">${pct(hrOk, hrNeed) ?? '-'}%</b><span>${hrOk}/${hrNeed} วัน</span></div>` : ''}
              <div class="st-kpi" style="border-left-color:#7c3aed"><small>คาบสอนต่อสัปดาห์</small><b style="color:#7c3aed">${me.timetable.length}</b><span>${new Set(me.timetable.map((t) => t.code + t.cid)).size} วิชา-ห้อง</span></div>
            </div></div>
        </div>
        <div class="st-card"><div class="st-ch rose">คาบที่ยังไม่ได้เช็ค (${miss.length})</div>
          ${miss.length ? `<div class="mc-miss">${miss.slice(0, 40).map((m) => `<a href="#/check?c=${m.cid}&s=${m.slot}&d=${m.d}" class="${m.d === today ? 'now' : ''}"><b>${m.d === today ? 'วันนี้' : thDate(m.d)} · คาบ ${m.slot}</b><span>${esc(m.code || '')} ${esc(m.room)}</span></a>`).join('')}</div>
            ${miss.length > 40 ? `<p class="st-note">แสดง 40 จาก ${miss.length} คาบ</p>` : ''}<p class="st-note">แตะเพื่อไปเช็คชื่อคาบนั้นได้ทันที</p>` : '<p class="ok" style="padding:14px;margin:0">✓ เช็คครบทุกคาบแล้ว</p>'}</div>
        ${rooms.length ? `<div class="st-card"><div class="st-ch">การเช็คเข้าแถวของครูที่ปรึกษา (10 วันเรียนล่าสุด)</div><div class="mc-hrd">${rooms.map((r) => `<div><b>${esc(r.label)}</b>${[...me.days.slice(-9), ...(me.days.includes(today) ? [] : [today])].slice(-10).map((d) => { const ok = hrDone.has(`${r.id}|${d}`); return `<span class="${ok ? 'ok' : d === today ? 'wait' : 'miss'}">${thDate(d).split(' ').slice(0, 2).join(' ')}<i>${ok ? 'เช็คแล้ว' : d === today ? 'รอเช็ค' : 'ลืมเช็ค'}</i></span>`; }).join('')}</div>`).join('')}</div></div>` : ''}
      </div>${xbar('#stCap', `รายงานของฉัน ${today}`)}`;
    }

    // ---------- การสอนของฉัน ----------
    async function teach() {
      body().innerHTML = '<p class="muted">กำลังโหลด…</p>';
      const m = await GET(`/api/stats/ms?teacher=me&from=${me.term.starts_on}&to=${today}`);
      const rows = m.groups.map((g) => {
        const ATT = [1, 6, 3, 4, 5];
        const tot = g.students.reduce((a, s) => ({ p: a.p + sum(s.c, ATT), n: a.n + allOf(s.c), ab: a.ab + (s.c[2] || 0) }), { p: 0, n: 0, ab: 0 });
        const need = due.filter((d) => d.cid === g.cid && (d.code || '') === (g.code || '') && !d.todayOnly).length;
        const msN = g.sessions ? g.students.filter((s) => pct(sum(s.c, ATT), g.sessions) < 80).length : 0;
        return { ...g, need, rate: pct(tot.p, tot.n), ab: tot.ab, msN };
      });
      const top = rows.filter((r) => r.ab).sort((a, b) => b.ab - a.ab).slice(0, 5);
      // แนวโน้มรายสัปดาห์: % คาบที่เช็คครบ
      const wk = {};
      for (const d of past) { const k = d.d.slice(0, 4) + '-' + Math.floor((Date.parse(d.d) / 864e5 + 3) / 7); (wk[k] ||= { d: d.d, n: 0, ok: 0 }); wk[k].n++; if (d.ok) wk[k].ok++; }
      const W = Object.values(wk).sort((a, b) => a.d.localeCompare(b.d)).slice(-12);
      const mx = 100;
      body().innerHTML = `<div id="stCap">
        <div class="st-card"><div class="st-ch">สถิติรายวิชา / ห้องที่ฉันสอน · ${thDate(me.term.starts_on)} – ${thDate(today)}</div><div class="st-scroll"><table class="st-tb">
          <thead><tr><th class="l">รายวิชา</th><th>ห้อง</th><th>คาบตามตาราง</th><th>เช็คแล้ว</th><th class="cx">% เช็ค</th><th class="c1">% มาเรียน</th><th class="c2">ขาด (คน-คาบ)</th><th class="c2">ต่ำกว่า 80%</th><th class="noexport"></th></tr></thead>
          <tbody>${rows.map((r) => { const cp = pct(Math.min(r.sessions, r.need), r.need); return `<tr><td class="l"><b>${esc(r.code || '')}</b> ${esc(r.name || '')}</td><td>${esc(r.room)}</td><td>${r.need}</td><td>${r.sessions}</td><td><b class="${pcls(cp)}">${cp ?? '-'}</b></td><td><b class="${pcls(r.rate)}">${r.rate ?? '-'}</b></td><td class="${r.ab ? 'r' : 'z'}">${r.ab}</td><td>${r.msN ? `<span class="st-pill rr">${r.msN} คน</span>` : '<span class="z">0</span>'}</td><td class="noexport"><a href="#/check?c=${r.cid}">เช็คชื่อ</a></td></tr>`; }).join('') || '<tr><td colspan="9" class="mut">ยังไม่มีรายวิชาในตารางสอน</td></tr>'}</tbody></table></div>
          <p class="st-note">ดูรายชื่อนักเรียนที่เวลาเรียนไม่ถึงเกณฑ์ได้ที่ <a href="#/report?t=ms">สรุปเช็คชื่อ → รายงาน มส.</a></p></div>
        <div class="st-g2">
          <div class="st-card"><div class="st-ch rose">ห้องที่ขาดเรียนสูงสุด</div><div class="st-bars">${top.map((r) => `<div class="st-bar"><span style="width:110px">${esc(r.room)} ${esc(r.code || '')}</span><span class="tr"><i style="width:${(r.ab / top[0].ab) * 100}%;background:#f43f5e"></i></span><b>${r.ab}</b></div>`).join('') || '<p class="st-note">ไม่มีการขาดเรียน 🎉</p>'}</div></div>
          <div class="st-card"><div class="st-ch">แนวโน้มรายสัปดาห์ (% คาบที่เช็คครบ)</div><div class="mc-cols">${W.map((w) => { const p = pct(w.ok, w.n) || 0; return `<div title="สัปดาห์ ${thDate(w.d)}: ${w.ok}/${w.n}"><b>${Math.round(p)}</b><span><i style="height:${(p / mx) * 100}%" class="${pcls(p)}"></i></span><small>${thDate(w.d).split(' ').slice(0, 2).join(' ')}</small></div>`; }).join('') || '<p class="st-note">ยังไม่มีข้อมูล</p>'}</div></div>
        </div></div>${xbar('#stCap', `การสอนของฉัน ${today}`)}`;
    }

    // ---------- นักเรียนที่ปรึกษา ----------
    async function hr() {
      if (!rooms.length) { body().innerHTML = '<div class="st-card"><p class="st-note" style="padding:16px">ท่านยังไม่ได้เป็นครูที่ปรึกษา (ผู้ดูแลระบบกำหนดได้ที่ ผู้ดูแล → ห้องเรียน)</p></div>'; return; }
      body().innerHTML = '<p class="muted">กำลังโหลดรายชื่อ…</p>';
      const D = await room();
      const so = store.get('mc_sort') || 'no';
      const T = thr();
      const cnt = [0, 0, 0, 0]; D.list.forEach((s) => cnt[s.tier]++);
      const tc = {}; D.list.forEach((s) => { tc[s.today] = (tc[s.today] || 0) + 1; });
      const avg = pct(D.list.reduce((a, s) => a + (s.p || 0), 0), D.list.filter((s) => s.p != null).length * 100);
      body().innerHTML = `<div class="st-card st-filter noexport"><b>👨‍👩‍👧 นักเรียนในที่ปรึกษา ${esc(D.label)} (${D.list.length} คน)</b>
          <select id="hrS"><option value="no">เรียงเลขที่</option><option value="tier">ระดับการดูแล</option><option value="ab">ขาดมากสุด</option><option value="p">% มาเรียนต่ำสุด</option></select>
          <span class="st-cnt">มาเข้าแถวเฉลี่ย ${avg ?? '-'}% · ควรดูแล ${cnt[1] + cnt[2] + cnt[3]} คน</span>
          <div class="mc-acts"><a class="btn" href="#/check?c=${cid}&s=0">🚩 เช็คเข้าแถว</a><a class="btn soft" href="#/good?c=${cid}">💗 ให้คะแนนความดี</a><a class="btn soft" href="#/timetable?c=${cid}">📅 ตารางเรียน</a></div>
          <p class="st-note" style="flex-basis:100%;padding:0">วันนี้: ${Object.keys(tc).filter((k) => k !== '0').map((k) => `${LBL[k]} ${tc[k]}`).join(' · ') || 'ยังไม่เช็คเข้าแถว'}${tc[0] && Object.keys(tc).length > 1 ? ` · ยังไม่เช็ค ${tc[0]}` : ''} · ระดับการดูแล: ขาด หรือ (สาย + กักแถว) ≥ ${T[0]} เฝ้าระวัง · ≥ ${T[1]} ติดตาม · ≥ ${T[2]} เร่งช่วยเหลือ · จุดมุมขวา = สถานะเข้าแถววันนี้</p>
        </div><div id="stCap"><div class="mc-cards" id="hrList"></div></div>${xbar('#stCap', `นักเรียนที่ปรึกษา ${D.label}`)}
        <div class="st-card noexport"><div class="st-ch">บัญชีนักเรียน</div><div style="padding:12px 14px">
          <p class="small muted" style="margin-top:0">นักเรียนเข้าระบบด้วยเลขประจำตัว + รหัสผ่านเริ่มต้น (ระบบสุ่มให้ แสดงครั้งเดียว พิมพ์แจกได้) แล้วเปลี่ยนรหัสเองได้ที่ "บัญชีของฉัน"</p>
          <div class="actions"><button id="mk">สร้างบัญชีให้คนที่ยังไม่มี</button><button class="ghost" id="reset">ตั้งรหัสใหม่ทั้งห้อง</button></div><div id="pw"></div></div></div>`;
      $('#hrS').value = so;
      const draw = () => {
        const s2 = $('#hrS').value; store.set('mc_sort', s2);
        const L = D.list.slice().sort((a, b) => (s2 === 'tier' ? b.tier - a.tier || b.absent - a.absent : s2 === 'ab' ? b.absent - a.absent : s2 === 'p' ? (a.p ?? 101) - (b.p ?? 101) : (a.number || 0) - (b.number || 0)));
        $('#hrList').innerHTML = L.map((s) => `<div class="mc-sc t${s.tier}">
          <i class="dot c${s.today}" title="วันนี้: ${s.today ? LBL[s.today] : 'ยังไม่เช็ค'}">${s.today ? LET[s.today] : ''}</i>
          <div class="top">${av(s)}<div class="t"><a href="#/student/${s.id}"><b>${esc(s.number ?? '')}. ${esc(s.name)}</b></a><small>${esc(s.student_code)}${s.nickname ? ' · ' + esc(s.nickname) : ''}</small></div><div class="p"><b class="${pcls(s.p)}">${s.p ?? '-'}%</b>${tierB(s.tier)}</div></div>
          <div class="chips"><i class="c2">ขาด ${s.absent}</i><i class="c3">สาย ${s.late}</i><i class="c7">กัก ${s.det}</i><i class="c4">ลา ${s.leave}</i><i class="c2">ขาดคาบ ${s.pa}</i><i class="${s.good_net >= 0 ? 'c1' : 'c2'}">ความดี ${s.good_net > 0 ? '+' : ''}${s.good_net}</i></div>
          <div class="foot noexport"><span class="pill ${s.has_login ? 'info' : ''}">${s.has_login ? 'มีบัญชี' : 'ยังไม่มีบัญชี'}</span>${s.guardians ? `<span class="pill good">ผู้ปกครอง ${s.guardians}</span>` : ''}<button class="soft" data-inv="${s.id}">เชิญผู้ปกครอง</button></div>
        </div>`).join('');
      };
      $('#hrS').onchange = draw;
      draw();
      const mk = (reset) => async () => {
        if (reset && !(await askBox('ตั้งรหัสผ่านใหม่ให้ทุกคนในห้อง รหัสเดิมจะใช้ไม่ได้ ดำเนินการต่อ?'))) return;
        const res = await api('POST', '/api/student-logins', { classroom_id: cid, reset });
        if (!res.created.length) return toast('ทุกคนมีบัญชีแล้ว');
        $('#pw').innerHTML = `<p class="ok">สร้างแล้ว ${res.created.length} คน (จดหรือพิมพ์ไว้ ปิดหน้านี้แล้วจะไม่แสดงอีก)</p>
          <div class="scroll"><table><thead><tr><th>เลขที่</th><th>ชื่อ</th><th>เข้าระบบด้วย</th><th>รหัสผ่านเริ่มต้น</th></tr></thead><tbody>
          ${res.created.map((y) => `<tr><td>${esc(y.number ?? '')}</td><td>${esc(y.name)}</td><td><b>${esc(y.student_code)}</b></td><td><code style="font-size:16px">${esc(y.password)}</code></td></tr>`).join('')}</tbody></table></div>
          ${xbar('#pw', 'บัญชีนักเรียน')}`;
        R = null;
      };
      $('#mk').onclick = mk(false);
      $('#reset').onclick = mk(true);
      $('#hrList').onclick = async (e) => {
        const b = e.target.closest('button[data-inv]');
        if (!b) return;
        const res = await api('POST', `/api/students/${b.dataset.inv}/guardian-invite`);
        const text = `ลิงก์สำหรับผู้ปกครองของ ${res.student} (ใช้ได้ 14 วัน): ${res.invite_url}`;
        const bg = sheet(`<h2 style="margin-top:0">ลิงก์เชิญผู้ปกครอง</h2><p class="small">${esc(res.student)}</p><pre class="box">${esc(res.invite_url)}</pre>
          <p class="tiny muted">ผู้ปกครองเปิดลิงก์ แล้วตั้งเบอร์มือถือ + รหัสผ่าน ใช้ได้ครั้งเดียว ถ้ามีบุตรหลานหลายคน ใช้เบอร์เดิมได้</p>
          <div class="actions"><button id="cp">คัดลอกข้อความ</button>${navigator.share ? '<button class="ghost" id="sh">ส่งต่อ (LINE ฯลฯ)</button>' : ''}<button class="ghost" id="close">ปิด</button></div>`);
        $('#cp').onclick = () => copy(text);
        $('#sh') && ($('#sh').onclick = () => navigator.share({ text }).catch(() => {}));
        $('#close').onclick = () => bg.remove();
      };
    }

    // ---------- รายงาน / ผู้ปกครอง ----------
    async function par() {
      if (!rooms.length) { body().innerHTML = '<div class="st-card"><p class="st-note" style="padding:16px">แท็บนี้สำหรับครูที่ปรึกษา</p></div>'; return; }
      body().innerHTML = '<p class="muted">กำลังโหลด…</p>';
      const D = await room();
      const only = store.get('mc_only') === '1';
      const tc = {}; D.list.forEach((s) => { tc[s.today] = (tc[s.today] || 0) + 1; });
      const n = D.list.length;
      const cnt = [0, 0, 0, 0]; D.list.forEach((s) => cnt[s.tier]++);
      const dayTxt = `สรุปการมาเข้าแถว ห้อง ${D.label} วัน${DAYS[new Date(today + 'T00:00:00Z').getUTCDay()]}ที่ ${thDate(today)}\n`
        + (tc[0] === n ? 'ยังไม่ได้เช็คเข้าแถววันนี้' : `นักเรียนทั้งหมด ${n} คน · มา ${(tc[1] || 0) + (tc[6] || 0)} · ขาด ${tc[2] || 0} · สาย ${tc[3] || 0} · กักแถว ${tc[7] || 0} · ลา/ป่วย ${(tc[4] || 0) + (tc[5] || 0)}`)
        + D.list.filter((s) => [2, 3, 7].includes(s.today)).map((s) => `\n- ${s.number}. ${String(s.name).replace(PREFIX, '')} (${LBL[s.today]})`).join('')
        + `\n— ${u.display_name} ครูที่ปรึกษา`;
      const exTxt = `รายงานห้องเรียน ${D.label} (${termTxt}) ถึงวันที่ ${thDate(today)}\nนักเรียน ${n} คน · เช็คเข้าแถว ${D.days.length} วัน · มาเข้าแถวเฉลี่ย ${pct(D.list.reduce((a, s) => a + (s.p || 0), 0), D.list.filter((s) => s.p != null).length * 100) ?? '-'}%\n`
        + `กลุ่มที่ต้องดูแล: เร่งช่วยเหลือ ${cnt[3]} · ติดตาม ${cnt[2]} · เฝ้าระวัง ${cnt[1]} คน`
        + D.list.filter((s) => s.tier >= 2).map((s) => `\n- ${s.number}. ${String(s.name).replace(PREFIX, '')} ขาด ${s.absent} สาย ${s.late} กัก ${s.det} (${TIER[s.tier][0]})`).join('');
      const msg = (s) => `เรียนผู้ปกครองของ ${String(s.name).replace(PREFIX, '')} (${D.label} เลขที่ ${s.number})\nตั้งแต่เปิดภาคเรียนถึง ${thDate(today)} มาเข้าแถว ${sum(s.c, [1, 6])} วัน ขาด ${s.absent} วัน สาย ${s.late} ครั้ง กักแถว ${s.det} ครั้ง ลา/ป่วย ${s.leave} วัน${s.pa ? ` ขาดคาบเรียน ${s.pa} คาบ` : ''}`
        + (s.ad.length ? `\nวันที่ขาด: ${s.ad.slice(-6).map(thDate).join(', ')}` : '')
        + (s.tier >= 2 ? '\nรบกวนผู้ปกครองช่วยติดตามและติดต่อครูที่ปรึกษาด้วยนะคะ/ครับ' : s.tier === 1 ? '\nขอความร่วมมือผู้ปกครองช่วยดูแลเรื่องการมาโรงเรียนให้ตรงเวลาค่ะ/ครับ' : '\nขอบคุณที่ช่วยดูแลค่ะ/ครับ 🙏') + `\n— ${u.display_name} ครูที่ปรึกษา`;
      const L = D.list.filter((s) => !only || s.tier > 0).sort((a, b) => b.tier - a.tier || b.absent - a.absent || (a.number || 0) - (b.number || 0));
      body().innerHTML = `<div class="st-g2">
          <div class="st-card"><div class="st-ch">สรุปวันนี้ (ส่งกลุ่มผู้ปกครอง)</div><div style="padding:12px 14px"><pre class="box mc-pre" id="t1">${esc(dayTxt)}</pre><div class="actions"><button id="c1">คัดลอกข้อความ</button><a class="btn ghost" href="#/check?c=${cid}&s=0">ไปเช็คเข้าแถว</a></div></div></div>
          <div class="st-card"><div class="st-ch">รายงานห้องเรียนสำหรับผู้บริหาร</div><div style="padding:12px 14px"><pre class="box mc-pre" id="t2">${esc(exTxt)}</pre><div class="actions"><button id="c2">คัดลอกข้อความ</button><button class="ghost" id="cards">พิมพ์การ์ดผู้ปกครองทั้งห้อง</button></div>
            <p class="st-note" style="padding:0">ใช้รายงานผู้บริหาร / ประชุมระดับ / งานระบบดูแลช่วยเหลือนักเรียน</p></div></div>
        </div>
        <div class="st-card"><div class="st-ch">ข้อความแจ้งผู้ปกครองรายคน — แตะ "คัดลอก" แล้ววางในไลน์ผู้ปกครองได้ทันที (เรียงจากนักเรียนที่ควรดูแลก่อน)</div>
          <div class="st-filter noexport" style="padding:8px 14px 0"><label class="st-risk"><input type="checkbox" id="only" ${only ? 'checked' : ''}> เฉพาะที่ต้องดูแล</label><span class="st-cnt">${L.length} คน</span></div>
          <div class="mc-msgs">${L.map((s, i) => `<div class="mc-msg">${av(s, 36)}<div class="t"><b>${esc(s.number ?? '')}. ${esc(s.name)}</b> ${tierB(s.tier)}<pre>${esc(msg(s))}</pre></div><button class="soft" data-cp="${i}">คัดลอก</button></div>`).join('') || '<p class="st-note">ไม่มีนักเรียนที่ต้องดูแล 🎉</p>'}</div></div>`;
      $('#c1').onclick = () => copy(dayTxt);
      $('#c2').onclick = () => copy(exTxt);
      $('#only').onchange = (e) => { store.set('mc_only', e.target.checked ? '1' : '0'); par(); };
      $('#cards').onclick = () => { try { localStorage.setItem('st_par', JSON.stringify({ r: 'term', cid })); } catch {} location.hash = '#/report?t=par'; };
      body().querySelector('.mc-msgs').onclick = (e) => { const b = e.target.closest('[data-cp]'); if (b) copy(msg(L[Number(b.dataset.cp)])); };
    }

    function show() {
      const fn = { ov, teach, hr, par }[tab] || ov;
      const r = fn();
      if (r && r.catch) r.catch((e) => { const el = body(); if (!el) return; el.innerHTML = `<div class="st-card"><p class="err" style="padding:14px">${esc(e.message)}</p></div>`; });
    }
    show();
  };
}
