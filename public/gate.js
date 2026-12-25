// เช็คกักแถว / มาสาย — ยึดหน้าตาและการใช้งานของระบบเดิม Actions2026 (checklate):
// เลือกหน้าที่ (ก / ส) → กดรหัสบนแป้นตัวเลข → OK → ตรวจหน้า → เข้ารายการรอบันทึก → บันทึกทีเดียว
// รายการรอบันทึกไม่หายเมื่อรีเฟรช · บันทึกแล้ววันนี้ แตะ "ลบ" เพื่อแก้กรณีแจ้งผิด · แท็บ Dashboard สำหรับผู้บริหาร

const esc0 = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const HUES = ['#6366f1', '#ec4899', '#14b8a6', '#f59e0b', '#8b5cf6', '#0ea5e9', '#ef4444', '#22c55e'];
const hue = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return HUES[h % HUES.length]; };
const PREFIX = /^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นางสาว|น\.ส\.|นาย|นาง)\s*/;
const toMin = (hm) => { const [h, m] = String(hm || '0:0').split(':').map(Number); return h * 60 + m; };
const nowMin = () => { const d = new Date(Date.now() + 7 * 3600e3); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const addDays = (d, n) => new Date(new Date(d + 'T00:00:00Z').getTime() + n * 86400e3).toISOString().slice(0, 10);
const thShort = (d) => new Date(d + 'T00:00:00+07:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });

export function install(x) {
  const { pages, api, GET, $, toast, state, app, xbar } = x;
  const esc = x.esc || esc0;
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  let ME = null;
  let byId = new Map();
  let byCode = new Map();
  let G = { mode: store.get('gt_mode') || '', typed: '', nameMode: false, cfm: 0, pending: [], dayMap: {}, dayAt: {}, date: '', tab: 'C' };
  let leave = null;

  const ph = (s, cls = '') => s.photo
    ? `<span class="gt-ph ${cls}"><img src="${esc(s.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`
    : `<span class="gt-ph ${cls}" style="background:${hue(s.code)}"><span class="av">${esc(String(s.name).replace(PREFIX, '').slice(0, 1))}</span></span>`;
  const label = (m) => (m === 'ก' ? 'กักแถว' : m === 'ส' ? 'มาสาย' : 'ลบ');
  const pkey = () => `gt_pending_${state.me?.user.id || ''}`;
  const persist = () => store.set(pkey(), JSON.stringify({ date: G.date, items: G.pending }));
  const band = () => {
    if (!ME) return -1;
    const m = nowMin();
    return m >= toMin(ME.times.late_start) ? 2 : m >= toMin(ME.times.flag_end) ? 1 : m >= toMin(ME.times.flag_start) ? 0 : -1;
  };

  pages.gate = async () => {
    if (leave) { removeEventListener('beforeunload', leave); leave = null; }
    app.innerHTML = '<p class="muted">กำลังโหลดรายชื่อนักเรียน…</p>';
    ME = await GET('/api/gate/init');
    if (!ME.term) { app.innerHTML = '<p class="err">ยังไม่มีภาคเรียนปัจจุบัน</p>'; return; }
    byId = new Map(ME.students.map((s) => [s.id, s]));
    byCode = new Map(ME.students.map((s) => [String(s.code), s]));
    G.date = ME.today;
    try {
      const sv = JSON.parse(store.get(pkey()) || 'null');
      G.pending = sv && sv.date === ME.today && Array.isArray(sv.items) ? sv.items.filter((p) => byId.has(p.id)) : [];
      if (G.pending.length) toast(`กู้รายการที่ค้างไว้ ${G.pending.length} รายการ`);
    } catch { G.pending = []; }
    app.innerHTML = `
      <div class="gt" data-m="${G.mode || 'ก'}">
        <header class="gt-hd">
          <div class="gt-brand"><b>เช็คกักแถว · มาสาย</b><small>${esc(state.me?.user.display_name || '')} · ${esc(state.settings?.school?.name || '')}</small></div>
          <div class="gt-hr"><span class="gt-chip" id="gtBand">--:--</span><button type="button" class="gt-chip" id="gtSync">พร้อมใช้งาน</button></div>
        </header>
        ${ME.dash ? '<div class="gt-tabs" id="gtTabs"><button type="button" data-t="C" class="on">เช็ค</button><button type="button" data-t="D">สรุปภาพรวม</button></div>' : ''}
        <section id="gtCheck">
          <div class="gt-bar"><button type="button" class="gt-mode" id="gtMode"></button>
            ${ME.backdate ? `<input type="date" id="gtDate" value="${G.date}" max="${ME.today}" min="${ME.term.starts_on}">` : ''}
            <span class="gt-rule" id="gtRule"></span></div>
          <div id="gtPick"></div>
          <div class="gt-disp" id="gtDisp"><input id="gtQ" readonly inputmode="none" placeholder="กดตัวเลขรหัสนักเรียน" aria-label="รหัสนักเรียน"><button type="button" class="gt-clr" id="gtClr" aria-label="ล้างรหัส">✕</button></div>
          <div class="gt-pad" id="gtPad">
            ${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => `<button type="button" data-k="${k}">${k}</button>`).join('')}
            <button type="button" class="fn" data-k="C">ล้าง</button><button type="button" data-k="0">0</button><button type="button" class="fn" data-k="B">⌫</button>
            <button type="button" class="ok wide" data-k="E">OK</button>
          </div>
          <div class="gt-sw"><button type="button" class="link" id="gtSw">ค้นด้วยชื่อ</button></div>
          <div class="gt-ttl">รายการรอบันทึก <span id="gtPcnt">0 คน</span></div>
          <div class="gt-pl" id="gtPlist"></div>
          <div class="gt-ttl">บันทึกแล้ววันนี้ <span id="gtScnt"></span></div>
          <div class="gt-pl" id="gtSlist"></div>
        </section>
        <section id="gtDash" hidden></section>
      </div>
      <div class="gt-save" id="gtSave"><div><div class="cnt">รอบันทึก<b id="gtN">0</b></div><button type="button" class="ghost" id="gtClear">ล้าง</button><button type="button" id="gtGo" disabled>บันทึก</button></div></div>
      <div class="gt-modal" id="gtModePick" hidden><div class="mbox"><h2>วันนี้ทำหน้าที่อะไร?</h2><p>เลือกครั้งเดียว หน้าจอจะแสดงเฉพาะโหมดนั้น เปลี่ยนได้ที่ป้ายด้านบน</p>
        <button type="button" data-t="ก" class="mk1"><b>ก</b>กักแถว<small>เข้าโรงเรียนช่วงเสาธง แต่ไม่ทันเข้าแถว · หัก 1 คะแนน</small></button>
        <button type="button" data-t="ส" class="mk2"><b>ส</b>มาสาย<small>มาถึงหลัง ${esc(ME.times.late_start)} น. · หัก 2 คะแนน</small></button></div></div>`;
    const tick = () => {
      const el = $('#gtBand');
      if (!el) return clearInterval(timer);
      const b = band();
      el.className = 'gt-chip b' + Math.max(b, 0);
      el.textContent = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' }) + ' · ' + (b < 0 ? 'ก่อนเข้าแถว' : b === 0 ? 'ช่วงเสาธง → ก' : b === 1 ? 'หลังเสาธง' : 'ช่วงมาสาย → ส');
    };
    const timer = setInterval(tick, 20000);
    tick();
    const setMode = (m) => { G.mode = m; store.set('gt_mode', m); document.querySelector('.gt').dataset.m = m; G.typed = ''; G.cfm = 0; $('#gtQ').value = ''; render(); };
    if (!G.mode) { G.mode = band() >= 2 ? 'ส' : 'ก'; $('#gtModePick').hidden = false; }
    $('#gtModePick').onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; $('#gtModePick').hidden = true; setMode(b.dataset.t); };
    $('#gtMode').onclick = () => { $('#gtModePick').hidden = false; };
    $('#gtSync').onclick = loadDay;
    $('#gtDate') && ($('#gtDate').onchange = (e) => {
      if (G.pending.length) { toast('ล้างรายการรอบันทึกเดิม เพราะเปลี่ยนวันที่'); G.pending = []; }
      G.date = e.target.value || ME.today; persist(); loadDay();
    });
    $('#gtPad').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const k = b.dataset.k;
      if (k === 'E') return okPick();
      if (k === 'C') G.typed = ''; else if (k === 'B') G.typed = G.typed.slice(0, -1); else if (G.typed.length < 12) G.typed += k;
      $('#gtQ').value = G.typed;
      try { navigator.vibrate?.(8); } catch {}
      render();
    };
    $('#gtClr').onclick = () => { G.typed = ''; $('#gtQ').value = ''; if (G.nameMode) $('#gtQ').focus(); render(); };
    $('#gtQ').oninput = () => { if (G.nameMode) render(); };
    $('#gtQ').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); okPick(); } };
    $('#gtSw').onclick = () => {
      G.nameMode = !G.nameMode; G.typed = '';
      const q = $('#gtQ');
      q.value = ''; q.readOnly = !G.nameMode; q.inputMode = G.nameMode ? 'text' : 'none';
      q.placeholder = G.nameMode ? 'พิมพ์ชื่อหรือรหัส' : 'กดตัวเลขรหัสนักเรียน';
      $('#gtSw').textContent = G.nameMode ? 'ใช้ปุ่มตัวเลข' : 'ค้นด้วยชื่อ';
      $('#gtPad').hidden = G.nameMode;
      if (G.nameMode) q.focus();
      render();
    };
    $('#gtPick').onclick = (e) => {
      const mk = e.target.closest('[data-mk]');
      if (mk) return cfPick(mk.dataset.mk);
      const c = e.target.closest('[data-id]');
      if (c) { G.cfm = Number(c.dataset.id); if (e.target.closest('.go')) cfPick(G.mode); else render(); }
    };
    $('#gtPlist').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const id = Number(b.closest('[data-id]').dataset.id);
      const p = G.pending.find((q) => q.id === id);
      if (b.dataset.act === 'del') G.pending = G.pending.filter((q) => q.id !== id);
      else if (b.dataset.act === 'cyc' && p.mark) {
        const alt = p.mark === 'ก' ? 'ส' : 'ก';
        if (alt === 'ก' && G.dayMap[id] === 'ส') toast('คนนี้เป็น ส แล้ว เปลี่ยนเป็น ก ไม่ได้'); else p.mark = alt;
      }
      persist(); render();
    };
    $('#gtSlist').onclick = (e) => {
      const b = e.target.closest('[data-act="rm"]');
      if (!b) return;
      const id = Number(b.closest('[data-id]').dataset.id);
      if (!G.pending.some((p) => p.id === id)) G.pending.push({ id, mark: '' });
      persist(); render();
      toast('เพิ่มในรายการแล้ว (ลบ) กดบันทึกเพื่อยืนยัน');
    };
    $('#gtClear').onclick = async () => { if (G.pending.length && !(await askBox('ล้างรายการที่รอบันทึกทั้งหมด?'))) return; G.pending = []; persist(); render(); };
    $('#gtGo').onclick = save;
    $('#gtTabs') && ($('#gtTabs').onclick = (e) => {
      const b = e.target.closest('[data-t]');
      if (!b) return;
      G.tab = b.dataset.t;
      $('#gtTabs').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      $('#gtCheck').hidden = G.tab !== 'C';
      $('#gtSave').hidden = G.tab !== 'C';
      $('#gtDash').hidden = G.tab !== 'D';
      if (G.tab === 'D') dash();
    });
    leave = (e) => { if (G.pending.length) { e.preventDefault(); e.returnValue = ''; } };
    addEventListener('beforeunload', leave);
    $('#gtMode').textContent = '';
    render();
    await loadDay();
  };

  async function loadDay() {
    $('#gtSync').textContent = 'กำลังซิงค์…';
    const d = await GET(`/api/gate/day?date=${G.date}`);
    G.dayMap = d.map; G.dayAt = d.at;
    $('#gtSync').textContent = 'พร้อมใช้งาน';
    render();
  }
  const pm = (id) => G.pending.find((p) => p.id === id)?.mark;
  function statusOf(s, mode = G.mode) {
    const p = pm(s.id);
    const d = G.dayMap[s.id];
    if (p !== undefined && p !== '') return { t: p === mode ? 'อยู่ในรายการรอบันทึกแล้ว' : 'อยู่ในรายการเป็น ' + p, c: 'warn', block: false, in: true };
    if (d === mode) return { t: `✓ บันทึก ${d} ของวันนี้ไว้แล้ว`, c: 'ok', block: true };
    if (d === 'ส' && mode === 'ก') return { t: 'เป็น ส แล้ว (ก ไม่เขียนทับ ส)', c: 'warn', block: true };
    if (d) return { t: `วันนี้บันทึกเป็น ${d} แล้ว จะเปลี่ยนเป็น ${mode}`, c: 'warn', block: false };
    return { t: 'ยังไม่มีบันทึกวันนี้', c: '', block: false };
  }
  function matches() {
    const v = (G.nameMode ? $('#gtQ').value : G.typed).trim().toLowerCase();
    if (!v) return [];
    if (!G.nameMode) {
      const ex = byCode.get(v);
      if (ex) return [ex];
      if (v.length < 2) return [];
      const all = ME.students.filter((s) => String(s.code).includes(v));
      return all.filter((s) => String(s.code).endsWith(v)).concat(all.filter((s) => !String(s.code).endsWith(v)));
    }
    if (v.length < 2) return [];
    return ME.students.filter((s) => `${s.name} ${s.code} ${s.room}`.toLowerCase().includes(v));
  }
  const phone = () => matchMedia('(max-width:760px)').matches;
  function renderPick() {
    const box = $('#gtPick');
    if (G.cfm) {
      const s = byId.get(G.cfm);
      const st = statusOf(s);
      $('#gtPad').hidden = true; $('#gtDisp').hidden = true;
      box.className = 'cf';
      box.innerHTML = `<div class="gt-big">${ph(s, 'big')}<div class="nm">${esc(s.name)}</div><div class="sub">ห้อง ${esc(s.room)} · เลขที่ ${esc(s.no ?? '-')} · ${esc(s.code)}</div>
        <div class="st ${st.c}">${esc(st.t)}</div><div class="chk">👀 ดูหน้าให้ตรงกับนักเรียนที่อยู่ตรงหน้า แล้วเลือก</div>
        <div class="gt-cfb"><button type="button" data-mk="ก" class="k">ก · กักแถว</button><button type="button" data-mk="ส" class="s">ส · มาสาย</button></div>
        <button type="button" class="ghost gt-x" data-mk="x">ไม่ใช่คนนี้ / ยกเลิก</button></div>`;
      return;
    }
    box.className = '';
    $('#gtDisp').hidden = false;
    $('#gtPad').hidden = G.nameMode;
    const all = matches();
    const max = phone() && !G.nameMode ? 1 : G.nameMode ? 6 : 2;
    if (!all.length) {
      const q = G.nameMode ? $('#gtQ').value.trim() : G.typed;
      box.innerHTML = q && (G.nameMode ? q.length >= 2 : true) ? `<div class="gt-empty">ไม่พบนักเรียนที่ตรงกับ “${esc(q)}”</div>` : '<div class="gt-hint">กดเลขประจำตัวนักเรียน แล้วแตะชื่อ หรือกด OK</div>';
      return;
    }
    box.innerHTML = all.slice(0, max).map((s) => {
      const st = statusOf(s);
      return `<div class="gt-row ${st.block ? 'dim' : ''} ${st.in ? 'in' : ''}" data-id="${s.id}">${ph(s, 'w64')}<div class="t"><div class="nm">${esc(s.name)}</div><div class="sub">ห้อง ${esc(s.room)} · เลขที่ ${esc(s.no ?? '-')} · ${esc(s.code)}</div><div class="st ${st.c}">${esc(st.t)}</div></div>
        <div class="go">${st.block ? 'มีแล้ว' : st.in ? 'ในรายการ' : '+ ' + G.mode}</div></div>`;
    }).join('') + (all.length > max ? `<div class="gt-hint">ยังมีอีก ${all.length - max} คน — กดตัวเลขเพิ่มให้ครบ</div>` : '');
  }
  function okPick() {
    const all = matches();
    const q = (G.nameMode ? $('#gtQ').value : G.typed).trim();
    const s = all.find((x) => String(x.code) === q) || (all.length === 1 ? all[0] : null);
    if (!s) return toast(all.length ? 'มีหลายคน — แตะเลือกจากรายการด้านบน' : 'ไม่พบนักเรียน');
    G.cfm = s.id;
    render();
    scrollTo({ top: 0 });
  }
  function cfPick(mk) {
    const s = byId.get(G.cfm);
    if (!s || mk === 'x') { G.cfm = 0; G.typed = ''; $('#gtQ').value = ''; return render(); }
    const st = statusOf(s, mk);
    if (st.block) return toast(st.t);
    const i = G.pending.findIndex((p) => p.id === s.id);
    if (i > -1) G.pending[i].mark = mk; else G.pending.push({ id: s.id, mark: mk });
    toast(`${label(mk)} · ${s.name.replace(PREFIX, '')}`);
    try { navigator.vibrate?.(20); } catch {}
    G.cfm = 0; G.typed = ''; $('#gtQ').value = '';
    persist(); render();
  }
  function render() {
    if (!ME || !$('#gtPick')) return;
    const m = G.mode || 'ก';
    $('#gtMode').textContent = (m === 'ก' ? 'ก · กักแถว (−1)' : 'ส · มาสาย (−2)') + '  ⇄ เปลี่ยน';
    $('#gtRule').textContent = m === 'ก'
      ? `ก = เข้าโรงเรียนช่วงเสาธง ${ME.times.flag_start}-${ME.times.flag_end} แต่ไม่ทันแถว`
      : `ส = มาถึงหลัง ${ME.times.late_start} น.`;
    renderPick();
    $('#gtPcnt').textContent = `${G.pending.length} คน`;
    $('#gtPlist').innerHTML = G.pending.length ? G.pending.slice().reverse().map((p) => {
      const s = byId.get(p.id);
      return `<div class="gt-pi" data-id="${p.id}">${ph(s, 'w44')}<div class="t"><b>${esc(s.name)}</b><small>${esc(s.room)} · เลขที่ ${esc(s.no ?? '-')}</small></div>
        <button type="button" class="mk ${p.mark === 'ก' ? 'k' : p.mark === 'ส' ? 's' : 'd'}" data-act="cyc" title="แตะเพื่อสลับ ก/ส">${p.mark || 'ลบ'}</button><button type="button" class="x" data-act="del" aria-label="เอาออก">✕</button></div>`;
    }).join('') : '<div class="gt-empty">ยังไม่มีรายการ</div>';
    const saved = Object.keys(G.dayMap).map(Number).map((id) => byId.get(id)).filter(Boolean)
      .sort((a, b) => String(a.room).localeCompare(String(b.room), 'th', { numeric: true }) || (a.no || 0) - (b.no || 0));
    const nk = saved.filter((s) => G.dayMap[s.id] === 'ก').length;
    $('#gtScnt').textContent = `${saved.length} คน (ก ${nk} · ส ${saved.length - nk})${G.date !== ME.today ? ' · ' + thShort(G.date) : ''}`;
    $('#gtSlist').innerHTML = saved.length ? saved.map((s) => `<div class="gt-pi" data-id="${s.id}">${ph(s, 'w44')}<div class="t"><b>${esc(s.name)}</b><small>${esc(s.room)} · เลขที่ ${esc(s.no ?? '-')}${G.dayAt[s.id] && G.dayAt[s.id] !== '-' ? ' · ' + esc(G.dayAt[s.id]) + ' น.' : ''}</small></div>
      <span class="mk ${G.dayMap[s.id] === 'ก' ? 'k' : 's'}">${G.dayMap[s.id]}</span>${pm(s.id) === '' ? '<span class="mk d">รอลบ</span>' : '<button type="button" class="x" data-act="rm" title="ลบ (แจ้งผิด)">ลบ</button>'}</div>`).join('') : '<div class="gt-empty">ยังไม่มีการบันทึก</div>';
    $('#gtN').textContent = G.pending.length;
    const b = $('#gtGo');
    b.disabled = !G.pending.length;
    b.textContent = G.pending.length ? `บันทึก ${G.pending.length} รายการ` : 'ยังไม่มีรายการ';
  }
  let saving = false;
  async function save() {
    if (saving || !G.pending.length) return;
    saving = true;
    const b = $('#gtGo');
    b.disabled = true; b.textContent = 'กำลังบันทึก…';
    try {
      const r = await api('POST', '/api/gate/save', { date: G.date, items: G.pending.map((p) => ({ student_id: p.id, mark: p.mark })) });
      G.pending = G.pending.filter((p) => r.skipped.includes(p.id));
      persist();
      toast.err(r.message);
      await loadDay();
    } catch (err) {
      toast.err(err.message + ' — รายการยังอยู่ กดบันทึกใหม่ได้');
    } finally {
      saving = false;
      render();
    }
  }

  // ---------- Dashboard ----------
  async function dash() {
    const box = $('#gtDash');
    const R = { r: store.get('gt_rng') || '7' };
    box.innerHTML = `<div class="card row noprint gt-dbar">
        <div><label>ช่วงเวลา</label><select id="gdR"><option value="0">วันนี้</option><option value="7">7 วันล่าสุด</option><option value="month">เดือนนี้</option><option value="term">ทั้งภาคเรียน</option></select></div>
      </div><div id="gdOut"><p class="muted">กำลังโหลด…</p></div>`;
    $('#gdR').value = R.r;
    const load = async () => {
      const to = ME.today;
      const from = R.r === '0' ? to : R.r === '7' ? addDays(to, -6) : R.r === 'month' ? to.slice(0, 8) + '01' : ME.term.starts_on;
      const d = await GET(`/api/gate/summary?from=${from}&to=${to}`);
      const k = d.rows.filter((r) => r.mark === 'ก').length;
      const s = d.rows.length - k;
      const people = new Map();
      for (const r of d.rows) { const p = people.get(r.student_id) || { ...r, k: 0, s: 0 }; p[r.mark === 'ก' ? 'k' : 's']++; people.set(r.student_id, p); }
      const days = [...new Set(d.rows.map((r) => r.on_date))].sort();
      const grades = {};
      for (const r of d.rows) { const g = String(r.room || '').split('/')[0] || '-'; (grades[g] ||= { k: 0, s: 0 })[r.mark === 'ก' ? 'k' : 's']++; }
      const max = Math.max(1, ...Object.values(grades).map((g) => g.k + g.s));
      const rep = [...people.values()].filter((p) => p.k + p.s >= 3).sort((a, b) => b.k + b.s - (a.k + a.s));
      $('#gdOut').innerHTML = `<div id="gdCap">
        <div class="gb-caphd"><b>สรุปกักแถว / มาสาย</b><small>${esc(state.settings?.school?.name || '')} · ${esc(thShort(from))} – ${esc(thShort(to))}</small></div>
        <div class="gb-stats">
          <div class="gb-stat gt-k"><span>ก</span><b>${k}</b><small>กักแถว (ครั้ง)</small></div>
          <div class="gb-stat gt-s"><span>ส</span><b>${s}</b><small>มาสาย (ครั้ง)</small></div>
          <div class="gb-stat"><span>👥</span><b>${people.size}</b><small>นักเรียน (คน)</small></div>
          <div class="gb-stat bad"><span>⚠️</span><b>${rep.length}</b><small>ซ้ำ 3 ครั้งขึ้นไป</small></div>
        </div>
        <div class="card"><h3>รายระดับชั้น</h3>${Object.keys(grades).sort((a, b) => a.localeCompare(b, 'th', { numeric: true })).map((g) => `
          <div class="gt-brow"><span>${esc(g)}</span><span class="tr"><i class="k" style="width:${(grades[g].k / max) * 100}%"></i><i class="s" style="width:${(grades[g].s / max) * 100}%"></i></span><b>ก ${grades[g].k} · ส ${grades[g].s}</b></div>`).join('') || '<p class="muted small">ไม่มีข้อมูล</p>'}</div>
        ${days.length > 1 ? `<div class="card"><h3>รายวัน</h3><div class="gt-cols">${days.map((dd) => { const kk = d.rows.filter((r) => r.on_date === dd && r.mark === 'ก').length; const ss = d.rows.filter((r) => r.on_date === dd && r.mark === 'ส').length; const mx = Math.max(1, ...days.map((x) => d.rows.filter((r) => r.on_date === x).length)); return `<div class="col" title="${esc(thShort(dd))}: ก ${kk} · ส ${ss}"><div class="st"><div class="ss" style="height:${(ss / mx) * 100}%"></div><div class="sk" style="height:${(kk / mx) * 100}%"></div></div><small>${esc(thShort(dd).split(' ').slice(0, 2).join(' '))}</small></div>`; }).join('')}</div><p class="tiny muted">ส้ม = กักแถว · แดง = มาสาย</p></div>` : ''}
        <div class="card"><h3>นักเรียนที่ต้องติดตาม (3 ครั้งขึ้นไปในช่วงนี้)</h3>${rep.length ? `<div class="scroll"><table><thead><tr><th>ชื่อ</th><th>ห้อง</th><th class="num">ก</th><th class="num">ส</th><th class="num">รวม</th></tr></thead><tbody>${rep.map((p) => `<tr><td><a href="#/student/${p.student_id}">${esc(p.name)}</a></td><td>${esc(p.room || '')}</td><td class="num">${p.k}</td><td class="num">${p.s}</td><td class="num"><b>${p.k + p.s}</b></td></tr>`).join('')}</tbody></table></div>` : '<p class="ok small">ไม่มี</p>'}</div>
      </div>${xbar('#gdCap', 'สรุปกักแถว มาสาย')}`;
    };
    $('#gdR').onchange = (e) => { R.r = e.target.value; store.set('gt_rng', R.r); load(); };
    await load();
  }
}
