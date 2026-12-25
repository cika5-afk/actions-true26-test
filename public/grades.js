// คะแนนและ ปพ.5 (แทน EClassRoom เดิม) — หน้าตาแบบแอป Actions เดิม: การ์ด แท็บ รายการ ป้ายสถานะ
// ครู: รายวิชาของฉัน → กรอกคะแนน / ตั้งค่าช่องคะแนน / คุณลักษณะ อ่านคิดเขียน / ปพ.5 (PDF รูปภาพ) / นำเข้าไฟล์
// หัวหน้ากลุ่มสาระ งานวัดผล ผู้บริหาร: ตรวจ เห็นชอบ อนุมัติ ส่งคืน อนุมัติแก้ผล · ครูประจำชั้น: สรุปผลรายห้อง
// นักเรียน/ผู้ปกครอง: ผลการเรียน

const STATUS = { draft: ['ยังไม่ส่ง', ''], submitted: ['รอหัวหน้ากลุ่มสาระ', 'warn'], endorsed: ['รองานวัดผลอนุมัติ', 'warn'], approved: ['อนุมัติแล้ว', 'good'] };
const KIND = { basic: 'พื้นฐาน', additional: 'เพิ่มเติม', activity: 'กิจกรรมพัฒนาผู้เรียน' };
const PART = { before_mid: 'ก่อนกลางภาค', mid: 'กลางภาค', after_mid: 'หลังกลางภาค', final: 'ปลายภาค' };
const LEVEL = ['ไม่ผ่าน', 'ผ่าน', 'ดี', 'ดีเยี่ยม'];
const BAD = ['0', 'ร', 'มส', 'มผ'];
const gradeCls = (g) => (BAD.includes(g) ? 'bad' : g === 'ผ' || Number(g) >= 3 ? 'good' : g ? 'info' : '');

export function install(x) {
  const { pages, api, GET, $, esc, toast, onSubmit, state, app, xbar, parseCSV, downloadCSV } = x;
  const roles = () => state.me?.user.roles || [];
  const has = (...r) => roles().includes('admin') || r.some((k) => roles().includes(k));
  const pill = ([t, c]) => `<span class="pill ${c}">${esc(t)}</span>`;
  const gpill = (g) => (g ? `<span class="pill ${gradeCls(g)}">${esc(g)}</span>` : '<span class="muted">-</span>');
  const tabs = (base, cur, list, key = 't') => `<div class="tabs noprint">${list.filter((t) => t[2] !== false).map(([k, t, , n]) => `<a href="${base}${base.includes('?') ? '&' : '?'}${key}=${k}" class="${k === cur ? 'on' : ''}">${t}${n ? ` <b>${n}</b>` : ''}</a>`).join('')}</div>`;
  const reload = () => dispatchEvent(new HashChangeEvent('hashchange'));
  const num = (v) => (v == null || v === '' ? '' : String(Math.round(v * 100) / 100));
  const school = () => state.settings?.school?.name || '';
  const sheet = (html) => {
    const bg = document.createElement('div');
    bg.className = 'sheet-bg';
    bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
    bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
    document.body.appendChild(bg);
    return bg;
  };
  const gradeOf = (total, scale) => { for (const [min, g] of scale) if (total >= min) return g; return '0'; };

  // =====================================================================================
  // ครู: รายการรายวิชา
  // =====================================================================================
  pages.grades = async (params, id) => {
    if (id) return course(Number(id), params);
    const head = has('subject_head'), appr = has('measurement', 'registrar', 'director');
    const t = params.get('t') || 'mine';
    if (t === 'class') return classPage(params);
    const scope = t === 'review' ? 'review' : t === 'all' ? 'all' : 'mine';
    const [d, rv] = await Promise.all([GET(`/api/grades/courses?scope=${scope}`), head || appr ? GET('/api/grades/courses?scope=review') : null]);
    app.innerHTML = `<h1>คะแนน ปพ.5</h1>
      <p class="muted small">ภาคเรียน ${d.term.term_no}/${d.term.year_be} · รายวิชาสร้างจากตารางสอน · เวลาเรียนดึงจากการเช็คชื่อรายคาบ</p>
      ${tabs('#/grades', t, [['mine', 'รายวิชาของฉัน'], ['review', 'รอตรวจ', head || appr, rv?.rows.length], ['all', 'ทั้งหมด', head || appr], ['class', 'สรุปรายห้อง']])}
      ${scope === 'all' ? `<div class="stats">${Object.entries(STATUS).map(([k, [lb]]) => `<div class="stat"><div class="v">${d.counts[k] || 0}</div><div class="k">${lb}</div></div>`).join('')}</div>` : ''}
      ${scope === 'all' && appr ? `<div class="card row noprint" style="gap:8px;flex-wrap:wrap"><span class="grow small">ไฟล์ Excel สำหรับกรอก SGS ทุกรายวิชา (หนึ่งแผ่นต่อรายวิชา)</span>
        <select id="gSgsG" aria-label="ระดับชั้น"><option value="">ทั้งโรงเรียน</option>${[...new Map(d.rows.map((c) => [c.grade_code, c.grade_label])).entries()].map(([k, l]) => `<option value="${esc(k)}">${esc(l)}</option>`).join('')}</select>
        <a class="btn soft" data-sgs="1" href="/api/grades/sgs.xlsx?approved=1">เฉพาะที่อนุมัติแล้ว</a><a class="btn ghost" data-sgs="0" href="/api/grades/sgs.xlsx">ทุกรายวิชา</a></div>` : ''}
      <div class="card">${d.rows.length ? `<ul class="list">${d.rows.map((c) => `<li><span class="grow"><a href="#/grades/${c.id}"><b>${esc(c.code)} ${esc(c.name)}</b></a> · ${esc(c.room)}<br>
          <span class="tiny muted">${esc(KIND[c.kind])}${c.credits ? ` · ${num(c.credits)} หน่วยกิต` : ''}${c.hours ? ` · ${c.hours} ชม.` : ''}${scope !== 'mine' ? ` · ${esc(c.teacher || '')}` : ''}</span>
          ${c.status === 'draft' && c.status_note ? `<br><span class="tiny err">ส่งคืน: ${esc(c.status_note)}</span>` : ''}</span>
          ${c.fix_pending ? pill([`ขอแก้ผล ${c.fix_pending}`, 'warn']) : ''}${pill(STATUS[c.status])}
          <a class="btn soft" href="#/grades/${c.id}">${scope === 'mine' && c.status === 'draft' ? 'กรอกคะแนน' : 'เปิด'}</a></li>`).join('')}</ul>`
        : `<p class="empty">${scope === 'mine' ? 'ยังไม่มีรายวิชาที่สอนในตารางสอนภาคเรียนนี้' : scope === 'review' ? 'ไม่มีรายวิชารอตรวจ' : 'ยังไม่มีรายวิชา'}</p>`}</div>`;
    const gs = scope === 'all' && appr ? $('#gSgsG') : null;
    if (gs) gs.onchange = () => app.querySelectorAll('[data-sgs]').forEach((a) => {
      const q = new URLSearchParams(); if (a.dataset.sgs === '1') q.set('approved', '1'); if (gs.value) q.set('grade', gs.value);
      a.href = `/api/grades/sgs.xlsx${q.toString() ? `?${q}` : ''}`;
    });
  };

  // =====================================================================================
  // รายวิชาเดียว
  // =====================================================================================
  async function course(id, params) {
    const d = await GET(`/api/grades/courses/${id}`);
    const c = d.course;
    const s = params.get('s') || (d.can_edit ? 'scores' : 'pp5');
    const bad = (d.dist['0'] || 0) + (d.dist['ร'] || 0) + (d.dist['มส'] || 0) + (d.dist['มผ'] || 0);
    app.innerHTML = `<p class="noprint"><a href="#/grades${d.is_teacher ? '' : '?t=review'}">← คะแนน ปพ.5</a></p>
      <h1>${esc(c.code)} ${esc(c.name)}</h1>
      <div class="card"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px">
        <span>ห้อง <b>${esc(c.room)}</b> · ${esc(KIND[c.kind])}${c.credits ? ` · ${num(c.credits)} หน่วยกิต` : ''}${c.hours ? ` · ${c.hours} ชม.` : ''}<br>
        <span class="tiny muted">ครูผู้สอน ${esc(c.teacher || '-')} · เช็คชื่อแล้ว ${d.held} คาบ · เกณฑ์เวลาเรียน ${d.rules.min_att}%${d.rules.count_leave ? ' (นับลา/ป่วยเป็นเวลาเรียน)' : ''}</span></span>
        ${pill(STATUS[c.status])}</div>
        ${c.status_note ? `<p class="small ${c.status === 'draft' ? 'err' : 'muted'}">หมายเหตุผู้ตรวจ: ${esc(c.status_note)}</p>` : ''}
        <div class="stats">${['4', '3.5', '3', '2.5', '2', '1.5', '1', '0', 'ร', 'มส', 'ผ', 'มผ'].filter((g) => d.dist[g]).map((g) => `<div class="stat"><div class="v">${d.dist[g]}</div><div class="k">${g === 'ร' || g === 'มส' || g === 'ผ' || g === 'มผ' ? g : 'เกรด ' + g}</div></div>`).join('')}</div>
        <div class="row noprint" style="flex-wrap:wrap;gap:8px">
          ${d.can_submit ? '<button class="good" id="gSub">ส่งผลการเรียน</button>' : ''}
          ${d.can_endorse ? '<button class="good" id="gEnd">เห็นชอบ</button>' : ''}
          ${d.can_approve ? '<button class="good" id="gApp">อนุมัติผลการเรียน</button>' : ''}
          ${d.can_return ? '<button class="ghost" id="gRet">ส่งคืนให้แก้</button>' : ''}
        </div></div>
      ${tabs(`#/grades/${id}`, s, [['scores', 'คะแนน'], ['traits', 'คุณลักษณะ/อ่านคิดเขียน', c.kind !== 'activity'], ['setup', 'ตั้งค่าคะแนน', d.is_teacher], ['import', 'นำเข้า/ใบกรอก', d.can_edit], ['pp5', 'ปพ.5'], ['fix', 'แก้ 0/ร/มส', c.status === 'approved', d.students.filter((x) => x.fix?.status === 'pending').length]], 's')}
      <div id="gPane"></div>`;
    const pane = $('#gPane');
    const decide = (action, title, needNote) => {
      const sh = sheet(`<h3>${esc(title)}</h3><form><label>หมายเหตุ${needNote ? ' (จำเป็น)' : ''}</label><textarea name="note" rows="2" maxlength="300" ${needNote ? 'required' : ''}></textarea>
        <div class="actions"><button type="submit" class="${action === 'return' ? 'danger' : 'good'}">${esc(title)}</button><button type="button" class="ghost" data-x>ปิด</button></div></form>`);
      sh.querySelector('[data-x]').onclick = () => sh.remove();
      onSubmit(sh.querySelector('form'), async (f) => { await api('POST', `/api/grades/courses/${id}/review`, { action, note: f.note || '' }); sh.remove(); toast('บันทึกแล้ว'); reload(); });
    };
    if ($('#gSub')) $('#gSub').onclick = async () => {
      const incomplete = d.students.filter((x) => x.grade === 'ร' && !x.incomplete).length;
      if (!(await askBox(`ส่งผลการเรียน ${c.code} ห้อง ${c.room}${bad ? `\nมีผล 0/ร/มส รวม ${bad} คน` : ''}${incomplete ? `\nกรอกคะแนนไม่ครบ ${incomplete} คน (จะได้ ร)` : ''}\nส่งแล้วแก้ไม่ได้จนกว่าผู้ตรวจจะส่งคืน`))) return;
      try { await api('POST', `/api/grades/courses/${id}/submit`, { confirm_incomplete: true }); toast('ส่งผลการเรียนแล้ว'); reload(); } catch (e) { toast.err(e.message); }
    };
    if ($('#gEnd')) $('#gEnd').onclick = () => decide('endorse', 'เห็นชอบ', false);
    if ($('#gApp')) $('#gApp').onclick = () => decide('approve', 'อนุมัติผลการเรียน', false);
    if ($('#gRet')) $('#gRet').onclick = () => decide('return', 'ส่งคืนให้แก้', true);
    const fn = { scores, traits, setup, import: importPane, pp5, fix }[s] || scores;
    fn(pane, d, id);
  }

  // ---------- กรอกคะแนน ----------
  function scores(pane, d, id) {
    const c = d.course, ed = d.can_edit, its = d.items;
    if (c.kind === 'activity') {
      pane.innerHTML = `<div class="card"><p class="muted small">กิจกรรมพัฒนาผู้เรียนประเมินเป็น ผ/มผ จากเวลาเข้าร่วม (เกณฑ์ ${d.rules.min_att}%) · ติ๊ก "มผ" ให้คนที่ไม่ผ่านด้วยเหตุอื่น</p>
        <div class="scroll"><table><thead><tr><th>เลขที่</th><th>ชื่อ-สกุล</th><th class="num">เข้าร่วม</th><th class="num">%</th><th>มผ</th><th>ผล</th></tr></thead><tbody>
        ${d.students.map((p) => `<tr><td>${esc(p.no ?? '')}</td><td>${esc(p.name)}</td><td class="num">${p.att.attended}/${p.att.held}</td><td class="num">${p.att.pct ?? '-'}</td>
          <td><input type="checkbox" data-inc="${p.id}" ${p.incomplete ? 'checked' : ''} ${ed ? '' : 'disabled'}></td><td>${gpill(p.final)}</td></tr>`).join('')}</tbody></table></div>
        ${ed ? '<div class="actions"><button id="gSave">บันทึก</button></div>' : ''}</div>`;
      if ($('#gSave')) $('#gSave').onclick = async () => {
        const rows = [...pane.querySelectorAll('[data-inc]')].map((el) => ({ student_id: Number(el.dataset.inc), incomplete: el.checked }));
        await api('PUT', `/api/grades/courses/${id}/scores`, { rows }); toast('บันทึกแล้ว'); reload();
      };
      return;
    }
    const maxSum = d.max_sum;
    pane.innerHTML = `<div class="card">
      ${Math.abs(maxSum - 100) > 0.001 ? `<p class="err small">คะแนนเต็มรวม ${num(maxSum)} ยังไม่ใช่ 100 ไปที่ "ตั้งค่าคะแนน" เพื่อปรับก่อนส่ง</p>` : ''}
      <p class="muted small">${ed ? 'กรอกแล้วกด Enter เลื่อนลง · ช่องว่าง = ยังไม่มีคะแนน (ผลเป็น ร) · ' : ''}เวลาเรียนต่ำกว่า ${d.rules.min_att}% ได้ มส. อัตโนมัติ</p>
      <div class="scroll"><table class="gtab"><thead><tr><th>เลขที่</th><th>ชื่อ-สกุล</th>${its.map((i) => `<th class="num" title="${esc(PART[i.part])}">${esc(i.label)}<br><span class="tiny muted">${num(i.max_score)}</span></th>`).join('')}
        <th class="num">รวม<br><span class="tiny muted">100</span></th><th class="num">เวลาเรียน</th><th>ร</th><th>เกรด</th></tr></thead><tbody>
      ${d.students.map((p, r) => `<tr data-row="${p.id}"><td>${esc(p.no ?? '')}</td><td class="nm">${esc(p.name)}</td>
        ${its.map((i, k) => `<td class="num">${ed ? `<input class="sc" type="number" inputmode="decimal" min="0" max="${i.max_score}" step="0.5" data-s="${p.id}" data-i="${i.id}" data-r="${r}" data-k="${k}" value="${num(p.scores[i.id])}">` : esc(num(p.scores[i.id]) || '-')}</td>`).join('')}
        <td class="num" data-tot="${p.id}"><b>${p.total == null ? '-' : num(p.total)}</b></td>
        <td class="num ${p.att.pct != null && p.att.pct < d.rules.min_att ? 'err' : ''}">${p.att.pct == null ? '-' : p.att.pct + '%'}</td>
        <td><input type="checkbox" data-inc="${p.id}" ${p.incomplete ? 'checked' : ''} ${ed ? '' : 'disabled'} title="ร = ไม่มีผลการประเมินบางส่วน"></td>
        <td data-g="${p.id}">${gpill(p.final)}</td></tr>`).join('')}</tbody></table></div>
      ${ed ? '<div class="actions"><button id="gSave">บันทึกคะแนน</button><span class="tiny muted" id="gDirty"></span></div>' : ''}</div>`;
    if (!ed) return;
    const dirty = new Set();
    const by = (sid) => d.students.find((p) => p.id === sid);
    const recalc = (sid) => {
      const p = by(sid);
      let sum = 0, n = 0;
      for (const el of pane.querySelectorAll(`input.sc[data-s="${sid}"]`)) if (el.value !== '') { sum += Number(el.value); n++; }
      const tot = n === its.length ? (maxSum === 100 ? sum : (sum * 100) / maxSum) : null;
      const inc = pane.querySelector(`[data-inc="${sid}"]`)?.checked;
      const g = p.att.pct != null && p.att.pct < d.rules.min_att ? 'มส' : inc || tot == null ? 'ร' : gradeOf(tot, d.rules.scale);
      const tEl = pane.querySelector(`[data-tot="${sid}"]`), gEl = pane.querySelector(`[data-g="${sid}"]`);
      if (tEl) tEl.innerHTML = `<b>${tot == null ? '-' : num(tot)}</b>`;
      if (gEl) gEl.innerHTML = gpill(g);
      const de = $('#gDirty'); if (de) de.textContent = `แก้แล้ว ${dirty.size} คน ยังไม่บันทึก`;
    };
    pane.addEventListener('input', (e) => {
      const el = e.target;
      if (el.matches('input.sc')) {
        const max = Number(el.max);
        el.classList[el.value !== '' && (Number(el.value) < 0 || Number(el.value) > max) ? 'add' : 'remove']('bad');
        dirty.add(Number(el.dataset.s)); recalc(Number(el.dataset.s));
      } else if (el.matches('[data-inc]')) { dirty.add(Number(el.dataset.inc)); recalc(Number(el.dataset.inc)); }
    });
    pane.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !e.target.matches('input.sc')) return;
      e.preventDefault();
      const nx = pane.querySelector(`input.sc[data-r="${Number(e.target.dataset.r) + 1}"][data-k="${e.target.dataset.k}"]`);
      if (nx) { nx.focus(); nx.select(); }
    });
    $('#gSave').onclick = async () => {
      if (!dirty.size) return toast('ยังไม่มีการแก้ไข');
      const rows = [...dirty].map((sid) => {
        const sc = {};
        for (const el of pane.querySelectorAll(`input.sc[data-s="${sid}"]`)) sc[el.dataset.i] = el.value === '' ? null : Number(el.value);
        return { student_id: sid, scores: sc, incomplete: !!pane.querySelector(`[data-inc="${sid}"]`)?.checked };
      });
      try { await api('PUT', `/api/grades/courses/${id}/scores`, { rows }); toast(`บันทึกคะแนน ${rows.length} คนแล้ว`); reload(); } catch (e) { toast.err(e.message); }
    };
  }

  // ---------- คุณลักษณะอันพึงประสงค์ / อ่าน คิดวิเคราะห์ เขียน ----------
  function traits(pane, d, id) {
    const ed = d.can_edit;
    const sel = (name, v) => `<select data-t="${name}" ${ed ? '' : 'disabled'}><option value="">-</option>${[3, 2, 1, 0].map((n) => `<option value="${n}" ${v === n ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
    pane.innerHTML = `<div class="card"><p class="muted small">ข้อละ 0–3 (3 ดีเยี่ยม · 2 ดี · 1 ผ่าน · 0 ไม่ผ่าน) · ระดับรวมคิดจากค่าเฉลี่ย 8 ข้อ</p>
      ${ed ? '<div class="row noprint" style="gap:8px;flex-wrap:wrap"><button class="soft" id="gAll3">ตั้งทุกคนทุกข้อ = 3</button><button class="soft" id="gAll2">ตั้งทุกคนทุกข้อ = 2</button></div>' : ''}
      <div class="scroll"><table class="gtab"><thead><tr><th>เลขที่</th><th>ชื่อ-สกุล</th>${d.traits_labels.map((t, i) => `<th class="num" title="${esc(t)}">${i + 1}</th>`).join('')}<th>คุณลักษณะ</th><th>อ่าน คิดวิเคราะห์ เขียน</th></tr></thead><tbody>
      ${d.students.map((p) => `<tr data-tr="${p.id}"><td>${esc(p.no ?? '')}</td><td class="nm">${esc(p.name)}</td>
        ${d.traits_labels.map((_, i) => `<td>${sel('t' + i, p.traits?.[i] ?? null)}</td>`).join('')}
        <td>${p.trait_level == null ? '-' : esc(LEVEL[p.trait_level])}</td><td>${sel('rtw', p.rtw)}</td></tr>`).join('')}</tbody></table></div>
      <ol class="tiny muted">${d.traits_labels.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>
      ${ed ? '<div class="actions"><button id="gSaveT">บันทึก</button></div>' : ''}</div>`;
    if (!ed) return;
    const setAll = (n) => { for (const el of pane.querySelectorAll('select[data-t]')) el.value = String(n); };
    $('#gAll3').onclick = () => setAll(3);
    $('#gAll2').onclick = () => setAll(2);
    $('#gSaveT').onclick = async () => {
      const rows = [...pane.querySelectorAll('tr[data-tr]')].map((tr) => {
        const v = (k) => { const el = tr.querySelector(`select[data-t="${k}"]`); return el && el.value !== '' ? Number(el.value) : null; };
        const t = d.traits_labels.map((_, i) => v('t' + i));
        return { student_id: Number(tr.dataset.tr), traits: t.every((n) => n == null) ? null : t, rtw: v('rtw') };
      });
      try { await api('PUT', `/api/grades/courses/${id}/scores`, { rows }); toast('บันทึกแล้ว'); reload(); } catch (e) { toast.err(e.message); }
    };
  }

  // ---------- ตั้งค่ารายวิชาและช่องคะแนน ----------
  function setup(pane, d, id) {
    const c = d.course, ed = d.can_edit;
    const row = (i) => `<tr data-it="${i.id || ''}"><td><select name="part" ${ed ? '' : 'disabled'}>${Object.entries(PART).map(([k, v]) => `<option value="${k}" ${k === i.part ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
      <td><input name="label" maxlength="60" value="${esc(i.label)}" ${ed ? '' : 'disabled'}></td><td><input name="max" type="number" min="0.5" max="100" step="0.5" value="${num(i.max_score)}" style="width:80px" ${ed ? '' : 'disabled'}></td>
      <td>${ed ? '<button type="button" class="ghost" data-del>ลบ</button>' : ''}</td></tr>`;
    pane.innerHTML = `<form class="card" id="gSet">
      <div class="grid"><div><label>ประเภทรายวิชา</label><select name="kind" ${ed ? '' : 'disabled'}>${Object.entries(KIND).map(([k, v]) => `<option value="${k}" ${k === c.kind ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div><label>หน่วยกิต</label><input name="credits" type="number" min="0" max="20" step="0.5" value="${num(c.credits)}" ${ed ? '' : 'disabled'}></div>
        <div><label>เวลาเรียนตามโครงสร้าง (ชม.)</label><input name="hours" type="number" min="0" max="400" value="${c.hours ?? ''}" ${ed ? '' : 'disabled'}></div></div>
      <label class="row" style="gap:8px;margin-top:10px"><input type="checkbox" name="show" ${c.show_students ? 'checked' : ''}> ให้นักเรียนและผู้ปกครองเห็นคะแนนระหว่างภาค (เกรดขึ้นเมื่ออนุมัติแล้วเท่านั้น)</label>
      ${c.kind !== 'activity' ? `<h3>ช่องคะแนน</h3><p class="muted small">รวมต้องได้ 100 · ลบช่องจะลบคะแนนที่กรอกไว้ในช่องนั้นด้วย</p>
      <div class="scroll"><table><thead><tr><th>ช่วง</th><th>ชื่อช่อง</th><th>เต็ม</th><th></th></tr></thead><tbody id="gItems">${d.items.map(row).join('')}</tbody></table></div>
      <p>รวม <b id="gSum">${num(d.max_sum)}</b> คะแนน</p>
      ${ed ? '<button type="button" class="soft" id="gAdd">+ เพิ่มช่องคะแนน</button>' : ''}` : ''}
      <div class="actions"><button type="submit">บันทึก</button></div>
      ${!ed ? '<p class="tiny muted">ส่งผลการเรียนแล้ว แก้ได้เฉพาะการให้นักเรียนเห็นคะแนน</p>' : ''}</form>`;
    const body = $('#gItems');
    const sum = () => { const el = $('#gSum'); if (el && body) el.textContent = num([...body.querySelectorAll('input[name="max"]')].reduce((a, i) => a + (Number(i.value) || 0), 0)); };
    if ($('#gAdd')) $('#gAdd').onclick = () => { body.insertAdjacentHTML('beforeend', row({ part: 'after_mid', label: 'งาน/แบบฝึก', max_score: 10 })); sum(); };
    if (body) {
      body.addEventListener('click', (e) => { if (e.target.matches('[data-del]')) { e.target.closest('tr').remove(); sum(); } });
      body.addEventListener('input', sum);
    }
    $('#gSet').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      const b = { show_students: f.show.checked };
      if (ed) {
        Object.assign(b, { kind: f.kind.value, credits: f.credits.value, hours: f.hours.value });
        if (body) b.items = [...body.querySelectorAll('tr')].map((tr) => ({ id: Number(tr.dataset.it) || null, part: tr.querySelector('[name=part]').value, label: tr.querySelector('[name=label]').value, max_score: Number(tr.querySelector('[name=max]').value) }));
      }
      try { const r = await api('PUT', `/api/grades/courses/${id}/setup`, b); toast(r.warn || 'บันทึกแล้ว'); reload(); } catch (err) { toast.err(err.message); }
    };
  }

  // ---------- ใบกรอกคะแนน (ไฟล์ตัวอย่างของห้องนี้) + นำเข้า ----------
  function importPane(pane, d, id) {
    const c = d.course, its = d.items;
    const head = ['เลขที่', 'เลขประจำตัว', 'ชื่อ-สกุล', ...its.map((i) => `${i.label} (เต็ม ${num(i.max_score)})`), 'ร (ใส่ 1)'];
    pane.innerHTML = `<div class="card"><h3 style="margin-top:0">📥 ใบกรอกคะแนนของห้องนี้</h3>
      <p class="muted small">ดาวน์โหลดไฟล์ที่มีรายชื่อนักเรียนและช่องคะแนนของ ${esc(c.code)} ห้อง ${esc(c.room)} ไว้แล้ว กรอกใน Excel หรือ Google Sheets แล้ว<b>บันทึกเป็น CSV UTF-8</b> นำกลับมาเลือกไฟล์ด้านล่าง
        ระบบจับคู่นักเรียนด้วยเลขประจำตัว และจับคู่ช่องคะแนนด้วยชื่อช่อง · ช่องว่าง = ไม่เปลี่ยน</p>
      <div class="scroll"><table class="tpl-t"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
        <tbody>${d.students.slice(0, 2).map((p) => `<tr><td>${esc(p.no ?? '')}</td><td>${esc(p.code)}</td><td>${esc(p.name)}</td>${its.map((i) => `<td>${esc(num(p.scores[i.id]))}</td>`).join('')}<td></td></tr>`).join('')}</tbody></table></div>
      <div class="row" style="gap:8px;flex-wrap:wrap"><button class="soft" id="gTpl">ดาวน์โหลดใบกรอกคะแนน (.csv)</button></div>
      <label style="margin-top:12px">เลือกไฟล์ที่กรอกแล้ว</label><input type="file" id="gFile" accept=".csv,text/csv"><div id="gOut"></div></div>`;
    $('#gTpl').onclick = () => downloadCSV(`ใบกรอกคะแนน ${c.code} ${c.room}`, [head, ...d.students.map((p) => [p.no ?? '', p.code, p.name, ...its.map((i) => num(p.scores[i.id])), p.incomplete ? 1 : ''])]);
    $('#gFile').onchange = async (ev) => {
      const file = ev.target.files[0];
      const out = $('#gOut');
      if (!file) return;
      const rows = parseCSV(await file.text());
      const h = (rows.shift() || []).map((v) => String(v).trim());
      const norm = (s) => String(s).replace(/\s*\(เต็ม[^)]*\)\s*$/, '').trim();
      const ci = h.findIndex((v) => /เลขประจำตัว|รหัสนักเรียน|student/i.test(v));
      if (ci < 0) return (out.innerHTML = '<p class="err">ไม่พบคอลัมน์ "เลขประจำตัว"</p>');
      const map = its.map((i) => [i.id, h.findIndex((v) => norm(v) === i.label)]).filter(([, k]) => k >= 0);
      const ri = h.findIndex((v) => v === 'ร' || v.startsWith('ร ('));
      if (!map.length) return (out.innerHTML = '<p class="err">ไม่พบช่องคะแนนที่ชื่อตรงกับรายวิชานี้ ใช้ใบกรอกคะแนนที่ดาวน์โหลดจากหน้านี้</p>');
      const byCode = new Map(d.students.map((p) => [String(p.code), p.id]));
      const unknown = [];
      const body = [];
      rows.filter((r) => r.some((v) => String(v).trim())).forEach((r, n) => {
        const sid = byCode.get(String(r[ci]).trim());
        if (!sid) return unknown.push(`แถว ${n + 2}: ไม่พบเลขประจำตัว ${esc(r[ci])} ในห้องนี้`);
        const sc = {};
        for (const [iid, k] of map) { const v = String(r[k] ?? '').trim(); if (v !== '') sc[iid] = Number(v); }
        const row = { student_id: sid, scores: sc };
        if (ri >= 0) row.incomplete = String(r[ri] ?? '').trim() === '1';
        body.push(row);
      });
      out.innerHTML = '<p class="muted">กำลังตรวจ…</p>';
      try {
        const chk = await api('PUT', `/api/grades/courses/${id}/scores`, { rows: body, dry_run: true });
        const errs = [...unknown, ...chk.errors.map((e) => `แถว ${e.line + 1}: ${esc(e.error)}`)];
        if (errs.length) return (out.innerHTML = `<p class="err">พบปัญหา ${errs.length} รายการ แก้ในไฟล์แล้วเลือกใหม่</p><pre class="box">${errs.join('\n')}</pre>`);
        out.innerHTML = `<p class="ok">ไฟล์ถูกต้อง ${body.length} คน · ${map.length} ช่องคะแนน</p><button id="gImp">นำเข้าคะแนน</button>`;
        $('#gImp').onclick = async () => { await api('PUT', `/api/grades/courses/${id}/scores`, { rows: body }); toast(`นำเข้าคะแนน ${body.length} คนแล้ว`); location.hash = `#/grades/${id}?s=scores`; };
      } catch (e) { out.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
    };
  }

  // ---------- แบบ ปพ.5 (พิมพ์ / PDF / รูปภาพ) ----------
  function pp5(pane, d) {
    const c = d.course, its = d.items, act = c.kind === 'activity';
    const parts = Object.keys(PART).map((p) => [p, its.filter((i) => i.part === p)]).filter(([, l]) => l.length);
    const partSum = (p, list) => list.reduce((a, i) => a + (p.scores[i.id] ?? 0), 0);
    const partMax = (list) => list.reduce((a, i) => a + i.max_score, 0);
    pane.innerHTML = `<div id="pp5" class="card pp5">
      <div style="text-align:center"><b>แบบบันทึกผลการพัฒนาคุณภาพผู้เรียน (ปพ.5)</b><br>${esc(school())}<br>
        ภาคเรียนที่ ${c.term_no} ปีการศึกษา ${c.year_be} · รายวิชา${esc(KIND[c.kind])} ${esc(c.code)} ${esc(c.name)} · ชั้น ${esc(c.room)}<br>
        ${c.credits ? `${num(c.credits)} หน่วยกิต · ` : ''}${c.hours ? `เวลาเรียน ${c.hours} ชั่วโมง · ` : ''}ครูผู้สอน ${esc(c.teacher || '')}</div>
      <div class="scroll"><table class="gtab pp5t"><thead>
        <tr><th rowspan="2">เลขที่</th><th rowspan="2">เลขประจำตัว</th><th rowspan="2">ชื่อ-สกุล</th>
          ${act ? '' : parts.map(([p, l]) => `<th>${PART[p]}</th>`).join('') + '<th rowspan="2">รวม</th>'}
          <th rowspan="2">เวลาเรียน %</th><th rowspan="2">ผลการเรียน</th>${act ? '' : '<th rowspan="2">คุณลักษณะ</th><th rowspan="2">อ่าน คิด เขียน</th>'}</tr>
        <tr>${act ? '' : parts.map(([, l]) => `<th class="num">${num(partMax(l))}</th>`).join('')}</tr></thead>
        <tbody>${d.students.map((p) => `<tr><td>${esc(p.no ?? '')}</td><td>${esc(p.code)}</td><td class="nm">${esc(p.name)}</td>
          ${act ? '' : parts.map(([, l]) => `<td class="num">${l.every((i) => p.scores[i.id] == null) ? '-' : num(partSum(p, l))}</td>`).join('') + `<td class="num"><b>${p.total == null ? '-' : num(p.total)}</b></td>`}
          <td class="num">${p.att.pct ?? '-'}</td><td>${esc(p.final)}${p.fix?.status === 'approved' ? `<span class="tiny muted"> (เดิม ${esc(p.grade)})</span>` : ''}</td>
          ${act ? '' : `<td>${p.trait_level == null ? '-' : LEVEL[p.trait_level]}</td><td>${p.rtw == null ? '-' : LEVEL[p.rtw]}</td>`}</tr>`).join('')}</tbody></table></div>
      <p class="small">สรุป: ${Object.entries(d.dist).map(([g, n]) => `${g} = ${n}`).join(' · ')} · รวม ${d.students.length} คน</p>
      <div class="sig"><div>ลงชื่อ ......................................<br>ครูผู้สอน</div><div>ลงชื่อ ......................................<br>หัวหน้ากลุ่มสาระ</div>
        <div>ลงชื่อ ......................................<br>งานวัดผล</div><div>ลงชื่อ ......................................<br>ผู้อำนวยการ</div></div>
      ${c.status !== 'approved' ? '<p class="tiny muted">ฉบับร่าง: ผลการเรียนยังไม่ได้รับอนุมัติ</p>' : ''}</div>
      ${xbar('#pp5', `ปพ.5 ${c.code} ${c.room}`)}
      <div class="row noprint" style="gap:8px;flex-wrap:wrap"><button class="soft" id="gCsv">ส่งออก CSV</button><a class="btn soft" href="/api/grades/sgs.xlsx?course_id=${c.id}">ไฟล์สำหรับกรอก SGS (Excel)</a></div>`;
    $('#gCsv').onclick = () => downloadCSV(`ปพ.5 ${c.code} ${c.room}`, [
      ['เลขที่', 'เลขประจำตัว', 'ชื่อ-สกุล', ...its.map((i) => `${i.label} (${num(i.max_score)})`), 'รวม', 'เวลาเรียน %', 'ผลการเรียน', 'คุณลักษณะ', 'อ่าน คิดวิเคราะห์ เขียน'],
      ...d.students.map((p) => [p.no ?? '', p.code, p.name, ...its.map((i) => num(p.scores[i.id])), num(p.total), p.att.pct ?? '', p.final, p.trait_level == null ? '' : LEVEL[p.trait_level], p.rtw == null ? '' : LEVEL[p.rtw]]),
    ]);
  }

  // ---------- แก้ผล 0 / ร / มส ----------
  function fix(pane, d, id) {
    const list = d.students.filter((p) => BAD.includes(p.grade));
    pane.innerHTML = `<div class="card"><p class="muted small">0 และ มส แก้แล้วได้ไม่เกิน 1 · ร ได้ตามคะแนนจริง · มผ แก้เป็น ผ · ครูบันทึก แล้วงานวัดผลอนุมัติ</p>
      ${list.length ? `<ul class="list">${list.map((p) => `<li><span class="grow"><b>${esc(p.no ?? '')}. ${esc(p.name)}</b> · ผลเดิม ${gpill(p.grade)}
        ${p.fix ? `<br><span class="tiny">ขอแก้เป็น <b>${esc(p.fix.grade)}</b> · ${esc(p.fix.note || '')} · ${p.fix.status === 'pending' ? 'รออนุมัติ' : p.fix.status === 'approved' ? 'อนุมัติแล้ว' : 'ไม่อนุมัติ'}</span>` : ''}</span>
        ${d.can_review_fix && p.fix?.status === 'pending' ? `<button class="good" data-fa="approve" data-sid="${p.id}">อนุมัติ</button><button class="ghost" data-fa="reject" data-sid="${p.id}">ไม่อนุมัติ</button>` : ''}
        ${d.can_fix && p.fix?.status !== 'approved' && p.fix?.status !== 'pending' ? `<button class="soft" data-fx="${p.id}" data-g="${esc(p.grade)}">บันทึกผลแก้</button>` : ''}</li>`).join('')}</ul>`
      : '<p class="empty">ไม่มีนักเรียนที่ได้ 0 ร มส หรือ มผ</p>'}</div>`;
    pane.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.fa) {
        b.disabled = true;
        try { await api('POST', `/api/grades/courses/${id}/fix-review`, { student_id: Number(b.dataset.sid), action: b.dataset.fa }); toast('บันทึกแล้ว'); reload(); } catch (err) { toast.err(err.message); b.disabled = false; }
      } else if (b.dataset.fx) {
        const g = b.dataset.g, opts = g === 'มผ' ? ['ผ'] : g === 'ร' ? ['4', '3.5', '3', '2.5', '2', '1.5', '1', '0'] : ['1', '0'];
        const sh = sheet(`<h3>บันทึกผลหลังแก้ (เดิม ${esc(g)})</h3><form><label>ผลใหม่</label><select name="grade">${opts.map((o) => `<option>${o}</option>`).join('')}</select>
          <label>วิธีแก้</label><input name="note" required maxlength="200" placeholder="เช่น สอบแก้ตัว 12 ม.ค. ผ่าน"><div class="actions"><button type="submit">ส่งขออนุมัติ</button><button type="button" class="ghost" data-x>ปิด</button></div></form>`);
        sh.querySelector('[data-x]').onclick = () => sh.remove();
        onSubmit(sh.querySelector('form'), async (f) => { await api('POST', `/api/grades/courses/${id}/fix`, { student_id: Number(b.dataset.fx), grade: f.grade, note: f.note }); sh.remove(); toast('ส่งขออนุมัติแล้ว'); reload(); });
      }
    });
  }

  // ---------- สรุปผลการเรียนรายห้อง ----------
  async function classPage(params) {
    const cid = params.get('c') || '';
    const d = await GET(`/api/grades/class?classroom_id=${cid}`);
    const room = d.rooms.find((r) => r.id === d.classroom_id);
    app.innerHTML = `<h1>คะแนน ปพ.5</h1>
      ${tabs('#/grades', 'class', [['mine', 'รายวิชาของฉัน'], ['review', 'รอตรวจ', has('subject_head', 'measurement', 'registrar', 'director')], ['all', 'ทั้งหมด', has('subject_head', 'measurement', 'registrar', 'director')], ['class', 'สรุปรายห้อง']])}
      <div class="card noprint"><label>ห้อง</label><select id="gRoom">${d.rooms.map((r) => `<option value="${r.id}" ${r.id === d.classroom_id ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select>
        ${d.all_approved ? '' : '<p class="tiny muted">เกรดขึ้นเฉพาะรายวิชาที่อนุมัติแล้ว ช่องว่าง = ยังไม่อนุมัติ</p>'}</div>
      <div id="gCls" class="card"><div style="text-align:center"><b>สรุปผลการเรียน ชั้น ${esc(room?.label || '')}</b><br>${esc(school())} · ภาคเรียนที่ ${d.term.term_no}/${d.term.year_be}</div>
        <div class="scroll"><table class="gtab"><thead><tr><th>เลขที่</th><th>ชื่อ-สกุล</th>${d.courses.map((c) => `<th class="num" title="${esc(c.name)} · ${esc(STATUS[c.status][0])}">${esc(c.code)}${c.status === 'approved' ? '' : '<br><span class="tiny muted">รอ</span>'}</th>`).join('')}<th class="num">GPA</th><th class="num">0/ร/มส</th></tr></thead>
        <tbody>${d.students.map((s) => `<tr><td>${esc(s.no ?? '')}</td><td class="nm">${esc(s.name)}</td>${d.courses.map((c) => `<td class="num ${BAD.includes(s.g[c.id]) ? 'err' : ''}">${esc(s.g[c.id] ?? '')}</td>`).join('')}
          <td class="num"><b>${s.gpa ?? '-'}</b></td><td class="num ${s.bad ? 'err' : ''}">${s.bad || ''}</td></tr>`).join('')}</tbody></table></div>
        <ul class="tiny muted">${d.courses.map((c) => `<li>${esc(c.code)} ${esc(c.name)} · ${esc(c.teacher || '')} · ${esc(STATUS[c.status][0])}</li>`).join('')}</ul></div>
      ${xbar('#gCls', `สรุปผลการเรียน ${room?.label || ''}`)}
      <div class="row noprint" style="gap:8px;flex-wrap:wrap"><button class="soft" id="gCsvC">ส่งออก CSV</button>${has('measurement', 'registrar', 'director') ? `<a class="btn soft" href="/api/grades/sgs.xlsx?classroom_id=${d.classroom_id}">ไฟล์สำหรับกรอก SGS ทั้งห้อง (Excel)</a>` : ''}</div>`;
    $('#gRoom').onchange = (e) => { location.hash = `#/grades?t=class&c=${e.target.value}`; };
    $('#gCsvC').onclick = () => downloadCSV(`สรุปผลการเรียน ${room?.label || ''}`, [
      ['เลขที่', 'เลขประจำตัว', 'ชื่อ-สกุล', ...d.courses.map((c) => c.code), 'GPA'],
      ...d.students.map((s) => [s.no ?? '', s.code, s.name, ...d.courses.map((c) => s.g[c.id] ?? ''), s.gpa ?? '']),
    ]);
  }

  // =====================================================================================
  // นักเรียน / ผู้ปกครอง: ผลการเรียน
  // =====================================================================================
  pages.results = async () => {
    const d = await GET('/api/grades/my');
    app.innerHTML = `<h1>ผลการเรียน</h1><p class="muted small">ภาคเรียน ${d.term.term_no}/${d.term.year_be} · เกรดขึ้นเมื่อโรงเรียนอนุมัติผลการเรียนแล้ว · เวลาเรียนต่ำกว่า ${d.rules.min_att}% ได้ มส.</p>
      ${d.children.length ? d.children.map((k, i) => `<div class="card" id="res${i}"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><b>${esc(k.name)}</b><span>${esc(k.room)}${k.gpa != null ? ` · GPA <b>${k.gpa}</b>` : ''}</span></div>
        ${k.rows.length ? `<ul class="list">${k.rows.map((r) => `<li><span class="grow"><b>${esc(r.code)} ${esc(r.name)}</b><br>
          <span class="tiny muted">${esc(KIND[r.kind])}${r.credits ? ` · ${num(r.credits)} หน่วยกิต` : ''} · เวลาเรียน ${r.att_pct == null ? '-' : r.att_pct + '%'}${r.items.length ? ' · ' + r.items.map((it) => `${esc(it.label)} ${it.score == null ? '-' : num(it.score)}/${num(it.max)}`).join(' · ') : ''}</span></span>
          ${r.approved ? gpill(r.grade) : '<span class="pill">รอผล</span>'}</li>`).join('')}</ul>` : '<p class="empty">ยังไม่มีผลการเรียนที่เปิดให้ดู</p>'}</div>
        ${xbar('#res' + i, `ผลการเรียน ${k.name}`)}`).join('') : '<div class="card empty">ยังไม่พบข้อมูลนักเรียนของบัญชีนี้</div>'}`;
  };
}
