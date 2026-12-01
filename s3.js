const CLASSES = ["7A", "7B", "7C", "7D"];   // change class names here
const KINDS = {
  homework: { label: "Homework", opts: ["Done", "Late", "Partial", "Not done"] },
  exam:     { label: "Exam marks", num: true },
  activity: { label: "Daily activity" },
  behavior: { label: "Behavior", opts: ["Excellent", "Good", "Needs improvement", "Bad"] }
};

const $ = s => document.querySelector(s);
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
let items = read("items", {}), queue = read("queue", {}), since = read("since", 0);
let cls = CLASSES[0], openStudent = null, kind = "homework";
let online = navigator.onLine, syncing = false, timer, pendingRender = false;

const persist = () => {
  localStorage.setItem("items", JSON.stringify(items));
  localStorage.setItem("queue", JSON.stringify(queue));
  localStorage.setItem("since", since);
};
const uid = () => crypto.randomUUID ? crypto.randomUUID()
  : Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- saving & syncing ---------- */
function save(it) {
  it.updated_at = Date.now();
  items[it.id] = it;
  queue[it.id] = it;
  persist(); status();
  clearTimeout(timer);
  timer = setTimeout(sync, 400);
}

async function sync() {
  if (syncing) return;
  syncing = true;
  const pushed = Object.values(queue).map(x => ({ ...x }));
  try {
    const r = await fetch("/api/sync", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ since, changes: pushed })
    });
    if (!r.ok) throw new Error("server");
    const d = await r.json();
    pushed.forEach(p => {
      if (queue[p.id] && queue[p.id].updated_at === p.updated_at) delete queue[p.id];
    });
    let changed = false;
    d.items.forEach(s => {
      const q = queue[s.id];
      if (q && q.updated_at > s.updated_at) return;
      const cur = items[s.id];
      if (!cur || cur.updated_at !== s.updated_at || !!cur.deleted !== !!s.deleted) {
        items[s.id] = s; changed = true;
      }
    });
    since = d.seq; online = true; persist(); status();
    if (pushed.length) toast("Saved successfully");
    if (changed) softRender();
  } catch (e) { online = false; status(); }
  syncing = false;
  if (online && Object.keys(queue).length) setTimeout(sync, 300);
}

function status() {
  const n = Object.keys(queue).length, s = $("#status");
  if (!online) { s.className = "pill off"; s.textContent = `● Offline – saved on phone${n ? " (" + n + ")" : ""}`; }
  else if (n) { s.className = "pill wait"; s.textContent = "● Saving…"; }
  else { s.className = "pill ok"; s.textContent = "● All saved"; }
}

let tt;
function toast(msg) {
  const t = $("#toast"); t.textContent = "✓ " + msg; t.classList.add("show");
  clearTimeout(tt); tt = setTimeout(() => t.classList.remove("show"), 1500);
}

/* ---------- data helpers ---------- */
const studentsIn = c => Object.values(items)
  .filter(i => i.kind === "student" && !i.deleted && i.data.class === c)
  .sort((a, b) => (a.data.name || "").localeCompare(b.data.name || ""));

const recordsOf = (sid, type) => Object.values(items)
  .filter(i => i.kind === "record" && !i.deleted && i.data.student === sid && i.data.type === type)
  .sort((a, b) => (b.data.date || "").localeCompare(a.data.date || "") || b.updated_at - a.updated_at);

/* ---------- screens ---------- */
function render() {
  pendingRender = false;
  $("#tabs").innerHTML = CLASSES.map(c =>
    `<button class="${c === cls ? "on" : ""}" data-a="cls" data-c="${esc(c)}">${esc(c)}</button>`).join("");
  const app = $("#app");
  const st = openStudent && items[openStudent];
  if (st && !st.deleted) return renderStudent(app, st);
  openStudent = null;
  const list = studentsIn(cls);
  app.innerHTML = `
    <div class="row">
      <input id="newName" dir="auto" placeholder="New student name in ${esc(cls)}">
      <button data-a="addStudent">Add</button>
    </div>
    <div class="muted">${list.length} students</div>
    ${list.map(s => `
      <div class="card">
        <input class="nm" dir="auto" data-id="${s.id}" value="${esc(s.data.name)}">
        <button class="ghost" data-a="open" data-id="${s.id}">Open</button>
        <button class="del" data-a="delStudent" data-id="${s.id}">✕</button>
      </div>`).join("")}`;
}

function renderStudent(app, st) {
  const K = KINDS[kind], recs = recordsOf(st.id, kind);
  let sum = "";
  if (K.num) {
    const m = recs.map(r => parseFloat(r.data.value)).filter(x => !isNaN(x));
    sum = `<div class="sum">Average: ${m.length ? (m.reduce((a, b) => a + b, 0) / m.length).toFixed(1) : "-"} (${m.length} exams)</div>`;
  } else if (K.opts) {
    sum = `<div class="muted">${K.opts.map(o => o + ": " + recs.filter(r => r.data.value === o).length).join(" · ")}</div>`;
  }
  app.innerHTML = `
    <button class="ghost" data-a="back">← Back to ${esc(st.data.class)}</button>
    <h2 dir="auto">${esc(st.data.name)}</h2>
    <div class="kinds">${Object.keys(KINDS).map(k =>
      `<button class="${k === kind ? "on" : ""}" data-a="kind" data-k="${k}">${KINDS[k].label}</button>`).join("")}</div>
    <button data-a="addRec" style="width:100%;margin-bottom:8px">+ Add ${K.label}</button>
    ${sum}
    ${recs.map(r => `
      <div class="card rec">
        <div class="line">
          <input type="date" class="f" data-id="${r.id}" data-f="date" value="${esc(r.data.date)}">
          <button class="del" data-a="delRec" data-id="${r.id}">✕</button>
        </div>
        <input class="f" dir="auto" data-id="${r.id}" data-f="title" placeholder="Title / topic" value="${esc(r.data.title)}">
        ${K.opts
          ? `<select class="f" data-id="${r.id}" data-f="value">${K.opts.map(o =>
              `<option ${o === r.data.value ? "selected" : ""}>${o}</option>`).join("")}</select>`
          : K.num
          ? `<input class="f" type="number" inputmode="decimal" data-id="${r.id}" data-f="value" placeholder="Mark" value="${esc(r.data.value)}">`
          : ""}
        <input class="f" dir="auto" data-id="${r.id}" data-f="note" placeholder="Note" value="${esc(r.data.note)}">
      </div>`).join("")}`;
}

function softRender() {
  const a = document.activeElement;
  if (a && a.closest("#app") && /INPUT|SELECT/.test(a.tagName)) pendingRender = true;
  else render();
}

/* ---------- events ---------- */
document.addEventListener("input", e => {
  const t = e.target, it = items[t.dataset.id];
  if (!it) return;
  if (t.classList.contains("nm")) { it.data.name = t.value; save(it); }
  else if (t.classList.contains("f")) { it.data[t.dataset.f] = t.value; save(it); }
});

document.addEventListener("focusout", () => {
  if (pendingRender) setTimeout(() => { if (pendingRender) softRender(); }, 300);
});

document.addEventListener("click", e => {
  const b = e.target.closest("[data-a]");
  if (!b) return;
  const a = b.dataset.a, id = b.dataset.id;
  if (a === "cls") { cls = b.dataset.c; openStudent = null; render(); }
  else if (a === "addStudent") {
    const n = $("#newName").value.trim();
    if (!n) return;
    save({ id: uid(), kind: "student", data: { class: cls, name: n }, deleted: 0 });
    render();
  }
  else if (a === "open") { openStudent = id; kind = "homework"; render(); }
  else if (a === "back") { openStudent = null; render(); }
  else if (a === "kind") { kind = b.dataset.k; render(); }
  else if (a === "addRec") {
    const K = KINDS[kind];
    save({ id: uid(), kind: "record", deleted: 0, data: {
      student: openStudent, type: kind, date: today(), title: "",
      value: K.opts ? K.opts[0] : "", note: "" } });
    render();
  }
  else if (a === "delStudent" || a === "delRec") {
    if (!confirm("Delete? (a copy stays in the backups)")) return;
    items[id].deleted = 1; save(items[id]); render();
  }
});

window.addEventListener("online", () => { online = true; status(); sync(); });
window.addEventListener("offline", () => { online = false; status(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) sync(); });

render(); status(); sync();
setInterval(sync, 5000);