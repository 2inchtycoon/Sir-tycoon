/* Peptide Log — personal, offline, no login. All data stays on the device. */
(function () {
  "use strict";

  // ---------- Platform ----------
  const Cap = window.Capacitor;
  const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  const P = (Cap && Cap.Plugins) || {};
  const LN = isNative ? P.LocalNotifications : null;
  const HP = isNative ? P.Health : null;

  // ---------- Storage ----------
  const KEY = "peptidelog.v1";
  let db = load();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return migrate(JSON.parse(raw));
    } catch (e) { /* fall through to fresh */ }
    return seed();
  }
  function seed() {
    return migrate({
      peptides: DEFAULT_PEPTIDES.map((p) => ({
        id: uid(), code: p.code, name: p.name, infoKey: p.infoKey,
        vialMg: p.vialMg, waterMl: p.waterMl, color: p.color,
        mixedOn: null, whatItIs: "", benefits: "", notes: "", archived: false
      })),
      doses: [], checkins: [], reminders: [], settings: {}
    });
  }
  function migrate(d) {
    d.peptides = d.peptides || [];
    d.doses = d.doses || [];
    d.checkins = d.checkins || [];
    d.reminders = d.reminders || [];
    d.settings = d.settings || {};
    d.health = Object.assign({ connected: false, lastSync: null, weights: [], days: {}, workouts: [], sleep: null, sleepNights: {} }, d.health || {});
    const recolour = { nad: ["#D97706", "#EA580C"], ghk: ["#2563EB", "#0EA5E9"], reta: ["#0F766E", "#1E3A8A"] };
    d.peptides.forEach((p) => {
      if (p.planMg === undefined) p.planMg = null;
      const rc = recolour[p.infoKey];
      if (rc && p.color === rc[0]) p.color = rc[1];
    });
    return d;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch (e) { toast("Couldn't save — storage full?"); }
  }

  // ---------- Helpers ----------
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const pad = (n) => String(n).padStart(2, "0");
  function localInput(d) {
    d = d || new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function localDate(d) { d = d || new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function dayKey(iso) { return localDate(new Date(iso)); }
  function fmtTime(iso) { return new Date(iso).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }); }
  function fmtDay(key) {
    const today = localDate();
    const y = new Date(); y.setDate(y.getDate() - 1);
    if (key === today) return "Today";
    if (key === localDate(y)) return "Yesterday";
    const [Y, M, D] = key.split("-").map(Number);
    return new Date(Y, M - 1, D).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  }
  function fmtShortDate(key) {
    const [Y, M, D] = key.split("-").map(Number);
    return new Date(Y, M - 1, D).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
  }
  function fmtClock(hhmm) {
    const [h, m] = hhmm.split(":").map(Number);
    const d = new Date(); d.setHours(h, m, 0, 0);
    return d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" });
  }
  function num(v) { const n = parseFloat(v); return isFinite(n) ? n : null; }
  function round(n, dp) { const f = Math.pow(10, dp); return Math.round(n * f) / f; }
  function trim(n) { return String(round(n, 3)); }

  const pep = (id) => db.peptides.find((p) => p.id === id);
  const activePeptides = () => db.peptides.filter((p) => !p.archived);
  function conc(p) { return p && p.vialMg > 0 && p.waterMl > 0 ? p.vialMg / p.waterMl : null; }
  function unitsFor(p, mg) { const c = conc(p); return c && mg > 0 ? (mg / c) * 100 : null; }
  function lastDose(pid) {
    return db.doses.filter((d) => d.peptideId === pid).sort((a, b) => b.takenAt.localeCompare(a.takenAt))[0];
  }
  function vialStatus(p) {
    if (!p.mixedOn) return null;
    const start = new Date(p.mixedOn + "T00:00:00");
    const used = db.doses
      .filter((d) => d.peptideId === p.id && new Date(d.takenAt) >= start)
      .reduce((s, d) => s + (d.mg || 0), 0);
    const remaining = Math.max(0, p.vialMg - used);
    const useBy = new Date(start); useBy.setDate(useBy.getDate() + 28);
    const daysLeft = Math.ceil((useBy - new Date()) / 86400000);
    const ld = lastDose(p.id);
    const dosesLeft = ld && ld.mg > 0 ? Math.floor(remaining / ld.mg) : null;
    return { used, remaining, pct: p.vialMg ? remaining / p.vialMg : 0, useBy: localDate(useBy), daysLeft, dosesLeft };
  }
  const MOODS = [["😣", "Awful"], ["😕", "Low"], ["😐", "OK"], ["🙂", "Good"], ["😄", "Great"]];
  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  function toast(msg, action) {
    const t = $("#toast");
    t.innerHTML = esc(msg) + (action ? ` <button class="toast-btn">${esc(action.label)}</button>` : "");
    t.classList.toggle("actionable", !!action);
    if (action) t.querySelector("button").onclick = () => { t.classList.remove("show"); action.fn(); };
    t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), action ? 5000 : 2200);
  }

  function ask(msg, okLabel) {
    return new Promise((resolve) => {
      const o = document.createElement("div");
      o.className = "ask";
      o.innerHTML = `<div class="ask-box"><p>${esc(msg)}</p><div class="btn-row"><button class="btn ghost" data-a="no">Cancel</button><button class="btn ${okLabel === "Delete" ? "danger" : ""}" data-a="yes">${esc(okLabel || "OK")}</button></div></div>`;
      document.body.appendChild(o);
      o.addEventListener("click", (e) => {
        const b = e.target.closest("[data-a]");
        if (!b && e.target !== o) return;
        e.stopPropagation();
        o.remove();
        resolve(!!b && b.dataset.a === "yes");
      });
    });
  }

  // ---------- Navigation ----------
  let tab = "today";
  const TITLES = { today: "Home", history: "History", checkin: "Health", peptides: "Peptides", reminders: "Reminders" };
  function go(t) {
    tab = t;
    $$(".tabbar button").forEach((b) => b.classList.toggle("active", b.dataset.tab === t));
    $("#title").textContent = TITLES[t];
    $("#fab").style.display = t === "checkin" ? "none" : "";
    render();
    window.scrollTo(0, 0);
  }
  function render() {
    const v = $("#view");
    ({ today: renderToday, history: renderHistory, checkin: renderCheckin, peptides: renderPeptides, reminders: renderReminders })[tab](v);
  }

  // ---------- Sheet ----------
  let sheetOpen = false;
  function openSheet(html, onMount) {
    const s = $("#sheet");
    s.innerHTML = `<div class="grab"></div>${html}`;
    s.scrollTop = 0;
    s.classList.add("open"); $("#backdrop").classList.add("open");
    if (!sheetOpen) { history.pushState({ sheet: true }, ""); sheetOpen = true; }
    if (onMount) onMount(s);
  }
  function closeSheet(fromPop) {
    if (!sheetOpen) return;
    sheetOpen = false;
    $("#sheet").classList.remove("open"); $("#backdrop").classList.remove("open");
    if (!fromPop) history.back();
  }
  window.addEventListener("popstate", () => { if (sheetOpen) closeSheet(true); });
  $("#backdrop").addEventListener("click", () => closeSheet());

  // ---------- HOME ----------
  function dueToday() {
    const wd = new Date().getDay();
    const today = localDate();
    const items = db.reminders
      .filter((r) => r.enabled && r.days.includes(wd) && pep(r.peptideId) && !pep(r.peptideId).archived)
      .sort((a, b) => a.time.localeCompare(b.time));
    const taken = {};
    db.doses.filter((d) => dayKey(d.takenAt) === today).sort((a, b) => a.takenAt.localeCompare(b.takenAt))
      .forEach((d) => { (taken[d.peptideId] = taken[d.peptideId] || []).push(d); });
    const seen = {};
    const rows = items.map((r) => {
      const i = seen[r.peptideId] = (seen[r.peptideId] || 0) + 1;
      const dose = (taken[r.peptideId] || [])[i - 1] || null;
      return { r, p: pep(r.peptideId), dose };
    });
    // Doses logged today that weren't scheduled
    const extras = [];
    Object.keys(taken).forEach((pid) => {
      const used = rows.filter((x) => x.p.id === pid).length;
      taken[pid].slice(used).forEach((d) => extras.push(d));
    });
    return { rows, extras };
  }

  function latestWeight() {
    const all = allWeights();
    return all[all.length - 1] || null;
  }
  function allWeights() {
    const a = db.checkins.filter((c) => c.weightKg != null).map((c) => ({ at: c.at, kg: c.weightKg, src: "Check-in" }));
    const h = (db.health.weights || []).map((w) => ({ at: w.at, kg: w.kg, src: w.source || "Health Connect" }));
    return a.concat(h).sort((x, y) => x.at.localeCompare(y.at));
  }
  function weightChange(days) {
    const all = allWeights(); if (all.length < 2) return null;
    const last = all[all.length - 1];
    const cut = new Date(new Date(last.at).getTime() - days * 86400000).toISOString();
    const base = all.find((w) => w.at >= cut) || all[0];
    return base === last ? null : last.kg - base.kg;
  }

  function renderToday(v) {
    const { rows, extras } = dueToday();
    const doneN = rows.filter((x) => x.dose).length;
    const lastCheck = [...db.checkins].sort((a, b) => b.at.localeCompare(a.at))[0];
    const hr = new Date().getHours();
    const greet = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";

    let html = `<p class="muted" style="margin:0 4px 12px">${greet} · ${new Date().toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}</p>`;

    // Today's doses
    html += `<div class="card hero">
      <div class="row between" style="margin-bottom:${rows.length ? 10 : 0}px">
        <div><div class="strong" style="font-size:17px">Today's doses</div>
        <div class="small muted">${rows.length ? `${doneN} of ${rows.length} taken` : "Nothing scheduled today"}</div></div>
        ${rows.length ? ring(doneN, rows.length) : `<button class="btn small secondary" data-act="go-reminders">Set reminders</button>`}
      </div>`;
    rows.forEach(({ r, p, dose }) => {
      const u = p.planMg ? unitsFor(p, p.planMg) : null;
      html += `<div class="dose-row ${dose ? "done" : ""}">
        <div class="swatch sm" style="background:${p.color}">${esc(p.name.slice(0, 2))}</div>
        <div class="grow">
          <div class="strong ellipsis">${esc(p.name)} <span class="small muted" style="font-weight:600">· ${fmtClock(r.time)}</span></div>
          <div class="small muted ellipsis">${dose ? `Taken ${fmtTime(dose.takenAt)} · ${trim(dose.mg)} mg` : p.planMg ? `${trim(p.planMg)} mg · draw ${trim(round(u, 1))} units` : "Set your dose on the Peptides tab"}${r.label ? " · " + esc(r.label) : ""}</div>
        </div>
        ${dose ? `<span class="check">✓</span>` : `<button class="btn small" data-act="take" data-pid="${p.id}">${p.planMg ? "Take" : "Log"}</button>`}
      </div>`;
    });
    extras.forEach((d) => {
      const p = pep(d.peptideId) || { name: "Deleted", color: "#999" };
      html += `<div class="dose-row done tap" data-act="edit-dose" data-id="${d.id}">
        <div class="swatch sm" style="background:${p.color}">${esc(p.name.slice(0, 2))}</div>
        <div class="grow"><div class="strong ellipsis">${esc(p.name)} <span class="small muted" style="font-weight:600">· extra</span></div>
        <div class="small muted">Taken ${fmtTime(d.takenAt)} · ${trim(d.mg)} mg</div></div><span class="check">✓</span></div>`;
    });
    html += `</div>`;

    // Activity & body
    const H = healthData();
    const day = H.days[localDate()] || {};
    const lw = H.weights[H.weights.length - 1] || null;
    const wc = (() => { const ws = H.weights; if (ws.length < 2) return null; const cut = new Date(Date.now() - 30 * 86400000).toISOString(); const base = ws.find((w) => w.at >= cut) || ws[0]; return base === lw ? null : lw.kg - base.kg; })();
    const sleepT = H.sleepNights[localDate()];
    html += `<div class="section-title row between"><span>Activity & body</span>${db.health.connected ? `<button class="link" data-act="health-sync">${db.health.lastSync ? "Synced " + fmtTime(db.health.lastSync) : "Sync"}</button>` : ""}</div>
      <div class="tiles">
        <div class="tile tap" data-act="go-checkin"><div class="label">Steps</div><div class="value">${day.steps != null ? Math.round(day.steps).toLocaleString("en-AU") : "–"}</div></div>
        <div class="tile tap" data-act="go-checkin"><div class="label">Calories burnt</div><div class="value">${day.kcal != null ? Math.round(day.kcal).toLocaleString("en-AU") : "–"}<span class="unit"> kcal</span></div></div>
        <div class="tile tap" data-act="go-checkin"><div class="label">Weight</div><div class="value">${lw ? trim(round(lw.kg, 1)) : "–"}<span class="unit"> kg</span></div>${wc != null ? `<div class="small ${wc <= 0 ? "good" : "muted"}">${wc > 0 ? "+" : ""}${trim(round(wc, 1))} kg in 30 days</div>` : ""}</div>
        <div class="tile tap" data-act="go-checkin"><div class="label">Sleep last night</div><div class="value">${sleepT ? fmtMins(sleepT) : "–"}</div></div>
      </div>`;
    if (!db.health.connected) {
      html += isNative
        ? `<div class="card row" style="margin-top:10px"><div class="grow small">Connect <b>Health Connect</b> to pull in weight, steps, workouts and sleep from Samsung Health, Google Fit, Fitbit and other apps.</div><button class="btn small" data-act="health-connect">Connect</button></div>`
        : `<p class="sample-note" style="margin-top:8px">Sample numbers in this preview. On your phone they come from Health Connect (Samsung Health, Google Fit, Fitbit).</p>`;
    }
    const todaysWorkouts = H.workouts.filter((w) => dayKey(w.start) === localDate());
    todaysWorkouts.forEach((w) => {
      html += `<div class="card row small" style="margin-top:10px"><span class="strong grow">${esc(workoutName(w.type))}</span><span class="muted">${fmtMins(w.durationS / 60)}${w.kcal ? " · " + Math.round(w.kcal) + " kcal" : ""}</span></div>`;
    });

    // Dosing & vials table (like the spreadsheet)
    const peps = activePeptides();
    html += `<div class="section-title row between"><span>Dosing & vials</span><button class="link" data-act="go-peptides">Edit</button></div>
      <div class="table-wrap"><table class="calc">
        <thead><tr><th>Peptide</th><th>Dose</th><th>Units</th><th>mg/mL</th><th>Vial</th><th>Water</th><th>1 unit</th><th>Mixed</th><th>Use by</th><th>Left</th></tr></thead>
        <tbody>${peps.map((p) => {
          const c = conc(p); const s = vialStatus(p);
          const u = p.planMg ? unitsFor(p, p.planMg) : null;
          const late = s && s.daysLeft < 0;
          return `<tr data-act="edit-pep" data-pid="${p.id}">
            <td><span class="dot" style="background:${p.color}"></span> ${esc(p.name)}</td>
            <td>${p.planMg ? trim(p.planMg) + " mg" : `<span class="muted">set</span>`}</td>
            <td class="hl">${u != null ? trim(round(u, 1)) : "–"}</td>
            <td>${c ? trim(round(c, 2)) : "–"}</td>
            <td>${trim(p.vialMg)} mg</td>
            <td>${trim(p.waterMl)} mL</td>
            <td>${c ? trim(round(c / 100, 4)) + " mg" : "–"}</td>
            <td>${p.mixedOn ? fmtShortDate(p.mixedOn) : `<span class="muted">–</span>`}</td>
            <td class="${late ? "bad" : ""}">${s ? fmtShortDate(s.useBy) : "–"}</td>
            <td>${s ? trim(round(s.remaining, 2)) + " mg" : "–"}</td>
          </tr>`;
        }).join("")}</tbody>
      </table></div>
      <p class="small muted" style="margin:6px 4px 0">Units are for a U-100 insulin syringe (100 units = 1 mL). Tap a row to change it.</p>`;

    // Feeling
    html += `<div class="section-title">How you're feeling</div>`;
    html += lastCheck ? checkinCard(lastCheck) : `<div class="card empty">No check-ins yet.</div>`;
    html += `<button class="btn secondary" data-act="checkin">Add a check-in</button>`;
    html += `<p class="disclaimer">General information only, not medical advice. Doses should come from your prescriber.</p>`;
    v.innerHTML = html;
  }

  function ring(done, total) {
    const r = 18, c = 2 * Math.PI * r, f = total ? done / total : 0;
    return `<svg width="48" height="48" viewBox="0 0 48 48" class="ring"><circle cx="24" cy="24" r="${r}" fill="none" stroke="var(--line)" stroke-width="5"/>
      <circle cx="24" cy="24" r="${r}" fill="none" stroke="var(--accent)" stroke-width="5" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - f)}" transform="rotate(-90 24 24)"/>
      <text x="24" y="28" text-anchor="middle" font-size="12" font-weight="800" fill="var(--text)">${done}/${total}</text></svg>`;
  }
  function fmtMins(m) {
    if (m == null || !isFinite(m)) return "–";
    m = Math.round(m); const h = Math.floor(m / 60), mm = m % 60;
    return h ? `${h}h ${mm}m` : `${mm}m`;
  }
  function workoutName(t) {
    if (!t || t === "other") return "Workout";
    const s = t.replace(/([A-Z])/g, " $1").toLowerCase();
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  // One-tap "Take" logs the planned dose now; otherwise open the form.
  function quickTake(pid) {
    const p = pep(pid);
    if (!p || !p.planMg) return doseForm({ pid });
    const d = { id: uid(), peptideId: p.id, mg: p.planMg, units: unitsFor(p, p.planMg), takenAt: new Date().toISOString(), loggedAt: new Date().toISOString(), site: "", notes: "" };
    db.doses.push(d); save(); render();
    toast(`Logged ${trim(p.planMg)} mg ${p.name}`, { label: "Undo", fn: () => { db.doses = db.doses.filter((x) => x.id !== d.id); save(); render(); } });
  }

  function doseCard(d) {
    const p = pep(d.peptideId);
    const name = p ? p.name : "Deleted peptide";
    const color = p ? p.color : "#999";
    return `<div class="card tap" data-act="edit-dose" data-id="${d.id}"><div class="entry">
      <div class="when">${fmtTime(d.takenAt)}</div>
      <div class="grow"><div class="row"><span class="dot" style="background:${color}"></span><span class="strong">${esc(name)}</span></div>
      <div class="small muted">${trim(d.mg)} mg${d.units != null ? ` · ${trim(round(d.units, 1))} units` : ""}${d.site ? " · " + esc(d.site) : ""}</div>
      ${d.notes ? `<div class="small" style="margin-top:4px">${esc(d.notes)}</div>` : ""}</div>
    </div></div>`;
  }
  function checkinCard(c) {
    const m = c.mood ? MOODS[c.mood - 1] : null;
    return `<div class="card tap" data-act="edit-checkin" data-id="${c.id}"><div class="entry">
      <div class="when">${fmtTime(c.at)}</div>
      <div class="grow">
        <div class="row" style="gap:8px;flex-wrap:wrap">
          ${m ? `<span style="font-size:20px">${m[0]}</span><span class="strong">${m[1]}</span>` : `<span class="strong">Check-in</span>`}
          ${c.energy ? `<span class="pill grey">Energy ${c.energy}/5</span>` : ""}
          ${c.weightKg != null ? `<span class="pill">${trim(c.weightKg)} kg</span>` : ""}
        </div>
        ${c.sideEffects && c.sideEffects.length ? `<div class="small muted" style="margin-top:4px">${c.sideEffects.map(esc).join(", ")}</div>` : ""}
        ${c.feeling ? `<div class="small" style="margin-top:4px">${esc(c.feeling)}</div>` : ""}
      </div></div></div>`;
  }

  // ---------- HISTORY ----------
  let histFilter = { kind: "all", pid: "" };
  function renderHistory(v) {
    let html = `<div class="segment">
      ${["all", "doses", "checkins"].map((k) => `<button data-act="hist-kind" data-kind="${k}" class="${histFilter.kind === k ? "on" : ""}">${{ all: "All", doses: "Doses", checkins: "Check-ins" }[k]}</button>`).join("")}
    </div>`;
    if (histFilter.kind !== "checkins") {
      html += `<select id="histPep" style="margin-bottom:6px"><option value="">All peptides</option>${db.peptides.map((p) => `<option value="${p.id}" ${histFilter.pid === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select>`;
    }
    let items = [];
    if (histFilter.kind !== "checkins") db.doses.forEach((d) => { if (!histFilter.pid || d.peptideId === histFilter.pid) items.push({ t: d.takenAt, k: "d", x: d }); });
    if (histFilter.kind !== "doses" && !histFilter.pid) db.checkins.forEach((c) => items.push({ t: c.at, k: "c", x: c }));
    items.sort((a, b) => b.t.localeCompare(a.t));
    if (!items.length) html += `<div class="card empty" style="margin-top:12px">Nothing here yet.</div>`;
    let last = "";
    items.slice(0, 400).forEach((it) => {
      const k = dayKey(it.t);
      if (k !== last) { html += `<div class="timeline-day">${fmtDay(k)}</div>`; last = k; }
      html += it.k === "d" ? doseCard(it.x) : checkinCard(it.x);
    });
    v.innerHTML = html;
    const sel = $("#histPep", v);
    if (sel) sel.onchange = () => { histFilter.pid = sel.value; render(); };
  }

  // ---------- CHECK-IN tab ----------
  let trendDays = 14;
  function renderCheckin(v) {
    const H = healthData();
    const keys = lastDays(trendDays);
    const cutoff = new Date(keys[0] + "T00:00:00").toISOString();
    let weights = H.weights.filter((w) => w.at >= cutoff);
    const moods = db.checkins.filter((c) => c.mood).sort((a, b) => a.at.localeCompare(b.at));
    let html = `<button class="btn" data-act="checkin" style="margin-bottom:14px">New check-in</button>`;
    html += `<div class="range">${[7, 14, 30, 90].map((n) => `<button data-act="range" data-n="${n}" class="${trendDays === n ? "on" : ""}">${n} days</button>`).join("")}</div>`;
    if (H.sample) html += `<p class="sample-note">Sample data so you can see the charts. Your own data fills these on your phone.</p>`;

    // Weight
    html += `<div class="section-title">Weight</div><div class="card">`;
    if (weights.length >= 2) {
      const first = weights[0], last = weights[weights.length - 1], ch = last.kg - first.kg;
      html += `<div class="chart-head"><span class="big">${trim(round(last.kg, 1))} <span class="small muted">kg</span></span><span class="small ${ch <= 0 ? "good" : "muted"}">${ch > 0 ? "+" : ""}${trim(round(ch, 1))} kg over ${trendDays} days</span></div>`;
      html += lineChart(weights.map((w) => ({ x: w.at, y: w.kg })), "kg", "var(--accent)", false);
    } else {
      html += `<div class="empty">${H.weights.length ? `Not enough weigh-ins in the last ${trendDays} days.` : "Add your weight in a check-in, or connect Health Connect."}</div>`;
    }
    html += `</div>`;

    // Sleep
    const sleep = keys.map((k) => (H.sleepNights[k] != null ? H.sleepNights[k] / 60 : null));
    html += `<div class="section-title">Sleep</div><div class="card">${chartOrEmpty(sleep, keys, {
      color: "var(--accent)", unit: "h", fmt: (x) => fmtMins(x * 60), avgLabel: "Average", empty: "No sleep data yet. It comes from Health Connect."
    })}</div>`;

    // Calories
    const kcal = keys.map((k) => (H.days[k] && H.days[k].kcal != null ? H.days[k].kcal : null));
    html += `<div class="section-title">Calories burnt (active)</div><div class="card">${chartOrEmpty(kcal, keys, {
      color: "var(--orange)", unit: "kcal", fmt: (x) => Math.round(x).toLocaleString("en-AU") + " kcal", avgLabel: "Average", empty: "No calorie data yet. It comes from Health Connect."
    })}</div>`;

    // Steps
    const steps = keys.map((k) => (H.days[k] && H.days[k].steps != null ? H.days[k].steps : null));
    html += `<div class="section-title">Steps</div><div class="card">${chartOrEmpty(steps, keys, {
      color: "var(--accent)", fmt: (x) => Math.round(x).toLocaleString("en-AU"), avgLabel: "Average", empty: "No step data yet. It comes from Health Connect."
    })}</div>`;

    if (!H.sample && !db.health.connected && isNative) {
      html += `<div class="card row"><div class="grow small">Connect <b>Health Connect</b> to fill in sleep, calories, steps and weight automatically.</div><button class="btn small" data-act="health-connect">Connect</button></div>`;
    }

    // Mood
    const moodsIn = moods.filter((c) => c.at >= cutoff);
    html += `<div class="section-title">Mood</div><div class="card">${moodsIn.length ? moodBars(moodsIn) : `<div class="empty">No mood logged in the last ${trendDays} days.</div>`}</div>`;

    // Workouts
    const ws = H.workouts.filter((w) => w.start >= cutoff).slice(0, 10);
    if (ws.length) {
      html += `<div class="section-title">Workouts</div>`;
      ws.forEach((w) => {
        html += `<div class="card"><div class="row between"><span class="strong">${esc(workoutName(w.type))}</span><span class="small muted">${fmtDay(dayKey(w.start))}, ${fmtTime(w.start)}</span></div>
          <div class="small muted">${fmtMins(w.durationS / 60)}${w.kcal ? " · " + Math.round(w.kcal) + " kcal" : ""}${w.km ? " · " + trim(round(w.km, 2)) + " km" : ""}${w.source ? " · " + esc(w.source) : ""}</div></div>`;
      });
    }

    const recent = [...db.checkins].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20);
    html += `<div class="section-title">Recent check-ins</div>`;
    if (!recent.length) html += `<div class="card empty">No check-ins yet.</div>`;
    let last = "";
    recent.forEach((c) => {
      const k = dayKey(c.at);
      if (k !== last) { html += `<div class="timeline-day">${fmtDay(k)}</div>`; last = k; }
      html += checkinCard(c);
    });
    v.innerHTML = html;
  }

  function lastDays(n) {
    const keys = [];
    for (let i = n - 1; i >= 0; i--) { const x = new Date(); x.setDate(x.getDate() - i); keys.push(localDate(x)); }
    return keys;
  }
  function chartOrEmpty(vals, keys, o) {
    const got = vals.filter((x) => x != null && x > 0);
    if (!got.length) return `<div class="empty">${o.empty}</div>`;
    const avg = got.reduce((a, b) => a + b, 0) / got.length;
    const today = vals[vals.length - 1];
    return `<div class="chart-head"><span class="big">${today != null && today > 0 ? o.fmt(today) : "–"}</span><span class="small muted">${o.avgLabel} ${o.fmt(avg)}</span></div>` + barChart(vals, keys, o.color, avg);
  }
  function barChart(vals, keys, color, avg) {
    const W = 320, H = 120, B = 16, n = vals.length;
    const gap = n > 40 ? 1 : n > 20 ? 2 : 4;
    const bw = (W - gap * (n - 1)) / n;
    const max = Math.max(...vals.map((x) => x || 0), avg || 0) * 1.1 || 1;
    const y = (v) => H - (v / max) * H;
    let bars = vals.map((v, i) => v ? `<rect x="${(i * (bw + gap)).toFixed(1)}" y="${y(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(H - y(v), 1).toFixed(1)}" rx="${Math.min(3, bw / 3).toFixed(1)}" style="fill:${color}" opacity="${i === n - 1 ? 1 : 0.6}"/>` : "").join("");
    const avgLine = avg ? `<line x1="0" x2="${W}" y1="${y(avg)}" y2="${y(avg)}" stroke="var(--muted)" stroke-dasharray="4 4" stroke-width="1"/>` : "";
    return `<svg class="chart" viewBox="0 0 ${W} ${H + B}">${bars}${avgLine}
      <text x="0" y="${H + 12}">${fmtShortDate(keys[0])}</text><text x="${W}" y="${H + 12}" text-anchor="end">Today</text></svg>`;
  }

  // Health data used for display. In the browser preview with no real data, show labelled sample data.
  let sampleCache = null;
  function healthData() {
    const h = db.health;
    const real = {
      weights: allWeights(), days: h.days || {}, workouts: h.workouts || [],
      sleepNights: Object.assign({}, h.sleepNights || {}, h.sleep ? { [h.sleep.date]: h.sleep.minutes } : {}), sample: false
    };
    const hasHealth = Object.keys(real.days).length || Object.keys(real.sleepNights).length || (h.weights || []).length;
    if (isNative || hasHealth) return real;
    if (!sampleCache) sampleCache = makeSample();
    return Object.assign({}, sampleCache, { weights: real.weights.length >= 2 ? real.weights : sampleCache.weights });
  }
  function makeSample() {
    let seed = 7; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const days = {}, sleepNights = {}, weights = [];
    const keys = lastDays(90);
    keys.forEach((k, i) => {
      days[k] = { steps: 5200 + rnd() * 6500, kcal: 260 + rnd() * 420 };
      sleepNights[k] = 330 + rnd() * 150;
      if (i % 3 === 0) weights.push({ at: k + "T07:00:00", kg: 98 - i * 0.07 + (rnd() - 0.5) * 0.8, src: "Sample" });
    });
    const t = keys[keys.length - 1];
    const workouts = [{ type: "strengthTraining", start: t + "T06:00:00", durationS: 3000, kcal: 280, km: null, source: "Sample" },
      { type: "running", start: keys[keys.length - 3] + "T17:30:00", durationS: 1900, kcal: 340, km: 5.1, source: "Sample" }];
    return { days, sleepNights, weights, workouts, sample: true };
  }

  function lineChart(pts, unit, color, footer) {
    const W = 320, H = 160, L = 34, R = 10, T = 12, B = 22;
    const ys = pts.map((p) => p.y);
    let min = Math.min(...ys), max = Math.max(...ys);
    if (max - min < 1) { min -= 0.5; max += 0.5; }
    const padY = (max - min) * 0.1; min -= padY; max += padY;
    const t0 = new Date(pts[0].x).getTime(), t1 = new Date(pts[pts.length - 1].x).getTime();
    const sx = (t) => L + (t1 === t0 ? (W - L - R) / 2 : ((t - t0) / (t1 - t0)) * (W - L - R));
    const sy = (y) => T + (1 - (y - min) / (max - min)) * (H - T - B);
    const d = pts.map((p, i) => `${i ? "L" : "M"}${sx(new Date(p.x).getTime()).toFixed(1)},${sy(p.y).toFixed(1)}`).join(" ");
    const ticks = [min + (max - min) * 0.15, (min + max) / 2, max - (max - min) * 0.15];
    const first = pts[0], lastP = pts[pts.length - 1];
    const accent = color || "var(--accent)";
    return `<svg class="chart" viewBox="0 0 ${W} ${H}">
      ${ticks.map((t) => `<line class="axis" x1="${L}" x2="${W - R}" y1="${sy(t)}" y2="${sy(t)}" stroke-dasharray="3 4"/><text x="${L - 6}" y="${sy(t) + 3}" text-anchor="end">${round(t, 1)}</text>`).join("")}
      <path d="${d}" fill="none" style="stroke:${accent}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
      ${pts.map((p) => `<circle cx="${sx(new Date(p.x).getTime())}" cy="${sy(p.y)}" r="3" style="fill:${accent}"/>`).join("")}
      <text x="${L}" y="${H - 6}">${fmtShortDate(dayKey(first.x))}</text>
      <text x="${W - R}" y="${H - 6}" text-anchor="end">${fmtShortDate(dayKey(lastP.x))}</text>
    </svg>
    ${footer === false ? "" : `<div class="row between small" style="margin-top:6px"><span class="muted">Start ${trim(first.y)} ${unit}</span><span class="strong">Now ${trim(lastP.y)} ${unit} (${lastP.y - first.y > 0 ? "+" : ""}${trim(lastP.y - first.y)})</span></div>`}`;
  }
  function moodBars(list) {
    const W = 320, H = 110, gap = 3;
    const bw = Math.max(4, (W - gap * (list.length - 1)) / Math.max(list.length, 1));
    const colors = ["#DC2626", "#F97316", "#EAB308", "#22C55E", "#1D5FD1"];
    const avg = list.reduce((s, c) => s + c.mood, 0) / list.length;
    return `<svg class="chart" viewBox="0 0 ${W} ${H}">
      ${list.map((c, i) => { const h = (c.mood / 5) * (H - 10); return `<rect x="${i * (bw + gap)}" y="${H - h}" width="${bw}" height="${h}" rx="3" fill="${colors[c.mood - 1]}"/>`; }).join("")}
    </svg><div class="small muted" style="margin-top:6px">Average ${MOODS[Math.round(avg) - 1][0]} ${round(avg, 1)}/5</div>`;
  }

  // ---------- PEPTIDES ----------
  let showArchived = false;
  function renderPeptides(v) {
    const list = db.peptides.filter((p) => showArchived || !p.archived);
    let html = "";
    list.forEach((p) => {
      const c = conc(p);
      const ld = lastDose(p.id);
      html += `<div class="card tap" data-act="pep" data-pid="${p.id}"><div class="row">
        <div class="swatch" style="background:${p.color}">${esc((p.code || p.name).slice(0, 4))}</div>
        <div class="grow"><div class="strong ellipsis">${esc(p.name)} ${p.archived ? `<span class="pill grey">Archived</span>` : ""}</div>
        <div class="small muted ellipsis">${trim(p.vialMg)} mg + ${trim(p.waterMl)} mL = ${c ? trim(c) + " mg/mL" : "—"}</div>
        <div class="small muted">${ld ? "Last: " + trim(ld.mg) + " mg, " + fmtDay(dayKey(ld.takenAt)).toLowerCase() : "Not logged yet"}</div></div>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="muted"><path d="m9 18 6-6-6-6"/></svg>
      </div></div>`;
    });
    html += `<button class="btn secondary" data-act="add-pep" style="margin-top:6px">Add a peptide</button>`;
    if (db.peptides.some((p) => p.archived)) html += `<button class="btn ghost" data-act="toggle-arch" style="margin-top:10px">${showArchived ? "Hide" : "Show"} archived</button>`;
    v.innerHTML = html;
  }

  function peptideDetail(pid) {
    const p = pep(pid); if (!p) return;
    const info = p.infoKey ? PEPTIDE_INFO[p.infoKey] : null;
    const c = conc(p);
    const s = vialStatus(p);
    const rems = db.reminders.filter((r) => r.peptideId === p.id);
    const recent = db.doses.filter((d) => d.peptideId === p.id).sort((a, b) => b.takenAt.localeCompare(a.takenAt)).slice(0, 5);
    const benefits = info ? info.benefits : (p.benefits || "").split(/\n|,/).map((x) => x.trim()).filter(Boolean);

    let html = `<div class="row" style="margin-bottom:12px"><div class="swatch" style="background:${p.color}">${esc((p.code || p.name).slice(0, 4))}</div>
      <div class="grow"><h2 style="margin:0">${esc(p.name)}</h2><div class="small muted">${esc(info ? info.fullName : p.code || "")}</div></div></div>`;

    html += `<div class="stats" style="margin-bottom:6px">
      <div class="stat"><div class="label">Vial</div><div class="value">${trim(p.vialMg)}<span class="small muted"> mg</span></div></div>
      <div class="stat"><div class="label">Water</div><div class="value">${trim(p.waterMl)}<span class="small muted"> mL</span></div></div>
      <div class="stat"><div class="label">Strength</div><div class="value">${c ? trim(c) : "–"}<span class="small muted"> mg/mL</span></div></div>
    </div>
    <p class="small muted" style="margin:6px 2px 0">${c ? `1 unit (0.01 mL) = ${trim(c / 100)} mg · 10 units = ${trim(c / 10)} mg` : "Set the vial amount and water to work out units."}</p>
    ${p.planMg && c ? `<div class="draw" style="margin:12px 0 0"><div class="small strong">Your dose</div><div class="units">${trim(p.planMg)} mg = ${trim(round(unitsFor(p, p.planMg), 1))} units</div></div>` : ""}`;

    html += `<div class="section-title">Current vial</div><div class="card">`;
    if (s) {
      html += `<div class="row between"><span class="strong">${trim(s.remaining)} of ${trim(p.vialMg)} mg left</span>${s.daysLeft < 0 ? `<span class="pill danger">Past use-by</span>` : `<span class="pill grey">Use by ${fmtShortDate(s.useBy)}</span>`}</div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.round(s.pct * 100)}%;background:${p.color}"></div></div>
        <div class="small muted" style="margin-top:6px">Mixed ${fmtShortDate(p.mixedOn)}${s.dosesLeft != null ? ` · about ${s.dosesLeft} doses left at your last amount` : ""}</div>`;
    } else {
      html += `<div class="small muted">Record when you mix a vial to track what's left and the 28-day use-by date.</div>`;
    }
    html += `<button class="btn small secondary" style="margin-top:10px" data-act="mixed" data-pid="${p.id}">I mixed a new vial today</button></div>`;

    html += `<div class="btn-row"><button class="btn" data-act="log" data-pid="${p.id}">Log a dose</button><button class="btn secondary" data-act="add-rem" data-pid="${p.id}">Add reminder</button></div>`;

    if (rems.length) {
      html += `<div class="section-title">Reminders</div>`;
      rems.forEach((r) => { html += `<div class="card tap" data-act="edit-rem" data-id="${r.id}"><div class="row between"><span class="strong">${fmtClock(r.time)}</span><span class="small muted">${daysLabel(r.days)}${r.enabled ? "" : " · off"}</span></div></div>`; });
    }

    html += `<div class="info">`;
    const what = info ? info.whatItIs : p.whatItIs;
    if (what) html += `<h3>What it is</h3><p>${esc(what)}</p>`;
    if (benefits.length) html += `<h3>Why people use it</h3><ul>${benefits.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`;
    if (info) {
      html += `<h3>What the evidence says</h3><p>${esc(info.evidence)}</p>`;
      html += `<h3>Commonly reported side effects</h3><p>${esc(info.sideEffects)}</p>`;
      html += `<h3>Get medical help for</h3><p>${esc(info.getHelp)}</p>`;
    }
    if (p.notes) html += `<h3>My notes</h3><p>${esc(p.notes).replace(/\n/g, "<br>")}</p>`;
    html += `</div>`;

    if (recent.length) {
      html += `<div class="section-title">Recent doses</div>`;
      recent.forEach((d) => {
        html += `<div class="card"><div class="row between"><span>${fmtDay(dayKey(d.takenAt))}, ${fmtTime(d.takenAt)}</span><span class="strong">${trim(d.mg)} mg</span></div></div>`;
      });
    }

    html += `<div class="btn-row"><button class="btn ghost" data-act="edit-pep" data-pid="${p.id}">Edit peptide</button></div>`;
    html += `<p class="disclaimer">General information only, not medical advice. Not TGA-approved for this use. Doses should come from your prescriber.</p>`;
    openSheet(html);
  }

  function peptideForm(pid) {
    const p = pid ? pep(pid) : { name: "", code: "", vialMg: "", waterMl: "", planMg: null, color: COLORS[db.peptides.length % COLORS.length], whatItIs: "", benefits: "", notes: "", mixedOn: null };
    const builtIn = !!p.infoKey;
    const html = `<h2>${pid ? "Edit peptide" : "Add a peptide"}</h2>
      <form id="pepForm">
        <div class="two">
          <label class="field"><span>Name</span><input type="text" name="name" required value="${esc(p.name)}" placeholder="e.g. BPC-157"></label>
          <label class="field"><span>Vial label / code</span><input type="text" name="code" value="${esc(p.code)}" placeholder="e.g. BC10"></label>
        </div>
        <div class="two">
          <label class="field"><span>mg in vial</span><input type="number" name="vialMg" step="any" min="0" inputmode="decimal" value="${p.vialMg}"></label>
          <label class="field"><span>BAC water (mL)</span><input type="number" name="waterMl" step="any" min="0" inputmode="decimal" value="${p.waterMl}"></label>
        </div>
        <p class="small muted" id="concOut" style="margin:-6px 2px 12px"></p>
        <label class="field"><span>Your dose (mg)</span><input type="number" name="planMg" step="any" min="0" inputmode="decimal" value="${p.planMg || ""}" placeholder="From your prescriber"></label>
        <p class="small muted" id="planOut" style="margin:-6px 2px 12px"></p>
        <label class="field"><span>Date current vial was mixed</span><input type="date" name="mixedOn" value="${p.mixedOn || ""}"></label>
        <label class="field"><span>Colour</span><div class="chips" id="colorChips">${COLORS.map((c) => `<button type="button" class="chip ${c === p.color ? "on" : ""}" data-color="${c}" style="width:36px;height:36px;padding:0;background:${c};border-color:${c === p.color ? "var(--text)" : c};border-width:${c === p.color ? 3 : 1}px"></button>`).join("")}</div></label>
        ${builtIn ? "" : `
        <label class="field"><span>What it is</span><textarea name="whatItIs" placeholder="Short description">${esc(p.whatItIs)}</textarea></label>
        <label class="field"><span>Benefits (one per line)</span><textarea name="benefits">${esc(p.benefits)}</textarea></label>`}
        <label class="field"><span>My notes</span><textarea name="notes" placeholder="Supplier, batch, storage, anything else">${esc(p.notes)}</textarea></label>
        <button class="btn" type="submit">Save</button>
        ${pid ? `<div class="btn-row"><button type="button" class="btn ghost" data-act="archive-pep" data-pid="${pid}">${p.archived ? "Unarchive" : "Archive"}</button><button type="button" class="btn danger" data-act="delete-pep" data-pid="${pid}">Delete</button></div>` : ""}
      </form>`;
    openSheet(html, (s) => {
      let color = p.color;
      const f = $("#pepForm", s);
      const updConc = () => {
        const m = num(f.vialMg.value), w = num(f.waterMl.value);
        $("#concOut", s).textContent = m && w ? `= ${trim(m / w)} mg/mL · 1 unit = ${trim(m / w / 100)} mg` : "";
        const pm = num(f.planMg.value);
        $("#planOut", s).textContent = m && w && pm ? `Draw ${trim(round(pm / (m / w) * 100, 1))} units (${trim(round(pm / (m / w), 3))} mL)` : "";
      };
      f.vialMg.oninput = f.waterMl.oninput = f.planMg.oninput = updConc; updConc();
      $$("#colorChips .chip", s).forEach((b) => b.onclick = () => {
        color = b.dataset.color;
        $$("#colorChips .chip", s).forEach((x) => { const on = x === b; x.style.borderColor = on ? "var(--text)" : x.dataset.color; x.style.borderWidth = on ? "3px" : "1px"; });
      });
      f.onsubmit = (e) => {
        e.preventDefault();
        const data = {
          name: f.name.value.trim(), code: f.code.value.trim(),
          vialMg: num(f.vialMg.value) || 0, waterMl: num(f.waterMl.value) || 0, planMg: num(f.planMg.value),
          mixedOn: f.mixedOn.value || null, color, notes: f.notes.value.trim()
        };
        if (!builtIn) { data.whatItIs = f.whatItIs.value.trim(); data.benefits = f.benefits.value.trim(); }
        if (!data.name) return toast("Give it a name");
        if (pid) Object.assign(p, data);
        else db.peptides.push(Object.assign({ id: uid(), infoKey: null, archived: false, whatItIs: "", benefits: "" }, data));
        save(); closeSheet(); render(); toast("Saved");
      };
    });
  }

  // ---------- DOSE form ----------
  function doseForm(opts) {
    opts = opts || {};
    const editing = opts.id ? db.doses.find((d) => d.id === opts.id) : null;
    const list = activePeptides();
    if (!list.length) return toast("Add a peptide first");
    const pid = editing ? editing.peptideId : opts.pid || (list[0] && list[0].id);
    const ld = lastDose(pid);
    const startP = pep(pid);
    const mg = editing ? editing.mg : startP && startP.planMg ? startP.planMg : ld ? ld.mg : "";
    const when = editing ? localInput(new Date(editing.takenAt)) : localInput();
    const site = editing ? editing.site : "";
    const html = `<h2>${editing ? "Edit dose" : "Log a dose"}</h2>
      <form id="doseForm">
        <label class="field"><span>Peptide</span><select name="pid">${(editing && !list.find((p) => p.id === pid) ? [pep(pid)].filter(Boolean).concat(list) : list).map((p) => `<option value="${p.id}" ${p.id === pid ? "selected" : ""}>${esc(p.name)}${p.code ? " (" + esc(p.code) + ")" : ""}</option>`).join("")}</select></label>
        <label class="field"><span>Amount (mg)</span><input type="number" name="mg" step="any" min="0" inputmode="decimal" value="${mg}" placeholder="mg" required></label>
        <div class="draw" id="drawOut"></div>
        <label class="field"><span>Date and time taken</span><input type="datetime-local" name="when" value="${when}" required></label>
        <label class="field"><span>Site</span><select name="site"><option value="">—</option>${SITES.map((s) => `<option ${s === site ? "selected" : ""}>${s}</option>`).join("")}</select></label>
        <label class="field"><span>Notes</span><textarea name="notes" placeholder="Optional">${esc(editing ? editing.notes : "")}</textarea></label>
        <button class="btn" type="submit">${editing ? "Save changes" : "Save dose"}</button>
        ${editing ? `<div class="btn-row"><button type="button" class="btn danger" data-act="delete-dose" data-id="${editing.id}">Delete</button></div>` : ""}
      </form>`;
    openSheet(html, (s) => {
      const f = $("#doseForm", s);
      const upd = () => {
        const p = pep(f.pid.value);
        const m = num(f.mg.value);
        const u = unitsFor(p, m);
        const c = conc(p);
        $("#drawOut", s).innerHTML = u != null
          ? `<div class="small strong">Draw on a U-100 syringe</div><div class="units">${trim(round(u, 1))} units</div><div class="small">${trim(round(u / 100, 3))} mL · strength ${trim(c)} mg/mL</div>${u > 100 ? `<div class="small strong" style="margin-top:6px">More than one full 1 mL syringe</div>` : ""}`
          : c ? `<div class="small">Enter an amount to see units. Strength ${trim(c)} mg/mL.</div>` : `<div class="small">Set this peptide's vial mg and water to see units.</div>`;
      };
      f.pid.onchange = () => {
        if (!editing) { const np = pep(f.pid.value); const l = lastDose(f.pid.value); f.mg.value = np && np.planMg ? np.planMg : l ? l.mg : ""; }
        upd();
      };
      f.mg.oninput = upd; upd();
      f.onsubmit = (e) => {
        e.preventDefault();
        const p = pep(f.pid.value);
        const m = num(f.mg.value);
        if (!m || m <= 0) return toast("Enter an amount");
        const rec = {
          peptideId: p.id, mg: m, units: unitsFor(p, m),
          takenAt: new Date(f.when.value).toISOString(),
          site: f.site.value, notes: f.notes.value.trim()
        };
        if (editing) Object.assign(editing, rec);
        else db.doses.push(Object.assign({ id: uid(), loggedAt: new Date().toISOString() }, rec));
        save(); closeSheet(); render();
        toast(editing ? "Updated" : `Logged ${trim(m)} mg ${p.name}`);
      };
    });
  }

  // ---------- CHECK-IN form ----------
  function checkinForm(id) {
    const c = id ? db.checkins.find((x) => x.id === id) : null;
    const lw0 = latestWeight(); const lastW = lw0 ? { weightKg: lw0.kg } : null;
    let mood = c ? c.mood : 0, energy = c ? c.energy : 0;
    const fx = new Set(c ? c.sideEffects || [] : []);
    const html = `<h2>${c ? "Edit check-in" : "How are you feeling?"}</h2>
      <form id="ciForm">
        <label class="field"><span>Mood</span><div class="scale" id="moodScale">${MOODS.map((m, i) => `<button type="button" data-v="${i + 1}" class="${mood === i + 1 ? "on" : ""}">${m[0]}<small>${m[1]}</small></button>`).join("")}</div></label>
        <label class="field"><span>Energy</span><div class="scale num" id="energyScale">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-v="${n}" class="${energy === n ? "on" : ""}">${n}<small>${["Drained", "Low", "OK", "Good", "High"][n - 1]}</small></button>`).join("")}</div></label>
        <label class="field"><span>Weight (kg)</span><input type="number" name="weight" step="0.1" min="0" inputmode="decimal" value="${c && c.weightKg != null ? c.weightKg : ""}" placeholder="${lastW ? "Last: " + trim(round(lastW.weightKg, 1)) : "Optional"}"></label>
        <label class="field"><span>Side effects</span><div class="chips" id="fxChips">${SIDE_EFFECTS.map((s) => `<button type="button" class="chip ${fx.has(s) ? "on" : ""}" data-v="${esc(s)}">${esc(s)}</button>`).join("")}</div></label>
        <label class="field"><span>How I'm feeling on it</span><textarea name="feeling" placeholder="Sleep, appetite, focus, anything you notice">${esc(c ? c.feeling : "")}</textarea></label>
        <label class="field"><span>Date and time</span><input type="datetime-local" name="when" value="${c ? localInput(new Date(c.at)) : localInput()}" required></label>
        <button class="btn" type="submit">${c ? "Save changes" : "Save check-in"}</button>
        ${c ? `<div class="btn-row"><button type="button" class="btn danger" data-act="delete-checkin" data-id="${c.id}">Delete</button></div>` : ""}
      </form>`;
    openSheet(html, (s) => {
      const bindScale = (sel, set) => $$(sel + " button", s).forEach((b) => b.onclick = () => {
        const v = +b.dataset.v; set(v);
        $$(sel + " button", s).forEach((x) => x.classList.toggle("on", x === b));
      });
      bindScale("#moodScale", (v) => mood = v);
      bindScale("#energyScale", (v) => energy = v);
      $$("#fxChips .chip", s).forEach((b) => b.onclick = () => {
        const v = b.dataset.v;
        if (fx.has(v)) fx.delete(v); else fx.add(v);
        b.classList.toggle("on");
      });
      const f = $("#ciForm", s);
      f.onsubmit = (e) => {
        e.preventDefault();
        const rec = {
          mood: mood || null, energy: energy || null,
          weightKg: num(f.weight.value),
          sideEffects: Array.from(fx), feeling: f.feeling.value.trim(),
          at: new Date(f.when.value).toISOString()
        };
        if (!rec.mood && !rec.energy && rec.weightKg == null && !rec.sideEffects.length && !rec.feeling) return toast("Add at least one thing");
        if (c) Object.assign(c, rec); else db.checkins.push(Object.assign({ id: uid() }, rec));
        save(); closeSheet(); render(); toast("Check-in saved");
      };
    });
  }

  // ---------- REMINDERS ----------
  function daysLabel(days) {
    if (days.length === 7) return "Every day";
    if (days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d))) return "Weekdays";
    return [...days].sort().map((d) => DAYS[d]).join(", ");
  }

  async function renderReminders(v) {
    let html = "";
    if (!isNative) {
      html += `<div class="notice info">Reminders pop up as phone notifications in the Android app. In a browser they're saved but won't notify.</div>`;
    } else {
      html += `<div id="permBox"></div>`;
    }
    if (!db.reminders.length) {
      html += `<div class="card empty">No reminders yet.</div>`;
    }
    const byTime = [...db.reminders].sort((a, b) => a.time.localeCompare(b.time));
    byTime.forEach((r) => {
      const p = pep(r.peptideId);
      if (!p) return;
      html += `<div class="card"><div class="row">
        <div class="grow tap" data-act="edit-rem" data-id="${r.id}">
          <div class="row" style="gap:8px"><span class="dot" style="background:${p.color}"></span><span class="strong">${esc(p.name)}</span></div>
          <div class="big" style="margin-top:2px">${fmtClock(r.time)}</div>
          <div class="small muted">${daysLabel(r.days)}${r.label ? " · " + esc(r.label) : ""}</div>
        </div>
        <label class="switch"><input type="checkbox" data-act="toggle-rem" data-id="${r.id}" ${r.enabled ? "checked" : ""}><span></span></label>
      </div></div>`;
    });
    html += `<button class="btn secondary" data-act="add-rem" style="margin-top:6px">Add a reminder</button>`;
    html += `<p class="small muted" style="margin:14px 4px 0">Notifications have <b>Log dose</b> and <b>Snooze 15 min</b> buttons. Tapping one opens the log form ready to go.</p>`;
    v.innerHTML = html;
    if (isNative && LN) {
      try {
        const perm = await LN.checkPermissions();
        let box = "";
        if (perm.display !== "granted") {
          box = `<div class="notice">Notifications are off, so reminders won't show.<button class="btn small" style="margin-top:8px;display:block" data-act="ask-perm">Turn on notifications</button></div>`;
        } else if (LN.checkExactNotificationSetting) {
          const ex = await LN.checkExactNotificationSetting().catch(() => null);
          if (ex && ex.exact_alarm && ex.exact_alarm !== "granted") {
            box = `<div class="notice">Exact alarms are off, so reminders may arrive late.<button class="btn small" style="margin-top:8px;display:block" data-act="exact-perm">Allow exact alarms</button></div>`;
          }
        }
        const el = $("#permBox"); if (el) el.innerHTML = box;
      } catch (e) { /* ignore */ }
    }
  }

  function reminderForm(opts) {
    opts = opts || {};
    const r = opts.id ? db.reminders.find((x) => x.id === opts.id) : null;
    const list = activePeptides();
    if (!list.length) return toast("Add a peptide first");
    const pid = r ? r.peptideId : opts.pid || list[0].id;
    const days = new Set(r ? r.days : [0, 1, 2, 3, 4, 5, 6]);
    const html = `<h2>${r ? "Edit reminder" : "New reminder"}</h2>
      <form id="remForm">
        <label class="field"><span>Peptide</span><select name="pid">${list.map((p) => `<option value="${p.id}" ${p.id === pid ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
        <label class="field"><span>Time</span><input type="time" name="time" value="${r ? r.time : "08:00"}" required></label>
        <label class="field"><span>Days</span>
          <div class="chips" id="dayChips" style="margin-bottom:8px">${DAYS.map((d, i) => `<button type="button" class="chip ${days.has(i) ? "on" : ""}" data-d="${i}">${d}</button>`).join("")}</div>
          <div class="chips"><button type="button" class="chip" data-preset="all">Every day</button><button type="button" class="chip" data-preset="week">Once a week (${DAYS[new Date().getDay()]})</button><button type="button" class="chip" data-preset="wkdays">Weekdays</button></div>
        </label>
        <label class="field"><span>Label (optional)</span><input type="text" name="label" value="${esc(r ? r.label : "")}" placeholder="e.g. Before breakfast"></label>
        <button class="btn" type="submit">Save reminder</button>
        ${r ? `<div class="btn-row"><button type="button" class="btn danger" data-act="delete-rem" data-id="${r.id}">Delete reminder</button></div>` : ""}
      </form>`;
    openSheet(html, (s) => {
      const paint = () => $$("#dayChips .chip", s).forEach((b) => b.classList.toggle("on", days.has(+b.dataset.d)));
      $$("#dayChips .chip", s).forEach((b) => b.onclick = () => { const d = +b.dataset.d; days.has(d) ? days.delete(d) : days.add(d); paint(); });
      $$("[data-preset]", s).forEach((b) => b.onclick = () => {
        days.clear();
        if (b.dataset.preset === "all") [0, 1, 2, 3, 4, 5, 6].forEach((d) => days.add(d));
        if (b.dataset.preset === "week") days.add(new Date().getDay());
        if (b.dataset.preset === "wkdays") [1, 2, 3, 4, 5].forEach((d) => days.add(d));
        paint();
      });
      const f = $("#remForm", s);
      f.onsubmit = async (e) => {
        e.preventDefault();
        if (!days.size) return toast("Pick at least one day");
        const rec = { peptideId: f.pid.value, time: f.time.value, days: Array.from(days).sort(), label: f.label.value.trim(), enabled: true };
        if (r) Object.assign(r, rec);
        else db.reminders.push(Object.assign({ id: uid(), nid: newNid() }, rec));
        save(); closeSheet();
        await ensurePermission();
        await rescheduleAll();
        render(); toast("Reminder saved");
      };
    });
  }
  function newNid() {
    const used = new Set(db.reminders.map((r) => r.nid));
    let n; do { n = 1 + Math.floor(Math.random() * 99000); } while (used.has(n));
    return n;
  }

  // ---------- Notifications ----------
  async function setupNotifications() {
    if (!LN) return;
    try {
      await LN.createChannel({ id: "doses", name: "Dose reminders", description: "Reminders to take your peptides", importance: 5, visibility: 1, vibration: true });
    } catch (e) { /* older Android */ }
    try {
      await LN.registerActionTypes({ types: [{ id: "DOSE", actions: [{ id: "log", title: "Log dose" }, { id: "snooze", title: "Snooze 15 min" }] }] });
    } catch (e) { /* ignore */ }
    LN.addListener("localNotificationActionPerformed", async (a) => {
      const extra = (a.notification && a.notification.extra) || {};
      if (a.actionId === "snooze") {
        const p = pep(extra.peptideId);
        try {
          await LN.schedule({ notifications: [{
            id: 900000 + Math.floor(Math.random() * 90000),
            title: `Time for ${p ? p.name : "your dose"}`, body: "Snoozed reminder — tap to log it",
            channelId: "doses", actionTypeId: "DOSE", extra,
            schedule: { at: new Date(Date.now() + 15 * 60000), allowWhileIdle: true }
          }] });
        } catch (e) { /* ignore */ }
        return;
      }
      if (extra.peptideId && pep(extra.peptideId)) {
        go("today");
        setTimeout(() => doseForm({ pid: extra.peptideId }), 250);
      }
    });
  }
  async function ensurePermission() {
    if (!LN) return false;
    try {
      let perm = await LN.checkPermissions();
      if (perm.display !== "granted") perm = await LN.requestPermissions();
      return perm.display === "granted";
    } catch (e) { return false; }
  }
  async function rescheduleAll() {
    if (!LN) return;
    try {
      const pending = await LN.getPending();
      const ids = (pending.notifications || []).filter((n) => n.id < 900000).map((n) => ({ id: n.id }));
      if (ids.length) await LN.cancel({ notifications: ids });
      const notifications = [];
      db.reminders.forEach((r) => {
        const p = pep(r.peptideId);
        if (!r.enabled || !p || p.archived) return;
        const [h, m] = r.time.split(":").map(Number);
        const ld = lastDose(p.id);
        const body = p.planMg && conc(p) ? `${trim(p.planMg)} mg · draw ${trim(round(unitsFor(p, p.planMg), 1))} units. Tap to log it.` : ld ? `Last time: ${trim(ld.mg)} mg${ld.units != null ? ` (${trim(round(ld.units, 1))} units)` : ""}. Tap to log it.` : "Tap to log it.";
        r.days.forEach((d) => {
          notifications.push({
            id: r.nid * 10 + d,
            title: `Time for ${p.name}${r.label ? " · " + r.label : ""}`,
            body, channelId: "doses", actionTypeId: "DOSE", smallIcon: "ic_stat_icon",
            extra: { peptideId: p.id, reminderId: r.id },
            schedule: { on: { weekday: d + 1, hour: h, minute: m }, allowWhileIdle: true }
          });
        });
      });
      if (notifications.length) {
        const res = await LN.schedule({ notifications });
        if (res && res.warning) toast("Reminders set, but they may arrive a little late");
      }
    } catch (e) {
      toast("Couldn't set reminders: " + (e.message || e));
    }
  }

  // ---------- Health Connect ----------
  const HEALTH_READ = ["weight", "steps", "calories", "distance", "workouts", "sleep"];
  let syncing = false;

  async function healthSync(interactive, announce) {
    if (!HP) { if (interactive) toast("Health Connect works in the Android app"); return; }
    if (syncing) return;
    syncing = true;
    try {
      const av = await HP.isAvailable();
      if (!av || !av.available) {
        if (interactive || announce) toast("Health Connect isn't available on this phone. Install it from the Play Store.");
        return;
      }
      if (interactive) {
        const st = await HP.requestAuthorization({ read: HEALTH_READ, requestHistoryAccess: true });
        db.health.connected = !!(st && st.readAuthorized && st.readAuthorized.length);
        save();
        if (!db.health.connected) { toast("No access given. You can allow it later in settings."); return; }
      }
      if (!db.health.connected) return;

      const now = new Date();
      const iso = (d) => d.toISOString();
      const daysAgo = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - n); return d; };

      // Weight (last 180 days)
      try {
        const r = await HP.readSamples({ dataType: "weight", startDate: iso(daysAgo(180)), endDate: iso(now), limit: 1000, ascending: true });
        db.health.weights = (r.samples || []).filter((x) => x.value > 0).map((x) => ({
          id: x.platformId || x.startDate, at: x.startDate,
          kg: x.unit === "gram" ? x.value / 1000 : x.value, source: x.sourceName || "Health Connect"
        }));
      } catch (e) { /* not permitted */ }

      // Daily totals (last 30 days)
      const days = {};
      const agg = async (type, key, scale) => {
        try {
          const r = await HP.queryAggregated({ dataType: type, startDate: iso(daysAgo(29)), endDate: iso(now), bucket: "day", aggregation: "sum" });
          (r.samples || []).forEach((x) => {
            const k = dayKey(x.startDate);
            (days[k] = days[k] || {})[key] = (x.value || 0) * (scale || 1);
          });
        } catch (e) { /* not permitted */ }
      };
      await agg("steps", "steps");
      await agg("calories", "kcal");
      await agg("distance", "km", 0.001);
      db.health.days = days;

      // Workouts (last 30 days)
      try {
        const r = await HP.queryWorkouts({ startDate: iso(daysAgo(29)), endDate: iso(now), limit: 100, ascending: false });
        db.health.workouts = (r.workouts || []).map((w) => ({
          id: w.platformId || w.startDate, type: w.workoutType, start: w.startDate, end: w.endDate,
          durationS: w.duration || (new Date(w.endDate) - new Date(w.startDate)) / 1000,
          kcal: w.totalEnergyBurned || null, km: w.totalDistance ? w.totalDistance / 1000 : null, source: w.sourceName || ""
        }));
      } catch (e) { /* not permitted */ }

      // Sleep, last 30 nights (grouped by the morning you woke up)
      try {
        const r = await HP.readSamples({ dataType: "sleep", startDate: iso(daysAgo(30)), endDate: iso(now), limit: 300, ascending: true });
        const nights = {};
        (r.samples || []).forEach((x) => {
          let mins = 0;
          if (x.stages && x.stages.length) mins = x.stages.filter((st) => st.stage !== "awake" && st.stage !== "inBed").reduce((a2, st) => a2 + (st.durationMinutes || 0), 0);
          if (!mins) mins = (new Date(x.endDate) - new Date(x.startDate)) / 60000;
          if (x.sleepState === "awake" || x.sleepState === "inBed") return;
          const k = dayKey(x.endDate);
          nights[k] = (nights[k] || 0) + mins;
        });
        db.health.sleepNights = nights;
        const t = nights[localDate()];
        db.health.sleep = t ? { date: localDate(), minutes: t } : null;
      } catch (e) { /* not permitted */ }

      db.health.lastSync = now.toISOString();
      save();
      if (!sheetOpen) render();
      if (interactive || announce) toast("Health data synced");
    } catch (e) {
      if (interactive || announce) toast("Health sync failed: " + (e.message || e));
    } finally {
      syncing = false;
    }
  }

  // ---------- Settings / backup ----------
  function settingsSheet() {
    const html = `<h2>Backup and settings</h2>
      <p class="small muted" style="margin-top:-6px">Everything is stored only on this phone. Export a backup now and then so you don't lose it if you change phones or uninstall.</p>
      <div class="card"><div class="stats">
        <div class="stat"><div class="label">Doses</div><div class="value">${db.doses.length}</div></div>
        <div class="stat"><div class="label">Check-ins</div><div class="value">${db.checkins.length}</div></div>
        <div class="stat"><div class="label">Peptides</div><div class="value">${db.peptides.length}</div></div>
      </div></div>
      <div class="section-title" style="margin-top:6px">Health Connect</div>
      <div class="card">
        <div class="small" style="margin-bottom:10px">${db.health.connected ? `Connected. Weight, steps, active energy, distance, workouts and sleep are read from Health Connect${db.health.lastSync ? `, last synced ${fmtDay(dayKey(db.health.lastSync)).toLowerCase()} at ${fmtTime(db.health.lastSync)}` : ""}. Nothing is written back.` : `Reads weight, steps, active energy, distance, workouts and sleep from Health Connect, which Samsung Health, Google Fit, Fitbit and most scales and watches sync to. Nothing is written back.`}</div>
        ${isNative ? (db.health.connected
          ? `<div class="btn-row" style="margin-top:0"><button class="btn small" data-act="health-sync">Sync now</button><button class="btn small ghost" data-act="health-settings">Permissions</button><button class="btn small ghost" data-act="health-off">Disconnect</button></div>`
          : `<button class="btn small" data-act="health-connect">Connect Health Connect</button>`)
          : `<div class="small muted">Available in the Android app.</div>`}
      </div>
      <div class="section-title">Backup</div>
      <button class="btn" data-act="export-json">Export backup (JSON)</button>
      <button class="btn secondary" data-act="export-csv" style="margin-top:10px">Export spreadsheet (CSV)</button>
      <button class="btn ghost" data-act="import" style="margin-top:10px">Restore from backup</button>
      <input type="file" id="importFile" accept="application/json,.json" style="display:none">
      ${isNative ? `<button class="btn ghost" data-act="test-notif" style="margin-top:10px">Send a test notification</button>` : ""}
      <p class="disclaimer">Peptide Log is a personal tracker. Peptide information is general, not medical advice, and these products aren't TGA-approved for this use. Doses should come from your prescriber.</p>`;
    openSheet(html, (s) => {
      $("#importFile", s).onchange = (e) => {
        const file = e.target.files[0]; if (!file) return;
        const rd = new FileReader();
        rd.onload = async () => {
          try {
            const data = migrate(JSON.parse(rd.result));
            if (!Array.isArray(data.peptides)) throw new Error("bad file");
            if (!(await ask(`Replace everything on this phone with the backup (${data.doses.length} doses, ${data.checkins.length} check-ins)?`, "Restore"))) return;
            db = data; save(); await rescheduleAll(); closeSheet(); render(); toast("Backup restored");
          } catch (err) { toast("That file isn't a Peptide Log backup"); }
        };
        rd.readAsText(file);
      };
    });
  }
  function csvEscape(v) { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }
  function buildCsv() {
    const rows = [["type", "date", "time", "peptide", "mg", "units", "site", "mood", "energy", "weight_kg", "side_effects", "notes"]];
    const all = [];
    db.doses.forEach((d) => all.push({ t: d.takenAt, row: ["dose", dayKey(d.takenAt), fmtTime(d.takenAt), (pep(d.peptideId) || {}).name || "", d.mg, d.units != null ? round(d.units, 1) : "", d.site, "", "", "", "", d.notes] }));
    db.checkins.forEach((c) => all.push({ t: c.at, row: ["check-in", dayKey(c.at), fmtTime(c.at), "", "", "", "", c.mood || "", c.energy || "", c.weightKg != null ? c.weightKg : "", (c.sideEffects || []).join("; "), c.feeling] }));
    all.sort((a, b) => a.t.localeCompare(b.t)).forEach((x) => rows.push(x.row));
    return rows.map((r) => r.map(csvEscape).join(",")).join("\n");
  }
  async function shareFile(name, content, mime) {
    if (isNative && P.Filesystem && P.Share) {
      try {
        const res = await P.Filesystem.writeFile({ path: name, data: content, directory: "CACHE", encoding: "utf8" });
        await P.Share.share({ title: name, files: [res.uri], dialogTitle: "Save or send your file" });
        return;
      } catch (e) {
        if (String(e.message || e).toLowerCase().includes("cancel")) return;
        toast("Couldn't share the file"); return;
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type: mime }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }

  // ---------- Global click handling ----------
  document.addEventListener("click", async (e) => {
    const tb = e.target.closest(".tabbar button");
    if (tb) { if (sheetOpen) closeSheet(); go(tb.dataset.tab); return; }
    const el = e.target.closest("[data-act]");
    if (!el) return;
    const act = el.dataset.act, pid = el.dataset.pid, id = el.dataset.id;
    switch (act) {
      case "log": if (sheetOpen) { closeSheet(); setTimeout(() => doseForm({ pid }), 260); } else doseForm({ pid }); break;
      case "edit-dose": doseForm({ id }); break;
      case "delete-dose":
        if (await ask("Delete this dose?", "Delete")) { db.doses = db.doses.filter((d) => d.id !== id); save(); closeSheet(); render(); toast("Deleted"); }
        break;
      case "checkin": checkinForm(); break;
      case "edit-checkin": checkinForm(id); break;
      case "delete-checkin":
        if (await ask("Delete this check-in?", "Delete")) { db.checkins = db.checkins.filter((c) => c.id !== id); save(); closeSheet(); render(); toast("Deleted"); }
        break;
      case "pep": peptideDetail(pid); break;
      case "add-pep": peptideForm(); break;
      case "edit-pep": closeSheet(); setTimeout(() => peptideForm(pid), 260); break;
      case "mixed": {
        const p = pep(pid); p.mixedOn = localDate(); save(); toast("New vial recorded"); peptideDetail(pid); render(); break;
      }
      case "archive-pep": {
        const p = pep(pid); p.archived = !p.archived; save(); await rescheduleAll(); closeSheet(); render(); toast(p.archived ? "Archived" : "Unarchived"); break;
      }
      case "delete-pep": {
        const n = db.doses.filter((d) => d.peptideId === pid).length;
        if (!(await ask(n ? `Delete this peptide and its ${n} logged doses? Archiving keeps the history instead.` : "Delete this peptide?", "Delete"))) break;
        db.peptides = db.peptides.filter((p) => p.id !== pid);
        db.doses = db.doses.filter((d) => d.peptideId !== pid);
        db.reminders = db.reminders.filter((r) => r.peptideId !== pid);
        save(); await rescheduleAll(); closeSheet(); render(); toast("Deleted"); break;
      }
      case "toggle-arch": showArchived = !showArchived; render(); break;
      case "add-rem": if (sheetOpen) { closeSheet(); setTimeout(() => reminderForm({ pid }), 260); } else reminderForm({ pid }); break;
      case "edit-rem": if (sheetOpen) { closeSheet(); setTimeout(() => reminderForm({ id }), 260); } else reminderForm({ id }); break;
      case "delete-rem":
        if (await ask("Delete this reminder?", "Delete")) { db.reminders = db.reminders.filter((r) => r.id !== id); save(); await rescheduleAll(); closeSheet(); render(); toast("Deleted"); }
        break;
      case "go-reminders": go("reminders"); break;
      case "go-checkin": go("checkin"); break;
      case "go-peptides": go("peptides"); break;
      case "take": quickTake(pid); break;
      case "range": trendDays = +el.dataset.n; render(); break;
      case "health-connect": await healthSync(true); if (sheetOpen) { closeSheet(); } render(); break;
      case "health-sync": await healthSync(false, true); if (sheetOpen) closeSheet(); render(); break;
      case "health-settings": try { await HP.openHealthConnectSettings(); } catch (err) { toast("Couldn't open Health Connect"); } break;
      case "health-off": db.health.connected = false; save(); closeSheet(); render(); toast("Disconnected. Revoke access in Health Connect too if you like."); break;
      case "hist-kind": histFilter.kind = el.dataset.kind; if (histFilter.kind === "checkins") histFilter.pid = ""; render(); break;
      case "ask-perm": if (await ensurePermission()) { await rescheduleAll(); toast("Notifications on"); } else toast("Turn on notifications in Android settings for Peptide Log"); render(); break;
      case "exact-perm": try { await LN.changeExactNotificationSetting(); } catch (err) { /* ignore */ } render(); break;
      case "export-json": shareFile(`peptide-log-backup-${localDate()}.json`, JSON.stringify(db, null, 2), "application/json"); break;
      case "export-csv": shareFile(`peptide-log-${localDate()}.csv`, buildCsv(), "text/csv"); break;
      case "import": $("#importFile").click(); break;
      case "test-notif":
        if (!(await ensurePermission())) { toast("Notifications are off"); break; }
        try {
          await LN.schedule({ notifications: [{ id: 999999, title: "Peptide Log", body: "Test notification — reminders are working.", channelId: "doses", schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true } }] });
          toast("Test notification in 5 seconds");
        } catch (err) { toast("Couldn't send: " + (err.message || err)); }
        break;
    }
  });
  document.addEventListener("change", async (e) => {
    const el = e.target.closest("[data-act='toggle-rem']");
    if (!el) return;
    const r = db.reminders.find((x) => x.id === el.dataset.id);
    r.enabled = el.checked; save();
    if (r.enabled) await ensurePermission();
    await rescheduleAll();
    toast(r.enabled ? "Reminder on" : "Reminder off");
  });
  $("#fab").onclick = () => doseForm();
  $("#settingsBtn").onclick = () => settingsSheet();

  // Refresh "today" when the app comes back to the foreground on a new day.
  let lastDay = localDate();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && !sheetOpen) {
      if (localDate() !== lastDay) lastDay = localDate();
      render();
      if (db.health.connected && (!db.health.lastSync || Date.now() - new Date(db.health.lastSync) > 15 * 60000)) healthSync(false);
    }
  });

  // ---------- Start ----------
  go("today");
  setupNotifications().then(() => { if (db.reminders.length) rescheduleAll(); });
  if (db.health.connected) healthSync(false);
})();
