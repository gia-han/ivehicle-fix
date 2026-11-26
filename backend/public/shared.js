// Shared by the dispatch console (/console) and the technician screen (/field): sign-in, API calls, live job stream, job card, photos.
// Each page defines `page` ({ key, title, roles, devRoles, load, tabs, views, onClick, onSubmit, onChange, onNotice, onSignOut }) and calls boot(page).
"use strict";
const problems = { wontStart: "Xe không khởi động", battery: "Ắc quy", flatTire: "Lốp xịt", outOfFuel: "Hết nhiên liệu", evDepleted: "Hết pin EV", accident: "Tai nạn", towing: "Kéo xe", locked: "Khóa xe", other: "Khác" };
const statuses = { requested: "Chờ điều phối", assigned: "Đã giao", en_route: "Đang tới", on_site: "Đã tới nơi", quote_review: "Báo giá chờ duyệt", quote_sent: "Chờ khách duyệt giá",
  in_progress: "Đang xử lý", awaiting_acceptance: "Chờ nghiệm thu", completed: "Hoàn tất", unresolved: "Không xử lý được", cancelled: "Đã hủy" };
const quoteKinds = { labor: "Công", part: "Phụ tùng", travel: "Di chuyển", towing: "Kéo xe" };
const quoteStatuses = { proposed: "chờ điều phối", sent: "chờ khách", approved: "khách đã duyệt", rejected: "bị trả lại", superseded: "đã thay" };
const resolutions = { repair: "Sửa tại chỗ", tow: "Kéo xe", garage: "Chuyển xưởng", out_of_scope: "Ngoài phạm vi" };
const diagnosisCategories = { battery: "Ắc quy", tire: "Lốp", fuel: "Hết nhiên liệu", engine: "Động cơ", electrical: "Điện", lockout: "Khoá xe", accident: "Tai nạn", other: "Khác" };
const paymentStatuses = { none: "Chưa thu", pending: "Thu thiếu", paid: "Đã thu đủ", over: "Thu thừa — cần kiểm tra" };
const state = { token: null, me: null, tab: null, jobs: new Map(), branches: [], vans: [], stock: [] };
let page;
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const vnd = (n) => `${Number(n).toLocaleString("vi-VN")} đ`;
const time = (d) => new Date(d).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });
const mapLink = (lat, lon, label = "Bản đồ") => lat == null ? "" : `<a href="https://maps.apple.com/?q=${encodeURIComponent(lat + "," + lon)}" target="_blank" rel="noopener">${esc(label)}</a>`;
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
let toastTimer;
function toast(text, bad = false) { const t = $("#toast"); t.textContent = text; t.style.display = "block"; t.style.color = bad ? "var(--sos)" : ""; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.style.display = "none", 4000); }

async function api(method, path, body, raw) {
  const headers = state.token ? { authorization: `Bearer ${state.token}` } : {};
  if (body !== undefined && !raw) headers["content-type"] = "application/json";
  if (raw) headers["content-type"] = body.type || "image/jpeg";
  const res = await fetch(path, { method, headers, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  if (res.status === 401 && state.token) { signOut(); throw new Error("Phiên đăng nhập đã hết, vui lòng đăng nhập lại"); }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || `Lỗi máy chủ (${res.status})`);
  return data;
}
/** Runs an action from a button, shows its error, and re-renders. */
async function act(fn, done) { try { await fn(); if (done) toast(done); } catch (e) { toast(e.message, true); } render(); }

// --- sign in ---
const roleNames = { staff: "Điều phối", warehouse: "Thủ kho", technician: "Kỹ thuật viên", admin: "Quản trị" };
function renderLogin() {
  $("#app").innerHTML = `
    <div class="card" style="max-width:420px;margin:24px auto">
      <h2>Đăng nhập ${esc(page.title)}</h2>
      <p class="muted">Dùng email và mã đăng nhập một lần do quản trị viên cấp.</p>
      <form id="code-form"><input name="email" type="email" required placeholder="Email" autocomplete="username" style="flex:1 1 100%">
        <input name="code" required placeholder="Mã đăng nhập" autocomplete="one-time-code" style="flex:1 1 100%;text-transform:uppercase">
        <button class="primary" style="flex:1 1 100%">Đăng nhập</button></form>
      <details id="dev-login" hidden style="margin-top:16px"><summary class="muted">Máy chủ dev</summary>
        <form id="dev-form"><input name="email" type="email" required placeholder="Email" style="flex:1"><select name="role">${page.devRoles.map((r) => `<option value="${r}">${roleNames[r]}</option>`).join("")}</select><button>Đăng nhập dev</button></form>
      </details>
    </div>`;
  const submit = (id, path, read) => $(id).addEventListener("submit", (e) => { e.preventDefault(); act(async () => signedIn(await api("POST", path, read(new FormData(e.target))))); });
  submit("#code-form", "/auth/code", (f) => ({ email: f.get("email"), code: f.get("code") }));
  submit("#dev-form", "/auth/dev", (f) => ({ email: f.get("email"), role: f.get("role") }));
  // only offer dev sign-in when the server actually allows it
  fetch("/health").then((r) => r.json()).then((h) => { if (h.devLogin) $("#dev-login")?.removeAttribute("hidden"); }).catch(() => {});
}
// Each page keeps its own session, so one browser can have the console and the technician screen open as different people.
function signedIn(session) { state.token = session.token; store.set(`ivc-token-${page.key}`, session.token); start(); }
function signOut() { state.token = null; state.me = null; store.set(`ivc-token-${page.key}`, null); page.onSignOut?.(); stream?.abort(); state.jobs.clear(); render(); }

// --- live job updates: one server-sent event stream; reconnects after a drop ---
let stream;
async function follow() {
  stream?.abort();
  const controller = stream = new AbortController();
  while (!controller.signal.aborted && state.token) {
    try {
      const res = await fetch("/rescue/stream", { headers: { authorization: `Bearer ${state.token}` }, signal: controller.signal });
      if (!res.ok) throw new Error(String(res.status));
      $("#live").textContent = "trực tiếp"; $("#live").className = "on";
      const reader = res.body.getReader(), decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split("\n\n"); buffer = blocks.pop();
        for (const block of blocks) for (const line of block.split("\n")) if (line.startsWith("data: ")) {
          const msg = JSON.parse(line.slice(6));
          if (msg.notice) page.onNotice?.(msg); // a vehicle's bookings, quotes or service log changed
          else { state.jobs.set(msg.id, msg); renderLive(); }
        }
      }
    } catch (e) { if (controller.signal.aborted) return; }
    $("#live").textContent = "mất kết nối, đang thử lại…"; $("#live").className = "";
    await new Promise((r) => setTimeout(r, 5000));
    if (!controller.signal.aborted) await loadJobs().catch(() => {}); // catch up on anything missed while offline
  }
}

// --- data ---
async function loadJobs() { state.jobs = new Map((await api("GET", "/rescue/requests")).map((j) => [j.id, j])); }
async function start() {
  try { state.me = await api("GET", "/me"); } catch (e) { toast(e.message, true); return signOut(); }
  if (!page.roles.includes(state.me.role)) { toast(`Tài khoản này không dùng được trang ${page.title}`, true); return signOut(); }
  state.tab = page.tabs()[0]?.[0] ?? "main";
  await act(async () => { await loadJobs(); await page.load(); });
  follow();
}

// --- views ---
function jobCard(job, actions) {
  const v = job.rescueVehicle;
  return `<div class="card">
    <div class="row" style="margin:0;justify-content:space-between"><h2>${esc(problems[job.problem] ?? job.problem)} · ${esc(job.vehicle.plateNumber)}</h2><span class="badge s-${esc(job.status)}">${esc(statuses[job.status] ?? job.status)}</span></div>
    <div class="muted">${esc(job.vehicle.manufacturer)} ${esc(job.vehicle.model)} · gửi lúc ${time(job.createdAt)} · ước tính ${vnd(job.estimateVnd)}${job.branch ? ` · kéo về ${esc(job.branch.name)}` : ""}</div>
    <div class="muted">${job.latitude != null ? `Vị trí khách: ${mapLink(job.latitude, job.longitude, "mở bản đồ")}` : "Khách không chia sẻ vị trí"}${job.technician ? ` · KTV: ${esc(job.technician.displayName)}` : ""}${v ? ` · ${esc(v.name)} ${v.latitude != null ? `(${mapLink(v.latitude, v.longitude, "vị trí xe")}, ${time(v.locatedAt)})` : "(chưa có vị trí)"}` : ""}</div>
    ${job.diagnosis ? `<div class="muted">Chẩn đoán: ${esc(diagnosisCategories[job.diagnosis.category] ?? job.diagnosis.category)} — ${esc(job.diagnosis.note)} · ${esc(resolutions[job.diagnosis.resolution] ?? "")}${job.diagnosis.plateConfirmed === false ? " · biển số không khớp" : ""}${job.diagnosis.safetyNote ? ` · An toàn: ${esc(job.diagnosis.safetyNote)}` : ""}</div>` : ""}
    ${job.currentQuote ? `<h3>Báo giá v${job.currentQuote.version} (${esc(quoteStatuses[job.currentQuote.status] ?? job.currentQuote.status)})</h3>${job.currentQuote.lines.map((l) => `<div class="muted">${esc(quoteKinds[l.kind] ?? l.kind)}: ${esc(l.title)} × ${l.quantity} — ${vnd(l.quantity * l.unitPriceVnd)}</div>`).join("")}<div><b>Tổng: ${vnd(job.currentQuote.totalVnd)}</b>${job.currentQuote.decisionNote ? ` <span class="muted">· ${esc(job.currentQuote.decisionNote)}</span>` : ""}</div>` : ""}
    ${job.amountDueVnd || job.paidVnd ? `<div class="muted">Phải thu ${vnd(job.amountDueVnd)} · đã thu ${vnd(job.paidVnd)} · ${esc(paymentStatuses[job.paymentStatus] ?? job.paymentStatus)}</div>` : ""}
    ${job.parts.length ? `<h3>Phụ tùng</h3>${job.parts.map((p) => `<div class="muted">${esc(p.name)} × ${p.quantity} — ${vnd(p.totalVnd)}</div>`).join("")}<div><b>Cộng phụ tùng: ${vnd(job.partsTotalVnd)}</b></div>` : ""}
    ${job.photos.length ? `<h3>Ảnh hiện trường</h3><div class="photos" data-job="${esc(job.id)}">${job.photos.map((p) => `<img alt="Ảnh ${p.stage === "before" ? "hiện trạng" : p.stage === "after" ? "sau xử lý" : "hiện trường"} ${time(p.createdAt)}" data-photo="${esc(p.id)}">`).join("")}</div>` : ""}
    <details><summary class="muted">Dòng thời gian (${job.events.length})</summary>${job.events.map((e) => `<div class="muted">${time(e.occurredAt)} — ${esc(statuses[e.status] ?? e.status)}${e.note ? `: ${esc(e.note)}` : ""}</div>`).join("")}</details>
    ${actions}
  </div>`;
}

function render() {
  $("#logout").hidden = !state.me;
  if ($("#tabs") && !state.me) $("#tabs").innerHTML = "";
  const chip = $("#role"); // a page with a role chip shows the role there instead of after the name
  if (chip) chip.textContent = state.me ? roleNames[state.me.role] : "";
  $("#who").textContent = state.me ? `${state.me.displayName || state.me.email}${chip ? "" : ` · ${roleNames[state.me.role]}`}` : "";
  if (!state.me) { $("#live").textContent = ""; return renderLogin(); }
  const tabs = page.tabs(), nav = tabs.length > 1 ? `<nav>${tabs.map(([k, v]) => `<button data-tab="${k}" aria-pressed="${state.tab === k}">${v}</button>`).join("")}</nav>` : "";
  // Scrolling panes (data-scroll + id) keep their position across re-renders, so live updates don't jump the list.
  const scrolled = [...document.querySelectorAll("[data-scroll][id]")].map((el) => [el.id, el.scrollTop]);
  if ($("#tabs")) $("#tabs").innerHTML = nav; // a page can put its tabs in the header
  $("#app").innerHTML = `${$("#tabs") ? "" : nav}${page.views[state.tab]()}`;
  for (const [id, top] of scrolled) { const el = document.getElementById(id); if (el) el.scrollTop = top; }
  loadPhotos();
}

/** Live updates re-render too, but not while someone is typing in a form (they'd lose the text); the next action re-renders. */
function renderLive() { const el = document.activeElement; if (el?.closest?.("form") && el.value && ["INPUT", "SELECT"].includes(el.tagName)) return; render(); }

// Photos need the session header, so they are fetched and shown as blob URLs.
const photoCache = new Map();
function loadPhotos() {
  document.querySelectorAll("img[data-photo]").forEach(async (img) => {
    const job = img.closest("[data-job]").dataset.job, id = img.dataset.photo;
    try {
      if (!photoCache.has(id)) {
        const res = await fetch(`/rescue/requests/${job}/photos/${id}`, { headers: { authorization: `Bearer ${state.token}` } });
        if (!res.ok) return;
        photoCache.set(id, URL.createObjectURL(await res.blob()));
      }
      img.src = photoCache.get(id);
      img.onclick = () => window.open(img.src, "_blank");
    } catch {}
  });
}

// --- events (delegated, since views are re-rendered); the page handles its own buttons and forms ---
const formValues = (form) => Object.fromEntries([...new FormData(form)].filter(([, v]) => v !== ""));
function boot(definition) {
  page = definition;
  $("#logout").addEventListener("click", signOut);
  document.addEventListener("click", (e) => {
    const t = e.target.closest("button, input");
    if (!t) return;
    if (t.dataset.tab) state.tab = t.dataset.tab;
    page.onClick?.(t);
    if (t.dataset.tab) render();
  });
  document.addEventListener("submit", (e) => {
    if (e.target.id === "code-form" || e.target.id === "dev-form") return;
    e.preventDefault();
    page.onSubmit?.(e.target, formValues(e.target));
  });
  document.addEventListener("change", (e) => page.onChange?.(e.target));
  state.token = store.get(`ivc-token-${page.key}`);
  state.token ? start() : render();
}
