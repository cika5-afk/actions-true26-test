// หน้าจอของระบบที่ Actions เดิมเพิ่ม ธ.ค. 2569 (ชุดทดสอบ):
// ภารกิจครูพิเศษ · ห้องเรียนสะอาด · ประเมินคุณลักษณะ 8 ประการ · สถิติการส่งข้อมูล (ถ่ายรูป) · ภาคเรียนก่อน · พิกัดบ้าน/เยี่ยมบ้าน · แมวส้ม

const LV_CLS = ['bad', 'warn', 'info', 'good'];
const pctTxt = (p) => (p == null ? '-' : `${p}%`);

export function install(x) {
  const { pages, api, GET, $, esc, toast, onSubmit, state, todayTH, thaiDate, app, xbar } = x;
  const roles = () => state.me?.user.roles || [];
  const has = (...r) => roles().includes('admin') || r.some((k) => roles().includes(k));
  const isStaff = () => state.me?.user.kind === 'staff';
  const pill = (t, c) => `<span class="pill ${c || ''}">${esc(t)}</span>`;
  const empty = (t) => `<p class="empty">${esc(t)}</p>`;
  const reload = () => dispatchEvent(new HashChangeEvent('hashchange'));
  const tabs = (base, cur, list) => `<div class="tabs noprint">${list.filter((t) => t[2] !== false).map(([k, t]) => `<a href="${base}?t=${k}" class="${k === cur ? 'on' : ''}">${t}</a>`).join('')}</div>`;
  const myKids = async () => ((await GET('/api/home')).children || []).filter(Boolean);
  // ย่อรูปในเครื่องก่อนส่ง (ไม่เกิน 1280 px JPEG)
  const shrink = (file) => new Promise((done, fail) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1280 / Math.max(img.width, img.height));
      const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(img.src);
      done({ mime: 'image/jpeg', b64: cv.toDataURL('image/jpeg', 0.85).split(',')[1] });
    };
    img.onerror = () => fail(new Error('อ่านรูปไม่ได้'));
    img.src = URL.createObjectURL(file);
  });

  // ================================================================= ภารกิจครูพิเศษ
  pages.quest = async () => {
    const d = await GET('/api/quest');
    app.innerHTML = `<h1>ภารกิจครูพิเศษ</h1><p class="muted small">ทุกวันจันทร์ระบบเลือกครู 12 ท่าน นักเรียนที่ได้ความดีจากครูพิเศษได้โบนัส +5 ถึง +8 (ครั้งเดียวต่อครูต่อสัปดาห์ ไม่เกิน 3 ครั้งต่อสัปดาห์)</p>
      <div class="card">${d.mine ? `<p class="big">🎯 สัปดาห์นี้คุณครูได้รับภารกิจครูพิเศษ</p><p>นักเรียนที่ได้ความดีจากคุณครูจะได้โบนัสเพิ่ม <b>+${d.mine.bonus}</b> ถึงวันอาทิตย์ · ให้โบนัสไปแล้ว ${d.my_awards || 0} คน</p><a class="btn" href="#/good">ไปธนาคารความดี</a>`
        : '<p>สัปดาห์นี้คุณครูไม่ได้อยู่ในภารกิจครูพิเศษ ขอบคุณที่ช่วยชมนักเรียนอยู่เสมอครับ</p>'}</div>
      ${d.teachers ? `<div class="card" id="qCap"><h3>ครูพิเศษสัปดาห์ ${esc(thaiDate(d.week))}</h3><p class="tiny muted">ค่าเฉลี่ยการให้ความดี 30 วันของครูทั้งโรงเรียน ${esc(d.avg)} ครั้ง</p>
        ${d.teachers.length ? `<table><thead><tr><th>ครู</th><th>ให้ใน 30 วัน</th><th>โบนัส</th><th>นักเรียนที่ได้</th></tr></thead><tbody>${d.teachers.map((t) => `<tr><td>${esc(t.name)}</td><td>${t.given}</td><td>+${t.bonus}</td><td>${t.awards}</td></tr>`).join('')}</tbody></table>` : empty('สัปดาห์นี้ยังไม่มีครูพิเศษ (นอกภาคเรียน)')}
        ${xbar('#qCap', 'ภารกิจครูพิเศษ')}</div>` : ''}`;
  };

  // ================================================================= ห้องเรียนสะอาด
  pages.clean = async () => {
    if (!isStaff()) {
      const d = await GET('/api/clean/today');
      const half = d.half_now === 'am' ? 'เช้า' : 'บ่าย';
      const paid = d.checks.some((c) => c.half === d.half_now && c.paid);
      const asked = d.requests.find((r) => r.half === d.half_now);
      app.innerHTML = `<h1>ห้องเรียนสะอาด</h1><div class="card"><h3>ห้อง ${esc(d.room.label)} · ${esc(thaiDate(d.today))}</h3>
        ${d.checks.length ? `<ul class="list">${d.checks.map((c) => `<li><span class="grow">คาบ ${c.slot} (${c.half === 'am' ? 'เช้า' : 'บ่าย'})</span>${pill(['ไม่สะอาด', 'สะอาด', 'สะอาดมาก'][c.level], ['bad', 'good', 'good'][c.level])}</li>`).join('')}</ul>` : empty('วันนี้ครูยังไม่ได้ตรวจความสะอาด')}
        <p class="small">สัปดาห์นี้ครูตรวจ ${d.week.checks} คาบ สะอาด ${d.week.clean} คาบ</p>
        ${paid ? `<p class="good">ช่วง${half}นี้ห้องเราได้คะแนนห้องสะอาดแล้ว</p>` : asked ? `<p class="muted">ขอครูตรวจช่วง${half}แล้ว รอครูตรวจตอนเช็คชื่อ</p>`
          : `<div class="actions"><button type="button" id="ask">🧹 ขอครูตรวจห้อง (ช่วง${half})</button></div><p class="tiny muted">ช่วยกันทำความสะอาดห้องก่อนกด ครูคาบถัดไปจะได้รับแจ้ง</p>`}</div>`;
      const b = $('#ask'); if (b) b.onclick = async () => { b.disabled = true; try { const r = await api('POST', '/api/clean/request', {}); toast(r.teacher_notified ? 'แจ้งครูแล้ว' : 'บันทึกคำขอแล้ว'); reload(); } catch (e) { toast.err(e.message); b.disabled = false; } };
      return;
    }
    const d = await GET('/api/clean/stats');
    const me = state.me?.user.display_name || '';
    const ranked = d.rows.filter((r) => r.checks).sort((a, b) => b.pct - a.pct || b.very - a.very);
    app.innerHTML = `<h1>ห้องเรียนสะอาด</h1><p class="muted small">ครูให้ระดับความสะอาดตอนบันทึกเช็คชื่อคาบ · ร้อยละ = คาบที่ได้ "สะอาด" ขึ้นไป ÷ คาบที่ครูตรวจ (${d.days} วันล่าสุด) · ครูที่ปรึกษาได้โบนัสหัวใจครู ร้อยละ ÷ 20 สูงสุด +5</p>
      <div class="card" id="clCap"><h3>ห้องที่ดูแลความสะอาดดีที่สุด</h3>${ranked.length ? `<table><thead><tr><th>#</th><th>ห้อง</th><th>ตรวจ</th><th>สะอาด</th><th>สะอาดมาก</th><th>ร้อยละ</th><th>ครูที่ปรึกษา</th></tr></thead>
        <tbody>${ranked.map((r, i) => `<tr${me && (r.advisors || '').includes(me) ? ' style="font-weight:600"' : ''}><td>${i + 1}</td><td>${esc(r.label)}</td><td>${r.checks}</td><td>${r.clean}</td><td>${r.very}</td><td>${pctTxt(r.pct)}</td><td class="small">${esc(r.advisors || '')} (+${r.heart_bonus})</td></tr>`).join('')}</tbody></table>` : empty('ยังไม่มีการตรวจความสะอาด')}
        ${xbar('#clCap', 'ห้องเรียนสะอาด')}</div>
      <div class="card"><h3>ห้องสะอาดประจำสัปดาห์ (+5 ทั้งห้อง)</h3>${d.weeks.length ? `<ul class="list">${d.weeks.map((w) => `<li><span class="grow">สัปดาห์ ${esc(thaiDate(w.week))}</span>${w.label ? `<b>${esc(w.label)}</b>&nbsp;${pill(`${w.pct}% · ${w.checks} คาบ`, 'good')}` : pill('ไม่มีห้องผ่านเกณฑ์')}</li>`).join('')}</ul>` : empty('ยังไม่มี (ประกาศหลังวันศุกร์ ต้องตรวจอย่างน้อย 5 คาบ และได้ 60% ขึ้นไป)')}</div>`;
  };

  // ================================================================= คุณลักษณะอันพึงประสงค์ 8 ประการ
  pages.traits = async (params) => {
    const t = params.get('t') || 'eval';
    const boss = has('director', 'registrar', 'measurement');
    const home = await GET('/api/home');
    const rooms = home.homerooms || [];
    app.innerHTML = `<h1>ประเมินคุณลักษณะอันพึงประสงค์</h1>${tabs('#/traits', t, [['eval', 'ประเมินห้องที่ปรึกษา', !!rooms.length || boss], ['sum', 'สรุปทั้งโรงเรียน', boss]])}<div id="pane"></div>`;
    const pane = $('#pane');
    if (t === 'sum') {
      const s = await GET('/api/traits/summary');
      pane.innerHTML = `<div class="card" id="tsCap"><h3>ภาคเรียน ${s.term.term_no}/${s.term.year_be}</h3><table><thead><tr><th>ห้อง</th><th>นักเรียน</th><th>ประเมินแล้ว</th>${[3, 2, 1, 0].map((l) => `<th>${s.level_names[l]}</th>`).join('')}</tr></thead>
        <tbody>${s.rows.map((r) => `<tr><td>${esc(r.label)}</td><td>${r.students}</td><td>${r.done}</td><td>${r.l3}</td><td>${r.l2}</td><td>${r.l1}</td><td>${r.l0 ? `<b class="bad">${r.l0}</b>` : 0}</td></tr>`).join('')}</tbody></table>${xbar('#tsCap', 'สรุปคุณลักษณะอันพึงประสงค์')}</div>`;
      return;
    }
    const cid = Number(params.get('c')) || rooms[0]?.id;
    if (!cid) return (pane.innerHTML = `<div class="card">${empty('ท่านไม่ได้เป็นครูที่ปรึกษาในภาคเรียนนี้')}</div>`);
    const d = await GET(`/api/traits?classroom_id=${cid}`);
    const N = d.traits.map((tr) => tr[1].length);
    const work = new Map(d.rows.map((r) => [r.id, (r.scores || r.suggested).slice()]));
    const lvOf = (sc) => { let i = 0; return N.map((n) => { const s = sc.slice(i, (i += n)); return Math.round(s.reduce((a, b) => a + b, 0) / n); }); };
    const overall = (lv) => { if (lv.some((v) => v === 0)) return 0; const ex = lv.filter((v) => v === 3).length, gd = lv.filter((v) => v === 2).length; if (ex >= 5 && lv.every((v) => v >= 2)) return 3; if ((ex >= 1 && lv.every((v) => v >= 2)) || gd === 8 || (ex >= 4 && lv.every((v) => v >= 1))) return 2; return 1; };
    const reeval = d.rows.filter((r) => r.reeval);
    const draw = () => {
      pane.innerHTML = `${rooms.length > 1 ? `<div class="tabs">${rooms.map((r) => `<a href="#/traits?c=${r.id}" class="${r.id === cid ? 'on' : ''}">${esc(r.label)}</a>`).join('')}</div>` : ''}
        <div class="card"><p class="small">ห้อง <b>${esc(d.room.label)}</b> · ภาคเรียน ${d.term.term_no}/${d.term.year_be} · ระบบเสนอคะแนนจากหลักฐาน (สาย กักแถว แต่งกาย ความดี ห้องสะอาด ธนาคารขยะ การมาเรียน) เริ่มที่ 2 และไม่ให้ 0 เอง ครูแก้ได้ทุกข้อ แล้วกดบันทึกทั้งห้องครั้งเดียว</p>
          <p class="tiny muted">กดค้างที่ตัวเลขเพื่อดูคำอธิบายระดับ · ${d.level_names.map((n, i) => `${i} = ${n}`).join(' · ')}</p>
          ${reeval.length ? `<p class="warn small">รอประเมินซ้ำ ${reeval.length} คน: ${reeval.map((r) => esc(r.name)).join(', ')}</p>` : ''}
          <div class="actions"><button type="button" id="tSave">บันทึกทั้งห้อง (${d.rows.length} คน)</button><a class="btn ghost" href="/api/traits/sgs.csv?classroom_id=${cid}">ส่งออก CSV สำหรับ SGS</a></div></div>
        ${d.rows.map((r) => { const sc = work.get(r.id), lv = lvOf(sc), ov = overall(lv); return `<details class="card" data-s="${r.id}"><summary><b>${esc(r.number ?? '')} ${esc(r.name)}</b> ${pill(d.level_names[ov], LV_CLS[ov])}${r.saved_at ? '' : ' <span class="tiny muted">(ยังไม่บันทึก)</span>'}${r.prev ? ' <span class="tiny warn">ประเมินซ้ำ</span>' : ''}
          <br><span class="tiny muted">เข้าแถว ${pctTxt(r.line_pct)} · รายคาบ ${pctTxt(r.period_pct)} · ความดี ${r.good_pos} ครั้ง · หัก ${r.bad} · สาย ${r.late} · กัก ${r.detention} · แต่งกาย ${r.dress} · ห้องสะอาด ${r.clean} · ขยะ ${r.waste}</span></summary>
          ${(() => { let k = 0; return d.traits.map(([name, inds], ti) => `<div class="tr-t"><b>${ti + 1}. ${esc(name)}</b> ${pill(d.level_names[lv[ti]], LV_CLS[lv[ti]])}${inds.map((ind) => { const idx = k++; return `<div class="tr-i"><span class="small">${ti + 1}.${inds.indexOf(ind) + 1} ${esc(ind)}</span><span class="ck-seg">${[0, 1, 2, 3].map((v) => `<button type="button" data-i="${idx}" data-v="${v}" class="${sc[idx] === v ? 'on' : ''}" title="${esc(d.level_names[v] + ': ' + d.level_hints[v])}">${v}</button>`).join('')}</span></div>`; }).join('')}</div>`).join(''); })()}
        </details>`; }).join('')}`;
    };
    draw();
    pane.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-i]');
      if (b) {
        const sid = Number(b.closest('[data-s]').dataset.s);
        work.get(sid)[Number(b.dataset.i)] = Number(b.dataset.v);
        const open = new Set([...pane.querySelectorAll('details[open]')].map((x) => x.dataset.s));
        draw();
        pane.querySelectorAll('details').forEach((x) => { if (open.has(x.dataset.s)) x.open = true; });
        return;
      }
      if (e.target.id === 'tSave') {
        e.target.disabled = true; e.target.textContent = 'กำลังบันทึก…';
        try { const r = await api('PUT', '/api/traits', { classroom_id: cid, rows: d.rows.map((s) => ({ student_id: s.id, scores: work.get(s.id) })) }); toast(`บันทึกแล้ว ${r.saved} คน${r.reeval ? ` · รอประเมินซ้ำ ${r.reeval} คน` : ''}`); reload(); }
        catch (err) { toast.err(err.message); e.target.disabled = false; e.target.textContent = 'บันทึกทั้งห้อง'; }
      }
    });
    // กดค้างแสดงคำอธิบายระดับ
    let hold;
    pane.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-v]'); if (!b) return; hold = setTimeout(() => toast(b.title), 500); });
    pane.addEventListener('pointerup', () => clearTimeout(hold));
  };

  // ================================================================= สถิติการส่งข้อมูลนักเรียน + ถ่ายรูป
  pages.submitstats = async (params) => {
    const d = await GET('/api/students/submit-stats');
    const cid = Number(params.get('c'));
    const p = (a, b) => (b ? Math.round((a / b) * 100) : 0);
    app.innerHTML = `<h1>สถิติการส่งข้อมูลนักเรียน</h1><div class="card" id="ssCap"><table><thead><tr><th>ห้อง</th><th>นักเรียน</th><th>ส่งรูป</th><th>รูปผ่าน</th><th>ชื่อเล่น</th><th>พิกัดบ้าน</th><th></th></tr></thead>
      <tbody>${d.rows.map((r) => `<tr${r.mine ? ' style="font-weight:600"' : ''}><td>${esc(r.label)}</td><td>${r.students}</td><td>${p(r.photo, r.students)}%</td><td>${p(r.photo_ok, r.students)}%</td><td>${p(r.nickname, r.students)}%</td><td>${p(r.place, r.students)}%</td>
        <td>${r.mine ? `<a class="btn ghost" href="#/submitstats?c=${r.id}">📷 ถ่ายรูป</a>` : ''}</td></tr>`).join('')}</tbody></table>${xbar('#ssCap', 'สถิติการส่งข้อมูลนักเรียน')}</div><div id="ssRoom"></div>`;
    if (!cid) return;
    const sh = await GET(`/api/roster?classroom_id=${cid}`).catch(() => null);
    const list = (sh && (sh.rows || sh.students)) || [];
    $('#ssRoom').innerHTML = `<div class="card"><h3>ถ่ายรูปนักเรียนที่ยังไม่มีรูป</h3>${list.filter((s) => !s.photo_ok_at).map((s) => `<div class="row" style="align-items:center"><span class="grow">${esc(s.number ?? '')} ${esc(s.name || `${s.first_name} ${s.last_name}`)} ${s.photo_url ? pill('รอตรวจ', 'warn') : pill('ยังไม่มีรูป')}</span>
      <label class="btn ghost">📷 ถ่ายรูป<input type="file" accept="image/*" capture="environment" hidden data-sid="${s.id}"></label></div>`).join('') || empty('ทุกคนมีรูปที่ผ่านแล้ว')}</div>`;
    $('#ssRoom').addEventListener('change', async (e) => {
      const i = e.target.closest('[data-sid]'); if (!i || !i.files[0]) return;
      try { await api('POST', `/api/students/${i.dataset.sid}/photo`, await shrink(i.files[0])); toast('ส่งรูปแล้ว'); reload(); } catch (err) { toast.err(err.message); }
    });
  };

  // ================================================================= ภาคเรียนก่อน
  pages.history = async (params) => {
    const [terms, kids] = await Promise.all([GET('/api/terms'), isStaff() ? [] : myKids()]);
    const sid = Number(params.get('s')) || kids[0]?.id;
    const tid = Number(params.get('term')) || terms.rows.find((t) => !t.is_current)?.id || terms.rows[0]?.id;
    app.innerHTML = `<h1>ข้อมูลภาคเรียนก่อน</h1><div class="card"><div class="row"><div><label>ภาคเรียน</label><select id="hT">${terms.rows.map((t) => `<option value="${t.id}" ${t.id === tid ? 'selected' : ''}>${t.term_no}/${t.year_be}${t.is_current ? ' (ปัจจุบัน)' : ''}</option>`).join('')}</select></div>
      ${kids.length > 1 ? `<div><label>นักเรียน</label><select id="hS">${kids.map((k) => `<option value="${k.id}" ${k.id === sid ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}</select></div>` : ''}</div></div><div id="hB"></div>`;
    const go = () => { location.hash = `#/history?s=${$('#hS') ? $('#hS').value : sid}&term=${$('#hT').value}`; };
    $('#hT').onchange = go; if ($('#hS')) $('#hS').onchange = go;
    if (!sid || !tid) return ($('#hB').innerHTML = `<div class="card">${empty(isStaff() ? 'เปิดจากหน้าข้อมูลนักเรียน' : 'ไม่พบข้อมูล')}</div>`);
    const h = await GET(`/api/history?student_id=${sid}&term_id=${tid}`);
    const cnt = (o) => ['present', 'late', 'absent', 'leave'].map((k) => `${{ present: 'มา', late: 'สาย', absent: 'ขาด', leave: 'ลา' }[k]} ${o[k] || 0}`).join(' · ');
    $('#hB').innerHTML = `<div class="card" id="hCap"><h3>${esc(h.student.name)} · ${h.room ? esc(h.room.label) : '-'} · ภาคเรียน ${h.term.term_no}/${h.term.year_be}</h3>
      <p>ความดีรวม <b class="${h.good_total >= 0 ? 'good' : 'bad'}">${h.good_total > 0 ? '+' : ''}${h.good_total}</b> (${h.good.length} รายการ)</p>
      <p class="small">เข้าแถว: ${cnt(h.line)}<br>รายคาบ: ${cnt(h.periods)}<br>สาย ${h.gate.late || 0} · กักแถว ${h.gate.detention || 0}</p>
      ${h.grades.length ? `<h3>ผลการเรียน</h3><table><tbody>${h.grades.map((g) => `<tr><td>${esc(g.code)}</td><td>${esc(g.name)}</td><td><b>${esc(g.grade ?? '-')}</b></td></tr>`).join('')}</tbody></table>` : ''}
      <h3>รายการความดี</h3>${h.good.length ? `<ul class="list">${h.good.slice(0, 100).map((g) => `<li><span class="grow small">${esc(thaiDate(g.on_date))} · ${esc(g.label)}</span><b class="${g.points >= 0 ? 'good' : 'bad'}">${g.points > 0 ? '+' : ''}${g.points}</b></li>`).join('')}</ul>` : empty('ไม่มีรายการ')}
      ${xbar('#hCap', 'ข้อมูลภาคเรียนก่อน')}</div>`;
  };

  // ================================================================= พิกัดบ้าน / เยี่ยมบ้าน
  pages.visit = async (params) => {
    if (!isStaff()) {
      const kids = await myKids();
      const k = kids.find((x) => x.id === Number(params.get('s'))) || kids[0];
      if (!k) return (app.innerHTML = `<h1>พิกัดบ้าน</h1><div class="card">${empty('ไม่พบข้อมูลนักเรียน')}</div>`);
      app.innerHTML = `<h1>พิกัดบ้าน</h1><div class="card"><p>${esc(k.name)}</p><p class="small muted">ครูที่ปรึกษาใช้พิกัดเพื่อเยี่ยมบ้าน เห็นเฉพาะครูที่ปรึกษาและผู้บริหาร</p>
        <label style="font-weight:400"><input type="checkbox" id="cs" style="width:auto"> ผู้ปกครองยินยอมให้โรงเรียนเก็บพิกัดบ้านเพื่อการเยี่ยมบ้าน</label>
        <div class="actions"><button type="button" id="gp">📍 บันทึกพิกัดตอนนี้ (อยู่ที่บ้าน)</button><button type="button" class="ghost" id="rm">ลบพิกัด</button></div><p class="out" id="po"></p></div>`;
      $('#gp').onclick = () => {
        if (!$('#cs').checked) return toast.err('ติ๊กยินยอมก่อน');
        if (!navigator.geolocation) return toast.err('เครื่องนี้หาพิกัดไม่ได้');
        $('#po').textContent = 'กำลังหาพิกัด…';
        navigator.geolocation.getCurrentPosition(async (p) => {
          try { await api('PUT', `/api/students/${k.id}/home`, { lat: p.coords.latitude, lng: p.coords.longitude, consent: true }); $('#po').textContent = 'บันทึกพิกัดบ้านแล้ว'; } catch (e) { $('#po').textContent = e.message; }
        }, () => ($('#po').textContent = 'ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง'), { enableHighAccuracy: true, timeout: 15000 });
      };
      $('#rm').onclick = async () => { await api('DELETE', `/api/students/${k.id}/home`); toast('ลบพิกัดแล้ว'); };
      return;
    }
    const home = await GET('/api/home');
    const rooms = home.homerooms || [];
    const cid = Number(params.get('c')) || rooms[0]?.id;
    if (!cid) return (app.innerHTML = `<h1>เยี่ยมบ้าน</h1><div class="card">${empty('ท่านไม่ได้เป็นครูที่ปรึกษาในภาคเรียนนี้')}</div>`);
    const d = await GET(`/api/home-places?classroom_id=${cid}`);
    const done = d.rows.filter((r) => r.visits).length;
    app.innerHTML = `<h1>เยี่ยมบ้าน</h1>${rooms.length > 1 ? `<div class="tabs">${rooms.map((r) => `<a href="#/visit?c=${r.id}" class="${r.id === cid ? 'on' : ''}">${esc(r.label)}</a>`).join('')}</div>` : ''}
      <div class="card" id="vCap"><p class="small">มีพิกัด ${d.rows.filter((r) => r.lat != null).length}/${d.rows.length} คน · เยี่ยมแล้วในภาคนี้ ${done} คน</p>
      <ul class="list">${d.rows.map((r) => `<li><span class="grow">${esc(r.number ?? '')} ${esc(r.name)}<br><span class="tiny muted">${r.last_visit ? 'เยี่ยมล่าสุด ' + esc(thaiDate(r.last_visit)) : 'ยังไม่ได้เยี่ยม'}</span></span>
        ${r.lat != null ? `<a class="btn ghost" target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lng}#map=17/${r.lat}/${r.lng}">แผนที่</a>` : pill('ไม่มีพิกัด')}
        <button type="button" data-v="${r.id}">บันทึกการเยี่ยม</button></li>`).join('')}</ul>${xbar('#vCap', 'เยี่ยมบ้าน')}</div>`;
    app.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      const note = await window.askBox('บันทึกการเยี่ยมบ้านวันนี้', 'บันทึก', { input: 'สภาพบ้าน/สิ่งที่พบ/ความช่วยเหลือที่ต้องการ' });
      if (!note) return;
      try { await api('POST', `/api/students/${b.dataset.v}/visits`, { note }); toast('บันทึกการเยี่ยมแล้ว'); reload(); } catch (err) { toast.err(err.message); }
    });
  };

  // ================================================================= แมวส้ม (น้องส้ม) ผู้ช่วยชวนชมนักเรียน
  // แมวส้มตัวเล็กไม่มีวงกลมพื้นหลัง เดินไปมา เลียขน คลอเคลีย · ปิดได้ · เคารพการตั้งค่าลดการเคลื่อนไหว
  const CAT_SVG = `<svg viewBox="0 0 64 48" width="64" height="48" aria-hidden="true"><g class="cat-body">
    <path class="cat-tail" d="M50 30c8-2 10-10 6-14" fill="none" stroke="#e8893a" stroke-width="5" stroke-linecap="round"/>
    <ellipse cx="34" cy="32" rx="17" ry="10" fill="#f39a45"/><path d="M26 25c2 4 2 10 0 14M32 23c2 5 2 13 0 18M38 24c2 4 2 11 0 15" stroke="#d9762a" stroke-width="2" fill="none" opacity=".6"/>
    <g class="cat-head"><circle cx="16" cy="24" r="10" fill="#f39a45"/><path d="M8 18l1-10 7 6zM24 18l-1-10-7 6z" fill="#f39a45"/><path d="M10 15l1-5 3 3zM22 15l-1-5-3 3z" fill="#ffd0b0"/>
      <circle class="cat-eye" cx="12.5" cy="23" r="1.6" fill="#3b2a1a"/><circle class="cat-eye" cx="19.5" cy="23" r="1.6" fill="#3b2a1a"/><path d="M15 26.5l1 1 1-1" stroke="#b0503a" fill="none" stroke-width="1.2" stroke-linecap="round"/>
      <path class="cat-tongue" d="M15.4 28.2q.6 2.2 1.2 0" fill="#ff8a9a" opacity="0"/></g>
    <rect class="cat-leg l1" x="22" y="38" width="4" height="8" rx="2" fill="#e8893a"/><rect class="cat-leg l2" x="30" y="38" width="4" height="8" rx="2" fill="#e8893a"/>
    <rect class="cat-leg l3" x="38" y="38" width="4" height="8" rx="2" fill="#e8893a"/><rect class="cat-leg l4" x="45" y="37" width="4" height="8" rx="2" fill="#e8893a"/></g></svg>`;
  const TIPS = ['ชมนักเรียนสักคนวันนี้ไหมครับ 🐾', 'นักเรียนที่ตั้งใจวันนี้ รอคำชมจากคุณครูอยู่นะ', 'ให้ความดีด้วย QR ได้ในไม่กี่วินาที', 'เหมียว~ ห้องสะอาดแล้วกดระดับความสะอาดตอนเช็คชื่อได้เลย'];
  function cat() {
    try { if (localStorage.getItem('cat_off') === '1') return; } catch {}
    if (document.getElementById('nongsom')) return;
    const el = document.createElement('div');
    el.id = 'nongsom'; el.className = 'nongsom walk'; el.innerHTML = CAT_SVG + '<span class="cat-say" hidden></span>';
    el.title = 'น้องส้ม (แตะเพื่อคุย · กดค้างเพื่อซ่อน)';
    document.body.appendChild(el);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let x = 20, dir = 1, mode = 'walk', t0 = 0;
    const say = (s) => { const b = el.querySelector('.cat-say'); b.textContent = s; b.hidden = false; setTimeout(() => (b.hidden = true), 3500); };
    const step = (ts) => {
      if (!document.body.contains(el)) return;
      if (!reduce && mode === 'walk') { x += dir * 0.6; const max = innerWidth - 80; if (x > max || x < 8) { dir = -dir; el.classList.toggle('left', dir < 0); } el.style.left = x + 'px'; }
      if (ts - t0 > 7000) { t0 = ts; mode = ['walk', 'lick', 'rub', 'walk'][Math.floor(Math.random() * 4)]; el.className = `nongsom ${mode}${dir < 0 ? ' left' : ''}`; }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    let hold;
    el.addEventListener('pointerdown', () => { hold = setTimeout(() => { el.remove(); try { localStorage.setItem('cat_off', '1'); } catch {} toast('ซ่อนน้องส้มแล้ว เปิดคืนได้ที่บัญชีของฉัน'); }, 800); });
    el.addEventListener('pointerup', () => { clearTimeout(hold); mode = 'rub'; el.className = `nongsom rub${dir < 0 ? ' left' : ''}`; say(TIPS[Math.floor(Math.random() * TIPS.length)]); });
  }
  if (typeof window !== 'undefined') window.nongsom = { show: () => { try { localStorage.removeItem('cat_off'); } catch {} cat(); }, hide: () => { document.getElementById('nongsom')?.remove(); try { localStorage.setItem('cat_off', '1'); } catch {} } };
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function' || typeof matchMedia !== 'function' || typeof requestAnimationFrame !== 'function') return; // ไม่ใช่เบราว์เซอร์จริง
  const onHome = () => { const p = location.hash.slice(2).split(/[/?]/)[0]; return isStaff() && (!p || p === 'home'); };
  window.addEventListener('hashchange', () => { if (onHome()) cat(); else document.getElementById('nongsom')?.remove(); });
  setTimeout(() => { if (onHome()) cat(); }, 1500);
}
