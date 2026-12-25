// แชทในระบบ: รายการห้อง · ห้องแชท (ถามข้อความใหม่ทุก 4 วินาทีขณะเปิดห้อง) · คุยกับครู · สร้างกลุ่ม · จัดการกลุ่ม
// ห้องประจำชั้น: ครูกด "ตอบ" ที่ข้อความผู้ปกครอง = ตอบเฉพาะคนนั้น

const KIND = { staff: ['🏫', 'ครูทั้งโรงเรียน'], group: ['👥', 'กลุ่ม'], direct: ['💬', 'คุยสองคน'], homeroom: ['🏠', 'ห้องประจำชั้น'] };
const POLL_MS = 4000;

export function install(x) {
  const { pages, api, GET, esc, toast, state, app, thaiTime } = x;
  const isStaff = () => state.me?.user.kind === 'staff';
  let poll = 0;
  const stopPoll = () => { if (poll) clearInterval(poll); poll = 0; };

  pages.chat = async (params) => {
    stopPoll();
    if (params.get('r')) return room(Number(params.get('r')));
    if (params.get('new') && isStaff()) return pick(params.get('new') === 'group');
    const d = await GET('/api/chat/rooms');
    app.innerHTML = `<h1>แชท</h1>
      ${d.can_create ? '<div class="actions" style="margin:0 0 12px"><a class="btn" href="#/chat?new=direct">คุยกับครู</a><a class="btn soft" href="#/chat?new=group">สร้างกลุ่ม</a></div>' : ''}
      <div class="card">${d.rooms.length ? `<ul class="list chatrooms">${d.rooms.map((r) => `<li><a class="grow chat-row" href="#/chat?r=${r.id}">
        <span class="chat-ic">${KIND[r.kind][0]}</span><span class="grow"><b>${esc(r.name || KIND[r.kind][1])}</b>${r.kind === 'group' ? ` <span class="tiny muted">${r.members} คน</span>` : ''}<br>
        <span class="small muted">${r.last_id ? (r.last_body == null ? '<i>ลบข้อความแล้ว</i>' : esc(r.last_body)) : 'ยังไม่มีข้อความ'}</span></span>
        <span class="tiny muted">${r.last_at ? esc(thaiTime(r.last_at)) : ''}</span>${r.unread ? `<span class="pill bad">${r.unread}</span>` : ''}</a></li>`).join('')}</ul>`
        : `<p class="empty">${isStaff() ? 'ยังไม่มีห้องแชท' : 'ยังไม่มีห้องแชท ห้องจะขึ้นเมื่อบุตรหลานมีห้องเรียนในภาคเรียนนี้'}</p>`}</div>
      ${!isStaff() ? '<p class="tiny muted">ข้อความที่ส่งถึงห้องประจำชั้น คุณครูประจำชั้นเห็นเท่านั้น ผู้ปกครองคนอื่นไม่เห็น</p>' : ''}`;
  };

  // เลือกครูเพื่อคุยสองคน หรือสร้างกลุ่ม
  async function pick(group) {
    const { rows } = await GET('/api/chat/people');
    app.innerHTML = `<h1>${group ? 'สร้างกลุ่มแชท' : 'คุยกับครู'}</h1>
      <form class="card" id="pickf">${group ? '<label>ชื่อกลุ่ม</label><input name="name" maxlength="60" required placeholder="เช่น ครูกลุ่มสาระคณิตศาสตร์">' : ''}
        <label>ค้นหา</label><input id="q" placeholder="พิมพ์ชื่อหรือกลุ่มสาระ" autocomplete="off">
        <ul class="list" id="people">${rows.map((t) => `<li data-k="${esc(`${t.display_name} ${t.subject_group || ''} ${t.position || ''}`.toLowerCase())}">
          ${group ? `<label class="grow" style="margin:0;font-weight:500"><input type="checkbox" value="${t.id}"> ${esc(t.display_name)}` : `<span class="grow">${esc(t.display_name)}`}
          <span class="tiny muted">${esc([t.position, t.subject_group].filter(Boolean).join(' · '))}</span>${group ? '</label>' : `</span><button type="button" class="soft" data-id="${t.id}">คุย</button>`}</li>`).join('')}</ul>
        ${group ? '<div class="actions"><button type="submit">สร้างกลุ่ม</button></div>' : ''}<p class="out" id="pout"></p></form>`;
    const f = app.querySelector('#pickf');
    app.querySelector('#q').addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      for (const li of app.querySelectorAll('#people li')) li.hidden = !!q && !li.dataset.k.includes(q);
    });
    f.addEventListener('click', async (e) => {
      const b = e.target.closest?.('button[data-id]');
      if (!b) return;
      const r = await api('POST', '/api/chat/rooms', { kind: 'direct', user_id: Number(b.dataset.id) });
      location.hash = `#/chat?r=${r.id}`;
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const ids = [...app.querySelectorAll('#people input:checked')].map((c) => Number(c.value));
        const r = await api('POST', '/api/chat/rooms', { kind: 'group', name: f.elements.name.value, member_ids: ids });
        location.hash = `#/chat?r=${r.id}`;
      } catch (err) { const o = app.querySelector('#pout'); o.className = 'out err'; o.textContent = err.message; }
    });
  }

  const bubble = (m) => `<div class="msg${m.mine ? ' me' : ''}" data-mid="${m.id}">
    ${m.mine ? '' : `<div class="who">${esc(m.label || m.name)}</div>`}
    ${m.reply_to ? `<div class="q">${esc(m.reply_name || '')}: ${m.reply_body == null ? '<i>ลบข้อความแล้ว</i>' : esc(m.reply_body)}</div>` : ''}
    <div class="b">${m.deleted ? '<i class="muted">ลบข้อความแล้ว</i>' : esc(m.body)}</div>
    ${m.to_user_id ? `<div class="to">${m.to_user_id === state.me?.user.id ? 'ตอบถึงคุณเท่านั้น' : `ถึง ${esc(m.to_name)} เท่านั้น`}</div>` : ''}
    <div class="t">${esc(thaiTime(m.created_at))}${m.deleted ? '' : ` <button type="button" class="link" data-a="reply" data-id="${m.id}">ตอบ</button>`}${m.mine && !m.deleted ? ` <button type="button" class="link" data-a="del" data-id="${m.id}">ลบ</button>` : ''}</div></div>`;

  async function room(id) {
    const d = await GET(`/api/chat/rooms/${id}/messages`);
    const R = d.room;
    let msgs = d.messages, more = d.more, replyTo = null;
    const lastId = () => msgs.reduce((a, m) => Math.max(a, m.id), 0);
    const sub = R.kind === 'group' ? `${d.members.length} คน` : R.kind === 'homeroom' ? `ครูประจำชั้น: ${R.teachers.map((t) => esc(t.display_name)).join(', ') || '-'}` : '';
    app.innerHTML = `<div id="chatpg"><div class="card chat-head"><a href="#/chat" class="btn ghost">←</a><div class="grow"><b>${esc(R.name)}</b>${sub ? `<br><span class="tiny muted">${sub}</span>` : ''}</div>
        ${R.kind === 'group' ? '<button type="button" class="ghost" data-a="manage">จัดการกลุ่ม</button>' : ''}</div>
      ${R.note ? `<p class="tiny muted chat-note">${esc(R.note)}</p>` : ''}
      <div id="manage"></div>
      <div class="card chat-box"><div id="older"></div><div id="chatlog" class="chatlog"></div></div>
      <form id="chatf" class="card chat-in"><div id="replybar" class="tiny"></div>
        <div class="row" style="align-items:flex-end"><textarea name="body" rows="2" maxlength="2000" class="grow" placeholder="พิมพ์ข้อความ"></textarea><button type="submit">ส่ง</button></div></form></div>`;
    const pg = app.querySelector('#chatpg');
    const log = app.querySelector('#chatlog');
    const draw = (keepBottom = true) => {
      app.querySelector('#older').innerHTML = more ? '<button type="button" class="ghost" data-a="older">ข้อความก่อนหน้า</button>' : '';
      log.innerHTML = msgs.length ? msgs.map(bubble).join('') : '<p class="empty">ยังไม่มีข้อความ เริ่มคุยได้เลย</p>';
      if (keepBottom) log.scrollTop = log.scrollHeight;
    };
    const setReply = (m) => {
      replyTo = m;
      app.querySelector('#replybar').innerHTML = m ? `ตอบ ${esc(m.label || m.name)}${R.kind === 'homeroom' && R.teacher && m.label ? ' <b>(เฉพาะผู้ปกครองคนนี้)</b>' : ''}: ${esc(String(m.body || '').slice(0, 60))}
        <button type="button" class="link" data-a="unreply">ยกเลิก</button>` : '';
    };
    draw();
    const fetchNew = async () => {
      const n = await GET(`/api/chat/rooms/${id}/messages?after=${lastId()}`);
      if (n.messages.length) { msgs = msgs.concat(n.messages); draw(); }
    };
    pg.addEventListener('click', async (e) => {
      const b = e.target.closest?.('[data-a]');
      if (!b) return;
      const a = b.dataset.a;
      if (a === 'older') {
        const o = await GET(`/api/chat/rooms/${id}/messages?before=${msgs[0]?.id || 0}`);
        msgs = o.messages.concat(msgs); more = o.more; draw(false);
      } else if (a === 'reply') setReply(msgs.find((m) => m.id === Number(b.dataset.id)));
      else if (a === 'unreply') setReply(null);
      else if (a === 'del') {
        if (!(await askBox('ลบข้อความนี้', 'ยืนยัน', { danger: true }))) return;
        await api('DELETE', `/api/chat/messages/${b.dataset.id}`);
        const m = msgs.find((x) => x.id === Number(b.dataset.id)); if (m) { m.deleted = true; m.body = null; }
        draw(false);
      } else if (a === 'manage') manage(R, d.members);
    });
    const f = app.querySelector('#chatf'), ta = f.querySelector('textarea');
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = ta.value.trim();
      if (!body) return;
      try {
        await api('POST', `/api/chat/rooms/${id}/messages`, { body, ...(replyTo ? { reply_to: replyTo.id } : {}) });
        ta.value = ''; setReply(null);
        await fetchNew();
      } catch (err) { toast.err(err.message); }
    });
    // Enter ส่ง · Shift+Enter ขึ้นบรรทัดใหม่
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); f.requestSubmit(); } });
    poll = setInterval(() => {
      if (!document.body.contains(log) || !location.hash.includes(`r=${id}`)) return stopPoll();
      if (!document.hidden) fetchNew().catch(() => {});
    }, POLL_MS);
  }

  // เจ้าของกลุ่ม: ชื่อ สมาชิก ปิดกลุ่ม · สมาชิก: ออกจากกลุ่ม
  async function manage(R, members) {
    const box = app.querySelector('#manage');
    if (box.innerHTML) return (box.innerHTML = '');
    const mine = new Set(members.map((m) => m.id));
    const people = R.owner ? (await GET('/api/chat/people')).rows : [];
    box.innerHTML = `<form class="card" id="mgf"><h3>จัดการกลุ่ม</h3>
      ${R.owner ? `<label>ชื่อกลุ่ม</label><input name="name" maxlength="60" value="${esc(R.name)}">
        <label>สมาชิก (ติ๊กออกเพื่อเอาออกจากกลุ่ม)</label><div class="grid">${people.map((t) => `<label class="small" style="margin:0;font-weight:500"><input type="checkbox" class="mem" value="${t.id}" ${mine.has(t.id) ? 'checked' : ''}> ${esc(t.display_name)}</label>`).join('')}</div>
        <div class="actions"><button type="submit">บันทึก</button><button type="button" class="ghost" data-g="archive">ปิดกลุ่ม</button></div>`
        : `<ul class="list">${members.map((m) => `<li>${esc(m.display_name)}${m.role === 'owner' ? ' <span class="pill brand">ผู้สร้าง</span>' : ''}</li>`).join('')}</ul>`}
      <div class="actions"><button type="button" class="ghost" data-g="leave">ออกจากกลุ่ม</button></div></form>`;
    const f = box.querySelector('#mgf');
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const want = new Set([...box.querySelectorAll('.mem:checked')].map((c) => Number(c.value)));
      await api('PUT', `/api/chat/rooms/${R.id}`, { name: f.elements.name.value, add: [...want].filter((i) => !mine.has(i)), remove: [...mine].filter((i) => !want.has(i)) });
      toast('บันทึกแล้ว'); dispatchEvent(new HashChangeEvent('hashchange'));
    });
    f.addEventListener('click', async (e) => {
      const g = e.target.dataset?.g;
      if (!g || !(await askBox(g === 'leave' ? 'ออกจากกลุ่มนี้' : 'ปิดกลุ่มนี้ สมาชิกทุกคนจะไม่เห็นกลุ่มอีก'))) return;
      if (g === 'leave') await api('POST', `/api/chat/rooms/${R.id}/leave`);
      else await api('PUT', `/api/chat/rooms/${R.id}`, { archive: true });
      location.hash = '#/chat';
    });
  }
}
