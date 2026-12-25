// หัวใจครู: ดูหัวใจของตัวเอง ส่งกำลังใจเพื่อนครู และรายงานสำหรับผู้บริหาร
export function install(x) {
  const { pages, api, GET, $, esc, toast, onSubmit, state, thaiDate, thaiTime, app, xbar } = x;
  const roles = () => state.me?.user.roles || [];
  const has = (...r) => roles().includes('admin') || r.some((k) => roles().includes(k));
  const page = (html) => { app.innerHTML = `<div id="pg">${html}</div>`; return $('#pg'); };
  const reload = () => dispatchEvent(new HashChangeEvent('hashchange'));
  // ระดับตามเกณฑ์เดิม 🌱0 🌳45 🪔65 🏵️80 👑92 ใช้คำชื่นชม ไม่เปรียบเทียบแข่งขัน
  const LV = [[92, '👑', 'ครูต้นแบบ'], [80, '🏵️', 'งดงาม'], [65, '🪔', 'ส่องทาง'], [45, '🌳', 'เติบโตมั่นคง'], [0, '🌱', 'เริ่มงอกงาม']];
  const lv = (v) => (v == null ? null : LV.find((l) => v >= l[0]));
  const tone = (v) => (v == null ? '' : v >= 80 ? 'good' : v >= 45 ? 'warn' : 'bad');
  const word = (v) => (v == null ? 'ยังไม่มีข้อมูล' : lv(v)[2]);
  const meter = (v) => `<div class="bar" style="margin-top:6px"><i class="${v >= 80 ? 'p' : v >= 45 ? 'l' : 'a'}" style="width:${Math.max(0, Math.min(100, v || 0))}%"></i></div>`;
  const goodRule = (c) => (c.good_mode === 'target' ? `เทียบกับเป้า ${c.good_target} ครั้ง` : 'เทียบกับครูทั้งโรงเรียน');
  const P = (o) => (o.pct == null ? '–' : `${o.pct}%`);
  const sheet = (html) => {
    const bg = document.createElement('div');
    bg.className = 'sheet-bg';
    bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
    bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
    document.body.appendChild(bg);
    return bg;
  };
  const tabs = (cur, list) => `<div class="tabs noprint">${list.filter((t) => t[2] !== false).map(([k, t]) => `<a href="#/heart?t=${k}" class="${k === cur ? 'on' : ''}">${t}</a>`).join('')}</div>`;
  const span = (d) => `ย้อนหลัง ${esc(thaiDate(d.from))} – ${esc(thaiDate(d.to))} · วันเรียน ${d.days} วัน`;
  const KIND = { period: 'ยังไม่เช็คคาบ', sub: 'สอนแทน ยังไม่เช็ค', line: 'ยังไม่เช็คแถว' };

  pages.heart = async (params) => {
    if (state.me?.user.kind !== 'staff') return (app.innerHTML = '<h1>หัวใจครู</h1><div class="card empty">หน้านี้สำหรับครูและบุคลากร</div>');
    const boss = has('director', 'hr');
    const t = params.get('t') || 'me';
    const top = (cur) => `<h1>หัวใจครู</h1>${tabs(cur, [['me', 'ของฉัน'], ['school', 'ความดีทั้งโรงเรียน'], ['model', 'ครูต้นแบบ 20 ท่าน'], ['cheer', 'เพื่อนครู'], ['rule', 'เกณฑ์'], ['report', 'รายงานผู้บริหาร', boss], ['set', 'ตั้งค่า', has('director')]])}`;

    if (t === 'school' || t === 'model') {
      const d = await GET('/api/heart/school');
      if (!d.term) return page(`${top(t)}<div class="card empty">ยังไม่ได้ตั้งภาคเรียนปัจจุบัน</div>`);
      if (t === 'model') {
        const groups = new Map();
        for (const m of d.models) { const g = m.group || 'อื่น ๆ'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(m); }
        const pg = page(`${top(t)}<div id="hsCap"><p class="small muted">${span(d)}</p>
          <div class="card"><p class="small">ขอบคุณครูที่ดูแลนักเรียนอย่างสม่ำเสมอ ทั้งเช็คคาบ เช็คแถว และชื่นชมความดีของนักเรียน รายชื่อเรียงตามกลุ่มสาระ ไม่ได้เรียงตามคะแนน</p></div>
          ${[...groups].map(([g, ms]) => `<div class="card"><h3>${esc(g)}</h3><ul class="list">${ms.map((m) => `<li>${m.photo_url ? `<img src="${esc(m.photo_url)}" alt="" style="width:36px;height:36px;border-radius:50%;object-fit:cover">` : ''}<span class="grow"><b>${esc(m.name)}</b></span><span class="pill good">${m.level ? `${m.level.e} ${esc(m.level.name)}` : ''}</span></li>`).join('')}</ul></div>`).join('') || '<div class="card empty">ยังไม่มีข้อมูลพอสำหรับช่วงนี้</div>'}</div>
          ${xbar('#hsCap', `ครูต้นแบบ ${d.to}`)}`);
        return pg;
      }
      const T = d.total || {};
      const maxG = Math.max(1, ...d.groups.map((g) => g.n));
      const pg = page(`${top(t)}<div id="hsCap"><p class="small muted">${span(d)}</p>
        <div class="stats"><div class="stat good"><div class="v">${T.n || 0}</div><div class="k">ครั้งที่ครูให้ความดี</div></div>
          <div class="stat"><div class="v">${T.teachers || 0}</div><div class="k">ครูที่ร่วมให้</div></div>
          <div class="stat"><div class="v">${T.students || 0}</div><div class="k">นักเรียนที่ได้รับ</div></div>
          <div class="stat"><div class="v">${T.points || 0}</div><div class="k">คะแนนความดีรวม</div></div></div>
        <div class="card"><h3>ความดีแยกตามกลุ่มสาระ</h3>${d.groups.length ? d.groups.map((g) => `<div style="margin:8px 0"><div class="small"><b>${esc(g.grp)}</b> · ${g.n} ครั้ง จากครู ${g.teachers} ท่าน</div><div class="bar"><i class="p" style="width:${Math.round((g.n / maxG) * 100)}%"></i></div></div>`).join('') : '<p class="muted small">ยังไม่มีการให้ความดีในช่วงนี้</p>'}</div>
        <div class="card"><h3>หัวใจครูทั้งโรงเรียน</h3><ul class="list">${d.levels.map((l) => `<li><span class="grow">${l.e} ${esc(l.name)} <span class="tiny muted">${l.min}+</span></span><b>${l.n} ท่าน</b></li>`).join('')}</ul></div></div>
        ${xbar('#hsCap', `ความดีทั้งโรงเรียน ${d.to}`)}`);
      return pg;
    }

    if (t === 'rule') {
      const d = await GET('/api/heart');
      const c = d.cfg;
      return page(`${top(t)}<div id="hrlCap"><div class="card"><h3>หัวใจครูคิดจากอะไร</h3><ul class="list">
        <li><span class="grow"><b>เช็คชื่อในคาบสอน</b><br><span class="tiny muted">คาบที่เช็ค ÷ คาบที่ต้องเช็ค ไม่นับคาบที่ลา หรือมีคนสอนแทน</span></span><b>${c.w_period}%</b></li>
        <li><span class="grow"><b>เช็คเข้าแถว (ครูประจำชั้น)</b><br><span class="tiny muted">วันที่เช็คแถว ÷ วันเรียน ไม่นับวันที่ลา</span></span><b>${c.w_line}%</b></li>
        <li><span class="grow"><b>การให้ความดีนักเรียน</b><br><span class="tiny muted">${c.good_mode === 'target' ? `จำนวนครั้ง ÷ เป้า ${c.good_target} ครั้ง` : '(จำนวนครั้งของเรา − น้อยที่สุด) ÷ (มากที่สุด − น้อยที่สุด) ของครูทั้งโรงเรียน'}</span></span><b>${c.w_good}%</b></li></ul>
        <p class="tiny muted">คิดย้อนหลัง ${c.days} วัน ครูที่ไม่มีงานสอนหรือห้องประจำชั้น ระบบไม่นำส่วนนั้นมาคิด</p></div>
        <div class="card"><h3>ระดับหัวใจครู</h3><ul class="list">${LV.map((l) => `<li><span class="grow">${l[1]} ${esc(l[2])}</span><b>${l[0]} คะแนนขึ้นไป</b></li>`).join('')}</ul>
        <p class="tiny muted">หัวใจครูมีไว้ชื่นชมและเตือนตัวเองเบา ๆ ไม่ใช้จัดอันดับหรือประเมินผลงาน เพื่อนครูเห็นเฉพาะครูต้นแบบ ไม่เห็นคะแนนของใคร</p></div></div>
        ${xbar('#hrlCap', 'เกณฑ์หัวใจครู')}`);
    }

    if (t === 'report' && boss) {
      const d = await GET('/api/heart/report');
      if (!d.term) return page(`${top(t)}<div class="card empty">ยังไม่ได้ตั้งภาคเรียนปัจจุบัน</div>`);
      const rows = d.rows.filter((r) => r.score != null);
      const avg = rows.length ? Math.round(rows.reduce((a, r) => a + r.score, 0) / rows.length) : null;
      const n = (f) => rows.filter(f).length;
      const sorted = [...d.rows].sort((a, b) => (a.score ?? 999) - (b.score ?? 999));
      const pg = page(`${top(t)}<div id="hrCap"><p class="small muted">${span(d)}</p>
        <div class="stats"><div class="stat ${tone(avg)}"><div class="v">${avg ?? '–'}</div><div class="k">เฉลี่ยทั้งโรงเรียน</div></div>
          ${LV.map((l, i) => `<div class="stat"><div class="v">${n((r) => r.score >= l[0] && (i === 0 || r.score < LV[i - 1][0]))}</div><div class="k">${l[1]} ${esc(l[2])}</div></div>`).join('')}</div>
        <div class="card"><div class="scroll"><table><thead><tr><th>ครู</th><th class="num">หัวใจ</th><th class="num">เช็คคาบ</th><th class="num">เช็คแถว</th><th class="num">ให้ความดี</th><th class="num">กำลังใจ</th></tr></thead><tbody>
          ${sorted.map((r) => `<tr><td><b>${esc(r.name)}</b><br><span class="tiny muted">${esc([r.code, r.group].filter(Boolean).join(' · '))}</span></td>
            <td class="num"><b class="${tone(r.score)}">${r.score == null ? '–' : `${lv(r.score)[1]} ${r.score}`}</b></td><td class="num">${P(r.period)}<br><span class="tiny muted">${r.period.done}/${r.period.due}</span></td>
            <td class="num">${P(r.line)}<br><span class="tiny muted">${r.line.done}/${r.line.due}</span></td><td class="num">${r.good}${r.good_pct != null ? `<br><span class="tiny muted">${r.good_pct}%</span>` : ''}</td><td class="num">${r.cheers}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">ยังไม่มีครู</td></tr>'}
        </tbody></table></div>
        <p class="tiny muted">คิดจากเช็คคาบ ${d.cfg.w_period}% · เช็คแถว ${d.cfg.w_line}% · ให้ความดี ${d.cfg.w_good}% (${goodRule(d.cfg)}) ไม่นับคาบที่ลาหรือมีคนสอนแทน ส่วนที่ครูไม่มีภาระไม่นำมาคิด</p></div></div>
        ${xbar('#hrCap', `หัวใจครู ${d.to}`)}`);
      return pg;
    }

    if (t === 'set' && has('director')) {
      const d = await GET('/api/heart');
      const c = d.cfg;
      const pg = page(`${top(t)}<form class="card"><p class="small">น้ำหนักแต่ละส่วนของคะแนนหัวใจ (ระบบเทียบเป็นร้อยละให้เอง)</p>
        <label>เช็คคาบสอน</label><input type="number" name="w_period" min="0" max="100" value="${c.w_period}">
        <label>เช็คเข้าแถว (ครูประจำชั้น)</label><input type="number" name="w_line" min="0" max="100" value="${c.w_line}">
        <label>การให้ความดีนักเรียน</label><input type="number" name="w_good" min="0" max="100" value="${c.w_good}">
        <label>คิดส่วนความดีแบบ</label><select name="good_mode"><option value="relative"${c.good_mode !== 'target' ? ' selected' : ''}>เทียบกับครูทั้งโรงเรียน (แบบเดิม)</option><option value="target"${c.good_mode === 'target' ? ' selected' : ''}>เทียบกับเป้าจำนวนครั้ง</option></select>
        <label>เป้าการให้ความดีในช่วงที่คิด (ครั้ง ใช้เมื่อเลือกแบบเป้า)</label><input type="number" name="good_target" min="1" max="500" value="${c.good_target}">
        <label>คิดย้อนหลัง (วัน)</label><input type="number" name="days" min="7" max="120" value="${c.days}">
        <div class="actions"><button type="submit">บันทึก</button></div><p class="out"></p></form>`);
      onSubmit(pg.querySelector('form'), async (f, out) => {
        await api('PUT', '/api/heart/settings', { w_period: +f.w_period, w_line: +f.w_line, w_good: +f.w_good, good_target: +f.good_target, good_mode: f.good_mode, days: +f.days });
        out.className = 'out ok'; out.textContent = 'บันทึกแล้ว';
      });
      return pg;
    }

    const d = await GET('/api/heart');
    if (!d.term) return page(`${top(t)}<div class="card empty">ยังไม่ได้ตั้งภาคเรียนปัจจุบัน</div>`);

    if (t === 'cheer') {
      const groups = new Map();
      for (const p of d.people) { const g = p.grp || 'อื่น ๆ'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(p); }
      const pg = page(`${top(t)}<div class="card"><p class="small">ส่งกำลังใจให้เพื่อนครูได้วันละครั้งต่อคน เพื่อนจะได้รับแจ้งเตือนทันที</p>
        <input type="search" id="q" placeholder="ค้นหาชื่อ"></div>
        ${[...groups].map(([g, ps]) => `<div class="card"><h3>${esc(g)}</h3><ul class="list">${ps.map((p) => `<li data-n="${esc(p.name)}"><span class="grow"><b>${esc(p.name)}</b></span>
          ${p.cheered ? '<span class="pill good">ส่งแล้ววันนี้</span>' : `<button type="button" class="soft" data-to="${p.id}" data-name="${esc(p.name)}">💗 ส่งกำลังใจ</button>`}</li>`).join('')}</ul></div>`).join('') || '<div class="card empty">ยังไม่มีเพื่อนครูในระบบ</div>'}`);
      $('#q').oninput = (e) => { const q = e.target.value.trim(); pg.querySelectorAll('li[data-n]').forEach((li) => (li.style.display = !q || li.dataset.n.includes(q) ? '' : 'none')); };
      pg.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-to]');
        if (!b) return;
        const s = sheet(`<h3>ส่งกำลังใจให้ ${esc(b.dataset.name)}</h3><form><label>ข้อความ (ไม่ใส่ก็ได้)</label>
          <textarea name="message" rows="2" maxlength="120" placeholder="เช่น ขอบคุณที่ช่วยสอนแทนนะครับ"></textarea>
          <div class="actions"><button type="submit">💗 ส่ง</button><button type="button" class="ghost" data-x>ปิด</button></div><p class="out"></p></form>`);
        s.querySelector('[data-x]').onclick = () => s.remove();
        onSubmit(s.querySelector('form'), async (f) => { await api('POST', '/api/heart/cheer', { to_user: Number(b.dataset.to), message: f.message || '' }); s.remove(); toast('ส่งกำลังใจแล้ว'); reload(); });
      });
      return pg;
    }

    const h = d.heart;
    const pg = page(`${top('me')}<div id="hmCap"><p class="small muted">${span(d)}</p>
      <div class="card" style="text-align:center"><div style="font-size:52px;line-height:1">${h?.score == null ? '🤍' : lv(h.score)[1]}</div>
        <div class="${tone(h?.score)}" style="font-size:34px;font-weight:700">${h?.score ?? '–'}</div><div class="small">${word(h?.score)}</div>${h?.score != null ? meter(h.score) : ''}</div>
      ${h ? `<div class="stats"><div class="stat ${tone(h.period.pct)}"><div class="v">${P(h.period)}</div><div class="k">เช็คคาบ ${h.period.done}/${h.period.due}</div></div>
        <div class="stat ${tone(h.line.pct)}"><div class="v">${P(h.line)}</div><div class="k">เช็คแถว ${h.line.done}/${h.line.due}</div></div>
        <div class="stat ${tone(h.good_pct)}"><div class="v">${h.good}</div><div class="k">ให้ความดี ${h.good_pct != null ? `(${h.good_pct}%)` : ''}</div></div>
        <div class="stat good"><div class="v">${h.cheers}</div><div class="k">กำลังใจที่ได้รับ</div></div></div>` : ''}
      ${h?.missed?.length ? `<div class="card"><h3>ที่ยังไม่ได้เช็ค</h3><ul class="list">${h.missed.map((m) => `<li><span class="grow">${esc(thaiDate(m.d))} · ${esc(m.room)}${m.slot ? ` คาบ ${m.slot}` : ''}</span><span class="pill warn">${KIND[m.kind]}</span></li>`).join('')}</ul>
        <p class="tiny muted">เช็คย้อนหลังได้ที่เมนูเช็คชื่อ คะแนนจะปรับให้ทันที</p></div>` : ''}
      <div class="card"><h3>กำลังใจจากเพื่อนครู</h3>${d.cheers.length ? `<ul class="list">${d.cheers.map((c) => `<li><span class="grow"><b>💗 ${esc(c.from_name)}</b>${c.message ? `<br>${esc(c.message)}` : ''}<br><span class="tiny muted">${esc(thaiTime(c.created_at))}</span></span></li>`).join('')}</ul>` : '<p class="muted small">ยังไม่มี ลองส่งกำลังใจให้เพื่อนก่อนก็ได้</p>'}</div>
      <p class="tiny muted">หัวใจคิดจากการเช็คคาบ เช็คแถว และการให้ความดีนักเรียน ไม่นับวันหรือคาบที่ลา และคาบที่มีคนสอนแทน</p></div>
      ${xbar('#hmCap', `หัวใจครู ${d.to}`)}`);
    return pg;
  };
}
