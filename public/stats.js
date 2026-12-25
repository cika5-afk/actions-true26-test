// สรุปเช็คชื่อ — ยึดหน้าตาแดชบอร์ดของระบบเดิม Actions2026 (Dashboard.html):
// แถบหัวสีกรมท่า + เลือกวันที่ · แท็บแบบเม็ดยา · ตารางชั้น × ห้อง (เสาธง) · สรุปขาดเข้าแถวสะสม · ตารางห้อง × คาบ (รายวิชา) · ค้นหารายบุคคล
// ส่วนที่ทำให้ดีขึ้น: โหลดครั้งเดียวแล้วสลับแท็บได้ทันที · บันทึกเป็นรูป/PDF/Excel (CSV) ได้ทุกแท็บ

const PRESENT = [1, 6];
const sum = (o, codes) => codes.reduce((a, k) => a + (o?.[k] || 0), 0);
const allOf = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const DAY = ['', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์'];
const M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const thDate = (d) => { const [y, m, dd] = d.split('-').map(Number); return `${dd} ${M[m - 1]} ${String((y + 543) % 100).padStart(2, '0')}`; };

export function install(x) {
  const { pages, GET, $, esc, state, app, xbar, todayTH } = x;
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

  pages.report = async (params) => {
    const date = params.get('d') || todayTH();
    let tab = params.get('t') || store.get('st_tab') || 'asm';
    app.innerHTML = '<p class="muted">กำลังประมวลผลข้อมูล…</p>';
    const D = await GET(`/api/stats/overview?date=${date}`);
    if (!D.term) { app.innerHTML = '<div class="card empty">ยังไม่มีภาคเรียนปัจจุบัน</div>'; return; }
    let S = null; // รายนักเรียน (โหลดเมื่อเปิดแท็บที่ต้องใช้)
    const school = state.settings?.school?.name || '';
    const termTxt = `ภาคเรียนที่ ${D.term.term_no}/${D.term.year_be}`;
    const roles = state.me?.user.roles || [];
    const isBoss = ['admin', 'director', 'registrar', 'discipline', 'timetable'].some((r) => roles.includes(r));
    const TABS = [['asm', '🚩', 'เสาธง'], ['abs', '🙅', 'ขาดเข้าแถว'], ['per', '📅', 'รายวิชา'], ['wk', '🗓️', 'รายสัปดาห์'], ['stu', '🔎', 'รายบุคคล'],
      ['exec', '📈', 'ผู้บริหาร'], ['care', '🤝', 'ต้องดูแล'], ['par', '🪪', 'การ์ดผู้ปกครอง'], ...(isBoss ? [['teach', '👩‍🏫', 'สถิติครู']] : []), ['ms', '📄', 'รายงาน มส.']];
    if (!TABS.some((t) => t[0] === tab)) tab = 'asm';
    app.innerHTML = `<div class="st">
      <header class="st-hero">
        <div class="st-hl"><span class="st-logo">📊</span><div><small>ATTENDANCE ANALYTICS</small><b>Actions<i>True26</i> <span>· แดชบอร์ดการมาเรียน</span></b><p>${esc(school)}</p></div></div>
        <div class="st-hr"><label class="st-date" title="วันที่ที่ใช้แสดงผล">📅 <input type="date" id="stD" value="${esc(date)}" max="${esc(todayTH())}"></label>
          <button type="button" class="st-hb" id="stCsv" title="ดาวน์โหลดตารางในแท็บนี้เป็นไฟล์ Excel (CSV)">📗 <span>Excel</span></button></div>
      </header>
      <nav class="st-tabs" id="stTabs">${TABS.map(([k, i, t]) => `<button type="button" data-t="${k}" class="${k === tab ? 'on' : ''}"><span>${i}</span>${t}</button>`).join('')}</nav>
      <div id="stBody"></div>
    </div>`;
    $('#stD').onchange = (e) => { location.hash = `#/report?d=${e.target.value || todayTH()}&t=${tab}`; };
    $('#stTabs').onclick = (e) => {
      const b = e.target.closest('[data-t]');
      if (!b) return;
      tab = b.dataset.t; store.set('st_tab', tab);
      $('#stTabs').querySelectorAll('button').forEach((y) => y.classList.toggle('on', y === b));
      history.replaceState(null, '', `#/report?d=${date}&t=${tab}`);
      show();
    };
    $('#stCsv').onclick = () => {
      const tables = [...document.querySelectorAll('#stBody table')];
      if (!tables.length) return;
      const rows = [];
      for (const t of tables) {
        const cap = t.closest('.st-card')?.querySelector('.st-ch')?.textContent.trim();
        if (cap) rows.push([cap]);
        for (const tr of t.rows) rows.push([...tr.cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim()));
        rows.push([]);
      }
      const csv = '\ufeff' + rows.map((r) => r.map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',')).join('\r\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      a.download = `สรุปเช็คชื่อ-${TABS.find((t) => t[0] === tab)[2]}-${date}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };

    // ---------- ตารางชั้น × ห้อง ----------
    const grades = D.grades.filter((g) => D.rooms.some((r) => r.grade === g.code));
    const maxRoom = Math.max(1, ...D.rooms.map((r) => r.room_no));
    const roomAt = new Map(D.rooms.map((r) => [r.grade + '|' + r.room_no, r]));
    const matrix = (title, cell, total, opt = {}) => `<div class="st-card"><div class="st-ch ${opt.hc || ''}">${esc(title)}</div><div class="st-scroll"><table class="st-mx">
      <thead><tr><th>ชั้น</th>${Array.from({ length: maxRoom }, (_, i) => `<th class="n">${i + 1}</th>`).join('')}<th>${esc(opt.totalLabel || 'รวม')}</th></tr></thead>
      <tbody>${grades.map((g) => { const rs = D.rooms.filter((r) => r.grade === g.code); return `<tr><th class="lv">${esc(g.label)}</th>${Array.from({ length: maxRoom }, (_, i) => { const r = roomAt.get(g.code + '|' + (i + 1)); return r ? `<td>${cell(r)}</td>` : '<td class="emp"></td>'; }).join('')}<td class="tot">${total(rs)}</td></tr>`; }).join('')}</tbody>
      ${opt.foot ? `<tfoot><tr><th>รวม</th><td colspan="${maxRoom}"></td><td class="tot">${opt.foot}</td></tr></tfoot>` : ''}</table></div>${opt.note ? `<p class="st-note">${opt.note}</p>` : ''}</div>`;

    const termPct = (r) => { const c = D.cum[r.id]?.c; return pct(sum(c, PRESENT), allOf(c)); };
    const pctCls = (p) => (p == null ? 'mut' : p >= 98 ? 'g' : p >= 90 ? 'a' : 'r');

    function asm() {
      const chk = D.rooms.filter((r) => D.day[r.id]).length;
      const tot = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
      for (const r of D.rooms) for (const k in tot) tot[k] += D.day[r.id]?.c[k] || 0;
      const students = D.rooms.reduce((a, r) => a + r.total, 0);
      const marked = allOf(tot);
      const seg = [['มา', sum(tot, PRESENT), '#10b981'], ['ขาด', tot[2], '#ef4444'], ['สาย', tot[3], '#f59e0b'], ['กักแถว', tot[7], '#ea580c'], ['ลา/ป่วย', tot[4] + tot[5], '#8b5cf6'], ['ยังไม่เช็ค', Math.max(0, students - marked), '#cbd5e1']];
      let off = 0;
      const C = 2 * Math.PI * 54;
      const donut = `<svg viewBox="0 0 140 140" class="st-donut" role="img" aria-label="สัดส่วนการมาเข้าแถว">${seg.filter((s) => s[1]).map(([, v, col]) => { const len = (v / Math.max(1, students)) * C; const s = `<circle cx="70" cy="70" r="54" fill="none" stroke="${col}" stroke-width="22" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"/>`; off += len; return s; }).join('')}
        <text x="70" y="66" text-anchor="middle" font-size="22" font-weight="800" fill="#0f2447">${pct(sum(tot, PRESENT), students) ?? 0}%</text><text x="70" y="86" text-anchor="middle" font-size="11" fill="#64748b">มาเข้าแถว</text></svg>`;
      const gAvg = grades.map((g) => { const rs = D.rooms.filter((r) => r.grade === g.code); const a = rs.reduce((t, r) => t + sum(D.cum[r.id]?.c, PRESENT), 0); const b = rs.reduce((t, r) => t + allOf(D.cum[r.id]?.c), 0); return [g.label, pct(a, b)]; });
      const rank = D.rooms.map((r) => [r, termPct(r)]).filter((x) => x[1] != null).sort((a, b) => b[1] - a[1]);
      const top = rank.filter((x) => x[1] > 98);
      const shown = top.length ? top : rank.slice(0, 10);
      return `<div id="stCap">
        <div class="st-banner"><b>ระบบเช็คการมาเข้าร่วมกิจกรรมหน้าเสาธง</b><span>${esc(school)} · ${termTxt} · วัน${DAY[D.weekday]}ที่ ${thDate(date)}${D.holiday ? ` · <em>วันหยุด: ${esc(D.holiday)}</em>` : ''} · เช็คมาแล้ว ${D.days} วัน</span></div>
        <div class="st-g2">
          ${matrix(`ตารางครูเช็คกิจกรรมหน้าเสาธง วันที่ ${thDate(date)} (เช็คแล้ว ${chk}/${D.rooms.length} ห้อง)`,
            (r) => (D.day[r.id] ? `<span class="ok" title="${esc(D.day[r.id].by || '')}">✓</span>` : '<span class="no">✗</span>'),
            (rs) => `${rs.filter((r) => D.day[r.id]).length}/${rs.length}`, { totalLabel: 'เช็คแล้ว', note: '✓ = เช็คแล้ว (ชี้ที่ ✓ เพื่อดูชื่อครูที่เช็ค) · ✗ = ยังไม่เช็ค · ช่องเทา = ไม่มีห้องนี้' })}
          ${matrix(`สรุปนักเรียนไม่เข้าร่วมกิจกรรม วันที่ ${thDate(date)} (ขาด)`,
            (r) => { const n = D.day[r.id]?.c[2] || 0; return D.day[r.id] ? (n ? `<b class="r">${n}</b>` : '<span class="z">0</span>') : '<span class="mut">-</span>'; },
            (rs) => rs.reduce((a, r) => a + (D.day[r.id]?.c[2] || 0), 0), { foot: String(tot[2]), note: '- = ห้องที่ยังไม่เช็ค' })}
        </div>
        <div class="st-g2">
          ${matrix('สถิติร้อยละการเข้าร่วมกิจกรรมหน้าเสาธง สะสมทั้งภาคเรียน',
            (r) => { const p = termPct(r); return `<span class="${pctCls(p)}">${p == null ? '-' : p}</span>`; },
            (rs) => { const a = rs.reduce((t, r) => t + sum(D.cum[r.id]?.c, PRESENT), 0); const b = rs.reduce((t, r) => t + allOf(D.cum[r.id]?.c), 0); const p = pct(a, b); return `<span class="${pctCls(p)}">${p ?? '-'}</span>`; },
            { totalLabel: 'เฉลี่ย', note: 'ร้อยละ = มา + ยอดเยี่ยม ÷ จำนวนครั้งที่เช็คทั้งหมด · เขียว ≥ 98 · เหลือง ≥ 90 · แดง < 90' })}
          ${matrix('สรุปนักเรียนไม่เข้าร่วมกิจกรรมสะสม (ขาด, ครั้ง)',
            (r) => { const n = D.cum[r.id]?.c[2] || 0; return n ? `<b class="r">${n}</b>` : '<span class="z">0</span>'; },
            (rs) => rs.reduce((a, r) => a + (D.cum[r.id]?.c[2] || 0), 0))}
        </div>
        <div class="st-g3">
          <div class="st-card"><div class="st-ch rose">${top.length ? 'จัดเรียงลำดับห้องเรียนที่เข้าแถวมากกว่า 98%' : 'ห้องเรียนที่เข้าแถวสูงสุด 10 อันดับ'}</div><div class="st-scroll"><table class="st-lb"><thead><tr><th>ที่</th><th>ห้อง</th><th>ร้อยละ</th></tr></thead>
            <tbody>${shown.map(([r, p], i) => `<tr><td>${i + 1}</td><td>${esc(r.label)}</td><td><b>${p}</b></td></tr>`).join('') || '<tr><td colspan="3" class="mut">ยังไม่มีข้อมูล</td></tr>'}</tbody></table></div></div>
          <div class="st-card"><div class="st-ch">สัดส่วนการมาเข้าแถวภาพรวมโรงเรียน (วันนี้)</div><div class="st-pie">${donut}<ul>${seg.map(([l, v, col]) => `<li><i style="background:${col}"></i>${l}<b>${v}</b></li>`).join('')}</ul></div></div>
          <div class="st-card"><div class="st-ch">เปรียบเทียบค่าเฉลี่ยร้อยละรายระดับชั้น (สะสม)</div><div class="st-bars">${gAvg.map(([l, p]) => `<div class="st-bar"><span>${esc(l)}</span><span class="tr"><i class="${pctCls(p)}" style="width:${p || 0}%"></i></span><b>${p ?? '-'}</b></div>`).join('')}</div></div>
        </div></div>${xbar('#stCap', `สรุปเสาธง ${date}`)}`;
    }

    async function loadS() { if (!S) S = await GET(`/api/stats/students?to=${date}`); return S; }
    function risk(n) { return n >= 10 ? ['สูงมาก', 'rr'] : n >= 5 ? ['สูง', 'r'] : n >= 3 ? ['เฝ้าระวัง', 'a'] : ['ปกติ', 'g']; }
    async function abs() {
      const box = $('#stBody');
      box.innerHTML = '<p class="muted">กำลังโหลดรายชื่อ…</p>';
      await loadS();
      const F = JSON.parse(store.get('st_absF') || '{}');
      const f = { room: F.room || 'ALL', a: F.a ?? '0', k: F.k ?? '0', risk: !!F.risk };
      box.innerHTML = `<div class="st-card st-filter noexport">
          <b>🚩 สรุปการขาดเข้าแถวสะสมทุกห้องเรียน</b>
          <select id="fR"><option value="ALL">ทุกห้องเรียน</option>${D.rooms.map((r) => `<option value="${r.id}">${esc(r.label)}</option>`).join('')}</select>
          <select id="fA">${[0, 1, 3, 5, 10].map((n) => `<option value="${n}">ขาดตั้งแต่ ${n} วันขึ้นไป</option>`).join('')}</select>
          <select id="fK" class="org"><option value="0">กักแถว: ทั้งหมด</option>${[1, 3, 5].map((n) => `<option value="${n}">กักแถวตั้งแต่ ${n} วันขึ้นไป</option>`).join('')}</select>
          <label class="st-risk"><input type="checkbox" id="fX"> ⚠️ เฉพาะกลุ่มเสี่ยงสูง (ขาด ≥ 5 วัน)</label>
          <span class="st-cnt" id="fN"></span>
        </div><div id="stCap"></div><div id="stX"></div>`;
      $('#fR').value = f.room; $('#fA').value = f.a; $('#fK').value = f.k; $('#fX').checked = f.risk;
      const draw = () => {
        f.room = $('#fR').value; f.a = $('#fA').value; f.k = $('#fK').value; f.risk = $('#fX').checked;
        store.set('st_absF', JSON.stringify(f));
        const minA = f.risk ? Math.max(5, Number(f.a)) : Number(f.a);
        const rows = S.rows.filter((s) => (f.room === 'ALL' || String(s.cid) === f.room) && (s.c[2] || 0) >= minA && (s.c[7] || 0) >= Number(f.k))
          .sort((a, b) => (f.room === 'ALL' && (Number(f.a) > 0 || f.risk) ? (b.c[2] || 0) - (a.c[2] || 0) : 0));
        $('#fN').textContent = `พบ ${rows.length} รายการ`;
        const roomLabel = f.room === 'ALL' ? 'ทุกห้องเรียน' : D.rooms.find((r) => String(r.id) === f.room)?.label;
        $('#stCap').innerHTML = `<div class="st-card"><div class="st-ch rose">สรุปการขาดเข้าแถวสะสม · ${esc(roomLabel)} · ถึงวันที่ ${thDate(date)} (เช็คแล้ว ${D.days} วัน)</div><div class="st-scroll"><table class="st-tb">
          <thead><tr><th>ห้อง</th><th>เลขที่</th><th>รหัส</th><th class="l">ชื่อ-นามสกุล</th><th class="c1">มาเข้าแถว</th><th class="c2">ขาด</th><th class="c3">สาย</th><th class="c7">กักแถว</th><th class="c4">ลา/ป่วย</th><th class="cx">% เข้าร่วม</th><th>ความเสี่ยง</th><th class="noexport">ประวัติ</th></tr></thead>
          <tbody>${rows.slice(0, 600).map((s) => { const all = allOf(s.c); const p = pct(sum(s.c, PRESENT), all); const [rt, rc] = risk(s.c[2] || 0); return `<tr>
            <td>${esc(s.room)}</td><td>${esc(s.no ?? '')}</td><td>${esc(s.code)}</td><td class="l">${esc(s.name)}</td>
            <td>${sum(s.c, PRESENT)}</td><td class="${s.c[2] ? 'r' : 'z'}">${s.c[2] || 0}</td><td>${s.c[3] || 0}</td><td>${s.c[7] || 0}</td><td>${(s.c[4] || 0) + (s.c[5] || 0)}</td>
            <td><b class="${pctCls(p)}">${p ?? '-'}</b></td><td><span class="st-pill ${rc}">${rt}</span></td><td class="noexport"><a href="#/student/${s.id}?t=att">ดู</a></td></tr>`; }).join('') || '<tr><td colspan="12" class="mut">ไม่พบนักเรียนตามเงื่อนไข</td></tr>'}</tbody></table></div>
          ${rows.length > 600 ? `<p class="st-note">แสดง 600 จาก ${rows.length} คน — เลือกห้องหรือเงื่อนไขเพื่อดูส่วนที่เหลือ</p>` : ''}</div>`;
        $('#stX').innerHTML = xbar('#stCap', `ขาดเข้าแถว ${roomLabel} ${date}`);
      };
      ['fR', 'fA', 'fK', 'fX'].forEach((id) => ($('#' + id).onchange = draw));
      draw();
    }

    function per() {
      const slots = D.slots.filter((s) => s.slot > 0);
      const sess = new Map(D.periods.map((p) => [p.cid + '|' + p.slot, p]));
      const tt = new Map(D.timetable.map((t) => [t.cid + '|' + t.slot, t]));
      let need = 0, done = 0;
      const rows = D.rooms.map((r) => `<tr><th class="lv">${esc(r.label)}</th>${slots.map((s) => {
        const p = sess.get(r.id + '|' + s.slot);
        const t = tt.get(r.id + '|' + s.slot);
        if (t) need++;
        if (p) { if (t) done++; return `<td class="${p.absent ? 'hasA' : 'okc'}" title="${esc((t ? (t.code || '') + ' ' + (t.teacher || '') + ' · ' : '') + 'เช็คโดย ' + (p.by || ''))}">✓${p.absent ? `<small>ข${p.absent}</small>` : ''}${p.late ? `<small class="a">ส${p.late}</small>` : ''}</td>`; }
        if (t) return `<td class="miss" title="${esc((t.code || '') + ' ' + (t.name || '') + ' · ' + (t.teacher || ''))}">✗<small>${esc(t.code || '')}</small></td>`;
        return '<td class="emp"></td>';
      }).join('')}</tr>`).join('');
      return `<div id="stCap"><div class="st-card st-cm">
        <div class="st-ch blue">ระบบเช็คการมาเข้าชั้นเรียน ${esc(school)} · ${termTxt}</div>
        <div class="st-ch blue sub">ตารางเช็คเข้าเรียน วัน${DAY[D.weekday]}ที่ ${thDate(date)} · เช็คแล้ว ${done}/${need} คาบตามตารางสอน (${need ? Math.round((done / need) * 100) : 0}%)</div>
        <div class="st-scroll"><table class="st-cmx"><thead><tr><th>ห้อง</th>${slots.map((s) => `<th>คาบ ${s.slot}<small>${esc(s.starts)}</small></th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
        <p class="st-note">✓ = เช็คแล้ว (ข = ขาด · ส = สาย/กัก) · ✗ = มีในตารางสอนแต่ยังไม่เช็ค (รหัสวิชา) · ช่องเทา = ไม่มีเรียน</p></div></div>${xbar('#stCap', `เช็คเข้าเรียน ${date}`)}`;
    }

    async function stu() {
      const box = $('#stBody');
      box.innerHTML = '<p class="muted">กำลังโหลดรายชื่อ…</p>';
      await loadS();
      box.innerHTML = `<div class="st-card st-filter"><b>🔎 ค้นหารายบุคคล</b><input id="sq" placeholder="ชื่อ / นามสกุล / รหัส / ห้อง (อย่างน้อย 2 ตัวอักษร)" autocomplete="off"></div><div id="sr"></div>`;
      const q = $('#sq');
      const draw = () => {
        const v = q.value.trim().toLowerCase();
        if (v.length < 2) { $('#sr').innerHTML = '<p class="st-note">พิมพ์ชื่อหรือรหัสนักเรียนเพื่อดูสรุปการมาเข้าแถวทั้งภาคเรียน แตะการ์ดเพื่อดูประวัติทั้งหมด</p>'; return; }
        const hit = S.rows.filter((s) => `${s.name} ${s.code} ${s.room}`.toLowerCase().includes(v)).slice(0, 30);
        $('#sr').innerHTML = hit.length ? `<div class="st-cards">${hit.map((s) => { const all = allOf(s.c); const p = pct(sum(s.c, PRESENT), all); const [rt, rc] = risk(s.c[2] || 0); return `<a class="st-sc" href="#/student/${s.id}?t=att">
          <span class="st-av">${s.photo ? `<img src="${esc(s.photo)}" alt="" referrerpolicy="no-referrer">` : esc(String(s.name).replace(/^(เด็กชาย|เด็กหญิง|นางสาว|นาย|นาง)/, '').slice(0, 1))}</span>
          <span class="t"><b>${esc(s.name)}</b><small>${esc(s.room)} · เลขที่ ${esc(s.no ?? '-')} · ${esc(s.code)}</small>
          <span class="chips"><i class="c1">มา ${sum(s.c, PRESENT)}</i><i class="c2">ขาด ${s.c[2] || 0}</i><i class="c3">สาย ${s.c[3] || 0}</i><i class="c7">กัก ${s.c[7] || 0}</i><i class="c4">ลา ${(s.c[4] || 0) + (s.c[5] || 0)}</i></span></span>
          <span class="p"><b class="${pctCls(p)}">${p ?? '-'}%</b><span class="st-pill ${rc}">${rt}</span></span></a>`; }).join('')}</div>` : '<p class="st-note">ไม่พบนักเรียน</p>';
      };
      q.oninput = draw;
      draw();
      q.focus();
    }

    // ---------- ช่วงวัน / ระดับการดูแล (ใช้ร่วมหลายแท็บ) ----------
    const addD = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
    const RANGES = [['term', 'ทั้งเทอม'], ['30', '30 วันล่าสุด'], ['14', '14 วันล่าสุด'], ['month', 'เดือนนี้']];
    const rngSel = (id, v) => `<select id="${id}">${RANGES.map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    const rng = (v) => [v === 'term' ? D.term.starts_on : v === 'month' ? date.slice(0, 8) + '01' : addD(date, -(Number(v) - 1)), date];
    const RC = {};
    async function loadR(v) { const [f, t] = rng(v); return (RC[v] ||= await GET(`/api/stats/range?from=${f}&to=${t}`)); }
    const thr = () => { try { const t = JSON.parse(store.get('st_thr') || 'null'); if (Array.isArray(t) && t.length === 3) return t; } catch {} return [3, 5, 10]; };
    const TIER = [['ปกติ', 'g'], ['เฝ้าระวัง', 'a'], ['ติดตาม', 'r'], ['เร่งช่วยเหลือ', 'rr']];
    const roomSel = (id, v, all = true) => `<select id="${id}">${all ? '<option value="ALL">ทุกห้อง</option>' : ''}${D.rooms.map((r) => `<option value="${r.id}" ${String(r.id) === String(v) ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select>`;
    function enrich(R) {
      const T = thr();
      const idx = new Map(R.days.map((d, i) => [d, i]));
      for (const s of R.students) {
        s.absent = s.c[2] || 0; s.late = s.c[3] || 0; s.det = s.c[7] || 0; s.leave = (s.c[4] || 0) + (s.c[5] || 0);
        s.pres = sum(s.c, PRESENT); s.n = allOf(s.c); s.pct = pct(s.pres + s.leave, s.n);
        let best = 0, run = 0, prev = -2;
        for (const d of s.ad) { const i = idx.get(d); if (i == null) continue; run = i === prev + 1 ? run + 1 : 1; prev = i; best = Math.max(best, run); }
        s.streak = best;
        const k = Math.max(s.absent, s.late + s.det);
        s.tier = k >= T[2] ? 3 : k >= T[1] ? 2 : k >= T[0] ? 1 : 0;
      }
      return R;
    }
    const tierB = (t) => `<span class="st-pill ${TIER[t][1]}">${TIER[t][0]}</span>`;
    const av = (s, px = 30) => `<span class="st-av" style="width:${px}px;height:${px}px;font-size:${Math.round(px * 0.42)}px">${s.photo ? `<img src="${esc(s.photo)}" alt="" referrerpolicy="no-referrer">` : esc(String(s.name).replace(/^(เด็กชาย|เด็กหญิง|นางสาว|นาย|นาง)/, '').slice(0, 1))}</span>`;
    const loading = (t = 'กำลังประมวลผล…') => { $('#stBody').innerHTML = `<p class="muted">${t}</p>`; };

    // ---------- รายสัปดาห์ ----------
    async function wk() {
      const mon = (d) => addD(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7));
      const F = JSON.parse(store.get('st_wk') || '{}');
      let cid = F.cid && D.rooms.some((r) => r.id === F.cid) ? F.cid : D.rooms[0]?.id;
      let w0 = mon(date);
      const weeks = []; for (let d = w0, i = 0; d >= mon(D.term.starts_on) && i < 30; d = addD(d, -7), i++) weeks.push(d);
      $('#stBody').innerHTML = `<div class="st-card st-filter noexport"><b>🗓️ ภาพรวมรายสัปดาห์</b>${roomSel('wR', cid, false)}
        <select id="wW">${weeks.map((d) => `<option value="${d}">สัปดาห์ ${thDate(d)} – ${thDate(addD(d, 4))}</option>`).join('')}</select></div><div id="stCap"></div><div id="stX"></div>`;
      const draw = async () => {
        cid = Number($('#wR').value); w0 = $('#wW').value;
        store.set('st_wk', JSON.stringify({ cid }));
        $('#stCap').innerHTML = '<p class="muted">กำลังโหลด…</p>';
        const W = await GET(`/api/stats/week?classroom_id=${cid}&from=${w0}&to=${addD(w0, 4)}`);
        const days = [0, 1, 2, 3, 4].map((i) => addD(w0, i));
        const L = new Map(W.line.map((r) => [r.sid + '|' + r.d, r.code])), P = new Map(W.per.map((r) => [r.sid + '|' + r.d, r]));
        const LET = { 1: 'ม', 2: 'ข', 3: 'ส', 4: 'ล', 5: 'ป', 6: 'ย', 7: 'ก' };
        const room = D.rooms.find((r) => r.id === cid);
        $('#stCap').innerHTML = `<div class="st-card"><div class="st-ch">ภาพรวมรายสัปดาห์ ห้อง ${esc(room?.label || '')} · ${thDate(days[0])} – ${thDate(days[4])}</div><div class="st-scroll"><table class="st-tb st-wk">
          <thead><tr><th>เลขที่</th><th>รหัส</th><th class="l">ชื่อ-นามสกุล</th>${days.map((d, i) => `<th>${['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.'][i]}<small>${thDate(d).split(' ').slice(0, 2).join(' ')}</small></th>`).join('')}<th class="c1">มา(ย+ม)</th><th class="c2">ขาด</th><th class="c4">ลา/ป่วย</th><th class="c3">สาย/กัก</th><th class="cx">%</th><th class="noexport">ประวัติ</th></tr></thead>
          <tbody>${W.students.map((s) => { const c = {}; let pa = 0; const cells = days.map((d) => { const k = L.get(s.id + '|' + d); if (k) c[k] = (c[k] || 0) + 1; const p = P.get(s.id + '|' + d); if (p) pa += p.ab; return `<td class="cd c${k || 0}">${k ? LET[k] : '·'}${p?.ab ? `<small>ขาด ${p.ab} คาบ</small>` : ''}</td>`; }).join('');
            const n = allOf(c); const p = pct(sum(c, PRESENT) + (c[4] || 0) + (c[5] || 0), n);
            return `<tr><td>${esc(s.no ?? '')}</td><td>${esc(s.code)}</td><td class="l">${esc(s.name)}</td>${cells}<td>${sum(c, PRESENT)}</td><td class="${c[2] ? 'r' : 'z'}">${c[2] || 0}</td><td>${(c[4] || 0) + (c[5] || 0)}</td><td>${(c[3] || 0) + (c[7] || 0)}</td><td><b class="${pctCls(p)}">${p ?? '-'}</b></td><td class="noexport"><a href="#/student/${s.id}?t=att">ดู</a></td></tr>`; }).join('')}</tbody></table></div>
          <p class="st-note">ม = มา · ย = ยอดเยี่ยม · ข = ขาด · ส = สาย · ก = กักแถว · ล = ลากิจ · ป = ป่วย · · = ยังไม่เช็ค · ตัวเล็กใต้ช่อง = ขาดคาบเรียนวันนั้น · % = (มา + ยอดเยี่ยม + ลา + ป่วย) ÷ วันที่เช็ค</p></div>`;
        $('#stX').innerHTML = xbar('#stCap', `รายสัปดาห์ ${room?.label || ''} ${w0}`);
      };
      $('#wR').onchange = $('#wW').onchange = draw;
      await draw();
    }

    // ---------- ผู้บริหาร ----------
    async function exec() {
      const v = store.get('st_exR') || 'term', L = store.get('st_exL') || '';
      loading();
      const R = enrich(await loadR(v));
      const gl = (g) => D.grades.find((x) => x.code === g)?.label || g;
      $('#stBody').innerHTML = `<div class="st-card st-filter noexport"><b>📈 ภาพรวมผู้บริหาร</b>${rngSel('eR', v)}
        <select id="eL"><option value="">ทุกระดับชั้น</option>${D.grades.filter((g) => D.rooms.some((r) => r.grade === g.code)).map((g) => `<option value="${g.code}" ${g.code === L ? 'selected' : ''}>${esc(g.label)}</option>`).join('')}</select></div><div id="stCap"></div><div id="stX"></div>`;
      $('#eR').onchange = (e) => { store.set('st_exR', e.target.value); exec(); };
      $('#eL').onchange = (e) => { store.set('st_exL', e.target.value); exec(); };
      const stu = R.students.filter((s) => !L || s.grade === L);
      const rooms = D.rooms.filter((r) => !L || r.grade === L);
      const N = stu.length, t = stu.reduce((a, s) => ({ d: a.d + s.n, p: a.p + s.pres + s.leave, a: a.a + s.absent, l: a.l + s.late, k: a.k + s.det }), { d: 0, p: 0, a: 0, l: 0, k: 0 });
      const tiers = [0, 0, 0, 0]; stu.forEach((s) => tiers[s.tier]++);
      const dayRooms = rooms.filter((r) => D.day[r.id]);
      const dayN = dayRooms.reduce((a, r) => a + allOf(D.day[r.id].c), 0), dayP = dayRooms.reduce((a, r) => a + sum(D.day[r.id].c, [1, 6, 4, 5]), 0);
      const unchecked = rooms.filter((r) => !D.day[r.id]);
      const byRoom = rooms.map((r) => { const ss = stu.filter((s) => s.cid === r.id); const n = ss.reduce((a, s) => a + s.n, 0); return { r, rate: pct(ss.reduce((a, s) => a + s.pres + s.leave, 0), n) }; }).filter((x) => x.rate != null).sort((a, b) => a.rate - b.rate).slice(0, 10);
      const wdN = [1, 2, 3, 4, 5].map((w) => R.wd.find((x) => x.w === w)?.n || 0);
      const daily = R.daily.filter((d) => R.days.includes(d.d)).slice(-60);
      const risk = stu.filter((s) => s.tier).sort((a, b) => b.tier - a.tier || Math.max(b.absent, b.late + b.det) - Math.max(a.absent, a.late + a.det)).slice(0, 10);
      const card = (title, val, sub, col) => `<div class="st-kpi" style="border-left-color:${col}"><small>${title}</small><b style="color:${col}">${val}</b><span>${sub}</span></div>`;
      // กราฟเส้นแนวโน้ม (SVG)
      const W = 640, H = 200, pad = 28;
      const vals = daily.map((d) => (d.n ? (d.p / d.n) * 100 : null));
      const lo = Math.max(0, Math.floor(Math.min(100, ...vals.filter((x) => x != null)) / 5) * 5 - 5);
      const X = (i) => pad + (i * (W - pad * 2)) / Math.max(1, daily.length - 1), Y = (v) => H - pad - ((v - lo) / (100 - lo || 1)) * (H - pad * 2);
      const pts = vals.map((v, i) => (v == null ? null : `${X(i).toFixed(1)},${Y(v).toFixed(1)}`)).filter(Boolean);
      const trend = daily.length ? `<svg viewBox="0 0 ${W} ${H}" class="st-line" role="img" aria-label="แนวโน้มอัตราเข้าเรียนรายวัน">
        ${[lo, (lo + 100) / 2, 100].map((g) => `<line x1="${pad}" x2="${W - pad}" y1="${Y(g)}" y2="${Y(g)}" stroke="#e2e8f0"/><text x="${pad - 4}" y="${Y(g) + 4}" text-anchor="end" font-size="10" fill="#94a3b8">${Math.round(g)}</text>`).join('')}
        <polyline points="${pts.join(' ')}" fill="none" stroke="#0d9488" stroke-width="2.5" stroke-linejoin="round"/>
        ${vals.map((v, i) => (v == null ? '' : `<circle cx="${X(i)}" cy="${Y(v)}" r="2.6" fill="#0d9488"><title>${thDate(daily[i].d)}: ${v.toFixed(1)}%</title></circle>`)).join('')}
        <text x="${pad}" y="${H - 6}" font-size="10" fill="#94a3b8">${thDate(daily[0].d)}</text><text x="${W - pad}" y="${H - 6}" text-anchor="end" font-size="10" fill="#94a3b8">${thDate(daily[daily.length - 1].d)}</text></svg>` : '<p class="st-note">ยังไม่มีข้อมูล</p>';
      const hbars = (rows, col, fmt) => { const mx = Math.max(1, ...rows.map((r) => r[1])); return `<div class="st-bars">${rows.map(([l, v]) => `<div class="st-bar"><span>${esc(l)}</span><span class="tr"><i style="width:${(v / mx) * 100}%;background:${col}"></i></span><b>${fmt(v)}</b></div>`).join('') || '<p class="st-note">ไม่มีข้อมูล</p>'}</div>`; };
      $('#stCap').innerHTML = `<div class="st-banner"><b>ภาพรวมผู้บริหาร${L ? ' · ' + esc(gl(L)) : ''}</b><span>${esc(school)} · ${thDate(R.from)} – ${thDate(R.to)} · ${R.days.length} วันเรียน · นักเรียน ${N} คน</span></div>
        <div class="st-kpis">
          ${card(`เข้าเรียนวันที่เลือก (${thDate(date)})`, dayN ? ((dayP / dayN) * 100).toFixed(1) + '%' : '-', dayN ? `เช็คแล้ว ${dayRooms.length}/${rooms.length} ห้อง · ${dayN} คน` : 'ยังไม่มีการเช็ค', '#0d9488')}
          ${card('อัตราเข้าเรียนในช่วง', t.d ? ((t.p / t.d) * 100).toFixed(1) + '%' : '-', `${R.days.length} วันเรียน`, '#2563eb')}
          ${card('ขาดเข้าแถวสะสม', t.a, `คน-วัน (เฉลี่ย ${N ? (t.a / N).toFixed(1) : 0} วัน/คน)`, '#e11d48')}
          ${card('มาสาย / กักแถว', `${t.l} / ${t.k}`, 'ครั้ง', '#d97706')}
          ${card('ข้อมูลประตูไม่ตรงกับครู', R.gateMis, 'ประตูบันทึก แต่ครูเช็คว่า “มา”', '#7c3aed')}
        </div>
        <div class="st-g3w">
          <div class="st-card span2"><div class="st-ch">แนวโน้มอัตราเข้าเรียนรายวัน (%)</div><div style="padding:10px">${trend}</div></div>
          <div class="st-card"><div class="st-ch">นักเรียนตามระดับการดูแล</div><div class="st-tiers">${[3, 2, 1, 0].map((k) => `<div>${tierB(k)}<b>${tiers[k]} <small>คน</small></b></div>`).join('')}
            <p class="st-note">เกณฑ์: ขาด หรือ สาย+กัก ≥ ${thr().join(' / ')} (ปรับได้ที่แท็บ “ต้องดูแล”)</p></div></div>
        </div>
        <div class="st-g2">
          <div class="st-card"><div class="st-ch rose">10 ห้องที่อัตราเข้าเรียนต่ำสุด (%)</div>${hbars(byRoom.map((x) => [x.r.label, x.rate]), '#f43f5e', (v) => v)}</div>
          <div class="st-card"><div class="st-ch">ขาดแยกตามวันในสัปดาห์ (คน-วัน)</div>${hbars(['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์'].map((l, i) => [l, wdN[i]]), '#6366f1', (v) => v)}</div>
        </div>
        <div class="st-g3w">
          <div class="st-card"><div class="st-ch">ห้องที่ยังไม่เช็คเข้าแถว (${thDate(date)})</div><div style="padding:12px">${unchecked.length ? unchecked.map((r) => `<span class="st-pill r" style="margin:2px">${esc(r.label)}</span>`).join('') : '<p class="ok" style="margin:0">✓ เช็คครบทุกห้อง</p>'}</div></div>
          <div class="st-card span2"><div class="st-ch">นักเรียนที่ควรดูแลก่อน (10 อันดับแรก)</div><div class="st-scroll"><table class="st-tb"><thead><tr><th>ห้อง/เลขที่</th><th class="l">ชื่อ</th><th class="c2">ขาด</th><th class="c3">สาย</th><th class="c7">กัก</th><th>ขาดติดกัน</th><th>ระดับ</th></tr></thead>
            <tbody>${risk.map((s) => `<tr><td>${esc(s.room)} / ${esc(s.no ?? '')}</td><td class="l"><a href="#/student/${s.id}?t=att">${esc(s.name)}</a></td><td>${s.absent}</td><td>${s.late}</td><td>${s.det}</td><td>${s.streak}</td><td>${tierB(s.tier)}</td></tr>`).join('') || '<tr><td colspan="7" class="ok">ไม่มีนักเรียนกลุ่มเสี่ยง</td></tr>'}</tbody></table></div></div>
        </div>`;
      $('#stX').innerHTML = xbar('#stCap', `ภาพรวมผู้บริหาร ${date}`);
    }

    // ---------- นักเรียนที่ต้องดูแล ----------
    async function care() {
      const F = JSON.parse(store.get('st_care') || '{}');
      const f = { r: F.r || 'term', room: F.room || 'ALL', t: F.t ?? '1', q: '' };
      loading();
      const R = enrich(await loadR(f.r));
      const T = thr();
      $('#stBody').innerHTML = `<div class="st-card st-filter noexport"><b>🤝 นักเรียนที่ต้องดูแล</b>${rngSel('cR', f.r)}${roomSel('cRoom', f.room)}
          <select id="cT"><option value="1">เฝ้าระวังขึ้นไป</option><option value="2">ติดตามขึ้นไป</option><option value="3">เร่งช่วยเหลือ</option><option value="0">ทุกคน</option></select>
          <input id="cQ" placeholder="ค้นชื่อ/รหัส" style="min-width:140px;flex:0 1 160px"><span class="st-cnt" id="cN"></span>
          <div class="st-thr"><b>เกณฑ์ระดับ (วัน/ครั้ง ของ ขาด หรือ สาย+กัก):</b>
            <label>เฝ้าระวัง ≥ <input type="number" min="1" id="t1" value="${T[0]}"></label><label>ติดตาม ≥ <input type="number" min="1" id="t2" value="${T[1]}"></label><label>เร่งช่วยเหลือ ≥ <input type="number" min="1" id="t3" value="${T[2]}"></label></div>
        </div><div id="stCap"></div><div id="stX"></div>`;
      $('#cT').value = f.t;
      const draw = () => {
        f.room = $('#cRoom').value; f.t = $('#cT').value; f.q = $('#cQ').value.trim().toLowerCase();
        store.set('st_care', JSON.stringify({ r: f.r, room: f.room, t: f.t }));
        const minT = Number(f.t);
        const rows = R.students.filter((s) => (f.room === 'ALL' || String(s.cid) === f.room) && s.tier >= minT && (!f.q || `${s.name} ${s.code}`.toLowerCase().includes(f.q)));
        const cnt = [0, 0, 0, 0]; rows.forEach((s) => cnt[s.tier]++);
        $('#cN').innerHTML = `พบ ${rows.length} คน · ${[3, 2, 1].map((k) => `${TIER[k][0]} ${cnt[k]}`).join(' · ')}`;
        $('#stCap').innerHTML = `<div class="st-card"><div class="st-ch">นักเรียนที่ต้องดูแล · ${f.room === 'ALL' ? 'ทุกห้อง' : esc(D.rooms.find((r) => String(r.id) === f.room)?.label || '')} · ${thDate(R.from)} – ${thDate(R.to)}</div><div class="st-scroll"><table class="st-tb">
          <thead><tr><th>ห้อง</th><th>เลขที่</th><th>รหัส</th><th class="l">ชื่อ-นามสกุล</th><th class="c2">ขาด (วัน)</th><th class="c3">สาย</th><th class="c7">กักแถว</th><th class="c2">ขาดคาบเรียน</th><th>ขาดติดกัน</th><th class="cx">% มาเรียน</th><th>ระดับ</th><th class="noexport">การ์ด</th></tr></thead>
          <tbody>${rows.slice(0, 500).map((s) => `<tr><td>${esc(s.room)}</td><td>${esc(s.no ?? '')}</td><td>${esc(s.code)}</td><td class="l">${esc(s.name)}</td><td class="${s.absent ? 'r' : 'z'}">${s.absent}</td><td>${s.late}</td><td>${s.det}</td><td>${s.pa}</td><td>${s.streak || 0}</td><td><b class="${pctCls(s.pct)}">${s.pct ?? '-'}</b></td><td>${tierB(s.tier)}</td><td class="noexport"><a href="#/student/${s.id}?t=att">ดู</a></td></tr>`).join('') || '<tr><td colspan="12" class="ok">ไม่มีนักเรียนตามเงื่อนไข</td></tr>'}</tbody></table></div>
          ${rows.length > 500 ? `<p class="st-note">แสดง 500 จาก ${rows.length} คน — กดปุ่ม Excel ด้านบนเพื่อดาวน์โหลดทั้งหมดที่แสดง หรือกรองตามห้อง</p>` : ''}</div>`;
        $('#stX').innerHTML = xbar('#stCap', `นักเรียนที่ต้องดูแล ${date}`);
      };
      $('#cR').onchange = (e) => { store.set('st_care', JSON.stringify({ ...f, r: e.target.value })); care(); };
      $('#cRoom').onchange = $('#cT').onchange = draw;
      $('#cQ').oninput = draw;
      ['t1', 't2', 't3'].forEach((id) => ($('#' + id).onchange = () => {
        const v = ['t1', 't2', 't3'].map((k) => Math.max(1, Number($('#' + k).value) || 1));
        store.set('st_thr', JSON.stringify(v)); enrich(R); draw();
      }));
      draw();
    }

    // ---------- การ์ดรายงานสำหรับผู้ปกครอง ----------
    async function par() {
      const F = JSON.parse(store.get('st_par') || '{}');
      const v = F.r || 'term';
      let cid = F.cid && D.rooms.some((r) => r.id === F.cid) ? F.cid : D.rooms[0]?.id;
      loading();
      const R = enrich(await loadR(v));
      $('#stBody').innerHTML = `<div class="st-card st-filter noexport"><b>🪪 การ์ดรายงานสำหรับผู้ปกครอง</b>${roomSel('pRoom', cid, false)}${rngSel('pR', v)}<span class="st-cnt">พิมพ์ได้ทั้งห้อง หรือบันทึกเป็นรูป/PDF</span></div><div id="stCap"></div><div id="stX"></div>`;
      const draw = () => {
        cid = Number($('#pRoom').value);
        store.set('st_par', JSON.stringify({ r: v, cid }));
        const room = D.rooms.find((r) => r.id === cid);
        const rows = R.students.filter((s) => s.cid === cid);
        $('#stCap').innerHTML = `<div class="st-pcards">${rows.map((s) => `<div class="st-pc">
          <div class="h"><b>รายงานการมาโรงเรียน</b><span>${esc(school)} · ${termTxt}</span></div>
          <div class="who">${av(s, 54)}<div><b>${esc(s.name)}</b><small>ห้อง ${esc(s.room)} · เลขที่ ${esc(s.no ?? '-')} · รหัส ${esc(s.code)}</small><small>ช่วง ${thDate(R.from)} – ${thDate(R.to)} (${R.days.length} วันเรียน)</small></div><div class="p"><b class="${pctCls(s.pct)}">${s.pct ?? '-'}%</b>${tierB(s.tier)}</div></div>
          <div class="nums"><span class="c1"><b>${s.pres}</b>มา</span><span class="c2"><b>${s.absent}</b>ขาด</span><span class="c3"><b>${s.late}</b>สาย</span><span class="c7"><b>${s.det}</b>กักแถว</span><span class="c4"><b>${s.leave}</b>ลา/ป่วย</span><span class="c2"><b>${s.pa}</b>ขาดคาบ</span></div>
          <div class="ad"><b>วันที่ขาดเข้าแถว:</b> ${s.ad.length ? s.ad.map(thDate).join(', ') : 'ไม่มี 👍'}</div>
          <div class="sig"><span>ลงชื่อ ......................................... ครูประจำชั้น</span><span>ลงชื่อ ......................................... ผู้ปกครอง</span></div>
        </div>`).join('') || '<p class="st-note">ห้องนี้ยังไม่มีนักเรียน</p>'}</div>`;
        $('#stX').innerHTML = xbar('#stCap', `การ์ดผู้ปกครอง ${room?.label || ''}`);
      };
      $('#pRoom').onchange = draw;
      $('#pR').onchange = (e) => { store.set('st_par', JSON.stringify({ r: e.target.value, cid: Number($('#pRoom').value) })); par(); };
      draw();
    }

    // ---------- สถิติครู ----------
    async function teach() {
      const v = store.get('st_teR') || 'term';
      loading();
      const [f, t] = rng(v);
      const T = await GET(`/api/stats/teachers?from=${f}&to=${t}`);
      const grps = [...new Set(T.rows.map((r) => r.grp || 'ไม่ระบุกลุ่มสาระ'))];
      const g0 = store.get('st_teG') || '';
      $('#stBody').innerHTML = `<div class="st-card st-filter noexport"><b>👩‍🏫 สถิติครู: การเข้าสอน + กิจกรรมหน้าเสาธง</b>${rngSel('tR', v)}
        <select id="tG"><option value="">ทุกกลุ่มสาระ</option>${grps.map((g) => `<option ${g === g0 ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select>
        <select id="tS"><option value="low">เรียง: % เช็คคาบสอนน้อยไปมาก</option><option value="grp">เรียง: กลุ่มสาระ</option><option value="name">เรียง: ชื่อ</option></select><span class="st-cnt">สำหรับผู้บริหาร / หัวหน้างาน</span></div><div id="stCap"></div><div id="stX"></div>`;
      const draw = () => {
        const g = $('#tG').value, so = $('#tS').value;
        store.set('st_teG', g);
        const rows = T.rows.filter((r) => !g || (r.grp || 'ไม่ระบุกลุ่มสาระ') === g).map((r) => ({ ...r, p: pct(r.done, r.sched), hp: pct(r.hrDone, r.hrNeed) }));
        rows.sort((a, b) => (so === 'name' ? String(a.name).localeCompare(b.name, 'th') : so === 'grp' ? String(a.grp || '').localeCompare(b.grp || '', 'th') || String(a.name).localeCompare(b.name, 'th') : (a.p ?? 101) - (b.p ?? 101)));
        const tot = rows.reduce((a, r) => ({ s: a.s + r.sched, d: a.d + r.done }), { s: 0, d: 0 });
        $('#stCap').innerHTML = `<div class="st-card"><div class="st-ch">สถิติครู ${g ? '· ' + esc(g) : ''} · ${thDate(T.from)} – ${thDate(T.to)} (${T.days} วันเรียน) · เช็คคาบสอนรวม ${tot.d}/${tot.s} คาบ (${pct(tot.d, tot.s) ?? 0}%)</div><div class="st-scroll"><table class="st-tb">
          <thead><tr><th>ที่</th><th class="l">ครู</th><th class="l">กลุ่มสาระ</th><th>คาบตามตาราง</th><th>เช็คแล้ว</th><th class="cx">% เช็คคาบสอน</th><th class="l">ห้องประจำชั้น</th><th>เช็คเข้าแถว</th><th class="cx">% เข้าแถว</th></tr></thead>
          <tbody>${rows.map((r, i) => `<tr><td>${i + 1}</td><td class="l">${esc(r.name)}</td><td class="l">${esc(r.grp || '-')}</td><td>${r.sched || '-'}</td><td>${r.sched ? r.done : '-'}</td><td>${r.sched ? `<span class="st-meter"><i class="${pctCls(r.p)}" style="width:${r.p}%"></i></span><b class="${pctCls(r.p)}">${r.p}</b>` : '-'}</td><td class="l">${esc(r.rooms || '-')}</td><td>${r.hrNeed ? `${r.hrDone}/${r.hrNeed}` : '-'}</td><td>${r.hrNeed ? `<b class="${pctCls(r.hp)}">${r.hp}</b>` : '-'}</td></tr>`).join('') || '<tr><td colspan="9" class="mut">ไม่มีข้อมูล</td></tr>'}</tbody></table></div>
          <p class="st-note">คาบตามตาราง = จำนวนคาบในตารางสอน × จำนวนวันเรียนจริงในช่วง (ไม่นับวันหยุด) · เช็คแล้ว = คาบที่มีการเช็คชื่อในห้องและคาบนั้น</p></div>`;
        $('#stX').innerHTML = xbar('#stCap', `สถิติครู ${date}`);
      };
      $('#tR').onchange = (e) => { store.set('st_teR', e.target.value); teach(); };
      $('#tG').onchange = $('#tS').onchange = draw;
      draw();
    }

    // ---------- รายงาน มส. ----------
    async function ms() {
      const F = JSON.parse(store.get('st_ms') || '{}');
      const f = { t: F.t || 'me', from: F.from && F.from >= D.term.starts_on ? F.from : D.term.starts_on, to: date, th: F.th || 80, show: F.show || 'ms', leave: F.leave ?? true };
      loading();
      const R = await GET(`/api/stats/ms?teacher=${f.t}&from=${f.from}&to=${f.to}`);
      $('#stBody').innerHTML = `<div class="st-card st-filter noexport"><b>📄 รายงานเวลาเรียนรายวิชา / นักเรียนที่มีเวลาเรียนไม่ถึงเกณฑ์ (มส.)</b>
          ${R.teachers.length ? `<select id="mT"><option value="me">รายวิชาของฉัน</option>${R.teachers.map((t) => `<option value="${t.id}" ${String(t.id) === String(f.t) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>` : ''}
          <label class="st-lbl">ตั้งแต่ <input type="date" id="mF" value="${f.from}" min="${D.term.starts_on}" max="${date}"></label>
          <label class="st-lbl">เกณฑ์ร้อยละ <input type="number" id="mTh" value="${f.th}" min="1" max="100" style="width:70px;min-width:0"></label>
          <select id="mS"><option value="ms">แสดง: ไม่ถึงเกณฑ์ (มส.)</option><option value="zero">แสดง: มาเรียน 0 คาบ</option><option value="all">แสดง: ทุกคน</option></select>
          <label class="st-risk" style="background:#f0f9ff;border-color:#bae6fd;color:#0369a1"><input type="checkbox" id="mL"> นับ ลา/ป่วย เป็นเวลาเรียน</label>
          <p class="st-note" style="flex-basis:100%;padding:0">คิดจากคาบที่ครูเช็คชื่อแล้วตามตารางสอน · มาเรียน = มา + ยอดเยี่ยม + สาย${f.leave ? ' + ลา + ป่วย' : ''} · ถึงวันที่ ${thDate(f.to)}</p>
        </div><div id="stCap"></div><div id="stX"></div>`;
      $('#mS').value = f.show; $('#mL').checked = f.leave;
      const save = () => store.set('st_ms', JSON.stringify({ t: $('#mT')?.value || 'me', from: $('#mF').value, th: Number($('#mTh').value) || 80, show: $('#mS').value, leave: $('#mL').checked }));
      const draw = () => {
        save();
        const th = Number($('#mTh').value) || 80, show = $('#mS').value, lv = $('#mL').checked;
        const ATT = [1, 6, 3, ...(lv ? [4, 5] : [])];
        let totMs = 0;
        const html = R.groups.map((g) => {
          const rows = g.students.map((s) => { const a = sum(s.c, ATT); const p = pct(a, g.sessions); return { ...s, a, p, ms: g.sessions > 0 && p < th }; });
          const ms = rows.filter((r) => r.ms).length; totMs += ms;
          const list = rows.filter((r) => (show === 'all' ? true : show === 'zero' ? g.sessions > 0 && r.a === 0 : r.ms));
          return `<div class="st-card"><div class="st-ch ${ms ? 'rose' : ''}">${esc(g.code || '')} ${esc(g.name || '')} · ห้อง ${esc(g.room)} · เช็คแล้ว ${g.sessions} คาบ · ไม่ถึงเกณฑ์ ${ms} คน</div>
            ${list.length ? `<div class="st-scroll"><table class="st-tb"><thead><tr><th>เลขที่</th><th>รหัส</th><th class="l">ชื่อ-นามสกุล</th><th class="c1">มาเรียน (คาบ)</th><th class="c2">ขาด</th><th class="c4">ลา/ป่วย</th><th class="cx">ร้อยละ</th><th>ผล</th></tr></thead>
              <tbody>${list.map((r) => `<tr><td>${esc(r.no ?? '')}</td><td>${esc(r.code)}</td><td class="l">${esc(r.name)}</td><td>${r.a}/${g.sessions}</td><td class="${r.c[2] ? 'r' : 'z'}">${r.c[2] || 0}</td><td>${(r.c[4] || 0) + (r.c[5] || 0)}</td><td><b class="${r.p == null ? 'mut' : r.p >= th ? 'g' : 'r'}">${r.p ?? '-'}</b></td><td>${r.ms ? '<span class="st-pill rr">มส.</span>' : '<span class="st-pill g">ผ่าน</span>'}</td></tr>`).join('')}</tbody></table></div>`
              : `<p class="st-note">${g.sessions ? 'ไม่มีนักเรียนตามเงื่อนไข' : 'ยังไม่มีการเช็คชื่อรายวิชานี้ในช่วงที่เลือก'}</p>`}</div>`;
        }).join('');
        $('#stCap').innerHTML = `<div class="st-banner"><b>รายงานเวลาเรียนรายวิชา (มส.) · ${esc(R.teacher.name)}</b><span>${esc(school)} · ${termTxt} · ${thDate(R.from)} – ${thDate(R.to)} · เกณฑ์ ${th}% · ไม่ถึงเกณฑ์รวม ${totMs} คน-วิชา</span></div>${html || '<div class="st-card"><p class="st-note">ไม่มีรายวิชาในตารางสอน</p></div>'}`;
        $('#stX').innerHTML = xbar('#stCap', `รายงาน มส. ${R.teacher.name}`);
      };
      const reload = () => { save(); ms(); };
      if ($('#mT')) $('#mT').onchange = reload;
      $('#mF').onchange = reload;
      $('#mTh').onchange = $('#mS').onchange = $('#mL').onchange = draw;
      draw();
    }

    function show() {
      const box = $('#stBody');
      const fn = { abs, stu, wk, exec, care, par, teach, ms }[tab];
      if (fn) return fn().catch((e) => { box.innerHTML = `<div class="st-card"><p class="err" style="padding:14px">${esc(e.message)}</p></div>`; });
      box.innerHTML = tab === 'per' ? per() : asm();
    }
    show();
  };
}
