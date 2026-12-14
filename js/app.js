/* AppMyLife — logic chính (Vanilla JS) · v2.1: Trang chủ mobile, streak, tổng kết, PIN */
function appMyLifeMain() {
  'use strict';
  const L = window.Lunar;

  /* ================= Tiện ích ================= */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const pad = (n) => String(n).padStart(2, '0');
  const keyOf = (jd) => { const [d, m, y] = L.jdToDate(jd); return `${y}-${pad(m)}-${pad(d)}`; };
  const jdOfKey = (k) => { const [y, m, d] = k.split('-').map(Number); return L.jdFromDate(d, m, y); };
  const fmt = (jd) => { const [d, m, y] = L.jdToDate(jd); return `${pad(d)}/${pad(m)}/${y}`; };
  const lunarText = (l) => `${l.day}/${l.month}${l.leap ? ' nhuận' : ''}`;
  const relDay = (n) => (n === 0 ? 'Hôm nay' : n === 1 ? 'Ngày mai' : n === -1 ? 'Hôm qua' : n > 0 ? `Còn ${n} ngày` : `${-n} ngày trước`);
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  const VND = new Intl.NumberFormat('vi-VN');
  const money = (n) => (n < 0 ? '−' : '') + VND.format(Math.abs(Math.round(n))) + 'đ';
  const short = (n) => { const a = Math.abs(n), s = n < 0 ? '−' : ''; return a >= 1e6 ? s + +(a / 1e6).toFixed(2) + 'tr' : a >= 1e3 ? s + Math.round(a / 1e3) + 'k' : s + Math.round(a); };
  const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  function defaultWorkouts() {
    return [['gym', 'Tập Gym / Kháng lực', 300], ['run', 'Chạy bộ / Cardio', 350], ['bike', 'Đạp xe / Bơi lội', 300], ['sport', 'Thể thao ngoài trời', 400]]
      .map(([k, name, kcal]) => ({ id: 'wk-' + k, name, kcal, createdAt: 0, updatedAt: 0 }));
  }
  // Hồ sơ mặc định trung tính: người dùng tự nhập chỉ số riêng
  const defaultProfile = () => ({ sex: 'm', age: 0, height: 0, activity: 1.375, goal: 0, bmrManual: null, updatedAt: 0 });
  function defaultCombos() {
    return [['pho', 'Phở bò', 450], ['comtam', 'Cơm tấm sườn', 650], ['comvp', 'Cơm trưa văn phòng', 600], ['bunbo', 'Bún bò', 500],
      ['banhmi', 'Bánh mì trứng', 350], ['caphe', 'Cà phê sữa', 120], ['trung', '2 trứng luộc', 140], ['uc', 'Ức gà + rau', 350]]
      .map(([k, name, kcal]) => ({ id: 'cb-' + k, name, kcal, createdAt: 0, updatedAt: 0 }));
  }

  const MOODS = [
    { v: 1, e: '😞', t: 'Tệ' }, { v: 2, e: '😕', t: 'Không vui' }, { v: 3, e: '😐', t: 'Bình thường' },
    { v: 4, e: '🙂', t: 'Vui' }, { v: 5, e: '😄', t: 'Tuyệt vời' },
  ];
  const EV_TYPES = {
    gio: { icon: '🕯️', label: 'Ngày giỗ' },
    birthday: { icon: '🎂', label: 'Sinh nhật' },
    other: { icon: '⭐', label: 'Sự kiện' },
  };
  const ALERT_DAYS = 3;

  /* ================= Trạng thái ================= */
  const emptyState = () => ({
    version: 2, tasks: [], notes: [], journal: {}, lunarEvents: [], settings: {},
    inbox: [], routines: [], routineDone: {},
    fin: { main: 0, side: 0, goal: 0, bills: [], tx: [] },
    health: { days: {}, meals: {}, combos: defaultCombos(), workouts: defaultWorkouts(), sessions: {}, profile: defaultProfile() },
  });
  let S = emptyState();
  let todayJd = L.todayJdVN();
  let selJd = todayJd;
  let viewM, viewY;
  let saveTimer = null;
  let quickType = 'task';
  let pendingImport = null;
  let deferredInstall = null;

  const validJd = (v) => Number.isFinite(v) && v > 0;
  // Luôn đảm bảo todayJd / selJd / tháng đang xem hợp lệ (không NaN, không undefined)
  function fixDates() {
    if (!validJd(todayJd)) { const t = new Date(); todayJd = L.jdFromDate(t.getDate(), t.getMonth() + 1, t.getFullYear()); }
    if (!validJd(selJd)) selJd = todayJd;
    if (!Number.isFinite(viewM) || !Number.isFinite(viewY) || viewM < 1 || viewM > 12 || viewY < 1800 || viewY > 2199) setView(selJd);
  }
  function setView(jd) {
    if (!validJd(jd)) jd = validJd(selJd) ? selJd : (validJd(todayJd) ? todayJd : L.todayJdVN());
    const [, m, y] = L.jdToDate(jd); viewM = m; viewY = y;
  }
  setView(todayJd);

  function save(immediate) {
    clearTimeout(saveTimer);
    const run = () => DB.set('state', S).then(renderStorage).catch((e) => toast('⚠️ Lỗi lưu dữ liệu: ' + e.message));
    if (immediate) return run();
    saveTimer = setTimeout(run, 200);
  }

  function normalize(raw) {
    const st = emptyState();
    if (!raw || typeof raw !== 'object') return st;
    const arr = (a) => (Array.isArray(a) ? a.filter((x) => x && typeof x === 'object' && x.id) : []);
    st.tasks = arr(raw.tasks).filter((t) => typeof t.title === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.date));
    st.notes = arr(raw.notes).filter((n) => typeof n.text === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(n.date));
    st.lunarEvents = arr(raw.lunarEvents)
      .map((e) => ({ ...e, day: +e.day, month: +e.month }))
      .filter((e) => e.name && e.day >= 1 && e.day <= 30 && e.month >= 1 && e.month <= 12);
    if (raw.journal && typeof raw.journal === 'object') {
      for (const [k, v] of Object.entries(raw.journal)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v && typeof v === 'object') st.journal[k] = { mood: +v.mood || 0, text: String(v.text || ''), updatedAt: +v.updatedAt || 0 };
      }
    }
    if (raw.settings && typeof raw.settings === 'object') st.settings = { ...raw.settings };
    const DK = /^\d{4}-\d{2}-\d{2}$/;
    st.inbox = arr(raw.inbox).filter((i) => typeof i.text === 'string');
    st.routines = arr(raw.routines)
      .map((r) => ({
        ...r, days: (Array.isArray(r.days) ? r.days : []).map(Number).filter((d) => d >= 0 && d <= 6), end: r.end || '',
        time: /^\d{2}:\d{2}$/.test(r.time || '') ? r.time : '',
        dom: +r.dom >= 1 && +r.dom <= 31 ? Math.round(+r.dom) : 0, // >0: lặp hằng tháng (Dương lịch) vào ngày này
        prio: [1, 2, 3].includes(+r.prio) ? +r.prio : 2, note: String(r.note || ''),
      }))
      .filter((r) => r.title && (r.dom > 0 || (r.time && r.days.length)));
    if (raw.routineDone && typeof raw.routineDone === 'object') {
      for (const [k, v] of Object.entries(raw.routineDone)) if (DK.test(k) && Array.isArray(v) && v.length) st.routineDone[k] = v.map(String);
    }
    const f = raw.fin && typeof raw.fin === 'object' ? raw.fin : {};
    st.fin = {
      main: +f.main || 0, side: +f.side || 0, goal: +f.goal || 0,
      bills: arr(f.bills).map((b) => ({ ...b, amount: +b.amount || 0 })).filter((b) => b.name && b.amount > 0),
     tx: arr(f.tx).map((t) => ({ ...t, amount: +t.amount || 0, type: t.type === 'in' ? 'in' : 'out', label: String(t.label || ''), cat: t.cat ? String(t.cat) : '' }))
        .filter((t) => t.amount > 0 && DK.test(t.date)),
    };
    const h = raw.health && typeof raw.health === 'object' ? raw.health : {};
    st.health = { days: {}, meals: {}, combos: Array.isArray(h.combos) ? arr(h.combos).map((c) => ({ ...c, kcal: +c.kcal || 0 })).filter((c) => c.name && c.kcal > 0) : defaultCombos() };
    if (h.days && typeof h.days === 'object') {
      for (const [k, v] of Object.entries(h.days)) {
        if (!DK.test(k) || !v || typeof v !== 'object') continue;
        const d = { updatedAt: +v.updatedAt || 0 };
        ['steps', 'kcalOut', 'sleep', 'workouts', 'weight', 'kextra'].forEach((x) => { if (v[x] != null && !isNaN(+v[x])) d[x] = +v[x]; });
        st.health.days[k] = d;
      }
    }
    if (h.meals && typeof h.meals === 'object') {
      for (const [k, v] of Object.entries(h.meals)) if (DK.test(k) && Array.isArray(v) && v.length) st.health.meals[k] = v.map(String);
    }
    st.health.workouts = Array.isArray(h.workouts) ? arr(h.workouts).map((c) => ({ ...c, kcal: +c.kcal || 0 })).filter((c) => c.name && c.kcal > 0) : defaultWorkouts();
    st.health.sessions = {};
    if (h.sessions && typeof h.sessions === 'object') {
      for (const [k, v] of Object.entries(h.sessions)) if (DK.test(k) && Array.isArray(v) && v.length) st.health.sessions[k] = v.map(String);
    }
    const pr = h.profile && typeof h.profile === 'object' ? h.profile : {};
    const clampN = (v, mx) => Math.max(0, Math.min(mx, Math.round(+v || 0)));
    st.health.profile = {
      sex: pr.sex === 'f' ? 'f' : 'm', age: clampN(pr.age, 120), height: clampN(pr.height, 250),
      activity: [1.2, 1.375, 1.55, 1.725].includes(+pr.activity) ? +pr.activity : 1.375,
      goal: [-450, 0, 300].includes(+pr.goal) ? +pr.goal : 0,
      bmrManual: +pr.bmrManual > 0 ? Math.round(+pr.bmrManual) : null, updatedAt: +pr.updatedAt || 0,
    };
    return st;
  }

  /* ================= Toast ================= */
  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  /* ================= Sự kiện âm lịch ================= */
  function eventMatchesJd(ev, jd) {
    const l = L.lunarOfJd(jd);
    if (l.leap || l.month !== ev.month) return false;
    if (l.day === ev.day) return true;
    // Sự kiện ngày 30 nhưng tháng thiếu (29 ngày) -> tính vào ngày 29
    return ev.day === 30 && l.day === 29 && L.lunarOfJd(jd + 1).day === 1;
  }
  const eventsOn = (jd) => S.lunarEvents.filter((e) => eventMatchesJd(e, jd));

  function nextOccurrence(ev, fromJd) {
    const ly = L.lunarOfJd(fromJd).year;
    for (let y = ly - 1; y <= ly + 2; y++) {
      const jd = L.lunarToJd(ev.day, ev.month, y);
      if (jd != null && jd >= fromJd) return jd;
    }
    return null;
  }

  function upcomingEvents() {
    return S.lunarEvents
      .map((ev) => { const jd = nextOccurrence(ev, todayJd); return { ev, jd, diff: jd - todayJd }; })
      .filter((x) => x.jd != null && x.diff <= ALERT_DAYS)
      .sort((a, b) => a.diff - b.diff);
  }

  /* ================= Header ================= */
  function renderHeader() {
    const i = L.dayInfo(todayJd);
    $('#hdr-today').textContent = `${i.weekdayName}, ${fmt(todayJd)} · ${lunarText(i.lunar)} ${i.canChiYear} (ÂL)`;
  }

  /* ================= Lịch tháng ================= */
  function renderCalendar() {
    fixDates();
    $('#cal-title').textContent = `Tháng ${pad(viewM)}, ${viewY}`; // đặt tiêu đề trước để luôn hiện dù phần vẽ lưới có lỗi
    const first = L.jdFromDate(1, viewM, viewY);
    const offset = (L.weekday(first) + 6) % 7; // tuần bắt đầu Thứ 2
    const start = first - offset;
    const daysInMonth = new Date(viewY, viewM, 0).getDate();
    const weeks = Math.ceil((offset + daysInMonth) / 7);

    // Thống kê công việc theo ngày
    const taskMap = new Map();
    for (const t of S.tasks) {
      const m = taskMap.get(t.date) || { total: 0, undone: 0 };
      m.total++; if (!t.done) m.undone++;
      taskMap.set(t.date, m);
    }

    const monthly = S.routines.filter((r) => r.dom);
    let html = '';
    for (let n = 0; n < weeks * 7; n++) {
      const jd = start + n;
      const [d, m] = L.jdToDate(jd);
      const mr = monthly.filter((r) => domMatch(r, jd));
      const l = L.lunarOfJd(jd);
      const wd = L.weekday(jd);
      const hol = L.holidays(jd);
      const evs = eventsOn(jd);
      const tk = taskMap.get(keyOf(jd));
      const cls = ['cal-cell'];
      if (m !== viewM) cls.push('out');
      if (wd === 6) cls.push('sat');
      if (wd === 0) cls.push('sun');
      if (hol.some((h) => h.off)) cls.push('holiday');
      if (l.day === 1) cls.push('m1');
      if (l.day === 15) cls.push('m15');
      if (jd === todayJd) cls.push('today');
      if (jd === selJd) cls.push('selected');
      const lunarLbl = l.day === 1 || n === 0 ? `${l.day}/${l.month}${l.leap ? 'N' : ''}` : l.day;
      let dots = '';
      if (evs.length) dots += '<i class="bg-pink-400"></i>';
      if (mr.length) dots += '<i class="bg-violet-400"></i>';
      if (tk) dots += `<i class="${tk.undone ? 'bg-sky-400' : 'bg-emerald-400'}"></i>`;
      const title = [fmt(jd), `Âm lịch: ${lunarText(l)}`, ...hol.map((h) => h.name), ...evs.map((e) => e.name), ...mr.map((r) => '📅 ' + r.title)].join('\n');
      html += `<button class="${cls.join(' ')}" data-jd="${jd}" title="${esc(title)}">
        ${hol.length ? '<span class="hd"></span>' : ''}
        <span class="s">${d}</span><span class="l">${lunarLbl}</span>
        ${dots ? `<span class="dots">${dots}</span>` : ''}
      </button>`;
    }
    $('#cal-grid').innerHTML = html;
    $('#cal-title').textContent = `Tháng ${pad(viewM)}, ${viewY}`;

    // Phụ đề: các tháng âm trong tháng dương đang xem
    const lA = L.lunarOfJd(first), lB = L.lunarOfJd(first + daysInMonth - 1);
    const mA = `tháng ${lA.month}${lA.leap ? ' nhuận' : ''}`;
    const mB = `tháng ${lB.month}${lB.leap ? ' nhuận' : ''}`;
    $('#cal-subtitle').textContent = lA.year === lB.year
      ? `Âm lịch: ${mA === mB ? mA : mA + ' – ' + mB} năm ${L.canChiYear(lA.year)}`
      : `Âm lịch: ${mA} ${L.canChiYear(lA.year)} – ${mB} ${L.canChiYear(lB.year)}`;
    $('#cal-jump').value = keyOf(selJd);
  }

  /* ================= Chi tiết ngày ================= */
  function renderDayDetail() {
    const i = L.dayInfo(selJd);
    const diff = selJd - todayJd;
    const evs = eventsOn(selJd);
    const gio = i.gioHoangDao.map((g) => `<span class="rounded-md bg-white/5 px-1.5 py-0.5">${g.chi} <span class="text-slate-500">${g.from}-${g.to}h</span></span>`).join('');
    const hol = i.holidays.map((h) => `<span class="rounded-full ${h.off ? 'bg-red-500/20 text-red-300' : 'bg-amber-500/15 text-amber-200'} px-2.5 py-1 text-xs">${h.kind === 'lunar' ? '🏮' : '🎉'} ${esc(h.name)}${h.off ? ' · nghỉ lễ' : ''}</span>`).join('');
    const ev = evs.map((e) => `<span class="rounded-full bg-pink-500/20 px-2.5 py-1 text-xs text-pink-200">${EV_TYPES[e.type]?.icon || '⭐'} ${esc(e.name)}</span>`).join('');
    const special = i.lunar.day === 1 ? '<span class="text-rose-300">Mùng 1</span>' : i.lunar.day === 15 ? '<span class="text-amber-300">Ngày Rằm</span>' : '';

    $('#day-detail').innerHTML = `
      <div class="flex items-stretch gap-3">
        <div class="flex-1 rounded-2xl bg-gradient-to-br from-sky-500/15 to-indigo-500/10 p-3 text-center">
          <div class="text-xs font-medium ${i.weekday === 0 ? 'text-rose-300' : 'text-sky-300'}">${i.weekdayName}</div>
          <div class="my-0.5 text-5xl font-bold leading-none text-white">${i.day}</div>
          <div class="text-xs text-slate-400">Tháng ${i.month}, ${i.year}</div>
        </div>
        <div class="flex-1 rounded-2xl bg-gradient-to-br from-amber-500/15 to-rose-500/10 p-3 text-center">
          <div class="text-xs font-medium text-amber-300">Âm lịch</div>
          <div class="my-0.5 text-5xl font-bold leading-none text-amber-100">${i.lunar.day}</div>
          <div class="text-xs text-slate-400">Tháng ${i.lunarMonthName}${i.lunar.leap ? ' (nhuận)' : ''} · ${i.lunarMonthLength === 30 ? 'Đủ' : 'Thiếu'}</div>
        </div>
      </div>
      <div class="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[13px]">
        <div><span class="text-slate-500">Ngày:</span> <b class="font-medium text-slate-200">${i.canChiDay}</b></div>
        <div><span class="text-slate-500">Tháng:</span> <b class="font-medium text-slate-200">${i.canChiMonth}</b></div>
        <div><span class="text-slate-500">Năm:</span> <b class="font-medium text-slate-200">${i.canChiYear}</b></div>
        <div><span class="text-slate-500">Tiết khí:</span> <b class="font-medium text-slate-200">${i.tietKhi}</b></div>
      </div>
      <div class="mt-2 text-[12px] text-slate-500">${diff === 0 ? '📍 Hôm nay' : relDay(diff)}${special ? ' · ' + special : ''}</div>
      <div class="mt-3">
        <div class="mb-1 text-xs text-slate-500">Giờ Hoàng đạo</div>
        <div class="flex flex-wrap gap-1 text-[11.5px] text-slate-300">${gio}</div>
      </div>
      ${hol || ev ? `<div class="mt-3 flex flex-wrap gap-1.5">${hol}${ev}</div>` : ''}
    `;
  }

  /* ================= Cảnh báo sự kiện sắp tới ================= */
  function renderAlerts() {
    const up = upcomingEvents();
    const html = up.map(({ ev, jd, diff }) => {
      const t = EV_TYPES[ev.type] || EV_TYPES.other;
      return `<button class="alert-card ${diff === 0 ? 'today' : ''} w-full text-left" data-jd="${jd}">
        <div class="text-3xl">${t.icon}</div>
        <div class="min-w-0 flex-1">
          <div class="text-[11px] font-semibold uppercase tracking-wider ${diff === 0 ? 'text-rose-200' : 'text-amber-200'}">${diff === 0 ? '🔔 Hôm nay' : '⏰ ' + relDay(diff)} · ${t.label}</div>
          <div class="truncate font-semibold text-white">${esc(ev.name)}</div>
          <div class="text-xs text-slate-300">${ev.day}/${ev.month} ÂL · ${L.TUAN[L.weekday(jd)]}, ${fmt(jd)}${ev.note ? ' · ' + esc(ev.note) : ''}</div>
        </div>
      </button>`;
    }).join('');
    $('#alerts').innerHTML = html;
    $('#ev-alerts-mobile').innerHTML = html;
    $('#nav-ev-dot').classList.toggle('hidden', up.length === 0);
    return up;
  }

  /* ================= Danh sách sự kiện ================= */
  function renderEvents() {
    const list = S.lunarEvents
      .map((ev) => { const jd = nextOccurrence(ev, todayJd); return { ev, jd, diff: jd - todayJd }; })
      .sort((a, b) => a.diff - b.diff);
    $('#ev-count').textContent = list.length;
    if (!list.length) {
      $('#ev-list').innerHTML = '<li class="py-4 text-center text-sm text-slate-500">Chưa có sự kiện nào. Thêm ngày giỗ, sinh nhật âm lịch của người thân ở trên.</li>';
    } else {
      $('#ev-list').innerHTML = list.map(({ ev, jd, diff }) => {
        const t = EV_TYPES[ev.type] || EV_TYPES.other;
        const soon = diff <= ALERT_DAYS;
        return `<li class="item ${soon ? '!border-rose-400/40 !bg-rose-500/10' : ''}">
          <div class="text-xl leading-none">${t.icon}</div>
          <div class="min-w-0 flex-1">
            <div class="truncate text-sm font-medium text-slate-100">${esc(ev.name)}</div>
            <div class="text-xs text-slate-400">${ev.day} tháng ${L.THANG_AM[ev.month - 1]} ÂL → <span class="text-slate-300">${fmt(jd)}</span>
              · <span class="${soon ? 'font-semibold text-rose-300' : ''}">${relDay(diff)}</span></div>
            ${ev.note ? `<div class="mt-0.5 truncate text-xs text-slate-500">${esc(ev.note)}</div>` : ''}
          </div>
          <div class="act flex gap-0.5">
            <button class="icon-btn !h-7 !w-7" data-ev-goto="${jd}" title="Xem trên lịch">📅</button>
            <button class="icon-btn !h-7 !w-7" data-ev-edit="${ev.id}" title="Sửa">✏️</button>
            <button class="icon-btn !h-7 !w-7" data-ev-del="${ev.id}" title="Xóa">🗑️</button>
          </div>
        </li>`;
      }).join('');
    }
    updateEventPreview();
  }

  function fillLunarSelects(daySel, monthSel) {
    daySel.innerHTML = Array.from({ length: 30 }, (_, i) => `<option value="${i + 1}">Ngày ${i + 1}</option>`).join('');
    monthSel.innerHTML = L.THANG_AM.map((n, i) => `<option value="${i + 1}">Th. ${n}</option>`).join('');
  }

  function setEventFormDefaults(jd) {
    if ($('#ev-id').value || $('#ev-name').value.trim()) return;
    const l = L.lunarOfJd(jd);
    $('#ev-day').value = l.day;
    $('#ev-month').value = l.month;
    updateEventPreview();
  }

  function updateEventPreview() {
    const ev = { day: +$('#ev-day').value, month: +$('#ev-month').value };
    if (!ev.day || !ev.month) return;
    const jd = nextOccurrence(ev, todayJd);
    $('#ev-preview').textContent = jd != null ? `Lần tới: ${fmt(jd)} (${relDay(jd - todayJd).toLowerCase()})` : '';
  }

  function resetEventForm() {
    $('#ev-id').value = '';
    $('#ev-name').value = '';
    $('#ev-note').value = '';
    $('#ev-type').value = 'gio';
    $('#ev-submit').textContent = 'Thêm';
    $('#ev-cancel').classList.add('hidden');
    setEventFormDefaults(selJd);
  }

  function addEvent(data) {
    S.lunarEvents.push({ id: uid(), createdAt: Date.now(), updatedAt: Date.now(), note: '', type: 'gio', ...data });
    save(); renderDayRelated(); renderEvents(); renderAlerts();
  }

  /* ================= Công việc ================= */
  function renderTasks() {
    renderRoutines();
    const key = keyOf(selJd);
    const list = S.tasks.filter((t) => t.date === key).sort((a, b) =>
      (a.done - b.done) || (a.time || '99').localeCompare(b.time || '99') || (b.prio - a.prio) || (a.createdAt - b.createdAt));
    const done = list.filter((t) => t.done).length;
    $('#task-count').textContent = `${done}/${list.length}`;
    $('#task-progress').style.width = list.length ? (done / list.length * 100) + '%' : '0%';
    $('#task-date').textContent = dateLabel(selJd);

    // Việc tồn đọng
    const overdue = selJd === todayJd ? S.tasks.filter((t) => !t.done && t.date < key) : [];
    $('#task-overdue').innerHTML = overdue.length ? `
      <div class="flex items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
        <span class="flex-1">⚠️ ${overdue.length} việc chưa xong từ những ngày trước</span>
        <button id="btn-carry" class="chip !bg-amber-400/20 !text-amber-100">Chuyển sang hôm nay</button>
      </div>` : '';

    $('#task-list').innerHTML = list.length ? list.map((t) => `
      <li class="item prio-${t.prio || 2}" data-task="${t.id}">
        <button class="check ${t.done ? 'on' : ''}" data-task-toggle="${t.id}" aria-label="Hoàn thành">
          ${t.done ? '<svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="#fff" stroke-width="3.5"><path d="M5 12l5 5 9-10"/></svg>' : ''}
        </button>
        <div class="min-w-0 flex-1">
          <div class="break-words text-sm ${t.done ? 'done-text' : 'text-slate-100'}">${esc(t.title)}</div>
          ${t.time ? `<div class="mt-0.5 text-[11px] text-sky-300/80">🕒 ${t.time}${clashOf(t) ? ` <span class="text-amber-300">⚠️ trùng “${esc(clashOf(t).title)}”</span>` : ''}</div>` : ''}
        </div>
        <div class="act flex gap-0.5">
          ${t.done ? '' : `<button class="icon-btn !h-7 !w-7" data-task-tmr="${t.id}" title="Dời sang ngày mai">➡️</button>`}
          <button class="icon-btn !h-7 !w-7" data-task-edit="${t.id}" title="Sửa">✏️</button>
          <button class="icon-btn !h-7 !w-7" data-task-del="${t.id}" title="Xóa">🗑️</button>
        </div>
      </li>`).join('')
      : '<li class="py-6 text-center text-sm text-slate-500">Không có công việc nào cho ngày này 🌿</li>';
    renderHub();
  }

  function addTask(title, time, prio, jd = selJd) {
    title = title.trim();
    if (!title) return false;
    S.tasks.push({ id: uid(), date: keyOf(jd), title, time: time || '', prio: +prio || 2, done: false, createdAt: Date.now(), updatedAt: Date.now() });
    save(); renderTasks(); renderCalendar();
    return true;
  }

  /* ================= Nhật ký & ghi chú ================= */
  function dateLabel(jd) {
    const i = L.dayInfo(jd);
    const diff = jd - todayJd;
    const rel = diff === 0 ? 'Hôm nay · ' : diff === 1 ? 'Ngày mai · ' : diff === -1 ? 'Hôm qua · ' : '';
    return `${rel}${i.weekdayName}, ${fmt(jd)} · ${lunarText(i.lunar)} ÂL`;
  }

  function renderJournal() {
    const key = keyOf(selJd);
    const j = S.journal[key] || { mood: 0, text: '' };
    $('#journal-date').textContent = dateLabel(selJd);
    $('#mood-row').innerHTML = MOODS.map((m) => `<button class="mood-btn ${j.mood === m.v ? 'on' : ''}" data-mood="${m.v}" title="${m.t}">${m.e}</button>`).join('');
    const ta = $('#journal-text');
    if (document.activeElement !== ta || ta.dataset.key !== key) ta.value = j.text || '';
    ta.dataset.key = key;
    $('#journal-status').textContent = j.updatedAt ? 'Cập nhật ' + new Date(j.updatedAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '';

    // Ngày này năm trước
    const [, mm, yy] = L.jdToDate(selJd);
    const md = key.slice(4);
    const mem = Object.entries(S.journal)
      .filter(([k, v]) => k.slice(4) === md && +k.slice(0, 4) < yy && (v.text || v.mood))
      .sort((a, b) => b[0].localeCompare(a[0]));
    $('#journal-memory').innerHTML = mem.length ? `
      <div class="rounded-xl border border-indigo-400/20 bg-indigo-500/10 p-3">
        <div class="mb-1.5 text-xs font-medium text-indigo-200">🕰️ Ngày này những năm trước</div>
        ${mem.map(([k, v]) => `<div class="mt-1 text-xs text-slate-300"><b class="text-slate-200">${k.slice(0, 4)}</b> ${MOODS[v.mood - 1]?.e || ''} ${esc((v.text || '').slice(0, 160))}${(v.text || '').length > 160 ? '…' : ''}</div>`).join('')}
      </div>` : '';
    void mm;
    renderNotes();
  }

  function setJournal(patch) {
    const key = keyOf(selJd);
    const cur = S.journal[key] || { mood: 0, text: '' };
    const next = { ...cur, ...patch, updatedAt: Date.now() };
    if (!next.mood && !next.text.trim()) delete S.journal[key];
    else S.journal[key] = next;
    save();
    $('#journal-status').textContent = 'Đã lưu ✓';
    renderSearch();
  }

  function renderNotes() {
    const key = keyOf(selJd);
    const list = S.notes.filter((n) => n.date === key).sort((a, b) => b.createdAt - a.createdAt);
    $('#note-count').textContent = list.length;
    $('#note-list').innerHTML = list.length ? list.map((n) => `
      <li class="item">
        <div class="min-w-0 flex-1">
          <div class="whitespace-pre-wrap break-words text-sm text-slate-200">${esc(n.text)}</div>
          <div class="mt-0.5 text-[11px] text-slate-500">${new Date(n.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</div>
        </div>
        <div class="act flex gap-0.5">
          <button class="icon-btn !h-7 !w-7" data-note-edit="${n.id}" title="Sửa">✏️</button>
          <button class="icon-btn !h-7 !w-7" data-note-del="${n.id}" title="Xóa">🗑️</button>
        </div>
      </li>`).join('')
      : '<li class="py-3 text-center text-sm text-slate-500">Chưa có ghi chú cho ngày này.</li>';
    renderSearch();
  }

  function addNote(text, jd = selJd) {
    text = text.trim();
    if (!text) return false;
    S.notes.push({ id: uid(), date: keyOf(jd), text, createdAt: Date.now(), updatedAt: Date.now() });
    save(); renderNotes();
    return true;
  }

  /* ================= Lịch cố định (lớp 1 của thời gian biểu) ================= */
  const WD_LABEL = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const WD_ORDER = [1, 2, 3, 4, 5, 6, 0];
  const PRESETS = {
    office: { title: 'Giờ làm hành chính', time: '08:00', end: '17:00', days: [1, 2, 3, 4, 5] },
    gymPm: { title: 'Tập Gym tối', time: '18:30', end: '19:30', days: [1, 3, 5] },
    gymSun: { title: 'Tập Gym sáng CN', time: '06:30', end: '07:30', days: [0] },
  };
  const CHECK_SVG = '<svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="#fff" stroke-width="3.5"><path d="M5 12l5 5 9-10"/></svg>';
  let rtDays = new Set([1, 2, 3, 4, 5]);
  // Lặp hằng tháng: ngày thiếu (VD 31 vào tháng 30 ngày, 29/30/31 vào tháng 2) hiện vào ngày cuối tháng
  const domMatch = (r, jd) => { const [d, m, y] = L.jdToDate(jd); return d === Math.min(r.dom, new Date(y, m, 0).getDate()); };
  const routinesOn = (jd) => {
    const wd = L.weekday(jd);
    return S.routines.filter((r) => (r.dom ? domMatch(r, jd) : r.days.includes(wd))).sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
  };
  const clashOf = (t) => (t.time ? routinesOn(selJd).find((r) => r.end && t.time >= r.time && t.time < r.end) : null);
  const rtRange = (r) => (r.time ? r.time + (r.end ? '–' + r.end : '') : 'Cả ngày');
  const PRIO_COL = { 3: '#f43f5e', 2: '#f59e0b', 1: '#10b981' };
  let rtMode = 'week'; // 'week' = theo thứ trong tuần, 'month' = hằng tháng (Dương lịch)

  function renderRoutines() {
    const done = S.routineDone[keyOf(selJd)] || [];
    const list = routinesOn(selJd);
    $('#routine-list').innerHTML = list.length ? list.map((r) => `
      <li class="item ${done.includes(r.id) ? 'opacity-60' : ''}" style="border-left:3px solid ${r.dom ? PRIO_COL[r.prio] || '#a78bfa' : '#a78bfa'}">
        <button class="check ${done.includes(r.id) ? 'on' : ''}" data-rt-toggle="${r.id}" aria-label="Đã làm">${done.includes(r.id) ? CHECK_SVG : ''}</button>
        <div class="min-w-0 flex-1">
          <div class="break-words text-sm ${done.includes(r.id) ? 'done-text' : 'text-slate-100'}">${esc(r.title)}</div>
          <div class="mt-0.5 text-[11px] text-violet-300/80">${r.dom ? '📅 Hằng tháng · ' : '🔁 '}${rtRange(r)}${streakBadge(r)}</div>
          ${r.note ? `<div class="mt-0.5 whitespace-pre-wrap break-words text-xs text-slate-400">${esc(r.note)}</div>` : ''}
        </div>
      </li>`).join('') : '<li class="py-2 text-center text-xs text-slate-500">Không có lịch cố định cho ngày này.</li>';
    $('#rt-list').innerHTML = S.routines.length ? S.routines.map((r) => `
      <li class="flex items-center gap-2 text-xs text-slate-300">
        <span class="min-w-0 flex-1 truncate">${esc(r.title)} · ${r.dom ? `📅 ngày ${r.dom} hằng tháng${r.time ? ' · ' + r.time : ''}` : `${rtRange(r)} · ${WD_ORDER.filter((d) => r.days.includes(d)).map((d) => WD_LABEL[d]).join(' ')}`}</span>
        <button class="icon-btn !h-7 !w-7" data-rt-del="${r.id}" title="Xóa lịch lặp">🗑️</button>
      </li>`).join('') : '<li class="text-xs text-slate-500">Chưa có lịch lặp nào — chọn mẫu nhanh ở trên.</li>';
    $('#rt-days').innerHTML = WD_ORDER.map((d) => `<button type="button" class="dchip ${rtDays.has(d) ? 'on' : ''}" data-wd="${d}">${WD_LABEL[d]}</button>`).join('');
    renderHub();
  }

  function setRtMode(mode) {
    rtMode = mode;
    $$('[data-rt-mode]').forEach((b) => b.classList.toggle('on', b.dataset.rtMode === mode));
    const mo = mode === 'month';
    $('#rt-week-fields').classList.toggle('hidden', mo); $('#rt-month-fields').classList.toggle('hidden', !mo);
    $('#rt-end').classList.toggle('hidden', mo); $('#rt-arrow').classList.toggle('hidden', mo);
    $('#rt-time-lbl').textContent = mo ? 'Giờ (tùy chọn):' : 'Giờ:';
    $('#rt-presets').classList.toggle('hidden', mo);
  }

  function addRoutine(r) {
    if (!r.title || (!r.dom && (!r.time || !r.days.length))) { toast(r.dom ? '❌ Cần nhập tên việc' : '❌ Cần tên, giờ bắt đầu và ít nhất 1 thứ'); return false; }
    S.routines.push({ id: uid(), createdAt: Date.now(), updatedAt: Date.now(), time: '', end: '', dom: 0, prio: 2, note: '', ...r, days: [...r.days] });
    save(); renderTasks();
    return true;
  }

  /* ================= Hộp nháp nhanh ================= */
  function renderInbox() {
    const list = S.inbox.slice().sort((a, b) => b.createdAt - a.createdAt);
    $('#inbox-count').textContent = list.length;
    $('#inbox-list').innerHTML = list.length ? list.map((i) => `
      <li class="item">
        <div class="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm text-slate-200">${esc(i.text)}</div>
        <div class="act flex gap-0.5">
          <button class="icon-btn !h-7 !w-7" data-ib-task="${i.id}" title="Chuyển thành việc (ngày đang chọn)">✅</button>
          <button class="icon-btn !h-7 !w-7" data-ib-note="${i.id}" title="Chuyển thành ghi chú">📝</button>
          <button class="icon-btn !h-7 !w-7" data-ib-del="${i.id}" title="Xóa">🗑️</button>
        </div>
      </li>`).join('') : '<li class="py-3 text-center text-sm text-slate-500">Hộp nháp trống. Ném ý tưởng vào đây, phân loại sau.</li>';
  }

  function addInbox(text) {
    text = text.trim();
    if (!text) return false;
    S.inbox.push({ id: uid(), text, createdAt: Date.now(), updatedAt: Date.now() });
    save(); renderInbox();
    return true;
  }

  /* ================= #tag & tìm kiếm nhật ký ================= */
  const TAG_RE = /#[\p{L}\p{N}_]+/gu;
  const tagsOf = (s) => (String(s || '').match(TAG_RE) || []).map((t) => t.toLowerCase());

  function renderSearch() {
    const cnt = new Map();
    const countTags = (txt) => new Set(tagsOf(txt)).forEach((t) => cnt.set(t, (cnt.get(t) || 0) + 1));
    Object.values(S.journal).forEach((v) => countTags(v.text));
    S.notes.forEach((n) => countTags(n.text));
    $('#journal-tags').innerHTML = Array.from(cnt).sort((a, b) => b[1] - a[1]).slice(0, 14)
      .map(([t, c]) => `<button type="button" class="chip" data-tag="${esc(t)}">${esc(t)} <span class="text-slate-500">${c}</span></button>`).join('');

    const q = $('#journal-search').value.trim(), box = $('#journal-results');
    if (!q) { box.innerHTML = ''; return; }
    const fq = fold(q), hits = [];
    for (const [k, v] of Object.entries(S.journal)) if (fold(v.text).includes(fq)) hits.push({ k, text: v.text, icon: '📔' });
    for (const n of S.notes) if (fold(n.text).includes(fq)) hits.push({ k: n.date, text: n.text, icon: '📝' });
    hits.sort((a, b) => b.k.localeCompare(a.k));
    const snip = (t) => (t.split('\n').find((l) => fold(l).includes(fq)) || t).slice(0, 140);
    box.innerHTML = hits.length
      ? hits.slice(0, 30).map((h) => `
        <button type="button" class="item w-full text-left" data-jump="${h.k}">
          <span>${h.icon}</span>
          <div class="min-w-0 flex-1"><div class="text-[11px] text-slate-500">${h.k.split('-').reverse().join('/')}</div><div class="line-clamp-2 text-xs text-slate-300">${esc(snip(h.text))}</div></div>
        </button>`).join('') + (hits.length > 30 ? `<div class="text-center text-[11px] text-slate-500">…và ${hits.length - 30} kết quả nữa</div>` : '')
      : '<div class="py-2 text-center text-xs text-slate-500">Không tìm thấy kết quả nào.</div>';
  }

  /* ================= Thời tiết (Open-Meteo) ================= */
  const WX_CITIES = [
    { name: 'Quảng Ngãi', lat: 15.12, lon: 108.80 }, { name: 'Hà Nội', lat: 21.03, lon: 105.85 }, { name: 'TP. Hồ Chí Minh', lat: 10.82, lon: 106.63 },
    { name: 'Đà Nẵng', lat: 16.07, lon: 108.22 }, { name: 'Huế', lat: 16.46, lon: 107.59 }, { name: 'Hải Phòng', lat: 20.84, lon: 106.69 },
    { name: 'Cần Thơ', lat: 10.03, lon: 105.77 }, { name: 'Nha Trang', lat: 12.24, lon: 109.19 }, { name: 'Quy Nhơn', lat: 13.78, lon: 109.22 },
    { name: 'Tam Kỳ', lat: 15.57, lon: 108.47 }, { name: 'Pleiku', lat: 13.98, lon: 108.00 }, { name: 'Buôn Ma Thuột', lat: 12.67, lon: 108.04 },
    { name: 'Đà Lạt', lat: 11.94, lon: 108.44 }, { name: 'Vũng Tàu', lat: 10.35, lon: 107.08 }, { name: 'Biên Hòa', lat: 10.95, lon: 106.82 },
    { name: 'Vinh', lat: 18.68, lon: 105.68 }, { name: 'Thanh Hóa', lat: 19.81, lon: 105.78 }, { name: 'Đồng Hới', lat: 17.47, lon: 106.62 },
    { name: 'Hạ Long', lat: 20.95, lon: 107.08 }, { name: 'Tuy Hòa', lat: 13.09, lon: 109.31 }, { name: 'Phan Thiết', lat: 10.93, lon: 108.10 },
  ];
  const wxEmoji = (c) => (c === 0 ? '☀️' : c <= 2 ? '🌤️' : c === 3 ? '☁️' : c <= 48 ? '🌫️' : c <= 57 ? '🌦️' : c <= 67 ? '🌧️' : c <= 77 ? '❄️' : c <= 82 ? '🌦️' : c <= 86 ? '🌨️' : '⛈️');
  let WX = null, wxErr = '';

  // Dự báo mưa 2 giờ tới (cuốn chiếu): giờ hiện tại H -> lấy khung H+1 và H+2 (VD 7h => 08h–10h)
  function wxNext2h() {
    if (!WX || !WX.hourly) return null;
    const now = new Date(), H = now.getHours();
    const slots = [1, 2].map((k) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), H + k);
      const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
      return WX.hourly.find((x) => x.k === key);
    }).filter(Boolean);
    if (!slots.length) return null;
    const pop = Math.max(...slots.map((x) => x.p)), t1 = Math.round(Math.min(...slots.map((x) => x.t))), t2 = Math.round(Math.max(...slots.map((x) => x.t)));
    return {
      pop,
      label: `2h tới (${pad((H + 1) % 24)}h–${pad((H + 3) % 24)}h)`,
      txt: pop >= 50 ? `khả năng mưa ${pop}%` : pop >= 30 ? `có thể mưa ${pop}%` : `ít mưa ${pop}%`,
      cls: pop >= 70 ? 'text-rose-400' : pop >= 50 ? 'text-orange-300' : 'text-slate-300',
      icon: pop >= 50 ? '☔' : pop >= 30 ? '🌦️' : '🌤️',
      temp: t1 === t2 ? `${t1}°C` : `${t1}–${t2}°C`,
    };
  }

  function renderWeather() {
    const loc = S.settings.loc || WX_CITIES[0];
    const known = WX_CITIES.some((c) => c.name === loc.name);
    $('#wx-city').innerHTML = WX_CITIES.map((c) => `<option value="${esc(c.name)}" ${c.name === loc.name ? 'selected' : ''}>${esc(c.name)}</option>`).join('')
      + (known ? '' : `<option value="__cur" selected>${esc(loc.name)}</option>`) + '<option value="__custom">＋ Nhập tọa độ khác…</option>';
    const body = $('#wx-body');
    if (!WX || !WX.hourly || WX.key !== `${loc.lat},${loc.lon}`) { body.textContent = wxErr || 'Đang tải thời tiết…'; return; }
    const n = wxNext2h();
    body.innerHTML = `
      <div class="flex items-center gap-3">
        <div class="text-3xl leading-none">${wxEmoji(WX.cur.code)}</div>
        <div class="min-w-0 flex-1">
          <div class="text-sm font-semibold text-white">${Math.round(WX.cur.t)}°C <span class="font-normal text-slate-400">· ${esc(loc.name)} hiện tại</span></div>
          <div class="text-xs ${n ? n.cls : 'text-slate-400'}">${n ? `${n.icon} ${n.label}: ${n.txt} · ${n.temp}` : 'Chưa có dữ liệu cho 2 giờ tới'}</div>
        </div>
      </div>
      <div class="mt-2 flex items-center justify-between text-[11px] text-slate-500">
        <span>Cập nhật ${new Date(WX.ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} · Open-Meteo</span>
        <a href="https://nchmf.gov.vn" target="_blank" rel="noopener" class="text-sky-300 hover:underline">Dự báo chính thức nchmf.gov.vn ↗</a>
      </div>`;
    renderHub();
  }

  async function loadWeather(force) {
    const loc = S.settings.loc || WX_CITIES[0], key = `${loc.lat},${loc.lon}`;
    renderWeather();
    if (!force && WX && WX.hourly && WX.key === key && Date.now() - WX.ts < 30 * 60 * 1000) return;
    if (!navigator.onLine) { if (!WX || WX.key !== key) { wxErr = 'Đang offline — chưa có dữ liệu thời tiết.'; renderWeather(); } return; }
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 10000);
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,weather_code&hourly=temperature_2m,precipitation_probability&timezone=auto&forecast_days=2`;
      const r = await fetch(url, { signal: ctl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      const hourly = j.hourly.time.map((k, i) => ({ k, t: j.hourly.temperature_2m[i], p: j.hourly.precipitation_probability[i] || 0 }));
      WX = { key, ts: Date.now(), cur: { t: j.current.temperature_2m, code: j.current.weather_code }, hourly };
      wxErr = '';
      DB.set('wx', WX).catch(() => {});
    } catch (e) {
      if (!WX || WX.key !== key) wxErr = 'Không tải được thời tiết (' + (e.name === 'AbortError' ? 'quá thời gian' : e.message) + ').';
    } finally { clearTimeout(to); }
    renderWeather();
  }

  /* ================= Thu – Chi: MISA style + Hạn mức an toàn ================= */
  const FIN_CATS = [
    { id: 'food',   icon: '🍜', name: 'Ăn uống',      color: '#10b981', kw: /cafe|ca phe|coffee|com|pho|bun|xoi|banh|tra|nuoc|dua|uc ga|trung|an |nhau|lau|nuong|sua|trai cay|chuoi/ },
    { id: 'move',   icon: '⛽', name: 'Di chuyển',    color: '#f59e0b', kw: /xang|xe|grab|gui xe|rua xe|nhot|ve |tau|bay|taxi|do xang/ },
    { id: 'home',   icon: '🏠', name: 'Nhà cửa/Trọ',  color: '#fbbf24', kw: /nha|tro|dien|nuoc|mang|wifi|internet|gas|rac|gop/ },
    { id: 'health', icon: '💪', name: 'Sức khỏe/Gym', color: '#38bdf8', kw: /gym|thuoc|kham|whey|tap|cat toc|goi dau|my pham/ },
    { id: 'fun',    icon: '🎉', name: 'Giải trí/Date',color: '#f472b6', kw: /date|hen ho|phim|game|steam|cs2|bieu|tang|du lich|choi/ },
    { id: 'shop',   icon: '🛒', name: 'Mua sắm',      color: '#a78bfa', kw: /mua|ao|quan|giay|shopee|lazada|tiki|do dung|phu kien/ },
    { id: 'income', icon: '💰', name: 'Thu nhập',     color: '#34d399', kw: /luong|freelance|thuong|hoan|lai|ban |thu / },
    { id: 'other',  icon: '📦', name: 'Khác',         color: '#94a3b8', kw: null },
  ];
  const CAT_MAP = Object.fromEntries(FIN_CATS.map((c) => [c.id, c]));
  let finInputType = 'out';
  let finInputCat = 'food';
  let finCatManual = false;
  let finStatTab = 'daily';

  function detectCat(label, type) {
    if (type === 'in') return 'income';
    const f = fold(label);
    for (const c of FIN_CATS) {
      if (c.kw && c.kw.test(f)) return c.id;
    }
    return 'other';
  }
  function getTxCat(t) {
    return (t.cat && CAT_MAP[t.cat]) ? CAT_MAP[t.cat] : CAT_MAP[detectCat(t.label, t.type)];
  }
  function updateFinInputUI() {
    const btn = $('#fin-type-btn'), lbl = $('#fin-type-lbl');
    if (btn) {
      btn.classList.toggle('in', finInputType === 'in');
      btn.classList.toggle('out', finInputType !== 'in');
      btn.querySelector('.fin-type-icon').textContent = finInputType === 'in' ? '⊞' : '⊟';
    }
    if (lbl) lbl.textContent = finInputType === 'in' ? 'Thu' : 'Chi';
    const c = CAT_MAP[finInputCat] || CAT_MAP.other;
    if ($('#fin-cat-cur')) $('#fin-cat-cur').textContent = `${c.icon} ${c.name}`;
    $$('.fin-cat-opt').forEach((b) => b.classList.toggle('on', b.dataset.fcat === finInputCat));
  }

  // Hiểu: "45k", "45", "1.5tr", "1500k", "45.000", "+1500k freelance"
  function parseAmt(s) {
    const m = String(s).trim().match(/^([+\-−])?\s*(\d+(?:[.,]\d+)*)\s*(k|nghìn|ngàn|tr|triệu|m|đ|d)?(?=\s|$)\s*(.*)$/i);
    if (!m) return null;
    const unit = (m[3] || '').toLowerCase(), n = m[2];
    let v = unit && !/^\d{1,3}([.,]\d{3})+$/.test(n) ? parseFloat(n.replace(',', '.')) : +n.replace(/[.,]/g, '');
    v *= /^(k|nghìn|ngàn)$/.test(unit) ? 1e3 : /^(tr|triệu|m)$/.test(unit) ? 1e6 : 1;
    if (!unit && v > 0 && v < 1000) v *= 1000;
    return { sign: m[1] === '+' ? '+' : (m[1] ? '-' : null), value: Math.round(v), rest: m[4].trim() };
  }

  function finStats() {
    const [d, m, y] = L.jdToDate(todayJd), f = S.fin;
    const mk = `${y}-${pad(m)}`, tk = keyOf(todayJd), left = new Date(y, m, 0).getDate() - d + 1;
    let extra = 0, spentBefore = 0, spentToday = 0;
    for (const t of f.tx) {
      if (!t.date.startsWith(mk)) continue;
      if (t.type === 'in') extra += t.amount;
      else if (t.date < tk) spentBefore += t.amount;
      else if (t.date === tk) spentToday += t.amount;
    }
    const bills = f.bills.reduce((s, b) => s + b.amount, 0);
    const income = f.main + f.side + extra, fixed = bills + f.goal, budget = income - fixed;
    const limit = (budget - spentBefore) / left;
    return { left, extra, income, bills, fixed, budget, spentBefore, spentToday, limit, remain: limit - spentToday };
  }

  function setVal(sel, v) { const el = $(sel); if (el && document.activeElement !== el) el.value = v == null ? '' : v; }

  function renderFinance() {
    const s = finStats(), f = S.fin, has = s.income > 0;
    const isToday = selJd === todayJd;
    const [sd, sm] = L.jdToDate(selJd);
    const sk = keyOf(selJd);

    $('#fin-title').textContent = isToday ? '💰 Thu – Chi hôm nay' : `💰 Thu – Chi ngày ${pad(sd)}/${pad(sm)}`;
    $('#fin-back-today').classList.toggle('hidden', isToday);
    $('#fin-days').textContent = `Còn ${s.left} ngày`;

    // Hạn mức an toàn hôm nay
    $('#fin-limit-val').textContent = has ? money(s.limit) : 'Chưa thiết lập';
    const pct = has && s.limit > 0 ? Math.min(100, s.spentToday / s.limit * 100) : (s.spentToday > 0 ? 100 : 0);
    $('#fin-bar').style.width = pct + '%';
    $('#fin-bar').className = 'h-full rounded-full transition-all ' + (has && s.remain < 0 ? 'bg-rose-500' : pct > 75 ? 'bg-amber-400' : 'bg-emerald-400');
    $('#fin-detail').innerHTML = has
      ? `Đã tiêu <b class="${s.remain >= 0 ? 'text-emerald-400' : 'text-rose-400'}">${money(s.spentToday)}</b> · ${s.remain >= 0 ? `Còn dư <b class="text-emerald-400">${money(s.remain)}</b>` : `Vượt <b class="text-rose-400">${money(-s.remain)}</b>`}`
      : 'Nhập thu nhập ở mục Thiết lập bên dưới để tính hạn mức ngày.';

    // Tóm tắt ngày đang chọn
    const dayTx = f.tx.filter((t) => t.date === sk).sort((a, b) => b.createdAt - a.createdAt);
    const dayIn = dayTx.filter((t) => t.type === 'in').reduce((sum, t) => sum + t.amount, 0);
    const dayOut = dayTx.filter((t) => t.type === 'out').reduce((sum, t) => sum + t.amount, 0);
    const dayNet = dayIn - dayOut; // Còn lại trong ngày = Tổng thu − Tổng chi

    $('#fin-day-sum-title').textContent = isToday ? `Tóm tắt hôm nay (${pad(sd)}/${pad(sm)})` : `Tóm tắt ngày ${pad(sd)}/${pad(sm)}`;
    $('#fin-day-in').textContent = '+' + money(dayIn);
    $('#fin-day-out').textContent = '-' + money(dayOut);
    $('#fin-day-net').textContent = (dayNet >= 0 ? '+' : '-') + money(Math.abs(dayNet));
    $('#fin-day-net').className = 'mt-0.5 text-sm font-semibold ' + (dayNet >= 0 ? 'text-emerald-400' : 'text-rose-400');

    // Danh sách giao dịch ngày đang chọn
    $('#fin-list').innerHTML = dayTx.length ? dayTx.map((t) => {
      const cat = getTxCat(t);
      return `<li class="flex cursor-pointer items-center gap-2.5 rounded-lg px-1 py-1.5 hover:bg-white/[0.04]" data-tx-edit="${t.id}" title="Bấm để sửa">
        <span class="w-6 shrink-0 text-center text-lg leading-none">${cat.icon}</span>
        <div class="min-w-0 flex-1">
          <div class="truncate text-sm text-slate-100">${esc(t.label)}</div>
          <div class="text-[11px] text-slate-400">${cat.name}</div>
        </div>
        <b class="text-sm font-semibold ${t.type === 'in' ? 'text-emerald-400' : 'text-rose-400'}">${t.type === 'in' ? '+' : '-'}${money(t.amount)}</b>
        <button class="icon-btn !h-6 !w-6 shrink-0 opacity-40 hover:opacity-100" data-tx-del="${t.id}" title="Xóa">🗑️</button>
      </li>`;
    }).join('') : `<li class="py-3 text-center text-xs text-slate-500">${isToday ? 'Hôm nay chưa ghi khoản nào. Gõ thử “45k cafe” hoặc bấm chip gợi ý.' : 'Ngày này không có giao dịch nào.'}</li>`;

    // Thiết lập thu nhập & hóa đơn
    setVal('#fin-main', f.main || ''); setVal('#fin-side', f.side || ''); setVal('#fin-goal', f.goal || '');
    ['#fin-main', '#fin-side', '#fin-goal'].forEach((id) => { const el = $(id); if (el && el.value && document.activeElement !== el) el.value = VND.format(+el.value.replace(/\D/g, '')); });
    $('#bill-list').innerHTML = f.bills.length ? f.bills.map((b) => `
      <li class="flex items-center gap-2 text-xs text-slate-300"><span class="min-w-0 flex-1 truncate">${esc(b.name)}</span><b>${money(b.amount)}</b>
        <button class="icon-btn !h-7 !w-7" data-bill-del="${b.id}" title="Xóa">🗑️</button></li>`).join('') : '<li class="text-xs text-slate-500">Chưa có hóa đơn cố định / trả góp.</li>';

    updateFinInputUI();
    renderFinStats();
    renderHub();
  }

  function addTx(text, forcedType, forcedCat, jd) {
    const p = parseAmt(text);
    if (!p || !p.value) { toast('❌ Chưa hiểu số tiền. VD: 45k cafe · +1500k freelance'); return false; }
    const type = p.sign === '+' ? 'in' : (p.sign === '-' ? 'out' : (forcedType || 'out'));
    let cat = forcedCat && CAT_MAP[forcedCat] ? forcedCat : (p.rest ? detectCat(p.rest, type) : (type === 'in' ? 'income' : 'other'));
    if (type === 'in') cat = 'income'; else if (cat === 'income') cat = 'other';
    const label = p.rest || (cat === 'other' && !forcedCat ? (type === 'in' ? 'Thu nhập' : 'Chi tiêu') : CAT_MAP[cat].name);
    S.fin.tx.push({ id: uid(), date: keyOf(jd == null ? selJd : jd), type, amount: p.value, label, cat, createdAt: Date.now(), updatedAt: Date.now() });
    save(); renderFinance();
    const s = finStats();
    toast(`${type === 'in' ? '＋' : '−'}${short(p.value)} ${label}${s.income > 0 ? ' · còn được tiêu hôm nay ' + short(s.remain) : ''}`);
    return true;
  }

  /* ================= Sức khỏe & Apple Health ================= */
  const hDay = () => S.health.days[keyOf(selJd)] || {};
  function setHealth(patch) {
    const k = keyOf(selJd);
    const next = { ...(S.health.days[k] || {}), ...patch, updatedAt: Date.now() };
    Object.keys(next).forEach((f) => { if (next[f] == null) delete next[f]; });
    S.health.days[k] = next;
    save(); renderHealth();
  }

  /* Calo nền / ngày: Mifflin-St Jeor → BMR; × hệ số vận động = TDEE; + mục tiêu (giảm mỡ/tăng cơ) */
  const ACTIVITY = [[1.2, 'Ít vận động ×1.2'], [1.375, 'Tập nhẹ 1–3b ×1.375'], [1.55, 'Tập vừa 3–5b ×1.55'], [1.725, 'Tập nặng 6–7b ×1.725']];
  const GOALS = [[-450, 'Giảm mỡ −450 kcal'], [0, 'Giữ cân 0'], [300, 'Tăng cơ +300 kcal']];
  function lastWeight(k) { // cân nặng của ngày k, hoặc lần cân gần nhất trước đó
    const d = S.health.days[k]; if (d && d.weight > 0) return d.weight;
    let best = null;
    for (const [dk, v] of Object.entries(S.health.days)) if (dk <= k && v.weight > 0 && (!best || dk > best[0])) best = [dk, v.weight];
    return best ? best[1] : 0;
  }
  function calcBase(k) {
    const p = S.health.profile, w = lastWeight(k);
    if (!(w > 0 && p.age > 0 && p.height > 0)) return null;
    const bmr = 10 * w + 6.25 * p.height - 5 * p.age + (p.sex === 'f' ? -161 : 5);
    const tdee = bmr * p.activity;
    return { bmr: Math.round(bmr), tdee: Math.round(tdee), base: Math.max(0, Math.floor(tdee + p.goal)) };
  }
  function baseCal(k) {
    const p = S.health.profile;
    if (p.bmrManual > 0) return p.bmrManual;
    const c = calcBase(k);
    return c ? c.base : (+S.settings.bmr || 1600); // chưa đủ chỉ số: dùng mức đã nhập trước đây hoặc 1600
  }
  const hRow = (att, id, name, kcal, on) => `
    <label class="h-row">
      <input type="checkbox" class="h-check" ${att}="${id}" ${on ? 'checked' : ''} />
      <span class="min-w-0 flex-1 truncate">${esc(name)}</span>
      <span class="shrink-0 text-slate-300">${VND.format(kcal)} kcal</span>
      <button type="button" class="h-x" ${att}-del="${id}" title="Xóa">✕</button>
    </label>`;

  function renderHealth() {
    const k = keyOf(selJd), d = hDay(), p = S.health.profile;
    const ticked = S.health.meals[k] || [], done = S.health.sessions[k] || [];
    $('#h-date').textContent = dateLabel(selJd);
    setVal('#h-steps', d.steps); setVal('#h-kout', d.kcalOut); setVal('#h-sleep', d.sleep); setVal('#h-work', d.workouts);
    setVal('#h-weight', d.weight); setVal('#h-kextra', d.kextra);

    // Hồ sơ & calo nền
    $$('[data-sex]').forEach((b) => b.classList.toggle('on', b.dataset.sex === p.sex));
    setVal('#h-age', p.age || ''); setVal('#h-height', p.height || '');
    $('#h-activity').value = String(p.activity); $('#h-goal').value = String(p.goal);
    const base = baseCal(k), calc = calcBase(k);
    setVal('#h-bmr', base);
    $('#h-bmr-note').textContent = p.bmrManual > 0 ? 'Đang dùng số nhập tay — xóa ô này để quay lại tự tính.'
      : calc ? `BMR ${VND.format(calc.bmr)} · TDEE ${VND.format(calc.tdee)} kcal (Mifflin-St Jeor)`
        : 'Nhập cân nặng, tuổi, chiều cao để tự tính (Mifflin-St Jeor).';

    // Danh sách buổi tập & combo
    $('#wk-list').innerHTML = S.health.workouts.length ? S.health.workouts.map((c) => hRow('data-wk', c.id, c.name, c.kcal, done.includes(c.id))).join('')
      : '<div class="py-2 text-center text-xs text-slate-500">Chưa có buổi tập. Thêm bên dưới.</div>';
    $('#cb-list').innerHTML = S.health.combos.length ? S.health.combos.map((c) => hRow('data-cb', c.id, c.name, c.kcal, ticked.includes(c.id))).join('')
      : '<div class="py-2 text-center text-xs text-slate-500">Chưa có combo. Thêm món quen thuộc bên dưới.</div>';

    // Cân bằng calo: Đã nạp (combo + ăn thêm) so với Mục tiêu (calo nền + vận động)
    const kin = S.health.combos.filter((c) => ticked.includes(c.id)).reduce((s, c) => s + c.kcal, 0) + (d.kextra || 0);
    const move = d.kcalOut || 0, target = base + move, left = target - kin, over = left < 0;
    $('#h-balance').innerHTML = `
      <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[15px] text-slate-300">
        <span>Đã nạp: <b class="text-white">${VND.format(kin)} kcal</b></span><span class="text-slate-600">|</span>
        <span>Mục tiêu: <b class="text-white">${VND.format(target)} kcal</b></span>
      </div>
      <div class="my-3 h-3 overflow-hidden rounded-full bg-white/10"><div class="h-full rounded-full ${over ? 'bg-rose-400' : 'bg-emerald-400'}" style="width:${target > 0 ? Math.min(100, kin / target * 100) : 0}%"></div></div>
      <div class="text-xl font-semibold ${over ? 'text-rose-400' : 'text-emerald-400'}">Còn lại: ${over ? '−' : '+'}${VND.format(Math.abs(left))} kcal</div>
      <div class="mt-0.5 text-sm text-slate-400">(Mục tiêu = ${VND.format(base)} nền + ${VND.format(move)} vận động)</div>`;

    // Biểu đồ 7 ngày
    const days = Array.from({ length: 7 }, (_, i) => { const jd = selJd - 6 + i; return { jd, ...(S.health.days[keyOf(jd)] || {}) }; });
    const mx = Math.max(8000, ...days.map((x) => x.steps || 0));
    $('#h-week').innerHTML = days.map((x) => `
      <div class="flex flex-1 flex-col items-center gap-1" title="${fmt(x.jd)}: ${x.steps || 0} bước${x.sleep ? ' · ngủ ' + x.sleep + 'h' : ''}">
        <div class="flex h-14 w-full items-end"><div class="w-full rounded-t ${(x.steps || 0) >= 8000 ? 'bg-emerald-400' : 'bg-sky-500/70'}" style="height:${Math.max(3, (x.steps || 0) / mx * 100)}%"></div></div>
        <span class="text-[10px] text-slate-500">${WD_LABEL[L.weekday(x.jd)]}</span>
      </div>`).join('');
    const withS = days.filter((x) => x.steps), withZ = days.filter((x) => x.sleep);
    const avg = (a, f) => a.reduce((s, x) => s + x[f], 0) / a.length;
    $('#h-avg').textContent = withS.length || withZ.length
      ? `TB 7 ngày: ${withS.length ? VND.format(Math.round(avg(withS, 'steps'))) + ' bước' : '—'} · ${withZ.length ? avg(withZ, 'sleep').toFixed(1) + ' giờ ngủ' : '—'}`
      : 'Chưa có dữ liệu 7 ngày — nhập tay hoặc import từ Apple Health.';
  }

  // --- Import Apple Health (.json / .csv) ---
  const dkey = (v) => {
    const s = String(v || ''); let m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (m) return m[0];
    m = s.match(/(\d{1,2})[/.](\d{1,2})[/.](\d{4})/);
    return m ? `${m[3]}-${pad(m[2])}-${pad(m[1])}` : null;
  };
  const HFIELDS = [['steps', /step|buoc/], ['kcalOut', /active|energy|calo|kcal|calor/], ['sleep', /sleep|ngu/], ['workouts', /workout|tap|exercise|training/], ['weight', /weight|can.?nang|body.?mass|^kg/]];
  const H_SKIP = /basal|resting|heart|distance|flights|exercise.?time|stand/;

  function addHealth(acc, k, v) {
    const d = acc[k] || (acc[k] = {});
    for (const [f, n] of Object.entries(v)) d[f] = f === 'weight' ? n : (d[f] || 0) + n;
  }

  function healthFromRecords(recs, acc) {
    for (const r of recs) {
      let dk = null; const vals = {};
      for (const [k, v] of Object.entries(r)) {
        const fk = fold(k);
        if (!dk && /date|ngay|^start/.test(fk)) { dk = dkey(v); continue; }
        if (H_SKIP.test(fk)) continue;
        const f = HFIELDS.find(([, re]) => re.test(fk));
        if (!f) continue;
        const sv = String(v).trim();
        let n = /^\d{1,3}([.,]\d{3})+$/.test(sv) ? +sv.replace(/[.,]/g, '') : parseFloat(sv.replace(',', '.'));
        if (isNaN(n)) { if (f[0] === 'workouts' && String(v).trim()) n = 1; else continue; }
        vals[f[0]] = n;
      }
      if (dk) addHealth(acc, dk, vals);
    }
  }

  function healthFromJSON(j, acc) {
    const root = j && j.data ? j.data : j;
    if (root && Array.isArray(root.metrics)) { // định dạng Health Auto Export
      for (const m of root.metrics) {
        const nm = fold(m.name);
        if (H_SKIP.test(nm)) continue;
        const f = HFIELDS.find(([, re]) => re.test(nm));
        if (!f) continue;
        for (const it of m.data || []) {
          const dk = dkey(it.date || it.startDate || it.start);
          const n = parseFloat(f[0] === 'sleep' ? (it.totalSleep ?? it.asleep ?? it.qty ?? it.value) : (it.qty ?? it.value));
          if (dk && !isNaN(n)) addHealth(acc, dk, { [f[0]]: n });
        }
      }
      for (const w of root.workouts || []) { const dk = dkey(w.start || w.date); if (dk) addHealth(acc, dk, { workouts: 1 }); }
    } else if (Array.isArray(root)) healthFromRecords(root, acc);
    else if (root && typeof root === 'object') healthFromRecords(Object.entries(root).filter(([, v]) => v && typeof v === 'object').map(([k, v]) => ({ date: k, ...v })), acc);
  }

  function parseCSV(text) {
    text = text.replace(/^\uFEFF/, '');
    const first = text.split('\n')[0], delim = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true;
      else if (c === delim) { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return rows.filter((r) => r.some((x) => x.trim()));
  }

  function importHealth(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const acc = {};
        if (/\.csv$/i.test(file.name)) {
          const rows = parseCSV(String(reader.result)), head = rows.shift() || [];
          healthFromRecords(rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]]))), acc);
        } else healthFromJSON(JSON.parse(reader.result), acc);
        const ks = Object.keys(acc);
        if (!ks.length) throw new Error('không thấy cột/ngày hợp lệ (cần ngày + bước chân, calo, giấc ngủ, buổi tập hoặc cân nặng)');
        for (const k of ks) {
          const v = acc[k];
          if (v.sleep > 24) v.sleep /= 60; // phút -> giờ
          for (const f of Object.keys(v)) v[f] = f === 'sleep' || f === 'weight' ? Math.round(v[f] * 10) / 10 : Math.round(v[f]);
          S.health.days[k] = { ...(S.health.days[k] || {}), ...v, updatedAt: Date.now() };
        }
        save(); renderHealth();
        toast(`✅ Đã nhập dữ liệu sức khỏe của ${ks.length} ngày`);
      } catch (e) { toast('❌ Không đọc được file: ' + e.message); }
    };
    reader.readAsText(file);
  }

  /* ================= Gắn sự kiện cho các khối mới ================= */
  function bindExtra() {
    // Lịch cố định
    $('#rt-dom').innerHTML = Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}">Ngày ${i + 1}</option>`).join('');
    $('#rt-dom').value = String(new Date().getDate());
    setRtMode('week');
    $('#rt-toggle').onclick = () => $('#rt-panel').classList.toggle('hidden');
    $('#rt-days').onclick = (e) => {
      const b = e.target.closest('[data-wd]'); if (!b) return;
      const d = +b.dataset.wd; rtDays.has(d) ? rtDays.delete(d) : rtDays.add(d); renderRoutines();
    };
    $('#rt-panel').onclick = (e) => {
      const md = e.target.closest('[data-rt-mode]');
      if (md) { setRtMode(md.dataset.rtMode); return; }
      const p = e.target.closest('[data-rt-preset]'), del = e.target.closest('[data-rt-del]');
      if (p) {
        const P = PRESETS[p.dataset.rtPreset];
        if (S.routines.some((r) => r.title === P.title)) toast('ℹ️ Lịch này đã có rồi'); else if (addRoutine(P)) toast('✅ Đã thêm: ' + P.title);
      } else if (del) { S.routines = S.routines.filter((r) => r.id !== del.dataset.rtDel); save(); renderTasks(); }
    };
    $('#rt-form').onsubmit = (e) => {
      e.preventDefault();
      const base = { title: $('#rt-title').value.trim(), time: $('#rt-start').value };
      const item = rtMode === 'month'
        ? { ...base, end: '', days: [], dom: +$('#rt-dom').value, prio: +$('#rt-prio').value, note: $('#rt-note').value.trim() }
        : { ...base, end: $('#rt-end').value, days: Array.from(rtDays) };
      if (addRoutine(item)) {
        $('#rt-title').value = ''; $('#rt-note').value = '';
        toast(rtMode === 'month' ? `✅ Đã thêm lịch lặp ngày ${item.dom} hằng tháng` : '✅ Đã thêm lịch lặp');
      }
    };
    $('#routine-list').onclick = (e) => {
      const b = e.target.closest('[data-rt-toggle]'); if (!b) return;
      const k = keyOf(selJd), arr = S.routineDone[k] || [], id = b.dataset.rtToggle;
      S.routineDone[k] = arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id];
      if (!S.routineDone[k].length) delete S.routineDone[k];
      save(); renderRoutines();
    };

    // Hộp nháp
    $('#inbox-form').onsubmit = (e) => { e.preventDefault(); if (addInbox($('#inbox-text').value)) $('#inbox-text').value = ''; };
    $('#inbox-list').onclick = (e) => {
      const t = e.target.closest('[data-ib-task]'), n = e.target.closest('[data-ib-note]'), d = e.target.closest('[data-ib-del]');
      const id = (t || n || d || {}).dataset && Object.values((t || n || d).dataset)[0];
      const it = S.inbox.find((x) => x.id === id); if (!it) return;
      if (t) { addTask(it.text.slice(0, 200), '', 2); toast('✅ Đã chuyển thành việc'); }
      else if (n) { addNote(it.text.slice(0, 500)); toast('📝 Đã chuyển thành ghi chú'); }
      S.inbox = S.inbox.filter((x) => x.id !== id); save(); renderInbox();
    };

    // Tìm kiếm & tag
    $('#journal-search').oninput = debounce(renderSearch, 150);
    $('#journal-tags').onclick = (e) => { const b = e.target.closest('[data-tag]'); if (b) { $('#journal-search').value = b.dataset.tag; renderSearch(); } };
    $('#journal-results').onclick = (e) => {
      const b = e.target.closest('[data-jump]'); if (!b) return;
      selectDate(jdOfKey(b.dataset.jump));
      $('#journal-text').scrollIntoView({ block: 'center', behavior: 'smooth' });
    };

    // Thời tiết
    $('#wx-refresh').onclick = () => { wxErr = ''; loadWeather(true); };
    $('#wx-city').onchange = (e) => {
      const v = e.target.value;
      if (v === '__cur') return;
      if (v === '__custom') {
        const raw = prompt('Nhập: tên, vĩ độ, kinh độ\nVD: Sa Pa, 22.34, 103.84');
        const p = raw && raw.split(',').map((x) => x.trim());
        if (p && p.length === 3 && !isNaN(+p[1]) && !isNaN(+p[2]) && Math.abs(+p[1]) <= 90 && Math.abs(+p[2]) <= 180) S.settings.loc = { name: p[0] || 'Tùy chọn', lat: +p[1], lon: +p[2] };
        else { if (raw) toast('❌ Sai định dạng tọa độ'); renderWeather(); return; }
      } else S.settings.loc = WX_CITIES.find((c) => c.name === v) || WX_CITIES[0];
      save(); wxErr = ''; loadWeather(true);
    };

    // Thu – Chi
    // Thu – Chi: nút gạt Chi/Thu, hạng mục, chip 1 chạm, tab thống kê, nhảy ngày
    const guessCat = () => {
      const v = $('#fin-quick').value, p = parseAmt(v), label = (p ? p.rest : v).trim();
      finInputCat = finInputType === 'in' ? 'income' : (label ? detectCat(label, 'out') : 'food');
    };
    $('#fin-cat-picker').innerHTML = FIN_CATS.map((c) => `<button type="button" class="fin-cat-opt" data-fcat="${c.id}"><span class="text-lg leading-none">${c.icon}</span><span class="text-center leading-tight">${c.name}</span></button>`).join('');
    $('#fin-quick-form').onsubmit = (e) => {
      e.preventDefault();
      const pv = parseAmt($('#fin-quick').value), noLabel = pv && !pv.rest;
      if (addTx($('#fin-quick').value, finInputType, (finCatManual || noLabel) ? finInputCat : null)) {
        $('#fin-quick').value = ''; finCatManual = false; guessCat(); updateFinInputUI();
      }
    };
    $('#fin-quick').oninput = () => {
      const p = parseAmt($('#fin-quick').value);
      if (p && p.sign) finInputType = p.sign === '+' ? 'in' : 'out'; // gõ +/- thì tự gạt Thu/Chi
      if (!finCatManual) guessCat();
      updateFinInputUI();
    };
    $('#fin-type-btn').onclick = () => { finInputType = finInputType === 'in' ? 'out' : 'in'; finCatManual = false; guessCat(); updateFinInputUI(); };
    $('#fin-cat-btn').onclick = () => $('#fin-cat-picker').classList.toggle('hidden');
    $('#fin-cat-picker').onclick = (e) => {
      const b = e.target.closest('[data-fcat]'); if (!b) return;
      finInputCat = b.dataset.fcat; finCatManual = true;
      if (finInputCat === 'income') finInputType = 'in'; else if (finInputType === 'in') finInputType = 'out';
      updateFinInputUI(); $('#fin-cat-picker').classList.add('hidden');
    };
    const shiftMonth = (delta) => {
      const [, m, y] = L.jdToDate(selJd); let nm = m + delta, ny = y;
      if (nm < 1) { nm = 12; ny--; } else if (nm > 12) { nm = 1; ny++; }
      const target = L.jdFromDate(1, nm, ny);
      if (validJd(target)) selectDate(target); // về ngày 1 của tháng đó, vẽ lại Lịch + Thống kê
    };
    $('#fin-m-prev').onclick = () => shiftMonth(-1);
    $('#fin-m-next').onclick = () => shiftMonth(1);
    $('#fin-stat-month').onclick = (e) => { e.stopPropagation(); toggleFinPicker(); };
    $('#fin-datepick').onclick = (e) => {
      e.stopPropagation();
      const d = e.target.closest('[data-fp-jd]'), t = e.target.closest('[data-fp-today]');
      if (d) pickFinDay(+d.dataset.fpJd); else if (t) pickFinDay(todayJd);
    };
    document.addEventListener('click', () => { if (finPickOpen()) closeFinPicker(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && finPickOpen()) closeFinPicker(); });
    window.addEventListener('resize', fitFinTotals);
    $$('.fin-stab').forEach((b) => (b.onclick = () => { finStatTab = b.dataset.fstab; renderFinStats(); }));
    $('#fin-back-today').onclick = () => selectDate(todayJd);
    $('#fin-chart-wrap').onclick = (e) => { const g = e.target.closest('[data-fin-bar]'); if (g) selectDate(+g.dataset.finBar); };
    $('#fin-list').onclick = (e) => {
      const b = e.target.closest('[data-tx-del]');
      if (b) { S.fin.tx = S.fin.tx.filter((t) => t.id !== b.dataset.txDel); save(); renderFinance(); return; }
      const li = e.target.closest('[data-tx-edit]'); if (!li) return;
      const t = S.fin.tx.find((x) => x.id === li.dataset.txEdit); if (!t) return;
      const cur = `${t.type === 'in' ? '+' : ''}${t.amount % 1000 === 0 ? t.amount / 1000 + 'k' : t.amount} ${t.label}`;
      const v = prompt('Sửa khoản (số tiền + nội dung)\nVD: 45k cafe · +1500k freelance', cur);
      if (v == null) return;
      const p = parseAmt(v);
      if (!p || !p.value) { toast('❌ Số tiền không hợp lệ'); return; }
      const oldLabel = t.label, oldType = t.type;
      t.type = p.sign === '+' ? 'in' : 'out'; t.amount = p.value; if (p.rest) t.label = p.rest;
      if (t.type !== oldType || t.label !== oldLabel || !t.cat) t.cat = detectCat(t.label, t.type); // giữ nguyên hạng mục nếu chỉ sửa số tiền
      t.updatedAt = Date.now();
      save(); renderFinance(); toast('✅ Đã sửa khoản thu-chi');
    };
    [['#fin-main', 'main'], ['#fin-side', 'side'], ['#fin-goal', 'goal']].forEach(([sel, f]) => {
      $(sel).onchange = (e) => { const p = e.target.value.trim() ? parseAmt(e.target.value) : { value: 0 }; if (!p) { toast('❌ Số tiền không hợp lệ'); return; } S.fin[f] = p.value; save(); renderFinance(); };
    });
    $('#bill-form').onsubmit = (e) => {
      e.preventDefault();
      const name = $('#bill-name').value.trim(), p = parseAmt($('#bill-amount').value);
      if (!name || !p || !p.value) { toast('❌ Cần tên và số tiền (VD: 3tr)'); return; }
      S.fin.bills.push({ id: uid(), name, amount: p.value, createdAt: Date.now(), updatedAt: Date.now() });
      $('#bill-name').value = ''; $('#bill-amount').value = ''; save(); renderFinance();
    };
    $('#bill-list').onclick = (e) => {
      const b = e.target.closest('[data-bill-del]'); if (!b) return;
      S.fin.bills = S.fin.bills.filter((x) => x.id !== b.dataset.billDel); save(); renderFinance();
    };

    // Sức khỏe
    const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; };
    [['#h-steps', 'steps'], ['#h-kout', 'kcalOut'], ['#h-sleep', 'sleep'], ['#h-work', 'workouts'], ['#h-weight', 'weight'], ['#h-kextra', 'kextra']]
      .forEach(([sel, f]) => { $(sel).onchange = (e) => { if (f === 'weight') S.health.profile.bmrManual = null; setHealth({ [f]: num(e.target.value) }); }; });
    // Hồ sơ: đổi bất kỳ chỉ số nào thì calo nền tự cập nhật (bỏ số nhập tay cũ)
    const setProfile = (patch) => { Object.assign(S.health.profile, patch, { bmrManual: null, updatedAt: Date.now() }); save(); renderHealth(); };
    const clampN = (v, mx) => Math.max(0, Math.min(mx, Math.round(num(v) || 0)));
    $$('[data-sex]').forEach((b) => (b.onclick = () => setProfile({ sex: b.dataset.sex })));
    $('#h-age').onchange = (e) => setProfile({ age: clampN(e.target.value, 120) });
    $('#h-height').onchange = (e) => setProfile({ height: clampN(e.target.value, 250) });
    $('#h-activity').onchange = (e) => setProfile({ activity: +e.target.value });
    $('#h-goal').onchange = (e) => setProfile({ goal: +e.target.value });
    $('#h-bmr').onchange = (e) => { const v = num(e.target.value); S.health.profile.bmrManual = v > 0 ? Math.round(v) : null; S.health.profile.updatedAt = Date.now(); save(); renderHealth(); };
    // Buổi tập nhanh: tick/bỏ tick cộng/trừ vào "Buổi tập" và "Calo vận động" của ngày (vẫn sửa tay được)
    $('#wk-list').onchange = (e) => {
      const c = e.target.closest('[data-wk]'); if (!c) return;
      const w = S.health.workouts.find((x) => x.id === c.dataset.wk); if (!w) return;
      const k = keyOf(selJd), arr = S.health.sessions[k] || [], d = hDay(), sign = c.checked ? 1 : -1;
      S.health.sessions[k] = c.checked ? [...new Set([...arr, w.id])] : arr.filter((x) => x !== w.id);
      if (!S.health.sessions[k].length) delete S.health.sessions[k];
      setHealth({ workouts: Math.max(0, (d.workouts || 0) + sign), kcalOut: Math.max(0, (d.kcalOut || 0) + sign * w.kcal) });
    };
    $('#wk-list').onclick = (e) => {
      const b = e.target.closest('[data-wk-del]'); if (!b) return;
      e.preventDefault();
      const w = S.health.workouts.find((x) => x.id === b.dataset.wkDel);
      if (w && confirm(`Xóa buổi tập "${w.name}"?`)) { S.health.workouts = S.health.workouts.filter((x) => x.id !== w.id); save(); renderHealth(); }
    };
    $('#wk-form').onsubmit = (e) => {
      e.preventDefault();
      const name = $('#wk-name').value.trim(), kcal = Math.round(num($('#wk-kcal').value) || 0);
      if (!name || kcal <= 0) { toast('❌ Cần tên buổi tập và số kcal'); return; }
      S.health.workouts.push({ id: uid(), name, kcal, createdAt: Date.now(), updatedAt: Date.now() });
      $('#wk-name').value = ''; $('#wk-kcal').value = ''; save(); renderHealth();
    };
    $('#h-import').onclick = () => $('#file-health').click();
    $('#file-health').onchange = (e) => { const f = e.target.files[0]; if (f) importHealth(f); e.target.value = ''; };
    $('#cb-list').onchange = (e) => {
      const c = e.target.closest('[data-cb]'); if (!c) return;
      const k = keyOf(selJd), arr = S.health.meals[k] || [];
      S.health.meals[k] = c.checked ? [...new Set([...arr, c.dataset.cb])] : arr.filter((x) => x !== c.dataset.cb);
      if (!S.health.meals[k].length) delete S.health.meals[k];
      save(); renderHealth();
    };
    $('#cb-list').onclick = (e) => {
      const b = e.target.closest('[data-cb-del]'); if (!b) return;
      e.preventDefault();
      const c = S.health.combos.find((x) => x.id === b.dataset.cbDel);
      if (c && confirm(`Xóa combo "${c.name}"?`)) { S.health.combos = S.health.combos.filter((x) => x.id !== c.id); save(); renderHealth(); }
    };
    $('#cb-form').onsubmit = (e) => {
      e.preventDefault();
      const name = $('#cb-name').value.trim(), kcal = Math.round(num($('#cb-kcal').value) || 0);
      if (!name || kcal <= 0) { toast('❌ Cần tên món và số kcal'); return; }
      S.health.combos.push({ id: uid(), name, kcal, createdAt: Date.now(), updatedAt: Date.now() });
      $('#cb-name').value = ''; $('#cb-kcal').value = ''; save(); renderHealth();
    };
  }

  /* ================= v2.1: Streak thói quen ================= */
  const jdOfMs = (ms) => { const c = new Date(ms); return L.jdFromDate(c.getDate(), c.getMonth() + 1, c.getFullYear()); };
  function streakOf(r) {
    const from = r.createdAt ? jdOfMs(r.createdAt) : 0;
    let n = 0;
    for (let i = 0; i < 400; i++) {
      const jd = todayJd - i;
      if (jd < from) break;
      if (!r.days.includes(L.weekday(jd))) continue;
      if ((S.routineDone[keyOf(jd)] || []).includes(r.id)) n++;
      else if (i > 0) break; // hôm nay chưa tick thì chưa tính là đứt chuỗi
    }
    return n;
  }
  const streakBadge = (r) => { const n = streakOf(r); return n ? ` <span class="rounded-full bg-orange-500/15 px-1.5 py-0.5 text-orange-300">🔥 ${n} ngày</span>` : ''; };

  /* ================= v2.1: Trang chủ (Hub) ================= */
  const wxText = (c) => (c === 0 ? 'Trời quang' : c <= 2 ? 'Ít mây' : c === 3 ? 'Nhiều mây' : c <= 48 ? 'Sương mù' : c <= 57 ? 'Mưa phùn' : c <= 67 ? 'Có mưa' : c <= 77 ? 'Tuyết' : c <= 82 ? 'Mưa rào' : c <= 86 ? 'Tuyết rơi' : 'Dông');
  const AMT = '[+\\-−]?\\s*\\d+(?:[.,]\\d+)*\\s*(?:k|nghìn|ngàn|tr|triệu|đ)?';
  const strongAmt = (tok) => {
    const bare = tok.replace(/^[+\-−]\s*/, '');
    return /^[+]/.test(tok) || /\d\s*(?:k|nghìn|ngàn|tr|triệu|đ)$/i.test(tok) || /^\d{1,3}([.,]\d{3})+$/.test(bare) || /^\d{4,}$/.test(bare);
  };
  // "45k cafe" | "cafe 45k" | "+1500k freelance" => thu-chi; còn lại => việc
  function smartMoney(text) {
    let m = text.match(new RegExp('^(' + AMT + ')(?=\\s|$)\\s*(.*)$', 'i'));
    if (m && strongAmt(m[1].trim())) return m[1].trim() + ' ' + m[2];
    m = text.match(new RegExp('^(.*\\S)\\s+(' + AMT + ')$', 'i'));
    if (m && strongAmt(m[2].trim())) return m[2].trim() + ' ' + m[1];
    return null;
  }

  function toggleRoutineOn(id, key) {
    const arr = S.routineDone[key] || [];
    S.routineDone[key] = arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id];
    if (!S.routineDone[key].length) delete S.routineDone[key];
    save(); renderRoutines();
  }

  function renderHub() {
    if (!$('#hub-tasks')) return;
    const tk = keyOf(todayJd), rts = routinesOn(todayJd), done = S.routineDone[tk] || [];
    const tasks = S.tasks.filter((t) => t.date === tk).sort((a, b) => (a.done - b.done) || (a.time || '99').localeCompare(b.time || '99') || (b.prio - a.prio));
    const total = rts.length + tasks.length, dn = rts.filter((r) => done.includes(r.id)).length + tasks.filter((t) => t.done).length;
    $('#hub-date').textContent = dateLabel(todayJd);
    $('#hub-prog').textContent = `${dn}/${total}`;
    const s = finStats(), has = s.income > 0;
    $('#hub-money').textContent = has ? short(s.remain) : '—';
    $('#hub-money').className = 'text-2xl font-bold leading-none ' + (!has ? 'text-slate-500' : s.remain < 0 ? 'text-rose-400' : 'text-emerald-300');

    const loc = S.settings.loc || WX_CITIES[0];
    if (!WX || !WX.hourly || WX.key !== `${loc.lat},${loc.lon}`) $('#hub-wx').innerHTML = `<div class="text-sm text-slate-400">${esc(wxErr || 'Đang tải thời tiết…')}</div>`;
    else {
      const n = wxNext2h();
      $('#hub-wx').innerHTML = `
        <div class="flex items-center gap-2"><span class="text-4xl leading-none">${wxEmoji(WX.cur.code)}</span>
          <div><div class="text-2xl font-bold leading-none text-white">${Math.round(WX.cur.t)}°C</div><div class="text-xs text-slate-400">${wxText(WX.cur.code)} · ${esc(loc.name)}</div></div></div>
        ${n ? `<div class="mt-2 text-xs ${n.cls}">${n.icon} ${n.label}: ${n.txt} · ${n.temp}</div>` : ''}`;
    }

    const rows = [
      ...rts.map((r) => ({ kind: 'rt', id: r.id, title: r.title, done: done.includes(r.id), sub: `${r.dom ? '📅' : '🔁'} ${rtRange(r)}${streakBadge(r)}` })),
      ...tasks.map((t) => ({ kind: 'tk', id: t.id, title: t.title, done: t.done, sub: t.time ? `🕒 ${t.time}` : '' })),
    ];
    $('#hub-tasks').innerHTML = rows.length ? rows.slice(0, 6).map((x) => `
      <li class="item" ${x.kind === 'rt' ? 'style="border-left:3px solid #a78bfa"' : ''}>
        <button class="check ${x.done ? 'on' : ''}" data-hub-${x.kind}="${x.id}" aria-label="Hoàn thành">${x.done ? CHECK_SVG : ''}</button>
        <div class="min-w-0 flex-1"><div class="break-words text-sm ${x.done ? 'done-text' : 'text-slate-100'}">${esc(x.title)}</div>
          ${x.sub ? `<div class="mt-0.5 text-[11px] text-slate-400">${x.sub}</div>` : ''}</div>
      </li>`).join('') + (rows.length > 6 ? `<li><button class="chip w-full" data-goto="cal">Xem thêm ${rows.length - 6} việc</button></li>` : '')
      : '<li class="py-3 text-center text-sm text-slate-500">Hôm nay chưa có việc nào 🌿</li>';
  }

  /* ================= v2.3: Thống kê Thu – Chi kiểu MISA ================= */
  /* ---- Bảng chọn ngày nhanh (popover) ở thẻ Thống kê Thu – Chi ---- */
  const finPickOpen = () => !$('#fin-datepick').classList.contains('hidden');
  function closeFinPicker() { $('#fin-datepick').classList.add('hidden'); $('#fin-stat-month').setAttribute('aria-expanded', 'false'); }
  function toggleFinPicker() {
    const open = finPickOpen();
    if (open) return closeFinPicker();
    renderFinPicker();
    $('#fin-datepick').classList.remove('hidden');
    $('#fin-stat-month').setAttribute('aria-expanded', 'true');
  }
  function renderFinPicker() {
    const box = $('#fin-datepick'); if (!box) return;
    const [, m, y] = L.jdToDate(selJd), mk = `${y}-${pad(m)}`, first = L.jdFromDate(1, m, y), days = new Date(y, m, 0).getDate();
    // Gom Thu / Chi theo ngày (khóa ngày dạng 'YYYY-MM-DD', t.type === 'in' là thu, còn lại là chi — giống renderFinStats)
    const flags = {};
    for (const t of S.fin.tx) {
      if (typeof t.date !== 'string' || !t.date.startsWith(mk)) continue;
      const dn = +t.date.slice(8, 10), f = flags[dn] || (flags[dn] = { in: 0, out: 0 });
      f[t.type === 'in' ? 'in' : 'out'] += +t.amount || 0;
    }
    let cells = '<span></span>'.repeat((L.weekday(first) + 6) % 7);
    for (let d = 1; d <= days; d++) {
      const jd = first + d - 1, f = flags[d], hasIn = f && f.in > 0, hasOut = f && f.out > 0;
      const tip = f ? [hasIn ? `Thu ${money(f.in)}` : '', hasOut ? `Chi ${money(f.out)}` : ''].filter(Boolean).join(' · ') : '';
      cells += `<button type="button" class="fp-day${jd === todayJd ? ' today' : ''}${jd === selJd ? ' sel' : ''}" data-fp-jd="${jd}"${tip ? ` title="${tip}"` : ''}>`
        + `<span class="fp-num">${d}</span>`
        + `<span class="fin-dots">${hasIn ? '<span class="fin-dot in"></span>' : ''}${hasOut ? '<span class="fin-dot out"></span>' : ''}</span></button>`;
    }
    box.innerHTML = `
      <div class="mb-2 flex items-center justify-between">
        <span class="text-xs text-slate-400">Chọn ngày · <span class="text-emerald-400">●</span> thu <span class="text-rose-400">●</span> chi</span>
        <button type="button" class="chip !py-0.5" data-fp-today>Hôm nay</button>
      </div>
      <div class="grid grid-cols-7 gap-1 text-center text-[10px] text-slate-500">${['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((x) => `<span>${x}</span>`).join('')}</div>
      <div class="mt-1 grid grid-cols-7 gap-1">${cells}</div>`;
  }
  function pickFinDay(jd) {
    closeFinPicker();
    selectDate(jd);
    const el = $('#fin-day-sum-title'); // đưa phần Tóm tắt ngày vào tầm nhìn nếu đang nằm ngoài màn hình
    if (el) { const r = el.getBoundingClientRect(); if (r.top < 60 || r.top > window.innerHeight - 120) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  }
  // Co chữ 3 ô tổng kết tháng cho vừa ô (số hàng triệu không bị cắt)
  function fitFinTotals() {
    ['#fin-m-in', '#fin-m-out', '#fin-m-net'].forEach((id) => {
      const el = $(id); if (!el) return;
      el.style.fontSize = '';
      if (!el.clientWidth) return; // tab đang ẩn: sẽ co lại khi hiện
      let fs = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth && fs > 9) { fs -= 0.5; el.style.fontSize = fs + 'px'; }
    });
  }

  const shortK = (n) => VND.format(Math.round(n / 1000)) + 'k';
  function renderFinStats() {
    const [selD, m, y] = L.jdToDate(selJd);
    const mk = `${y}-${pad(m)}`;
    const daysInMonth = new Date(y, m, 0).getDate();
    const s = finStats();

    const dailyOut = new Array(daysInMonth + 1).fill(0);
    const catTotals = new Map();
    let totalIn = S.fin.main + S.fin.side;
    let totalOut = 0, txCount = 0;

    for (const t of S.fin.tx) {
      if (!t.date.startsWith(mk)) continue;
      txCount++;
      const dayNum = +t.date.slice(8, 10);
      if (t.type === 'in') {
        totalIn += t.amount;
      } else {
        totalOut += t.amount;
        if (dayNum >= 1 && dayNum <= daysInMonth) dailyOut[dayNum] += t.amount;
        const c = getTxCat(t);
        const o = catTotals.get(c.id) || { ...c, sum: 0, n: 0 };
        o.sum += t.amount; o.n++;
        catTotals.set(c.id, o);
      }
    }

    const net = totalIn - totalOut;
    $('#fin-stat-month').textContent = `Tháng ${pad(m)}/${y}`;
    $('#fin-stat-count').textContent = `${txCount} khoản`;
    $('#fin-m-in').textContent = '+' + money(totalIn);
    $('#fin-m-out').textContent = '-' + money(totalOut);
    $('#fin-m-net').textContent = (net >= 0 ? '+' : '') + money(net);
    $('#fin-m-net').className = 'mt-0.5 fin-total ' + (net >= 0 ? 'text-white' : 'text-rose-400');
    fitFinTotals(); renderFinPicker();

    $$('.fin-stab').forEach((b) => b.classList.toggle('active', b.dataset.fstab === finStatTab));

    // 1. Biểu đồ cột SVG từng ngày trong tháng
    const chartWrap = $('#fin-chart-wrap');
    if (finStatTab === 'daily') {
      const limit = s.income > 0 && s.limit > 0 ? s.limit : 0;
      const maxVal = Math.max(limit * 1.25, ...dailyOut, 100000);
      const W = 320, H = 92, padT = 18, padB = 16, plotH = H - padT - padB;
      const colW = W / daysInMonth;
      const barW = Math.max(4, colW * 0.62);
      const yOf = (v) => padT + plotH - (v / maxVal) * plotH;

      let svg = `<svg viewBox="0 0 ${W} ${H}" class="w-full overflow-visible select-none">`;
      if (limit > 0) {
        const ly = yOf(limit).toFixed(1);
        svg += `<line x1="0" y1="${ly}" x2="${W}" y2="${ly}" stroke="rgba(148,163,184,.35)" stroke-dasharray="3 3" stroke-width="1"/>`;
        svg += `<text x="${W}" y="${Math.max(9, ly - 3)}" text-anchor="end" fill="#94a3b8" font-size="8.5">Hạn mức ${shortK(limit)}/ngày</text>`;
      }

      for (let d = 1; d <= daysInMonth; d++) {
        const val = dailyOut[d];
        const x = ((d - 1) * colW + (colW - barW) / 2).toFixed(1);
        const h = val > 0 ? Math.max(3, (val / maxVal) * plotH) : 2;
        const y = (padT + plotH - h).toFixed(1);
        const isSel = d === selD;
        const over = limit > 0 && val > limit;
        const fill = val === 0 ? 'rgba(255,255,255,.08)' : over ? (val > limit * 1.3 ? '#ef4444' : '#f59e0b') : '#10b981';
        const jd = L.jdFromDate(d, m, y);
        svg += `<g class="cursor-pointer" data-fin-bar="${jd}">
          <rect x="${((d - 1) * colW).toFixed(1)}" y="0" width="${colW.toFixed(1)}" height="${H}" fill="${isSel ? 'rgba(255,255,255,.06)' : 'transparent'}"/>
          <rect x="${x}" y="${y}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${fill}" ${isSel ? 'stroke="#ffffff" stroke-width="1.2"' : ''}/>`;
        if (d === 1 || d === daysInMonth || d % 5 === 0) {
          svg += `<text x="${((d - 0.5) * colW).toFixed(1)}" y="${H - 3}" text-anchor="middle" fill="${isSel ? '#fff' : '#64748b'}" font-size="8">${pad(d)}</text>`;
        }
        svg += `</g>`;
      }

      // Tooltip cho ngày đang chọn
      const selVal = dailyOut[selD] || 0;
      const tipText = `${pad(selD)}/${pad(m)}: ${shortK(selVal)}`;
      const tx = Math.min(W - 42, Math.max(42, (selD - 0.5) * colW));
      svg += `<g pointer-events="none">
        <rect x="${(tx - 38).toFixed(1)}" y="0" width="76" height="14" rx="4" fill="#1e293b" stroke="rgba(255,255,255,.15)" stroke-width="0.7"/>
        <text x="${tx.toFixed(1)}" y="10" text-anchor="middle" fill="#f8fafc" font-size="8.5" font-weight="600">${tipText}</text>
      </g></svg>`;
      chartWrap.innerHTML = svg;
    } else {
      chartWrap.innerHTML = '';
    }

    // 2. Cơ cấu hạng mục (2 cột trên tab Theo Ngày, hoặc danh sách chi tiết trên tab Hạng mục)
    const cats = Array.from(catTotals.values()).sort((a, b) => b.sum - a.sum);
    if (!cats.length) {
      $('#fin-stats-body').innerHTML = '<div class="py-2 text-center text-xs text-slate-500">Chưa có khoản chi nào trong tháng này.</div>';
      return;
    }
    if (finStatTab === 'daily') {
      $('#fin-stats-body').innerHTML = `<div class="grid grid-cols-2 gap-x-4 gap-y-2.5">${cats.slice(0, 6).map((c) => {
        const p = Math.round(c.sum / totalOut * 100);
        return `<div>
          <div class="flex items-center justify-between text-xs">
            <span class="truncate text-slate-200">${c.icon} ${c.name}</span>
            <span class="shrink-0 text-[11px] text-slate-300">${shortK(c.sum)} <span class="text-slate-500">(${p}%)</span></span>
          </div>
          <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-white/5">
            <div class="h-full rounded-full" style="width:${Math.max(4, p)}%;background:${c.color}"></div>
          </div>
        </div>`;
      }).join('')}</div>`;
    } else {
      $('#fin-stats-body').innerHTML = `<div class="space-y-2.5">${cats.map((c) => {
        const p = Math.round(c.sum / totalOut * 100);
        return `<div>
          <div class="flex items-center justify-between text-xs">
            <span class="text-slate-200">${c.icon} ${c.name} <span class="text-slate-500">(${c.n} khoản)</span></span>
            <span class="font-medium text-slate-100">${money(c.sum)} · ${p}%</span>
          </div>
          <div class="mt-1 h-2 overflow-hidden rounded-full bg-white/5">
            <div class="h-full rounded-full" style="width:${Math.max(4, p)}%;background:${c.color}"></div>
          </div>
        </div>`;
      }).join('')}</div>`;
    }
  }

  /* ================= v2.1: Tổng kết 7 / 30 ngày ================= */
  let sumDays = 7;
  function renderSummary() {
    const from = keyOf(todayJd - sumDays + 1), to = keyOf(todayJd);
    const inR = (d) => d >= from && d <= to;
    const tk = S.tasks.filter((t) => inR(t.date)), tkDone = tk.filter((t) => t.done).length;
    let rs = 0, rd = 0;
    for (let i = 0; i < sumDays; i++) {
      const jd = todayJd - i, done = S.routineDone[keyOf(jd)] || [];
      for (const r of routinesOn(jd)) { if (r.createdAt && jd < jdOfMs(r.createdAt)) continue; rs++; if (done.includes(r.id)) rd++; }
    }
    const tx = S.fin.tx.filter((t) => inR(t.date)), spent = tx.filter((t) => t.type === 'out').reduce((s, t) => s + t.amount, 0);
    const pct = (d, t) => (t ? Math.round(d / t * 100) : 0), all = pct(tkDone + rd, tk.length + rs);
    const row = (a, b) => `<div class="flex items-center justify-between rounded-xl bg-white/[0.04] px-3 py-2"><span class="text-slate-400">${a}</span><b class="text-slate-100">${b}</b></div>`;
    $$('.sum-tab').forEach((b) => b.classList.toggle('active', +b.dataset.sum === sumDays));
    $('#sum-body').innerHTML = `
      <div class="rounded-2xl bg-white/[0.04] p-3"><div class="text-xs text-slate-400">Tỷ lệ hoàn thành công việc</div>
        <div class="my-1 text-3xl font-bold text-white">${tk.length + rs ? all + '%' : '—'}</div>
        <div class="h-1.5 overflow-hidden rounded-full bg-white/5"><div class="h-full rounded-full bg-emerald-400" style="width:${all}%"></div></div></div>
      ${row('Việc linh hoạt', `${tkDone}/${tk.length}`)}${row('Lịch cố định', `${rd}/${rs}`)}
      ${row('Tổng đã chi', money(spent))}`;
  }

  /* ================= v2.1: Nhắc sao lưu ================= */
  function renderBackupWarn() {
    const has = S.tasks.length + S.notes.length + S.lunarEvents.length + S.inbox.length + S.fin.tx.length + Object.keys(S.journal).length + Object.keys(S.health.days).length > 0;
    const last = S.settings.lastExport || 0, due = has && (!last || Date.now() - last > 7 * 864e5);
    const html = due
      ? `<div class="flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100"><span class="flex-1">⚠️ ${last ? `Đã ${Math.floor((Date.now() - last) / 864e5)} ngày chưa sao lưu.` : 'Bạn chưa sao lưu lần nào.'}</span><button type="button" class="chip !bg-amber-400/20 !text-amber-100" data-export-now>Export ngay</button></div>`
      : last ? `<div class="text-xs text-slate-500">Sao lưu gần nhất: ${new Date(last).toLocaleDateString('vi-VN')}</div>` : '';
    $$('.js-backup-warn').forEach((el) => (el.innerHTML = html));
  }

  /* ================= v2.1: Khóa PIN 4 số ================= */
  let PIN = null, lockMode = null, lockBuf = '', lockFirst = '', hiddenAt = 0;
  async function hashPin(pin, salt) {
    const data = salt + ':' + pin;
    if (window.crypto && crypto.subtle) {
      const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
      return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');
    }
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57; // dự phòng khi không có crypto.subtle (vd. mở file://)
    for (let i = 0; i < data.length; i++) { const c = data.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 'f' + (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  }
  const LOCK_TITLES = { unlock: 'Nhập mã PIN để mở khóa', set1: 'Đặt mã PIN 4 số mới', set2: 'Nhập lại mã PIN để xác nhận', off: 'Nhập mã PIN hiện tại để tắt khóa' };
  function lockRender(msg) {
    $('#lock-title').textContent = LOCK_TITLES[lockMode] || '';
    $('#lock-msg').textContent = msg || '';
    $$('#lock-dots i').forEach((d, i) => d.classList.toggle('on', i < lockBuf.length));
    $('#lock-cancel').classList.toggle('hidden', lockMode === 'unlock');
  }
  function openLock(mode) { lockMode = mode; lockBuf = ''; lockFirst = ''; $('#lock-screen').classList.remove('hidden'); lockRender(); }
  function closeLock() { lockMode = null; lockBuf = ''; $('#lock-screen').classList.add('hidden'); renderPinStatus(); }
  async function lockSubmit() {
    const pin = lockBuf; lockBuf = '';
    if (lockMode === 'set1') { lockFirst = pin; lockMode = 'set2'; return lockRender(); }
    if (lockMode === 'set2') {
      if (pin !== lockFirst) { lockMode = 'set1'; return lockRender('Hai lần nhập không khớp, thử lại.'); }
      const salt = uid();
      PIN = { salt, hash: await hashPin(pin, salt) };
      await DB.set('pin', PIN); closeLock(); return toast('🔒 Đã bật khóa PIN');
    }
    if (!PIN || (await hashPin(pin, PIN.salt)) !== PIN.hash) return lockRender('Sai mã PIN.');
    if (lockMode === 'off') { await DB.del('pin'); PIN = null; closeLock(); return toast('🔓 Đã tắt khóa PIN'); }
    closeLock();
  }
  function lockKey(k) {
    if (!lockMode) return;
    if (k === 'back') lockBuf = lockBuf.slice(0, -1);
    else if (lockBuf.length < 4) lockBuf += k;
    lockRender();
    if (lockBuf.length === 4) setTimeout(lockSubmit, 120);
  }
  function renderPinStatus() {
    $('#pin-status').textContent = PIN ? 'Khóa PIN đang BẬT — hỏi mã mỗi lần mở app.' : 'Khóa PIN đang TẮT.';
    $('#btn-pin').textContent = PIN ? '🔓 Tắt khóa PIN' : '🔒 Bật khóa PIN 4 số';
  }

  const showInstall = (on) => $$('.js-install').forEach((b) => b.classList.toggle('hidden', !on));

  function bindV21() {
    // Trang chủ
    $('#hub-quick-form').onsubmit = (e) => {
      e.preventDefault();
      const text = $('#hub-quick').value.trim(); if (!text) return;
      const m = smartMoney(text);
      if (m) { if (!addTx(m, null, null, todayJd)) return; }
      else { addTask(text.slice(0, 200), '', 2, todayJd); toast('✅ Đã thêm vào việc hôm nay'); }
      $('#hub-quick').value = ''; renderHub();
    };
    $('#hub-add-form').onsubmit = (e) => {
      e.preventDefault();
      if (addTask($('#hub-add').value, '', 2, todayJd)) $('#hub-add').value = '';
    };
    $('#hub-tasks').onclick = (e) => {
      const rt = e.target.closest('[data-hub-rt]'), tk = e.target.closest('[data-hub-tk]'), go = e.target.closest('[data-goto]');
      if (rt) toggleRoutineOn(rt.dataset.hubRt, keyOf(todayJd));
      else if (tk) { const t = S.tasks.find((x) => x.id === tk.dataset.hubTk); if (t) { t.done = !t.done; t.updatedAt = Date.now(); save(); renderTasks(); renderCalendar(); } }
      else if (go) setTab(go.dataset.goto);
    };
    $('#hub-shortcuts').onclick = (e) => { const b = e.target.closest('[data-goto]'); if (b) setTab(b.dataset.goto); };

    // Tổng kết
    $$('.js-summary').forEach((b) => (b.onclick = () => { renderSummary(); openModal('#modal-summary'); }));
    $$('.sum-tab').forEach((b) => (b.onclick = () => { sumDays = +b.dataset.sum; renderSummary(); }));

    // Backup / cài app (nút có nhãn ở thẻ "Dữ liệu & bảo mật")
    $('#btn-export2').onclick = exportBackup;
    $('#btn-import2').onclick = () => $('#file-import').click();
    document.addEventListener('click', (e) => { if (e.target.closest('[data-export-now]')) exportBackup(); });

    // PIN
    $('#lock-pad').innerHTML = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back']
      .map((k) => (k === '' ? '<span></span>' : `<button type="button" class="lock-key" data-k="${k}">${k === 'back' ? '⌫' : k}</button>`)).join('');
    $('#lock-pad').onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) lockKey(b.dataset.k); };
    $('#lock-cancel').onclick = closeLock;
    $('#btn-pin').onclick = () => openLock(PIN ? 'off' : 'set1');
    document.addEventListener('keydown', (e) => {
      if (!lockMode) return;
      e.preventDefault(); e.stopPropagation();
      if (/^\d$/.test(e.key)) lockKey(e.key);
      else if (e.key === 'Backspace') lockKey('back');
      else if (e.key === 'Escape' && lockMode !== 'unlock') closeLock();
    }, true);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') loadWeather(); }); // tính lại "2h tới" + làm mới nếu dữ liệu cũ
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else if (PIN && !lockMode && hiddenAt && Date.now() - hiddenAt > 30000) openLock('unlock');
    });
  }

  /* ================= Render tổng ================= */
  // Mỗi khối vẽ độc lập: 1 khối lỗi không làm dừng các khối còn lại (đặc biệt là tiêu đề lịch)
  const safely = (fn) => { try { return fn(); } catch (e) { console.error('[render] ' + (fn.name || 'fn') + ' lỗi:', e); } };
  function renderDayRelated() {
    fixDates();
    [renderCalendar, renderDayDetail, renderTasks, renderJournal, renderHealth, renderFinance].forEach(safely);
  }
  function renderAll() {
    fixDates();
    [renderHeader, renderDayRelated, renderAlerts, renderEvents, renderInbox, renderFinance, renderBackupWarn, renderStorage].forEach(safely);
  }

  function selectDate(jd) {
    fixDates();
    if (!validJd(jd)) jd = todayJd;
    selJd = jd;
    setView(jd);
    setEventFormDefaults(jd);
    renderDayRelated();
  }

  async function renderStorage() {
    const est = await DB.estimate();
    const used = est ? (est.usage / 1024).toFixed(0) + ' KB' : '?';
    $('#storage-info').textContent = `Bộ nhớ: ${DB.backend} · đã dùng ~${used} · ${S.tasks.length} việc, ${S.notes.length} ghi chú, ${Object.keys(S.journal).length} trang nhật ký, ${S.lunarEvents.length} sự kiện, ${S.fin.tx.length} khoản thu-chi, ${Object.keys(S.health.days).length} ngày sức khỏe.`;
  }

  /* ================= Backup ================= */
  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async function exportBackup() {
    await save(true);
    const now = new Date();
    const payload = { app: 'AppMyLife', format: 1, exportedAt: now.toISOString(), data: S };
    const name = `AppMyLife-backup-${keyOf(todayJd)}-${pad(now.getHours())}${pad(now.getMinutes())}.json`;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const isMobile = window.matchMedia('(pointer: coarse)').matches;
    try {
      const file = new File([blob], name, { type: 'application/json' });
      if (isMobile && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
        S.settings.lastExport = Date.now(); save(); renderBackupWarn();
        toast('✅ Đã xuất bản sao lưu');
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
    download(blob, name);
    S.settings.lastExport = Date.now(); save(); renderBackupWarn();
    toast('✅ Đã tải file ' + name);
  }

  function handleImportFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const json = JSON.parse(reader.result);
        const data = normalize(json && json.data ? json.data : json);
        const total = data.tasks.length + data.notes.length + data.lunarEvents.length + Object.keys(data.journal).length + data.inbox.length + data.routines.length + data.fin.tx.length + Object.keys(data.health.days).length;
        if (!total) throw new Error('File không chứa dữ liệu AppMyLife hợp lệ.');
        pendingImport = data;
        $('#import-summary').innerHTML = `File <b class="text-slate-200">${esc(file.name)}</b>${json.exportedAt ? ' (xuất lúc ' + new Date(json.exportedAt).toLocaleString('vi-VN') + ')' : ''} gồm:
          <br>• ${data.tasks.length} công việc • ${data.notes.length} ghi chú<br>• ${Object.keys(data.journal).length} trang nhật ký • ${data.lunarEvents.length} sự kiện âm lịch
          <br>• ${data.routines.length} lịch lặp • ${data.inbox.length} mục hộp nháp<br>• ${data.fin.tx.length} khoản thu-chi • ${Object.keys(data.health.days).length} ngày sức khỏe`;
        openModal('#modal-import');
      } catch (e) {
        toast('❌ Không đọc được file: ' + e.message);
      }
    };
    reader.readAsText(file);
  }

  function mergeState(a, b) {
    const ts = (x) => +x.updatedAt || +x.createdAt || 0;
    const mergeArr = (x, y) => {
      const map = new Map(x.map((i) => [i.id, i]));
      for (const it of y) { const cur = map.get(it.id); if (!cur || ts(it) > ts(cur)) map.set(it.id, it); }
      return Array.from(map.values());
    };
    const journal = { ...a.journal };
    for (const [k, v] of Object.entries(b.journal)) if (!journal[k] || ts(v) > ts(journal[k])) journal[k] = v;
    const routineDone = { ...b.routineDone };
    for (const [k, v] of Object.entries(a.routineDone)) routineDone[k] = [...new Set([...(routineDone[k] || []), ...v])];
    const fin = { main: a.fin.main || b.fin.main, side: a.fin.side || b.fin.side, goal: a.fin.goal || b.fin.goal, bills: mergeArr(a.fin.bills, b.fin.bills), tx: mergeArr(a.fin.tx, b.fin.tx) };
    const hDays = { ...b.health.days };
    for (const [k, v] of Object.entries(a.health.days)) hDays[k] = { ...(hDays[k] || {}), ...v };
    const health = {
      days: hDays, meals: { ...b.health.meals, ...a.health.meals }, combos: mergeArr(a.health.combos, b.health.combos),
      workouts: mergeArr(a.health.workouts, b.health.workouts), sessions: { ...b.health.sessions, ...a.health.sessions },
      profile: (a.health.profile.updatedAt || 0) >= (b.health.profile.updatedAt || 0) ? a.health.profile : b.health.profile,
    };
    return { ...a, tasks: mergeArr(a.tasks, b.tasks), notes: mergeArr(a.notes, b.notes), lunarEvents: mergeArr(a.lunarEvents, b.lunarEvents), journal, inbox: mergeArr(a.inbox, b.inbox), routines: mergeArr(a.routines, b.routines), routineDone, fin, health, settings: { ...b.settings, ...a.settings } };
  }

  function applyImport(mode) {
    if (!pendingImport) return;
    S = mode === 'replace' ? pendingImport : mergeState(S, pendingImport);
    pendingImport = null;
    save(true);
    closeModals();
    renderAll();
    toast(mode === 'replace' ? '✅ Đã ghi đè dữ liệu từ bản sao lưu' : '✅ Đã gộp dữ liệu từ bản sao lưu');
  }

  /* ================= Modal ================= */
  function openModal(sel) { $(sel).classList.remove('hidden'); }
  function closeModals() { $$('.modal').forEach((m) => m.classList.add('hidden')); }

  function openQuick(type) {
    if (type) setQuickType(type);
    $('#quick-date').textContent = '📅 ' + dateLabel(selJd);
    const l = L.lunarOfJd(selJd);
    $('#quick-ev-day').value = l.day;
    $('#quick-ev-month').value = l.month;
    $('#quick-text').value = '';
    openModal('#modal-quick');
    setTimeout(() => $('#quick-text').focus(), 60);
  }

  function setQuickType(t) {
    quickType = t;
    $$('.q-type').forEach((b) => b.classList.toggle('active', b.dataset.qtype === t));
    $('#quick-task-extra').classList.toggle('hidden', t !== 'task');
    $('#quick-event-extra').classList.toggle('hidden', t !== 'event');
    $('#quick-text').placeholder = { task: 'Việc cần làm...', note: 'Ghi chú (có thể gắn #tag)...', inbox: 'Ném nhanh một ý, xử lý sau...', event: 'Tên sự kiện (VD: Giỗ bà nội)', money: 'VD: 45k cafe · +1500k freelance' }[t];
  }

  /* ================= Tab (điện thoại) ================= */
  function setTab(tab) {
    document.body.dataset.active = tab;
    $$('.nav-tab').forEach((b) => b.classList.toggle('active', b.dataset.go === tab));
    window.scrollTo({ top: 0 });
    requestAnimationFrame(fitFinTotals);
  }

  /* ================= Thông báo ================= */
  async function maybeNotify(up) {
    if (!('Notification' in window) || Notification.permission !== 'granted' || !up.length) return;
    const k = keyOf(todayJd);
    if (S.settings.lastNotify === k) return;
    S.settings.lastNotify = k; save();
    const body = up.map(({ ev, diff }) => `${relDay(diff)}: ${ev.name} (${ev.day}/${ev.month} ÂL)`).join('\n');
    try {
      const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (reg) reg.showNotification('AppMyLife — Sự kiện sắp tới', { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' });
      else new Notification('AppMyLife — Sự kiện sắp tới', { body, icon: 'icons/icon-192.png' });
    } catch (e) { /* ignore */ }
  }

  /* ================= Gắn sự kiện UI ================= */
  function bind() {
    // Lịch
    $('#cal-prev').onclick = () => { viewM--; if (viewM < 1) { viewM = 12; viewY--; } renderCalendar(); };
    $('#cal-next').onclick = () => { viewM++; if (viewM > 12) { viewM = 1; viewY++; } renderCalendar(); };
    $('#cal-today').onclick = () => selectDate(todayJd);
    $('#cal-jump').onchange = (e) => { if (e.target.value) selectDate(jdOfKey(e.target.value)); };
    $('#cal-grid').onclick = (e) => { const b = e.target.closest('[data-jd]'); if (b) selectDate(+b.dataset.jd); };
    // Vuốt trái/phải để đổi tháng
    let tx0 = null, ty0 = null;
    $('#cal-grid').addEventListener('touchstart', (e) => { tx0 = e.touches[0].clientX; ty0 = e.touches[0].clientY; }, { passive: true });
    $('#cal-grid').addEventListener('touchend', (e) => {
      if (tx0 == null) return;
      const dx = e.changedTouches[0].clientX - tx0, dy = e.changedTouches[0].clientY - ty0;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? $('#cal-next') : $('#cal-prev')).click();
      tx0 = null;
    });
    const gotoAlert = (e) => { const b = e.target.closest('[data-jd]'); if (b) { selectDate(+b.dataset.jd); setTab('cal'); } };
    $('#alerts').onclick = gotoAlert;
    $('#ev-alerts-mobile').onclick = gotoAlert;

    // Sự kiện âm lịch
    fillLunarSelects($('#ev-day'), $('#ev-month'));
    fillLunarSelects($('#quick-ev-day'), $('#quick-ev-month'));
    $('#ev-day').onchange = updateEventPreview;
    $('#ev-month').onchange = updateEventPreview;
    $('#ev-form').onsubmit = (e) => {
      e.preventDefault();
      const data = { name: $('#ev-name').value.trim(), day: +$('#ev-day').value, month: +$('#ev-month').value, type: $('#ev-type').value, note: $('#ev-note').value.trim() };
      if (!data.name) return;
      const id = $('#ev-id').value;
      if (id) {
        const ev = S.lunarEvents.find((x) => x.id === id);
        if (ev) Object.assign(ev, data, { updatedAt: Date.now() });
        save(); renderDayRelated(); renderEvents(); renderAlerts();
        toast('✅ Đã cập nhật sự kiện');
      } else {
        addEvent(data);
        toast('✅ Đã thêm sự kiện âm lịch');
      }
      resetEventForm();
    };
    $('#ev-cancel').onclick = resetEventForm;
    $('#ev-list').onclick = (e) => {
      const del = e.target.closest('[data-ev-del]'), edit = e.target.closest('[data-ev-edit]'), go = e.target.closest('[data-ev-goto]');
      if (del) {
        const ev = S.lunarEvents.find((x) => x.id === del.dataset.evDel);
        if (ev && confirm(`Xóa sự kiện "${ev.name}"?`)) {
          S.lunarEvents = S.lunarEvents.filter((x) => x.id !== ev.id);
          save(); renderDayRelated(); renderEvents(); renderAlerts();
        }
      } else if (edit) {
        const ev = S.lunarEvents.find((x) => x.id === edit.dataset.evEdit);
        if (!ev) return;
        $('#ev-id').value = ev.id; $('#ev-name').value = ev.name; $('#ev-day').value = ev.day; $('#ev-month').value = ev.month;
        $('#ev-type').value = ev.type || 'other'; $('#ev-note').value = ev.note || '';
        $('#ev-submit').textContent = 'Cập nhật'; $('#ev-cancel').classList.remove('hidden');
        updateEventPreview();
        $('#ev-name').focus();
      } else if (go) {
        selectDate(+go.dataset.evGoto); setTab('cal');
      }
    };

    // Công việc
    $('#task-form').onsubmit = (e) => {
      e.preventDefault();
      if (addTask($('#task-title').value, $('#task-time').value, $('#task-prio').value)) {
        $('#task-title').value = ''; $('#task-time').value = ''; $('#task-title').focus();
      }
    };
    $('#task-list').onclick = (e) => {
      const tg = e.target.closest('[data-task-toggle]'), del = e.target.closest('[data-task-del]'), ed = e.target.closest('[data-task-edit]'), tm = e.target.closest('[data-task-tmr]');
      if (tm) {
        const t = S.tasks.find((x) => x.id === tm.dataset.taskTmr);
        if (t) {
          t.date = keyOf(Math.max(jdOfKey(t.date) + 1, todayJd + 1)); t.updatedAt = Date.now();
          save(); renderTasks(); renderCalendar(); toast('➡️ Đã dời sang ' + (t.date === keyOf(todayJd + 1) ? 'ngày mai' : fmt(jdOfKey(t.date))));
        }
      } else if (tg) {
        const t = S.tasks.find((x) => x.id === tg.dataset.taskToggle);
        if (t) { t.done = !t.done; t.updatedAt = Date.now(); save(); renderTasks(); renderCalendar(); }
      } else if (del) {
        S.tasks = S.tasks.filter((x) => x.id !== del.dataset.taskDel); save(); renderTasks(); renderCalendar();
      } else if (ed) {
        const t = S.tasks.find((x) => x.id === ed.dataset.taskEdit);
        if (!t) return;
        const v = prompt('Sửa công việc:', t.title);
        if (v != null && v.trim()) { t.title = v.trim(); t.updatedAt = Date.now(); save(); renderTasks(); }
      }
    };
    $('#task-overdue').onclick = (e) => {
      if (!e.target.closest('#btn-carry')) return;
      const key = keyOf(todayJd);
      let n = 0;
      S.tasks.forEach((t) => { if (!t.done && t.date < key) { t.date = key; t.updatedAt = Date.now(); n++; } });
      save(); renderTasks(); renderCalendar(); toast(`↪️ Đã chuyển ${n} việc sang hôm nay`);
    };

    // Nhật ký
    $('#mood-row').onclick = (e) => {
      const b = e.target.closest('[data-mood]'); if (!b) return;
      const v = +b.dataset.mood;
      const cur = (S.journal[keyOf(selJd)] || {}).mood;
      setJournal({ mood: cur === v ? 0 : v, text: $('#journal-text').value });
      renderJournal();
    };
    const saveText = debounce(() => setJournal({ text: $('#journal-text').value }), 500);
    $('#journal-text').addEventListener('input', () => { $('#journal-status').textContent = 'Đang lưu…'; saveText(); });

    // Ghi chú
    $('#note-form').onsubmit = (e) => { e.preventDefault(); if (addNote($('#note-text').value)) $('#note-text').value = ''; };
    $('#note-list').onclick = (e) => {
      const del = e.target.closest('[data-note-del]'), ed = e.target.closest('[data-note-edit]');
      if (del) { S.notes = S.notes.filter((x) => x.id !== del.dataset.noteDel); save(); renderNotes(); }
      else if (ed) {
        const n = S.notes.find((x) => x.id === ed.dataset.noteEdit); if (!n) return;
        const v = prompt('Sửa ghi chú:', n.text);
        if (v != null && v.trim()) { n.text = v.trim(); n.updatedAt = Date.now(); save(); renderNotes(); }
      }
    };

    // Header: backup
    $('#btn-export').onclick = exportBackup;
    $('#btn-import').onclick = () => $('#file-import').click();
    $('#file-import').onchange = (e) => { const f = e.target.files[0]; if (f) handleImportFile(f); e.target.value = ''; };
    $('#import-merge').onclick = () => applyImport('merge');
    $('#import-replace').onclick = () => { if (confirm('Toàn bộ dữ liệu hiện tại sẽ bị thay thế. Tiếp tục?')) applyImport('replace'); };

    // Nav + quick add
    $$('.nav-tab').forEach((b) => (b.onclick = () => setTab(b.dataset.go)));
    $('#fab-desktop').onclick = () => openQuick();
    $$('.q-type').forEach((b) => (b.onclick = () => setQuickType(b.dataset.qtype)));
    $('#quick-form').onsubmit = (e) => {
      e.preventDefault();
      const text = $('#quick-text').value.trim();
      if (!text) return;
      if (quickType === 'task') { addTask(text, $('#quick-time').value, $('#quick-prio').value); toast('✅ Đã thêm công việc'); }
      else if (quickType === 'note') { addNote(text); toast('✅ Đã lưu ghi chú'); }
      else if (quickType === 'inbox') { addInbox(text); toast('📥 Đã bỏ vào hộp nháp'); }
      else if (quickType === 'money') { if (!addTx(text)) return; }
      else { addEvent({ name: text, day: +$('#quick-ev-day').value, month: +$('#quick-ev-month').value, type: $('#quick-ev-type').value }); toast('✅ Đã thêm sự kiện âm lịch'); }
      $('#quick-time').value = '';
      closeModals();
    };
    document.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeModals(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModals();
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
      if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && $('#modal-quick').classList.contains('hidden')) {
        if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openQuick(); }
        if (e.key === 'ArrowLeft') selectDate(selJd - 1);
        if (e.key === 'ArrowRight') selectDate(selJd + 1);
        if (e.key === 'ArrowUp') { e.preventDefault(); selectDate(selJd - 7); }
        if (e.key === 'ArrowDown') { e.preventDefault(); selectDate(selJd + 7); }
      }
    });

    // Lưu ngay khi ẩn trang / đóng app
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(true); else checkDayRollover(); });
    window.addEventListener('pagehide', () => save(true));

    // Cài đặt PWA
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!isStandalone && isIOS) showInstall(true);
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; showInstall(true); });
    window.addEventListener('appinstalled', () => { showInstall(false); toast('🎉 Đã cài đặt AppMyLife'); });
    const onInstall = async () => {
      if (deferredInstall) { deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; showInstall(false); }
      else if (isIOS) openModal('#modal-ios');
    };
    $$('.js-install').forEach((b) => (b.onclick = onInstall));
  }

  function checkDayRollover() {
    const t = L.todayJdVN();
    if (t === todayJd) return;
    const wasToday = selJd === todayJd;
    todayJd = t;
    if (wasToday) { selJd = t; setView(t); }
    renderAll();
    loadWeather();
    maybeNotify(renderAlerts());
  }

  /* ================= Khởi động ================= */
  async function init() {
    [bind, bindExtra, bindV21].forEach((fn) => { try { fn(); } catch (e) { console.error('[init] ' + fn.name + ' lỗi:', e); } });
    try { PIN = (await DB.get('pin')) || null; } catch (e) { PIN = null; }
    if (PIN && PIN.hash) openLock('unlock'); else PIN = null;
    renderPinStatus();
    try { S = normalize(await DB.get('state')); }
    catch (e) { console.error(e); toast('⚠️ Không đọc được dữ liệu cục bộ'); }
    try { WX = (await DB.get('wx')) || null; } catch (e) { /* ignore */ }
    setTab('home');
    resetEventForm();
    renderAll();
    loadWeather();
    maybeNotify(upcomingEvents());
    DB.persist();
    setInterval(checkDayRollover, 60 * 1000);
    setInterval(() => loadWeather(), 10 * 60 * 1000); // vẽ lại khung "2h tới"; chỉ gọi API khi dữ liệu > 30 phút

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('service-worker.js').catch((e) => console.warn('SW lỗi:', e));
    }
    // Đề nghị bật thông báo nhắc sự kiện (chỉ khi đã có sự kiện, hỏi 1 lần)
    if ('Notification' in window && Notification.permission === 'default' && S.lunarEvents.length && !S.settings.askedNotify) {
      S.settings.askedNotify = true; save();
      setTimeout(() => toast('💡 Mẹo: cho phép thông báo để được nhắc ngày giỗ/sinh nhật'), 1500);
      document.addEventListener('click', function once() {
        document.removeEventListener('click', once);
        Notification.requestPermission().then(() => maybeNotify(upcomingEvents()));
      }, { once: true });
    }
  }
window.renderAll = renderAll; // để Firebase Sync gọi vẽ lại giao diện
  init();
}

// Khởi động an toàn: đợi DOM + lunar.js + db.js sẵn sàng (tối đa ~6 giây) rồi mới chạy app
(function boot() {
  let tries = 0;
  const go = () => {
    if (window.Lunar && window.DB) return appMyLifeMain();
    if (++tries > 60) {
      console.error('[AppMyLife] Không nạp được js/lunar.js hoặc js/db.js — hãy tải lại trang.');
      const t = document.getElementById('cal-title'); if (t) t.textContent = 'Lỗi tải thư viện — hãy tải lại trang';
      return;
    }
    setTimeout(go, 100);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
