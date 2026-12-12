(function () {
  'use strict';
  const { PLANS, slug } = window.GYM;
  const KEY = 'anotador.v1';
  const $ = (s, r = document) => r.querySelector(s);
  const view = $('#view');

  // ---------- Estado persistente ----------
  let S = load();
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY));
      if (d && Array.isArray(d.sessions)) return { sessions: d.sessions, draft: d.draft || null };
    } catch (e) { /* datos corruptos o storage bloqueado */ }
    return { sessions: [], draft: null };
  }
  let saveTimer;
  function save(now) {
    clearTimeout(saveTimer);
    const write = () => {
      try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('No se pudo guardar en este navegador'); }
    };
    if (now) write(); else saveTimer = setTimeout(write, 250);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(true); });

  // ---------- Estado de la interfaz ----------
  let tab = 'hoy';
  let pickPlan = null;
  let histOpen = null;
  let exSel = null;
  let exDow = 'all';
  const openNotes = new Set();
  let charts = [];

  // ---------- Fechas ----------
  const DOW = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const DOWS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const todayISO = () => iso(new Date());
  const fmtDate = (s) => parseISO(s).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' });
  const fmtShort = (s) => { const d = parseISO(s); return `${d.getDate()}/${d.getMonth() + 1}`; };
  const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
  const weekOf = (s) => { const d = parseISO(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };
  const daysBetween = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 864e5);
  function fmtDur(ms) {
    const t = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60;
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  }

  // ---------- Utilidades ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : 0; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const fmtVol = (v) => v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')} t` : `${Math.round(v)} kg`;
  const ICON_CHECK = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  // ---------- Rutinas ----------
  const planById = (id) => PLANS.find((p) => p.id === id) || PLANS[0];
  const planForDate = (s) => (s >= PLANS[1].start ? PLANS[1] : PLANS[0]);
  const dayOf = (planId, dow) => planById(planId).days[dow];
  const itemsOf = (day) => day.blocks.flatMap((b) => b.items.map((it) => Object.assign({ key: slug(it.name), block: b.title }, it)));
  const topOf = (t) => { let m = /(\d+)\s*-\s*(\d+)/.exec(t); if (m) return +m[2]; m = /^(\d+)/.exec(t); return m ? +m[1] : null; };

  // ---------- Métricas ----------
  const doneSets = (e) => (e && e.sets ? e.sets.filter((s) => s.done) : []);
  const e1rm = (w, r) => (w > 0 && r > 0 ? w * (1 + (r > 1 ? r / 30 : 0)) : 0);
  function metric(type, s) {
    if (type === 'weight') return e1rm(num(s.w), num(s.r));
    if (type === 'reps') return num(s.w) > 0 ? num(s.w) * 1000 + num(s.r) : num(s.r); // más lastre siempre cuenta como récord
    if (type === 'hold') return num(s.s);
    return 0;
  }
  const bestOf = (type, sets) => sets.reduce((m, s) => Math.max(m, metric(type, s)), 0);
  const maxW = (sets) => sets.reduce((m, s) => Math.max(m, num(s.w)), 0);
  // Récord = mejor marca (1RM estimado / reps / segundos) o, en pesas, el mayor peso levantado hasta ahora
  const beats = (type, sets, best) => !!best && (bestOf(type, sets) > best.m || (type === 'weight' && maxW(sets) > best.w));
  const sessVolume = (sess) => Object.values(sess.ex).reduce((v, e) =>
    v + (e.type === 'weight' ? doneSets(e).reduce((a, s) => a + num(s.w) * num(s.r), 0) : 0), 0);
  const sessSets = (sess) => Object.values(sess.ex).reduce((n, e) => n + doneSets(e).length, 0);

  const sortedDesc = () => S.sessions.slice().sort((a, b) => b.date.localeCompare(a.date) || (b.finishedAt || 0) - (a.finishedAt || 0));
  const sortedAsc = () => sortedDesc().reverse();

  function lastFor(key, dow, excludeId) {
    const list = sortedDesc().filter((s) => s.id !== excludeId && s.ex[key] && doneSets(s.ex[key]).length);
    const sess = list.find((s) => s.dow === dow) || list[0];
    return sess ? { s: sess, e: sess.ex[key] } : null;
  }
  function bestBefore(key, type, excludeId) {
    let best = null;
    for (const s of S.sessions) {
      if (s.id === excludeId || !s.ex[key]) continue;
      const ds = doneSets(s.ex[key]);
      if (!ds.length) continue;
      best = best || { m: 0, w: 0 };
      best.m = Math.max(best.m, bestOf(type, ds));
      best.w = Math.max(best.w, maxW(ds));
    }
    return best && best.m > 0 ? best : null;
  }
  function computePRs() {
    const best = {}, hits = new Set(), list = [];
    for (const s of sortedAsc()) {
      for (const [k, e] of Object.entries(s.ex)) {
        const ds = doneSets(e);
        if (e.type === 'check' || !ds.length) continue;
        if (beats(e.type, ds, best[k])) { hits.add(`${s.id}|${k}`); list.push({ date: s.date, name: e.name, key: k, txt: summary(e.type, ds) }); }
        best[k] = best[k] || { m: 0, w: 0 };
        best[k].m = Math.max(best[k].m, bestOf(e.type, ds));
        best[k].w = Math.max(best[k].w, maxW(ds));
      }
    }
    return { hits, list };
  }
  function suggestion(item, e) {
    const ds = doneSets(e), top = topOf(item.target);
    if (!top || ds.length < item.sets) return null;
    if (item.type === 'weight' && ds.every((s) => num(s.r) >= top)) return '↑ Subí el peso';
    if (item.type === 'reps' && ds.every((s) => num(s.r) >= top)) return item.lastre ? '↑ Sumá lastre' : '↑ Hacelo más difícil';
    if (item.type === 'hold' && ds.every((s) => num(s.s) >= top)) return '↑ Probá la siguiente progresión';
    return null;
  }
  function summary(type, sets) {
    if (!sets.length) return '—';
    if (type === 'hold') return sets.map((s) => `${num(s.s)}s`).join(' · ');
    if (type === 'reps') {
      const kg = sets.map((s) => num(s.w));
      if (kg.every((k) => k === 0)) return sets.map((s) => num(s.r)).join(' · ') + ' reps';
      if (kg.every((k) => k === kg[0])) return `+${kg[0]} kg × ${sets.map((s) => num(s.r)).join(' · ')}`;
      return sets.map((s) => `+${num(s.w)}×${num(s.r)}`).join(' · ');
    }
    const w = sets.map((s) => num(s.w));
    if (w.every((x) => x === w[0])) return `${w[0]} kg × ${sets.map((s) => num(s.r)).join(' · ')}`;
    return sets.map((s) => `${num(s.w)}×${num(s.r)}`).join(' · ');
  }

  // ---------- Borrador de sesión ----------
  function newDraft(planId, dow) {
    const ex = {};
    for (const it of itemsOf(dayOf(planId, dow))) {
      ex[it.key] = {
        name: it.name, type: it.type, prog: it.prog || '', note: '', done: false,
        sets: Array.from({ length: it.type === 'check' ? 0 : it.sets }, () => ({ w: '', r: '', s: '', done: false })),
      };
    }
    return { id: uid(), planId, dow, date: todayISO(), startedAt: Date.now(), note: '', ex };
  }

  // ---------- Encabezado ----------
  function stageText() {
    const t = todayISO(), [e1, e2] = PLANS;
    if (t < e1.start) return `Etapa 1 arranca el ${fmtShort(e1.start)}`;
    if (t <= e1.end) { const n = daysBetween(t, e1.end); return `Etapa 1 · ${n === 0 ? 'último día' : `quedan ${n} días`}`; }
    if (t < e2.start) return `Etapa 2 arranca el ${fmtShort(e2.start)}`;
    return 'Etapa 2 · Rutina 2027';
  }

  // ---------- Render ----------
  function render() {
    charts.forEach((c) => c.destroy());
    charts = [];
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    $('#stage').textContent = stageText();
    if (tab === 'hoy') view.innerHTML = S.draft ? sessionHTML() : pickerHTML();
    else if (tab === 'historial') view.innerHTML = historyHTML();
    else if (tab === 'progreso') { view.innerHTML = progressHTML(); drawCharts(); }
    else view.innerHTML = settingsHTML();
  }

  // Elegir día
  function pickerHTML() {
    const t = todayISO(), td = parseISO(t).getDay(), cur = planForDate(t);
    const p = planById(pickPlan || cur.id);
    const lastByDow = {};
    for (const s of sortedDesc()) if (s.planId === p.id && !lastByDow[s.dow]) lastByDow[s.dow] = s.date;
    const range = p.end ? `${fmtShort(p.start)} – ${fmtShort(p.end)}` : `desde ${fmtShort(p.start)}`;
    const today = p.id === cur.id ? p.days[td] : null;

    let hero = '';
    if (today) {
      const its = itemsOf(today);
      const sets = its.reduce((n, i) => n + (i.type === 'check' ? 0 : i.sets), 0);
      hero = `<div class="hero">
        <div class="eyebrow">Hoy toca</div>
        <div class="hero-n">${esc(today.name)}</div>
        <div class="muted">${esc(today.focus)} · ${its.length} ejercicios · ${sets} series</div>
        <button class="btn pri block" data-act="start" data-plan="${p.id}" data-dow="${td}">Empezar entrenamiento</button>
      </div>`;
    } else if (p.id === cur.id) {
      hero = `<div class="hero quiet"><div class="eyebrow">Hoy</div><div class="hero-n">Descanso</div>
        <div class="muted">${DOW[td]} no tiene entrenamiento en esta etapa. Igual podés elegir un día abajo.</div></div>`;
    }

    const days = Object.keys(p.days).map(Number).sort((a, b) => a - b).map((dow) => {
      const d = p.days[dow], isToday = p.id === cur.id && dow === td;
      return `<button class="day${isToday ? ' today' : ''}${/Hipertrofia/.test(d.name) ? '' : ' cali'}" data-act="start" data-plan="${p.id}" data-dow="${dow}">
        <span class="dw">${DOWS[dow]}</span>
        <span class="dd"><span class="nm">${esc(d.name)}</span><span class="fc">${esc(d.focus)}${lastByDow[dow] ? ` · último ${fmtShort(lastByDow[dow])}` : ''}</span></span>
        <span class="go">›</span></button>`;
    }).join('');

    return `<div class="eyebrow">${esc(fmtDate(t))}</div><h1>Entrenar</h1>
      <div class="seg">${PLANS.map((x) => `<button class="${x.id === p.id ? 'on' : ''}" data-act="plan" data-plan="${x.id}"><b>${x.short}</b><span>${esc(x.name)}</span></button>`).join('')}</div>
      <div class="faint small">${range} · ${p.perWeek} días por semana</div>
      ${hero}
      <div class="sec-t">Días de la rutina</div>
      <div class="days">${days}</div>`;
  }

  // Sesión en curso
  function progressOf(d) {
    let total = 0, done = 0;
    for (const e of Object.values(d.ex)) {
      if (e.type === 'check') { total++; if (e.done) done++; } else { total += e.sets.length; done += doneSets(e).length; }
    }
    return { total, done, pct: total ? Math.round((done / total) * 100) : 0 };
  }
  function sessionHTML() {
    const d = S.draft, p = planById(d.planId), day = dayOf(d.planId, d.dow), pr = progressOf(d);
    const blocks = day.blocks.map((b) => `<div class="block-t">${esc(b.title)}</div>` +
      b.items.map((it) => cardHTML(Object.assign({ key: slug(it.name) }, it))).join('')).join('');
    return `<div class="sess-h">
        <div class="eyebrow">${p.short} · ${DOW[d.dow]}</div>
        <div class="row-b"><h1>${esc(day.name)}</h1><span class="timer" id="timer">${fmtDur(Date.now() - d.startedAt)}</span></div>
        <div class="row-b small muted"><input type="date" class="date" data-f="date" value="${d.date}"><span id="progTxt">${pr.done}/${pr.total} series</span></div>
        <div class="bar"><i id="progBar" style="width:${pr.pct}%"></i></div>
      </div>
      ${blocks}
      <div class="block-t">Notas de la sesión</div>
      <textarea class="txt" rows="2" data-f="snote" placeholder="Cómo te sentiste, sueño, energía…">${esc(d.note)}</textarea>
      <div class="actions">
        <button class="btn pri block" data-act="finish">Terminar entrenamiento</button>
        <button class="btn ghost danger block" data-act="discard">Descartar</button>
      </div>`;
  }
  function cardHTML(item) {
    const d = S.draft, k = item.key, e = d.ex[k];
    if (!e) return '';
    const prev = lastFor(k, d.dow, d.id), pds = prev ? doneSets(prev.e) : [];
    const best = bestBefore(k, item.type, d.id);
    const complete = item.type === 'check' ? e.done : e.sets.length > 0 && e.sets.every((s) => s.done);
    const tags = (item.ss ? '<span class="tag">Superserie</span>' : '') + (item.opt ? '<span class="tag">Opcional</span>' : '');
    const sug = prev ? suggestion(item, prev.e) : null;
    const prevTxt = prev
      ? `Anterior · ${fmtShort(prev.s.date)}${prev.s.dow !== d.dow ? ` (${DOWS[prev.s.dow]})` : ''}: <b>${esc(summary(item.type, pds))}</b>${prev.e.prog && item.type === 'hold' ? ` · ${esc(prev.e.prog)}` : ''}`
      : (item.type === 'check' ? '' : 'Sin registros previos');

    let body;
    if (item.type === 'check') {
      body = `<button class="check-btn${e.done ? ' on' : ''}" data-act="check" data-k="${k}">${e.done ? ICON_CHECK + ' Hecho' : 'Marcar como hecho'}</button>`;
    } else {
      body = `<div class="sets">${e.sets.map((s, i) => rowHTML(item, s, i, pds[i] || pds[pds.length - 1], best)).join('')}</div>`;
    }
    const prog = item.type === 'hold'
      ? `<label class="prog">Progresión <input class="txt" data-k="${k}" data-f="prog" value="${esc(e.prog)}" placeholder="${esc(item.prog || '')}"></label>` : '';
    const note = (openNotes.has(k) || e.note)
      ? `<input class="txt note" data-k="${k}" data-f="note" value="${esc(e.note)}" placeholder="Nota rápida">` : '';
    const foot = item.type === 'check'
      ? `<div class="card-f">${note ? '' : `<button class="lnk" data-act="note" data-k="${k}">+ Nota</button>`}</div>`
      : `<div class="card-f">
          <button class="lnk" data-act="addset" data-k="${k}">+ Serie</button>
          ${e.sets.length > 1 ? `<button class="lnk" data-act="rmset" data-k="${k}">− Serie</button>` : ''}
          ${pds.length ? `<button class="lnk" data-act="copyprev" data-k="${k}">Copiar anterior</button>` : ''}
          ${note ? '' : `<button class="lnk" data-act="note" data-k="${k}">+ Nota</button>`}
        </div>`;

    return `<div class="card t-${item.type}${complete ? ' complete' : ''}" data-k="${k}">
      <div class="card-h"><div class="ex-name">${esc(item.name)}${tags}</div><div class="target">${item.type === 'check' ? '' : item.sets + ' × '}${esc(item.target)}</div></div>
      ${prevTxt ? `<div class="prev">${prevTxt}</div>` : ''}
      ${item.hint ? `<div class="prev">${esc(item.hint)}</div>` : ''}
      ${sug ? `<span class="sug">${sug}</span>` : ''}
      ${prog}${body}${note}${foot}
    </div>`;
  }
  function rowHTML(item, s, i, ph, best) {
    ph = ph || {};
    const isPR = s.done && beats(item.type, [s], best);
    const n = `<span class="n${isPR ? ' pr' : ''}">${isPR ? 'PR' : i + 1}</span>`;
    const inp = (f, val, placeholder, mode, cls = '') =>
      `<input class="f${cls}" data-k="${item.key}" data-i="${i}" data-f="${f}" value="${esc(val)}" placeholder="${esc(placeholder)}" inputmode="${mode}" autocomplete="off"${s.done ? ' readonly' : ''}>`;
    const tick = `<button class="tick" data-act="toggle" data-k="${item.key}" data-i="${i}" aria-label="Completar serie">${ICON_CHECK}</button>`;
    let cells;
    if (item.type === 'weight') {
      cells = `${inp('w', s.w, ph.w || 'kg', 'decimal')}<span class="x">×</span>${inp('r', s.r, ph.r || 'reps', 'numeric')}`;
      return `<div class="set${s.done ? ' done' : ''}">${n}${cells}${tick}</div>`;
    }
    if (item.type === 'reps' && item.lastre) {
      cells = `${inp('w', s.w, ph.w ? ph.w : '+kg', 'decimal')}<span class="x">×</span>${inp('r', s.r, ph.r || 'reps', 'numeric')}`;
      return `<div class="set${s.done ? ' done' : ''}">${n}${cells}${tick}</div>`;
    }
    const f = item.type === 'hold' ? 's' : 'r';
    cells = inp(f, s[f], ph[f] || (f === 's' ? 'seg' : 'reps'), 'numeric');
    return `<div class="set one${s.done ? ' done' : ''}">${n}${cells}${tick}</div>`;
  }
  function itemFor(k) {
    const d = S.draft;
    return itemsOf(dayOf(d.planId, d.dow)).find((it) => it.key === k);
  }
  function rerenderCard(k, popIndex) {
    const el = view.querySelector(`.card[data-k="${k}"]`), item = itemFor(k);
    if (!el || !item) return;
    el.outerHTML = cardHTML(item);
    const nel = view.querySelector(`.card[data-k="${k}"]`);
    if (popIndex != null) { const row = nel.querySelectorAll('.set')[popIndex]; if (row) row.classList.add('pop'); }
    if (popIndex === -1) nel.classList.add('pop');
    updateProgress();
  }
  function updateProgress() {
    const pr = progressOf(S.draft), b = $('#progBar'), t = $('#progTxt');
    if (b) b.style.width = pr.pct + '%';
    if (t) t.textContent = `${pr.done}/${pr.total} series`;
  }

  function finish() {
    const d = S.draft, day = dayOf(d.planId, d.dow), ex = {}, prs = [];
    for (const [k, e] of Object.entries(d.ex)) {
      const ds = doneSets(e);
      if (!ds.length && !(e.type === 'check' && e.done) && !e.note) continue;
      ex[k] = { name: e.name, type: e.type, prog: e.prog, note: e.note, done: e.type === 'check' ? e.done : true, sets: ds.map((s) => ({ w: s.w, r: s.r, s: s.s, done: true })) };
      if (e.type !== 'check' && ds.length) {
        if (beats(e.type, ds, bestBefore(k, e.type, d.id))) prs.push({ name: e.name, txt: summary(e.type, ds) });
      }
    }
    if (!Object.keys(ex).length) {
      // Una sesión vacía no se guarda: ensucia el historial y la constancia
      if (confirm('No completaste ninguna serie, así que no hay nada para guardar. ¿Descartar el entrenamiento?')) {
        S.draft = null; openNotes.clear(); save(true); render();
      }
      return;
    }
    const sess = { id: d.id, planId: d.planId, dow: d.dow, dayName: day.name, date: d.date, startedAt: d.startedAt, finishedAt: Date.now(), note: d.note, ex };
    S.sessions.push(sess);
    S.draft = null;
    openNotes.clear();
    save(true);
    render();
    showSummary(sess, prs);
  }
  function showSummary(sess, prs) {
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = `<div class="sheet">
      <div class="eyebrow">Entrenamiento guardado</div>
      <h1>${esc(sess.dayName)}</h1>
      <div class="stats three">
        <div class="stat"><div class="v">${fmtDur(sess.finishedAt - sess.startedAt)}</div><div class="l">Duración</div></div>
        <div class="stat"><div class="v">${sessSets(sess)}</div><div class="l">Series</div></div>
        <div class="stat"><div class="v">${fmtVol(sessVolume(sess))}</div><div class="l">Volumen</div></div>
      </div>
      ${prs.length ? `<div class="sec-t gold">${prs.length === 1 ? 'Nuevo récord' : `${prs.length} nuevos récords`}</div>
        <div class="pr-list">${prs.map((p, i) => `<div class="pr-item" style="animation-delay:${i * 80}ms"><span>${esc(p.name)}</span><b>${esc(p.txt)}</b></div>`).join('')}</div>`
        : '<p class="muted center">Sesión anotada. La próxima vez vas a ver estos números como referencia.</p>'}
      <button class="btn pri block" data-close>Listo</button></div>`;
    o.addEventListener('click', (e) => { if (e.target === o || e.target.closest('[data-close]')) o.remove(); });
    document.body.appendChild(o);
  }

  // Historial
  function historyHTML() {
    const list = sortedDesc();
    if (!list.length) return `<h1>Historial</h1><div class="empty">Todavía no hay entrenamientos guardados.<br>Cuando termines uno, aparece acá.</div>`;
    const { hits } = computePRs();
    return `<h1>Historial</h1><div class="faint small sub">${list.length} entrenamientos</div><div class="hist">` + list.map((s) => {
      const nPR = Object.keys(s.ex).filter((k) => hits.has(`${s.id}|${k}`)).length;
      const open = histOpen === s.id;
      const detail = open ? `<div class="h-det">
          ${Object.entries(s.ex).map(([k, e]) => `<div class="h-ex"><span>${esc(e.name)}${hits.has(`${s.id}|${k}`) ? ' <i class="prc">PR</i>' : ''}</span>
            <b>${e.type === 'check' ? (e.done ? 'Hecho' : '—') : esc(summary(e.type, doneSets(e)))}${e.prog && e.type === 'hold' ? ` · ${esc(e.prog)}` : ''}</b>
            ${e.note ? `<em>${esc(e.note)}</em>` : ''}</div>`).join('')}
          ${s.note ? `<p class="h-note">${esc(s.note)}</p>` : ''}
          <button class="btn ghost danger sm" data-act="hdel" data-id="${s.id}">Borrar entrenamiento</button>
        </div>` : '';
      return `<div class="h-item${open ? ' open' : ''}">
        <button class="h-row" data-act="hopen" data-id="${s.id}">
          <span class="h-d"><b>${esc(fmtDate(s.date))}</b><span>${esc(s.dayName)} · ${planById(s.planId).short}</span></span>
          <span class="h-m">${nPR ? `<i class="prc">${nPR} PR</i>` : ''}<span>${sessSets(s)} series</span><span>${fmtVol(sessVolume(s))}</span></span>
        </button>${detail}</div>`;
    }).join('') + '</div>';
  }

  // Progreso
  function catalog() {
    const cat = {};
    for (const s of sortedAsc()) for (const [k, e] of Object.entries(s.ex)) {
      if (e.type === 'check' || !doneSets(e).length) continue;
      cat[k] = cat[k] || { name: e.name, type: e.type, dows: new Set(), n: 0, last: s.date };
      cat[k].dows.add(s.dow); cat[k].n++; cat[k].last = s.date;
    }
    return cat;
  }
  function weeksBack(n) {
    const out = [], cur = weekOf(todayISO());
    for (let i = n - 1; i >= 0; i--) out.push(addDays(cur, -7 * i));
    return out;
  }
  function progressHTML() {
    if (!S.sessions.length) return `<h1>Progreso</h1><div class="empty">Tus gráficos aparecen acá cuando guardes el primer entrenamiento.</div>`;
    const t = todayISO(), month = t.slice(0, 7);
    const inMonth = S.sessions.filter((s) => s.date.startsWith(month)).length;
    const weeks = new Set(S.sessions.map((s) => weekOf(s.date)));
    let w = weekOf(t), streak = 0;
    if (!weeks.has(w)) w = addDays(w, -7);
    while (weeks.has(w)) { streak++; w = addDays(w, -7); }
    const thisWeek = S.sessions.filter((s) => weekOf(s.date) === weekOf(t));
    const volWeek = thisWeek.reduce((v, s) => v + sessVolume(s), 0);
    const { list: prList } = computePRs();
    const pr30 = prList.filter((p) => daysBetween(p.date, t) <= 30).length;
    const goal = planForDate(t).perWeek;

    const cat = catalog(), keys = Object.keys(cat).sort((a, b) => cat[a].name.localeCompare(cat[b].name, 'es'));
    if (!exSel || !cat[exSel]) {
      exSel = keys.slice().sort((a, b) => cat[b].last.localeCompare(cat[a].last))[0] || null;
      exDow = 'all';
    }
    const c = exSel ? cat[exSel] : null;
    const dows = c ? [...c.dows].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)) : [];
    if (exDow !== 'all' && !dows.includes(+exDow)) exDow = 'all';

    const recent = exSel ? sortedDesc().filter((s) => s.ex[exSel] && doneSets(s.ex[exSel]).length && (exDow === 'all' || s.dow === +exDow)).slice(0, 6) : [];

    return `<h1>Progreso</h1>
      <div class="stats">
        <div class="stat"><div class="v">${thisWeek.length}<small>/${goal}</small></div><div class="l">Esta semana</div></div>
        <div class="stat"><div class="v">${streak}</div><div class="l">${streak === 1 ? 'Semana seguida' : 'Semanas seguidas'}</div></div>
        <div class="stat"><div class="v">${fmtVol(volWeek)}</div><div class="l">Volumen semanal</div></div>
        <div class="stat"><div class="v gold">${pr30}</div><div class="l">Récords en 30 días</div></div>
      </div>
      <div class="panel">
        <h3>Ejercicio</h3>
        ${keys.length ? `<div class="sel-row">
          <select class="txt" id="exSel">${keys.map((k) => `<option value="${k}"${k === exSel ? ' selected' : ''}>${esc(cat[k].name)}</option>`).join('')}</select>
          ${dows.length > 1 ? `<select class="txt narrow" id="exDow"><option value="all">Todos</option>${dows.map((d) => `<option value="${d}"${String(d) === String(exDow) ? ' selected' : ''}>${DOWS[d]}</option>`).join('')}</select>` : ''}
        </div>
        <div class="faint small">${c.type === 'weight' ? '1RM estimado y peso máximo por sesión' : c.type === 'hold' ? 'Mejor aguante por sesión (segundos)' : 'Mejor serie por sesión'} · dorado = récord</div>
        <div class="chart"><canvas id="cEx"></canvas></div>
        <div class="recent">${recent.map((s) => { const e = s.ex[exSel]; return `<div><span>${fmtShort(s.date)} ${DOWS[s.dow]}</span><b>${esc(summary(e.type, doneSets(e)))}</b></div>`; }).join('')}</div>`
        : '<p class="muted small">Todavía no hay series registradas.</p>'}
      </div>
      <div class="panel"><h3>Constancia</h3><div class="faint small">Entrenamientos por semana · línea = objetivo</div><div class="chart sm"><canvas id="cWeeks"></canvas></div></div>
      <div class="panel"><h3>Volumen</h3><div class="faint small">Kilos totales movidos por semana (peso × reps)</div><div class="chart sm"><canvas id="cVol"></canvas></div></div>
      ${prList.length ? `<div class="panel"><h3>Últimos récords</h3><div class="recent">${prList.slice(-6).reverse().map((p) => `<div><span>${fmtShort(p.date)} · ${esc(p.name)}</span><b class="gold">${esc(p.txt)}</b></div>`).join('')}</div></div>` : ''}`;
  }
  function drawCharts() {
    if (!window.Chart || !S.sessions.length) return;
    const css = getComputedStyle(document.documentElement);
    const v = (n) => css.getPropertyValue(n).trim();
    const AC = v('--ac'), GO = v('--go'), BL = v('--bl'), VI = v('--vi'), FA = v('--fa');
    Chart.defaults.color = FA;
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.font.size = 11;
    const grid = { color: 'rgba(255,255,255,0.05)', drawTicks: false };
    const base = (extra = {}) => Object.assign({
      responsive: true, maintainAspectRatio: false, animation: { duration: 700, easing: 'easeOutQuart' },
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { backgroundColor: '#383d45', borderColor: 'rgba(255,255,255,.1)', borderWidth: 1, padding: 10, displayColors: false } },
      scales: { x: { grid: { display: false }, border: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 12 } }, y: { grid, border: { display: false }, beginAtZero: true, ticks: { padding: 8, maxTicksLimit: 5 } } },
    }, extra);

    // Por ejercicio
    const cEx = $('#cEx');
    if (cEx && exSel) {
      const rows = sortedAsc().filter((s) => s.ex[exSel] && doneSets(s.ex[exSel]).length && (exDow === 'all' || s.dow === +exDow));
      const type = rows[0].ex[exSel].type;
      const labels = rows.map((s) => fmtShort(s.date));
      let best = null;
      const prFlag = rows.map((s) => {
        const ds = doneSets(s.ex[exSel]), hit = beats(type, ds, best);
        best = { m: Math.max(best ? best.m : 0, bestOf(type, ds)), w: Math.max(best ? best.w : 0, maxW(ds)) };
        return hit;
      });
      const ptColor = prFlag.map((h) => (h ? GO : AC));
      const line = (label, data, color, opts = {}) => Object.assign({ label, data, borderColor: color, backgroundColor: color, tension: 0.35, borderWidth: 2, pointRadius: 3.5, pointHoverRadius: 6 }, opts);
      let datasets;
      if (type === 'weight') {
        datasets = [
          line('1RM estimado', rows.map((s) => Math.round(bestOf('weight', doneSets(s.ex[exSel])) * 10) / 10), AC,
            { pointBackgroundColor: ptColor, pointBorderColor: ptColor, fill: true, backgroundColor: hexA(AC, 0.08) }),
          line('Peso máx', rows.map((s) => Math.max(...doneSets(s.ex[exSel]).map((x) => num(x.w)))), BL, { borderDash: [4, 4], pointRadius: 0, borderWidth: 1.5 }),
        ];
      } else if (type === 'hold') {
        datasets = [line('Segundos', rows.map((s) => Math.max(...doneSets(s.ex[exSel]).map((x) => num(x.s)))), AC,
          { pointBackgroundColor: ptColor, pointBorderColor: ptColor, fill: true, backgroundColor: hexA(AC, 0.08) })];
      } else {
        datasets = [line('Reps máx', rows.map((s) => Math.max(...doneSets(s.ex[exSel]).map((x) => num(x.r)))), AC,
          { pointBackgroundColor: ptColor, pointBorderColor: ptColor, fill: true, backgroundColor: hexA(AC, 0.08) })];
        if (rows.some((s) => doneSets(s.ex[exSel]).some((x) => num(x.w) > 0))) {
          datasets.push(line('Lastre máx (kg)', rows.map((s) => Math.max(...doneSets(s.ex[exSel]).map((x) => num(x.w)))), BL, { borderDash: [4, 4], pointRadius: 0, borderWidth: 1.5 }));
        }
      }
      const progs = rows.map((s) => s.ex[exSel].prog);
      charts.push(new Chart(cEx, {
        type: 'line', data: { labels, datasets },
        options: base({
          plugins: {
            legend: { display: datasets.length > 1, position: 'bottom', labels: { boxWidth: 8, boxHeight: 8, usePointStyle: true, padding: 14 } },
            tooltip: Object.assign(base().plugins.tooltip, { displayColors: true, callbacks: { afterBody: (it) => (type === 'hold' && progs[it[0].dataIndex] ? progs[it[0].dataIndex] : '') } }),
          },
          scales: Object.assign(base().scales, { y: Object.assign(base().scales.y, { beginAtZero: type !== 'weight' }) }),
        }),
      }));
    }

    // Semanas
    const weeks = weeksBack(12), labels = weeks.map((w) => fmtShort(w));
    const count = weeks.map((w) => S.sessions.filter((s) => weekOf(s.date) === w).length);
    const goal = weeks.map((w) => planForDate(addDays(w, 6)).perWeek);
    const cW = $('#cWeeks');
    if (cW) charts.push(new Chart(cW, {
      data: {
        labels, datasets: [
          { type: 'bar', label: 'Entrenamientos', data: count, backgroundColor: count.map((c, i) => (c >= goal[i] ? AC : hexA(BL, 0.55))), borderRadius: 6, maxBarThickness: 22 },
          { type: 'line', label: 'Objetivo', data: goal, borderColor: FA, borderDash: [3, 4], borderWidth: 1, pointRadius: 0, stepped: 'middle' },
        ],
      },
      options: base({ scales: Object.assign(base().scales, { y: Object.assign(base().scales.y, { suggestedMax: 6, ticks: { stepSize: 2, padding: 8 } }) }) }),
    }));
    const vol = weeks.map((w) => Math.round(S.sessions.filter((s) => weekOf(s.date) === w).reduce((v, s) => v + sessVolume(s), 0)));
    const cV = $('#cVol');
    if (cV) charts.push(new Chart(cV, {
      type: 'line',
      data: { labels, datasets: [{ label: 'kg', data: vol, borderColor: VI, backgroundColor: hexA(VI, 0.14), fill: true, tension: 0.35, borderWidth: 2, pointRadius: 0, pointHoverRadius: 5 }] },
      options: base({ scales: Object.assign(base().scales, { y: Object.assign(base().scales.y, { ticks: { padding: 8, maxTicksLimit: 5, callback: (v) => (v >= 1000 ? v / 1000 + 't' : v) } }) }) }),
    }));
  }
  function hexA(hex, a) {
    const h = hex.replace('#', ''), n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  // Ajustes
  function settingsHTML() {
    const n = S.sessions.length, first = sortedAsc()[0];
    return `<h1>Datos</h1>
      <div class="panel">
        <h3>Tus registros</h3>
        <p class="muted small">${n ? `${n} entrenamientos guardados desde el ${fmtDate(first.date)}.` : 'Todavía no hay entrenamientos.'}
        Se guardan solo en este navegador. Exportá una copia de vez en cuando.</p>
        <div class="grid2">
          <button class="btn" data-act="export-json">Exportar copia (JSON)</button>
          <button class="btn" data-act="export-csv">Exportar planilla (CSV)</button>
          <button class="btn" data-act="import">Importar copia</button>
          <button class="btn ghost danger" data-act="wipe">Borrar todo</button>
        </div>
        <input type="file" id="importFile" accept="application/json,.json" hidden>
      </div>
      <div class="panel">
        <h3>Rutinas</h3>
        ${PLANS.map((p) => `<div class="recent"><div><span>${p.short} · ${esc(p.name)}</span><b>${p.end ? `${fmtShort(p.start)} – ${fmtShort(p.end)}` : `desde ${fmtShort(p.start)}`}</b></div></div>`).join('')}
        <p class="faint small" style="margin-top:8px">La app elige la etapa según la fecha. Los ejercicios con el mismo nombre comparten historial entre etapas.</p>
      </div>`;
  }
  function download(name, text, mime) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function toCSV() {
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['fecha', 'etapa', 'dia', 'ejercicio', 'serie', 'kg', 'reps', 'segundos', 'progresion', 'nota'].join(',')];
    for (const s of sortedAsc()) for (const e of Object.values(s.ex)) {
      const ds = doneSets(e);
      if (!ds.length) rows.push([s.date, planById(s.planId).short, s.dayName, e.name, '', '', '', '', e.prog, e.note].map(q).join(','));
      ds.forEach((x, i) => rows.push([s.date, planById(s.planId).short, s.dayName, e.name, i + 1, x.w, x.r, x.s, e.prog, i === 0 ? e.note : ''].map(q).join(',')));
    }
    return rows.join('\n');
  }

  // ---------- Eventos ----------
  view.addEventListener('input', (ev) => {
    const t = ev.target, f = t.dataset.f, d = S.draft;
    if (!f || !d) return;
    if (f === 'snote') d.note = t.value;
    else if (f === 'date') { if (t.value) d.date = t.value; }
    else {
      const e = d.ex[t.dataset.k];
      if (!e) return;
      if (f === 'prog' || f === 'note') e[f] = t.value;
      else e.sets[+t.dataset.i][f] = t.value;
    }
    save();
  });
  view.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.id === 'exSel') { exSel = t.value; exDow = 'all'; render(); }
    else if (t.id === 'exDow') { exDow = t.value; render(); }
    else if (t.id === 'importFile' && t.files[0]) importFile(t.files[0]);
  });
  view.addEventListener('keydown', (ev) => {
    // Enter en un campo de serie pasa al siguiente campo
    if (ev.key !== 'Enter' || !ev.target.matches('input.f')) return;
    ev.preventDefault();
    const all = [...view.querySelectorAll('input.f:not([readonly])')], i = all.indexOf(ev.target);
    if (all[i + 1]) all[i + 1].focus(); else ev.target.blur();
  });
  view.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act, k = b.dataset.k, i = +b.dataset.i, d = S.draft;
    const e = d && k ? d.ex[k] : null;
    switch (act) {
      case 'plan': pickPlan = b.dataset.plan; render(); break;
      case 'start':
        S.draft = newDraft(b.dataset.plan, +b.dataset.dow);
        save(true); render(); window.scrollTo(0, 0); break;
      case 'toggle': {
        const s = e.sets[i];
        if (!s.done) {
          // Campos vacíos toman el valor sugerido (la sesión anterior)
          b.closest('.set').querySelectorAll('input.f').forEach((inp) => {
            if (!inp.value && /^\+?[\d.,]+$/.test(inp.placeholder)) s[inp.dataset.f] = inp.placeholder.replace('+', '');
          });
          const need = e.type === 'hold' ? 's' : 'r';
          if (!num(s[need])) {
            const row = b.closest('.set'); row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake');
            toast(e.type === 'hold' ? 'Anotá los segundos' : 'Anotá las repeticiones');
            return;
          }
        }
        s.done = !s.done;
        if (s.done && navigator.vibrate) navigator.vibrate(12);
        save(); rerenderCard(k, i);
        break;
      }
      case 'addset': {
        const last = e.sets[e.sets.length - 1] || {};
        e.sets.push({ w: last.w || '', r: last.r || '', s: last.s || '', done: false });
        save(); rerenderCard(k); break;
      }
      case 'rmset': if (e.sets.length > 1) { e.sets.pop(); save(); rerenderCard(k); } break;
      case 'copyprev': {
        const prev = lastFor(k, d.dow, d.id);
        if (!prev) break;
        const ps = doneSets(prev.e), keep = e.sets.filter((s) => s.done);
        e.sets = keep.concat(ps.slice(keep.length).map((s) => ({ w: s.w, r: s.r, s: s.s, done: false })));
        if (!e.sets.length) e.sets = [{ w: '', r: '', s: '', done: false }];
        save(); rerenderCard(k); break;
      }
      case 'check':
        e.done = !e.done;
        if (e.done && navigator.vibrate) navigator.vibrate(12);
        save(); rerenderCard(k, e.done ? -1 : null); break;
      case 'note': {
        openNotes.add(k); rerenderCard(k);
        const n = view.querySelector(`.card[data-k="${k}"] .note`); if (n) n.focus();
        break;
      }
      case 'finish': finish(); break;
      case 'discard':
        if (confirm('¿Descartar este entrenamiento? Se pierde lo anotado.')) { S.draft = null; openNotes.clear(); save(true); render(); }
        break;
      case 'hopen': histOpen = histOpen === b.dataset.id ? null : b.dataset.id; render(); break;
      case 'hdel':
        if (confirm('¿Borrar este entrenamiento del historial? No se puede deshacer.')) {
          S.sessions = S.sessions.filter((s) => s.id !== b.dataset.id); histOpen = null; save(true); render(); toast('Entrenamiento borrado');
        }
        break;
      case 'export-json':
        download(`anotador-${todayISO()}.json`, JSON.stringify({ app: 'anotador', version: 1, exported: new Date().toISOString(), sessions: S.sessions }, null, 2), 'application/json');
        break;
      case 'export-csv': download(`anotador-${todayISO()}.csv`, '﻿' + toCSV(), 'text/csv'); break;
      case 'import': $('#importFile').click(); break;
      case 'wipe':
        if (confirm('¿Borrar TODOS los entrenamientos de este navegador? No se puede deshacer. Exportá una copia antes.') &&
            confirm('Última confirmación: se borra todo.')) { S = { sessions: [], draft: null }; save(true); render(); toast('Datos borrados'); }
        break;
    }
  });
  function importFile(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const data = JSON.parse(r.result);
        const list = Array.isArray(data) ? data : data.sessions;
        if (!Array.isArray(list)) throw new Error();
        const ids = new Set(S.sessions.map((s) => s.id));
        const add = list.filter((s) => s && s.id && s.date && s.ex && !ids.has(s.id));
        S.sessions = S.sessions.concat(add); save(true); render();
        toast(add.length ? `Importados ${add.length} entrenamientos` : 'No había entrenamientos nuevos');
      } catch (e) { toast('El archivo no es una copia válida'); }
    };
    r.readAsText(file);
  }

  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
    if (tab === b.dataset.tab) return;
    tab = b.dataset.tab; render(); window.scrollTo(0, 0);
  }));

  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2200);
  }

  setInterval(() => { const t = $('#timer'); if (t && S.draft) t.textContent = fmtDur(Date.now() - S.draft.startedAt); }, 1000);

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});

  render();
})();
