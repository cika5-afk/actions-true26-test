// ธนาคารความดี — ยึดหน้าตาและการใช้งานของระบบเดิม Actions2026:
// ให้คะแนน (การ์ดนักเรียน เลือกหลายคน → ความดี/หัก → เลือกรายการ → ยืนยัน) · ประวัติ · สรุปห้อง · คู่มือ · ผู้บริหาร
// คะแนนสุทธิ = ความดีทั่วไป + เข้าแถว + มาเรียน − ถูกหัก · ระดับเข็ม Beginner → Diamond

const EMOJI = { broom: '🧹', hand: '🤝', shirt: '👕', leaf: '♻️', book: '📘', flag: '🚩', gift: '🎁', trophy: '🏆', medal: '🏅', phone: '📵', run: '🏃', alert: '⚠️', star: '⭐', heart: '💗' };
const PREFIX = /^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นางสาว|น\.ส\.|นาย|นาง)\s*/;
const HUES = ['#6366f1', '#ec4899', '#14b8a6', '#f59e0b', '#8b5cf6', '#0ea5e9', '#ef4444', '#22c55e'];
const hue = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return HUES[h % HUES.length]; };
const fmt = (n) => Number(n || 0).toLocaleString('th-TH');
const sign = (n) => (n > 0 ? '+' : '') + fmt(n);
const addDays = (d, n) => new Date(new Date(d + 'T00:00:00Z').getTime() + n * 86400e3).toISOString().slice(0, 10);
const thLong = (d) => new Date(d + 'T00:00:00+07:00').toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
const thShort = (d) => new Date(d + 'T00:00:00+07:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
const timeOf = (s) => (s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' }) : '');

export function install(x) {
  const { pages, api, GET, $, esc, toast, state, todayTH, app, xbar } = x;
  const prevGood = pages.good; // หน้าอนุมัติ (t=pending) ของเดิม
  const roles = () => state.me?.user.roles || [];
  const boss = () => roles().some((r) => ['admin', 'director', 'goodness_approver'].includes(r));
  const S = { view: 'give', cls: 0, q: '', sel: new Map(), date: todayTH(), items: [], freq: [], levels: [], students: [], classrooms: [], term: null };
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  const recentKey = () => 'gb_recent_' + (state.me?.user.id || '');
  const levelOf = (net) => { let i = 0; S.levels.forEach((l, j) => { if (net >= (j === 0 ? -Infinity : l.min)) i = j; }); return i; };
  const badge = (net) => { const l = S.levels[levelOf(net)] || { k: 'beginner', name: 'Beginner' }; return `<span class="gb-badge lv-${l.k}">${l.name}</span>`; };
  const shortName = (s) => `${s.first_name} ${s.last_name}`.replace(PREFIX, '');
  const avatar = (s, cls = '') => s.photo_url
    ? `<span class="gb-av ${cls}"><img src="${esc(s.photo_url)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`
    : `<span class="gb-av ${cls}" style="background:${hue(s.student_code || s.id)}">${esc((s.first_name || '?').replace(PREFIX, '').slice(0, 1))}</span>`;
  const sheet = (html, cls = '') => {
    const bg = document.createElement('div');
    bg.className = 'sheet-bg';
    bg.innerHTML = `<div class="sheet ${cls}" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
    bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) bg.remove(); });
    document.body.appendChild(bg);
    return bg;
  };

  pages.good = async (params) => {
    if (params.get('t') === 'pending' && prevGood) return prevGood(params);
    const v = params.get('v') || 'give';
    S.view = v;
    if (!S.items.length || params.get('reload')) {
      const [items, cl, fq] = await Promise.all([GET('/api/good/items'), GET('/api/classrooms'), GET('/api/good/frequent').catch(() => ({ items: [] }))]);
      S.items = items.items.filter((i) => i.enabled);
      S.classrooms = cl.classrooms;
      S.term = cl.term;
      S.freq = fq.items;
    }
    const wantC = Number(params.get('c')) || Number(store.get('gb_cls')) || S.classrooms.find((c) => c.mine)?.id || S.classrooms[0]?.id || 0;
    if (wantC) S.cls = wantC;
    const me = state.me?.user || {};
    app.innerHTML = `
      <div class="gb">
        <header class="gb-hero">
          <div><b>ธนาคารความดี <em>(Actions)</em></b><small>${esc(state.settings?.school?.name || '')}</small></div>
          <span class="gb-te">${esc(me.display_name || '')}</span>
        </header>
        <div id="gbView"></div>
      </div>
      <nav class="gb-nav">
        ${[['give', '⭐', 'ให้คะแนน'], ['history', '🕘', 'ประวัติ'], ['summary', '📊', 'สรุปห้อง'], ['guide', '📖', 'คู่มือ']].map(([k, i, t]) => `<a href="#/good?v=${k}" class="${k === v ? 'on' : ''}"><span>${i}</span>${t}</a>`).join('')}
        ${boss() || roles().includes('director') ? `<a href="#/good?t=pending"><span>✅</span>อนุมัติ</a><a href="#/dashboard"><span>📈</span>ผู้บริหาร</a>` : ''}
      </nav>`;
    if (v === 'history') return viewHistory();
    if (v === 'summary') return viewSummary();
    if (v === 'guide') return viewGuide();
    return viewGive();
  };

  // ================= ให้คะแนน =================
  async function loadBoard() {
    const url = S.q.trim() ? `/api/good/board?q=${encodeURIComponent(S.q.trim())}` : `/api/good/board?classroom_id=${S.cls}`;
    const d = await GET(url);
    S.levels = d.levels;
    S.students = d.students;
    S.attend = d.attend;
  }
  async function viewGive() {
    const box = $('#gbView');
    const today = todayTH();
    const grades = [...new Set(S.classrooms.map((c) => c.label.split('/')[0]))];
    const curRoom = S.classrooms.find((c) => c.id === S.cls);
    const curGrade = curRoom ? curRoom.label.split('/')[0] : grades[0];
    box.innerHTML = `
      <div class="card gb-day">
        <span class="gb-ic">📅</span>
        <span class="grow"><small>วันที่บันทึกความดี</small><b id="gbDayTx"></b></span>
        <input type="date" id="gbDate" value="${S.date}" max="${today}" min="${boss() ? (S.term?.starts_on || '') : addDays(today, -7)}">
      </div>
      <div class="card gb-ctl">
        <div class="gb-search">🔍<input id="gbQ" type="search" placeholder="ค้นหาชื่อ / เลขประจำตัว / ห้อง (ทุกห้อง)" value="${esc(S.q)}" autocomplete="off"></div>
        <div class="gb-chips">${grades.map((g) => `<button type="button" class="gb-chip ${g === curGrade ? 'on' : ''}" data-g="${esc(g)}">${esc(g)}</button>`).join('')}</div>
        <div class="gb-chips" id="gbRooms"></div>
      </div>
      <div class="gb-tool"><div id="gbInfo"></div><button type="button" class="ghost" id="gbAll">☑ เลือกทั้งห้อง</button></div>
      <div class="gb-grid" id="gbGrid"><p class="muted">กำลังโหลด…</p></div>
      <div class="gb-bar" id="gbBar">
        <span class="gb-selav" id="gbSelAv"></span>
        <span class="gb-seltx">เลือก <b id="gbSelN">0</b> คน <button type="button" class="link" id="gbClear">ล้าง</button></span>
        <button type="button" class="gb-bad" id="gbN">⊖ หัก</button>
        <button type="button" class="gb-good" id="gbP">⊕ ความดี</button>
      </div>`;
    const dayTx = () => ($('#gbDayTx').textContent = S.date === today ? `วันนี้ · ${thShort(S.date)}` : `ย้อนหลัง · ${thShort(S.date)}`);
    dayTx();
    $('#gbDate').onchange = (e) => { S.date = e.target.value || today; dayTx(); };
    const rooms = (g) => {
      $('#gbRooms').innerHTML = S.classrooms.filter((c) => c.label.split('/')[0] === g)
        .map((c) => `<button type="button" class="gb-chip sm ${c.id === S.cls && !S.q ? 'on' : ''}" data-c="${c.id}">${esc(c.label)}${c.mine ? ' ★' : ''}</button>`).join('');
    };
    rooms(curGrade);
    box.querySelector('.gb-ctl').onclick = async (e) => {
      const g = e.target.closest('[data-g]');
      const c = e.target.closest('[data-c]');
      if (g) { box.querySelectorAll('[data-g]').forEach((b) => b.classList.toggle('on', b === g)); rooms(g.dataset.g); }
      if (c) { S.cls = Number(c.dataset.c); S.q = ''; $('#gbQ').value = ''; store.set('gb_cls', S.cls); rooms(S.classrooms.find((r) => r.id === S.cls).label.split('/')[0]); await refresh(); }
    };
    let t;
    $('#gbQ').oninput = (e) => { clearTimeout(t); t = setTimeout(async () => { S.q = e.target.value; await refresh(); }, 300); };
    $('#gbGrid').onclick = (e) => {
      if (e.target.closest('[data-info]')) return;
      const card = e.target.closest('.gb-stu');
      if (!card) return;
      const id = Number(card.dataset.id);
      if (S.sel.has(id)) S.sel.delete(id); else S.sel.set(id, S.students.find((s) => s.id === id));
      card.classList.toggle('sel', S.sel.has(id));
      bar();
    };
    $('#gbAll').onclick = () => {
      const all = S.students.length && S.students.every((s) => S.sel.has(s.id));
      for (const s of S.students) all ? S.sel.delete(s.id) : S.sel.set(s.id, s);
      paintGrid();
    };
    $('#gbClear').onclick = () => { S.sel.clear(); paintGrid(); };
    $('#gbP').onclick = () => openScore('P');
    $('#gbN').onclick = () => openScore('N');
    await refresh();
  }
  async function refresh() {
    await loadBoard();
    paintGrid();
  }
  const brk = (s) => S.attend === false ? '' : `<span class="bk g" title="ความดีทั่วไป">★${sign(s.gen)}</span><span class="bk l" title="เข้าแถว">⚑${sign(s.line)}</span><span class="bk a" title="มาเรียน">🎓${sign(s.att)}</span>${s.bad < 0 ? `<span class="bk n" title="ถูกหักรวม (ขาด/สาย/กัก/พฤติกรรม)">↘${fmt(s.bad)}</span>` : ''}`;
  function paintGrid() {
    const room = S.classrooms.find((c) => c.id === S.cls);
    $('#gbInfo').innerHTML = S.q.trim()
      ? `ผลการค้นหา <b>${S.students.length}</b> คน${S.students.length >= 80 ? ' (แสดง 80 คนแรก)' : ''}`
      : `<b>${esc(room?.label || '')}</b> · ${S.students.length} คน${room?.mine ? ' · <span class="gb-star">★ ห้องที่ปรึกษา</span>' : ''}`;
    const all = S.students.length && S.students.every((s) => S.sel.has(s.id));
    $('#gbAll').textContent = all ? '☐ ยกเลิกทั้งหมด' : S.q ? '☑ เลือกทั้งหมด' : '☑ เลือกทั้งห้อง';
    $('#gbGrid').innerHTML = S.students.length ? S.students.map((s) => `
      <div class="gb-stu ${S.sel.has(s.id) ? 'sel' : ''}" data-id="${s.id}" role="button" tabindex="0">
        <span class="gb-tick">✓</span>
        <a class="gb-info" data-info href="#/student/${s.id}" title="ดูข้อมูลนักเรียน">i</a>
        ${avatar(s)}
        <div class="gb-nm">${esc(shortName(s))}</div>
        <div class="gb-meta">${S.q ? esc(s.classroom) + ' · ' : ''}เลขที่ ${esc(s.number ?? '-')} · ${esc(s.student_code)}</div>
        <div class="gb-brk">${brk(s)}</div>
        <div class="gb-foot">${badge(s.net)}<span class="gb-net ${s.net < 0 ? 'neg' : ''}">${fmt(s.net)}</span></div>
      </div>`).join('') : `<div class="ck-empty"><p>${S.q ? 'ไม่พบนักเรียนที่ค้นหา' : 'ไม่มีนักเรียนในห้องนี้'}</p></div>`;
    bar();
  }
  function bar() {
    const n = S.sel.size;
    $('#gbBar').classList.toggle('show', n > 0);
    $('#gbSelN').textContent = n;
    $('#gbSelAv').innerHTML = [...S.sel.values()].slice(0, 4).map((s) => avatar(s, 'xs')).join('');
  }

  // ---------- เลือกรายการ → ยืนยัน ----------
  function openScore(kind) {
    if (!S.sel.size) return toast('กรุณาเลือกนักเรียนก่อน');
    let tab = kind;
    let q = '';
    const bg = sheet('<div id="sc"></div>', 'tall');
    const recent = () => { try { return JSON.parse(store.get(recentKey()) || '[]'); } catch { return []; } };
    const row = (i) => `<button type="button" class="sc-row" data-it="${i.id}"><span class="sc-ic ${i.kind}">${EMOJI[i.icon] || '⭐'}</span>
      <span class="sc-tx">${esc(i.label)}<small>${i.kind}${String(i.id).padStart(3, '0')}${i.needs_approval && !boss() ? ' · ต้องรออนุมัติ' : ''}</small></span><span class="pt ${i.kind}">${sign(i.points)}</span></button>`;
    const step1 = () => {
      const list = S.items.filter((i) => i.kind === tab && (!q || i.label.toLowerCase().includes(q.toLowerCase())));
      const quick = [...recent(), ...S.freq].filter((id, k, a) => a.indexOf(id) === k).map((id) => S.items.find((i) => i.id === id)).filter((i) => i && i.kind === tab).slice(0, 6);
      const groups = {};
      for (const i of list) (groups[i.points] ||= []).push(i);
      bg.querySelector('#sc').innerHTML = `
        <div class="sc-hd"><h3>เลือกรายการ</h3><span class="muted small">${S.sel.size} คน</span><button type="button" class="ck-ib dark" data-close aria-label="ปิด">✕</button></div>
        <div class="ck-seg grow sc-tabs"><button type="button" data-tab="P" class="${tab === 'P' ? 'on' : ''}">👍 ความดี</button><button type="button" data-tab="N" class="${tab === 'N' ? 'on' : ''}">👎 หักคะแนน</button></div>
        <div class="gb-search">🔍<input id="scQ" type="search" placeholder="ค้นหารายการ" value="${esc(q)}" autocomplete="off"></div>
        ${!q && quick.length ? `<div class="sc-sec">⚡ ใช้บ่อย</div><div class="sc-quick">${quick.map((i) => `<button type="button" class="qchip ${i.kind}" data-it="${i.id}">${EMOJI[i.icon] || '⭐'} ${esc(i.label)} <b>${sign(i.points)}</b></button>`).join('')}</div>` : ''}
        ${Object.keys(groups).map(Number).sort((a, b) => Math.abs(a) - Math.abs(b)).map((p) => `<div class="sc-sec">${sign(p)} คะแนน</div>${groups[p].map(row).join('')}`).join('') || '<p class="muted">ไม่พบรายการ</p>'}`;
      const qi = bg.querySelector('#scQ');
      qi.oninput = () => { q = qi.value; const pos = qi.selectionStart; step1(); const n = bg.querySelector('#scQ'); n.focus(); n.setSelectionRange(pos, pos); };
    };
    const step2 = (item) => {
      const today = todayTH();
      const n = () => S.sel.size;
      const draw = () => {
        const back = S.date < today;
        bg.querySelector('#sc').innerHTML = `
          <div class="sc-hd"><button type="button" class="ck-ib dark" id="cfBack" aria-label="กลับ">←</button><h3>ยืนยันการบันทึก</h3><button type="button" class="ck-ib dark" data-close aria-label="ปิด">✕</button></div>
          <div class="cf-item"><span class="sc-ic ${item.kind}">${EMOJI[item.icon] || '⭐'}</span><span class="sc-tx">${esc(item.label)}<small>${item.kind}${String(item.id).padStart(3, '0')}</small></span><span class="pt ${item.kind}">${sign(item.points)}</span></div>
          <label>นักเรียน (${n()} คน)</label>
          <div class="cf-stu">${[...S.sel.values()].map((s) => `<span class="pchip">${avatar(s, 'xs')}${esc(shortName(s))} <small>${esc(s.classroom)}</small><button type="button" data-rm="${s.id}" aria-label="เอาออก">✕</button></span>`).join('')}</div>
          <label for="cfDate">วันที่</label>
          <input type="date" id="cfDate" value="${S.date}" max="${today}" min="${boss() ? (S.term?.starts_on || '') : addDays(today, -7)}">
          <small class="muted">${esc(thLong(S.date))}</small>
          ${back ? `<label for="cfWhy">เหตุผลที่บันทึกย้อนหลัง <span class="err">*</span></label><textarea id="cfWhy" rows="2" maxlength="300" placeholder="เช่น ไปราชการ/อบรม ไม่ได้อยู่โรงเรียนในช่วงนั้น"></textarea><small class="muted">อย่างน้อย 10 ตัวอักษร · ผู้บริหารจะเห็นเหตุผลนี้</small>` : ''}
          <label for="cfNote">${item.kind === 'N' ? 'เหตุผลการหักคะแนน <span class="err">*</span>' : 'หมายเหตุ (ไม่บังคับ)'}</label>
          <textarea id="cfNote" rows="2" maxlength="200" placeholder="${item.kind === 'N' ? 'ระบุพฤติกรรมที่พบ' : 'รายละเอียดเพิ่มเติม (ถ้ามี)'}"></textarea>
          <div class="cf-total ${item.kind}">${sign(item.points)} × ${n()} คน = ${sign(item.points * n())} คะแนน${item.needs_approval && !boss() ? '<br><small>รายการนี้ต้องรอผู้บริหารอนุมัติ</small>' : ''}</div>
          <div class="ck-mbtns"><button type="button" class="ghost" data-close>ยกเลิก</button><button type="button" id="cfGo" class="${item.kind === 'N' ? 'gb-badbtn' : 'gb-goodbtn'}">✓ ยืนยัน${item.kind === 'N' ? 'หัก' : 'ให้'} ${sign(item.points)} คะแนน</button></div>`;
        bg.querySelector('#cfBack').onclick = step1;
        bg.querySelector('#cfDate').onchange = (e) => { S.date = e.target.value || today; draw(); };
        bg.querySelector('.cf-stu').onclick = (e) => {
          const b = e.target.closest('[data-rm]');
          if (!b) return;
          S.sel.delete(Number(b.dataset.rm));
          if (!S.sel.size) { bg.remove(); paintGrid(); return; }
          draw();
        };
        bg.querySelector('#cfGo').onclick = async (e) => {
          const note = bg.querySelector('#cfNote').value.trim();
          const why = bg.querySelector('#cfWhy')?.value.trim() || '';
          if (item.kind === 'N' && !note) { bg.querySelector('#cfNote').classList.add('bad'); return toast('กรุณาระบุเหตุผลการหักคะแนน'); }
          if (back && why.length < 10) { bg.querySelector('#cfWhy').classList.add('bad'); return toast('กรุณาระบุเหตุผลที่บันทึกย้อนหลัง อย่างน้อย 10 ตัวอักษร'); }
          e.target.disabled = true;
          try {
            const ids = [...S.sel.keys()];
            const r = await api('POST', '/api/good/give', {
              student_ids: ids, item_id: item.id, date: S.date,
              note: [note, back ? `[บันทึกย้อนหลัง] ${why}` : ''].filter(Boolean).join(' · '),
              op_id: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()).replace(/-/g, '').slice(0, 32),
            });
            store.set(recentKey(), JSON.stringify([item.id, ...JSON.parse(store.get(recentKey()) || '[]').filter((i) => i !== item.id)].slice(0, 8)));
            bg.remove();
            if (r.status === 'pending') toast(`ส่งรออนุมัติแล้ว ${ids.length} คน`);
            else {
              toast(`บันทึกแล้ว ${sign(item.points)} × ${ids.length} คน`);
              for (const s of S.students) if (S.sel.has(s.id)) { if (item.points > 0) s.gen += item.points; else s.bad += item.points; s.net += item.points; }
            }
            S.sel.clear();
            paintGrid();
          } catch (err) {
            e.target.disabled = false;
            toast.err(err.message);
          }
        };
      };
      draw();
    };
    bg.querySelector('#sc').addEventListener('click', (e) => {
      const tb = e.target.closest('[data-tab]');
      if (tb) { tab = tb.dataset.tab; q = ''; return step1(); }
      const it = e.target.closest('[data-it]');
      if (it) step2(S.items.find((i) => i.id === Number(it.dataset.it)));
    });
    step1();
  }

  // ================= ประวัติ =================
  async function viewHistory() {
    const box = $('#gbView');
    const H = { r: '7', kind: 'all', from: addDays(todayTH(), -6), to: todayTH(), all: false };
    box.innerHTML = `
      <div class="gb-pagehd"><h2>ประวัติการให้คะแนน${boss() ? '' : 'ของฉัน'}</h2><button type="button" class="ck-ib dark" id="hRe" aria-label="รีเฟรช">↻</button></div>
      <div class="card">
        <div class="gb-chips" id="hRange">${[['0', 'วันนี้'], ['7', '7 วัน'], ['30', '30 วัน'], ['c', 'กำหนดเอง']].map(([k, t]) => `<button type="button" class="gb-chip ${k === H.r ? 'on' : ''}" data-r="${k}">${t}</button>`).join('')}</div>
        <div class="row" id="hCustom" hidden><div><label>ตั้งแต่</label><input type="date" id="hFrom" value="${H.from}"></div><div><label>ถึง</label><input type="date" id="hTo" value="${H.to}"></div></div>
        <div class="ck-seg grow" id="hKind" style="margin-top:10px"><button type="button" data-k="all" class="on">ทั้งหมด</button><button type="button" data-k="P">ความดี</button><button type="button" data-k="N">หักคะแนน</button></div>
        ${boss() ? '<label style="margin-top:10px;font-weight:500"><input type="checkbox" id="hAll" style="width:auto"> ดูของครูทุกคน</label>' : ''}
      </div>
      <div id="hBody"><p class="muted">กำลังโหลด…</p></div>
      <p class="tiny muted">ยกเลิกรายการได้ภายใน 7 วันหลังบันทึก · รายการที่ยกเลิกยังถูกเก็บไว้ในบันทึกการแก้ไข</p>`;
    const load = async () => {
      const d = await GET(`/api/good/history?from=${H.from}&to=${H.to}&kind=${H.kind}${H.all ? '&all=1' : ''}`);
      const rows = d.rows.filter((r) => r.status === 'ok' || r.status === 'pending');
      const plus = rows.filter((r) => r.points > 0 && r.status === 'ok').reduce((a, r) => a + r.points, 0);
      const minus = rows.filter((r) => r.points < 0 && r.status === 'ok').reduce((a, r) => a + r.points, 0);
      const byDate = {};
      for (const r of rows) (byDate[r.on_date] ||= []).push(r);
      $('#hBody').innerHTML = `
        <div class="gb-stats">
          <div class="gb-stat"><span>📝</span><b>${fmt(rows.length)}</b><small>รายการ</small></div>
          <div class="gb-stat good"><span>👍</span><b>${sign(plus)}</b><small>ให้ความดีรวม</small></div>
          <div class="gb-stat bad"><span>👎</span><b>${fmt(minus)}</b><small>หักคะแนนรวม</small></div>
          <div class="gb-stat"><span>👥</span><b>${fmt(new Set(rows.map((r) => r.student_id)).size)}</b><small>นักเรียน (คน)</small></div>
        </div>
        ${Object.keys(byDate).sort().reverse().map((dt) => `<div class="gb-dt">${esc(thLong(dt))}</div>${byDate[dt].map((r) => `
          <div class="card gb-hrow">
            <span class="sc-ic ${r.points > 0 ? 'P' : 'N'}">${EMOJI[r.icon] || (r.points > 0 ? '⭐' : '⚠️')}</span>
            <span class="grow"><b>${esc(`${r.first_name} ${r.last_name}`)}</b> <span class="muted small">${esc(r.classroom || '')} · เลขที่ ${esc(r.number ?? '-')}</span><br>
              ${esc(r.label)}${r.status === 'pending' ? ' <span class="pill warn">รออนุมัติ</span>' : ''}${r.note ? `<br><span class="small muted">${esc(r.note)}</span>` : ''}${r.zero_note ? `<br><span class="small warn">ยกเลิกเป็น 0: ${esc(r.zero_note)}</span>` : ''}
              <br><span class="tiny muted">G${String(r.id).padStart(7, '0')} · บันทึก ${esc(timeOf(r.created_at))} น.${H.all ? ' · ' + esc(r.giver || '') : ''}</span></span>
            <span class="gb-hend"><span class="pt ${r.points > 0 ? 'P' : 'N'}">${r.orig_points != null ? `<s>${sign(r.orig_points)}</s> 0` : sign(r.points)}</span>${r.can_void ? `<button type="button" class="gb-del" data-void="${r.id}" title="ยกเลิกรายการ" aria-label="ยกเลิกรายการ">🗑</button>` : ''}${r.can_zero && r.status === 'ok' ? (r.orig_points != null ? `<button type="button" class="gb-del" data-zero="${r.id}" data-restore="1" title="คืนคะแนน" aria-label="คืนคะแนน">↩</button>` : `<button type="button" class="gb-del" data-zero="${r.id}" title="เปลี่ยนเป็น 0 พร้อมหมายเหตุ" aria-label="เปลี่ยนคะแนนเป็น 0">0</button>`) : ''}</span>
          </div>`).join('')}`).join('') || '<div class="ck-empty"><p>ไม่มีรายการในช่วงนี้</p></div>'}`;
    };
    box.querySelector('#hRange').onclick = (e) => {
      const b = e.target.closest('[data-r]');
      if (!b) return;
      H.r = b.dataset.r;
      box.querySelectorAll('[data-r]').forEach((x) => x.classList.toggle('on', x === b));
      $('#hCustom').hidden = H.r !== 'c';
      if (H.r !== 'c') { H.to = todayTH(); H.from = H.r === '0' ? H.to : addDays(H.to, -(Number(H.r) - 1)); load(); }
    };
    $('#hFrom').onchange = $('#hTo').onchange = () => { H.from = $('#hFrom').value; H.to = $('#hTo').value; if (H.from && H.to) load(); };
    $('#hKind').onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b) return; H.kind = b.dataset.k; $('#hKind').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); load(); };
    $('#hAll') && ($('#hAll').onchange = (e) => { H.all = e.target.checked; load(); });
    $('#hRe').onclick = load;
    $('#hBody').onclick = async (e) => {
      const z = e.target.closest('[data-zero]');
      if (z) {
        try {
          if (z.dataset.restore) { if (!(await askBox('คืนคะแนนเดิมให้นักเรียน?', 'คืนคะแนน'))) return; await api('POST', `/api/good/${z.dataset.zero}/zero`, { restore: true }); toast('คืนคะแนนแล้ว'); }
          else { const note = await askBox('เปลี่ยนคะแนนรายการนี้เป็น 0 (คืนได้ภายหลัง)', 'เปลี่ยนเป็น 0', { danger: true, input: 'เหตุผล เช่น ตรวจพบการโกงพลังสมาธิ' }); if (!note) return; await api('POST', `/api/good/${z.dataset.zero}/zero`, { note }); toast('เปลี่ยนเป็น 0 แล้ว คืนได้ภายหลัง'); }
          load();
        } catch (err) { toast.err(err.message); }
        return;
      }
      const b = e.target.closest('[data-void]');
      if (!b || !(await askBox('ยกเลิกรายการนี้? คะแนนจะถูกนำออกจากยอดของนักเรียน', 'ยืนยัน', { danger: true }))) return;
      try { await api('POST', `/api/good/${b.dataset.void}/void`, {}); toast('ยกเลิกรายการแล้ว'); load(); } catch (err) { toast.err(err.message); }
    };
    await load();
  }

  // ================= สรุปห้อง =================
  async function viewSummary() {
    const box = $('#gbView');
    let sort = 'net';
    box.innerHTML = `
      <div class="gb-pagehd"><h2>สรุปคะแนนรายห้อง</h2><span id="sX"></span></div>
      <div class="card row"><div><label>ห้อง</label><select id="sCls">${S.classrooms.map((c) => `<option value="${c.id}" ${c.id === S.cls ? 'selected' : ''}>${esc(c.label)} (${c.students} คน)${c.mine ? ' ★' : ''}</option>`).join('')}</select></div></div>
      <div id="sBody"><p class="muted">กำลังโหลด…</p></div>`;
    const draw = () => {
      const rows = S.students;
      const plus = rows.reduce((a, s) => a + s.gen + s.line + s.att, 0);
      const minus = rows.reduce((a, s) => a + s.bad, 0);
      const dist = S.levels.map(() => 0);
      rows.forEach((s) => dist[levelOf(s.net)]++);
      const never = rows.filter((s) => !s.gen);
      const sorted = [...rows].sort(sort === 'no' ? (a, b) => (a.number ?? 999) - (b.number ?? 999) : sort === 'neg' ? (a, b) => a.bad - b.bad : (a, b) => b.net - a.net);
      const room = S.classrooms.find((c) => c.id === S.cls);
      $('#sBody').innerHTML = `<div id="sCap">
        <div class="gb-caphd"><b>สรุปคะแนนความดี ห้อง ${esc(room?.label || '')}</b><small>${esc(state.settings?.school?.name || '')} · ภาคเรียน ${S.term ? `${S.term.term_no}/${S.term.year_be}` : ''} · ข้อมูล ณ ${esc(thShort(todayTH()))}</small></div>
        <div class="gb-stats">
          <div class="gb-stat"><span>👥</span><b>${rows.length}</b><small>นักเรียน (คน)</small></div>
          <div class="gb-stat good"><span>👍</span><b>${sign(plus)}</b><small>ความดีรวม</small></div>
          <div class="gb-stat bad"><span>👎</span><b>${fmt(minus)}</b><small>ถูกหักรวม</small></div>
          <div class="gb-stat"><span>Σ</span><b>${rows.length ? fmt(Math.round((plus + minus) / rows.length)) : 0}</b><small>เฉลี่ยสุทธิ/คน</small></div>
        </div>
        <div class="card"><h3>การกระจายระดับ</h3>${S.levels.map((l, i) => ({ l, c: dist[i] })).reverse().map((o) => `
          <div class="gb-dist"><span class="gb-badge lv-${o.l.k}">${o.l.name}</span><span class="gb-dbar"><i style="width:${rows.length ? (o.c / rows.length) * 100 : 0}%" class="lv-${o.l.k}"></i></span><b>${o.c}</b></div>`).join('')}</div>
        <div class="card">${never.length ? `<h3>ยังไม่เคยได้รับคะแนนความดี (${never.length} คน)</h3><div class="cf-stu">${never.map((s) => `<span class="pchip">${avatar(s, 'xs')}${esc(s.number ?? '')}. ${esc(shortName(s))}</span>`).join('')}</div><p class="tiny muted">ลองหาโอกาสชื่นชมความดีของนักเรียนกลุ่มนี้</p>` : '<p class="ok" style="text-align:center">🎉 นักเรียนทุกคนในห้องนี้เคยได้รับคะแนนความดีแล้ว</p>'}</div>
        <div class="card"><div class="gb-rankhd"><h3>อันดับในห้อง</h3><div class="ck-seg noexport" id="sSort"><button type="button" data-s="net" class="${sort === 'net' ? 'on' : ''}">คะแนน</button><button type="button" data-s="no" class="${sort === 'no' ? 'on' : ''}">เลขที่</button><button type="button" data-s="neg" class="${sort === 'neg' ? 'on' : ''}">ถูกหัก</button></div></div>
          ${sorted.map((s, i) => `<div class="gb-rank"><span class="gb-rk ${i < 3 && sort === 'net' ? 'top' : ''}">${sort === 'net' ? i + 1 : esc(s.number ?? '')}</span>${avatar(s, 'xs')}<span class="grow"><b>${esc(shortName(s))}</b><br><span class="tiny muted">${brk(s).replace(/<[^>]+>/g, ' ')}</span></span>${badge(s.net)}<b class="gb-net ${s.net < 0 ? 'neg' : ''}">${fmt(s.net)}</b></div>`).join('')}</div>
      </div>`;
      $('#sX').innerHTML = xbar('#sCap', `สรุปคะแนนความดี ${room?.label || ''}`, { print: false });
      $('#sSort').onclick = (e) => { const b = e.target.closest('[data-s]'); if (b) { sort = b.dataset.s; draw(); } };
    };
    const load = async () => { S.q = ''; await loadBoard(); draw(); };
    $('#sCls').onchange = (e) => { S.cls = Number(e.target.value); store.set('gb_cls', S.cls); load(); };
    await load();
  }

  // ================= คู่มือ =================
  async function viewGuide() {
    if (!S.levels.length) await loadBoard().catch(() => {});
    const d = await GET(`/api/good/board?classroom_id=${S.cls}`).catch(() => null);
    const pts = d?.points || {};
    const names = { 1: 'มา', 6: 'ยอดเยี่ยม', 2: 'ขาด', 3: 'สาย', 7: 'กักแถว', 4: 'ลากิจ', 5: 'ป่วย' };
    $('#gbView').innerHTML = `<div id="gCap">
      <div class="gb-caphd"><b>คู่มือธนาคารความดี</b><small>${esc(state.settings?.school?.name || '')}</small></div>
      <div class="card"><h3>หลักคิด</h3><p class="small">คะแนนสุทธิของนักเรียน = <b>ความดีทั่วไป</b> (ครูให้/หัก) + <b>เข้าแถว</b> + <b>มาเรียน</b> (คำนวณจากการเช็คชื่ออัตโนมัติ) ทุกคนเริ่มจาก 0 และสะสมได้ตลอดภาคเรียน</p></div>
      <div class="card"><h3>ระดับเข็มความดี</h3>${S.levels.map((l) => `<div class="gb-lv"><span class="gb-badge lv-${l.k}">${l.name}</span><span class="grow"><b>${esc(l.th || '')}</b> · ${l.min > 0 ? `ตั้งแต่ ${fmt(l.min)} คะแนน` : 'เริ่มต้น'}<br><span class="small muted">${esc(l.desc || '')}</span></span></div>`).join('')}</div>
      ${d?.attend !== false ? `<div class="card"><h3>คะแนนจากการเช็คชื่อ</h3><div class="scroll"><table><thead><tr><th>สถานะ</th><th class="num">เข้าแถว</th><th class="num">คาบเรียน</th></tr></thead>
        <tbody>${[1, 6, 2, 3, 7, 4, 5].filter((k) => pts[k]).map((k) => `<tr><td>${names[k]}</td><td class="num">${sign(pts[k].line)}</td><td class="num">${sign(pts[k].att)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      <div class="card"><h3>รายการความดี</h3>${S.items.filter((i) => i.kind === 'P').map((i) => `<div class="gb-lv"><span class="sc-ic P">${EMOJI[i.icon] || '⭐'}</span><span class="grow">${esc(i.label)}${i.needs_approval ? ' <span class="pill warn">ต้องอนุมัติ</span>' : ''}</span><span class="pt P">${sign(i.points)}</span></div>`).join('')}</div>
      <div class="card"><h3>รายการหักคะแนน</h3>${S.items.filter((i) => i.kind === 'N').map((i) => `<div class="gb-lv"><span class="sc-ic N">${EMOJI[i.icon] || '⚠️'}</span><span class="grow">${esc(i.label)}${i.needs_approval ? ' <span class="pill warn">ต้องอนุมัติ</span>' : ''}</span><span class="pt N">${sign(i.points)}</span></div>`).join('')}
        <p class="tiny muted">การหักคะแนนต้องระบุเหตุผลทุกครั้ง · บันทึกย้อนหลังได้ไม่เกิน 7 วันและต้องระบุเหตุผล · ยกเลิกรายการได้ภายใน 7 วัน</p></div>
    </div>${xbar('#gCap', 'คู่มือธนาคารความดี')}`;
  }
}
