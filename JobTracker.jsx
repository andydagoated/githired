import { useState, useEffect, useMemo } from "react";

// ---- Status model -------------------------------------------------------
const STATUSES = [
  { key: "Interested",   label: "Interested",   color: "#6B6E73", order: 0 },
  { key: "Applied",      label: "Applied",      color: "#3A5A8C", order: 1 },
  { key: "Screening",    label: "Screening",    color: "#5A7BA6", order: 2 },
  { key: "Interviewing", label: "Interviewing", color: "#1F5C4A", order: 3 },
  { key: "Offer",        label: "Offer",        color: "#C08A2D", order: 4 },
  { key: "Closed",       label: "Closed",       color: "#9A4A38", order: 5 },
  { key: "Withdrawn",    label: "Withdrawn",    color: "#8A8D92", order: 6 },
];
const statusMeta = (k) => STATUSES.find((s) => s.key === k) || STATUSES[0];
const OPEN_KEYS = ["Interested", "Applied", "Screening", "Interviewing", "Offer"];

const STORE_KEY = "applications:v1";

// ---- Date helpers -------------------------------------------------------
const todayISO = () => new Date().toISOString().slice(0, 10);
const addDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
const fmtDate = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};
const daysUntil = (iso) => {
  if (!iso) return null;
  const a = new Date(iso + "T00:00:00");
  const b = new Date(todayISO() + "T00:00:00");
  return Math.round((a - b) / 86400000);
};
const uid = () => Math.random().toString(36).slice(2, 10);

// ---- Seed data (first run only; respects later deletions) ---------------
const seed = () => [
  {
    id: uid(),
    company: "Hillsdale High School",
    role: "Secondary Math Teacher (Leave-Cover)",
    location: "San Mateo, CA",
    status: "Applied",
    dateApplied: addDays(-8),
    nextAction: "Follow up on application + rec letters",
    nextActionDate: addDays(2),
    contact: "",
    link: "",
    comp: "",
    notes: "Cover letter sent with verified metrics. Rec letter requested from Prof. Manning.",
  },
  {
    id: uid(),
    company: "California Charter Schools Assoc. (CCSA)",
    role: "VP, Strategic Partnerships & Development",
    location: "California",
    status: "Interested",
    dateApplied: "",
    nextAction: "Read full JD; weigh fit vs. manager-level dev roles",
    nextActionDate: addDays(5),
    contact: "",
    link: "https://www.ccsa.org/about/careers",
    comp: "",
    notes: "Senior exec role — likely a stretch. Watch for Manager / Assoc. Director openings on the development side.",
  },
  {
    id: uid(),
    company: "Opportunity 180",
    role: "Senior Manager, Policy & Advocacy",
    location: "Las Vegas, NV",
    status: "Closed",
    dateApplied: "",
    nextAction: "",
    nextActionDate: "",
    contact: "",
    link: "",
    comp: "",
    notes: "Interviewer redirected toward a fellowship rather than advancing the role.",
  },
  {
    id: uid(),
    company: "Amplus Academy (Durango)",
    role: "Secondary Math Teacher",
    location: "Las Vegas, NV",
    status: "Withdrawn",
    dateApplied: "",
    nextAction: "",
    nextActionDate: "",
    contact: "",
    link: "",
    comp: "",
    notes: "Declined offer after financial comparison — Bay Area move viable on a cash basis.",
  },
];

const blank = () => ({
  id: uid(),
  company: "",
  role: "",
  location: "",
  status: "Interested",
  dateApplied: "",
  nextAction: "",
  nextActionDate: "",
  contact: "",
  link: "",
  comp: "",
  notes: "",
});

// =========================================================================
export default function JobTracker() {
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState("Open");
  const [sort, setSort] = useState("action");
  const [editing, setEditing] = useState(null); // record being edited/added
  const [saveState, setSaveState] = useState("idle");

  // Load from persistent storage on mount
  useEffect(() => {
    (async () => {
      try {
        const res = await window.storage.get(STORE_KEY);
        const parsed = res ? JSON.parse(res.value) : null;
        if (parsed && Array.isArray(parsed.items)) {
          setItems(parsed.items);
        } else {
          const s = seed();
          setItems(s);
          await window.storage.set(STORE_KEY, JSON.stringify({ items: s }));
        }
      } catch {
        const s = seed();
        setItems(s);
        try { await window.storage.set(STORE_KEY, JSON.stringify({ items: s })); } catch {}
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  const persist = async (next) => {
    setItems(next);
    setSaveState("saving");
    try {
      await window.storage.set(STORE_KEY, JSON.stringify({ items: next }));
      setSaveState("saved");
      setTimeout(() => setSaveState("idle"), 1200);
    } catch {
      setSaveState("error");
    }
  };

  const upsert = (rec) => {
    const exists = items.some((i) => i.id === rec.id);
    const next = exists ? items.map((i) => (i.id === rec.id ? rec : i)) : [rec, ...items];
    persist(next);
    setEditing(null);
  };
  const remove = (id) => persist(items.filter((i) => i.id !== id));

  // Derived: counts, attention list, visible list
  const counts = useMemo(() => {
    const c = {};
    STATUSES.forEach((s) => (c[s.key] = 0));
    items.forEach((i) => (c[i.status] = (c[i.status] || 0) + 1));
    return c;
  }, [items]);

  const openCount = OPEN_KEYS.reduce((n, k) => n + (counts[k] || 0), 0);

  const attention = useMemo(() => {
    return items
      .filter((i) => i.nextAction && i.nextActionDate && OPEN_KEYS.includes(i.status))
      .map((i) => ({ ...i, d: daysUntil(i.nextActionDate) }))
      .filter((i) => i.d !== null && i.d <= 7)
      .sort((a, b) => a.d - b.d);
  }, [items]);

  const visible = useMemo(() => {
    let list = items;
    if (filter === "Open") list = items.filter((i) => OPEN_KEYS.includes(i.status));
    else if (filter !== "All") list = items.filter((i) => i.status === filter);

    const byAction = (a, b) => {
      const da = a.nextActionDate ? daysUntil(a.nextActionDate) : Infinity;
      const db = b.nextActionDate ? daysUntil(b.nextActionDate) : Infinity;
      return da - db;
    };
    const sorters = {
      action: byAction,
      stage: (a, b) => statusMeta(a.status).order - statusMeta(b.status).order,
      company: (a, b) => a.company.localeCompare(b.company),
      applied: (a, b) => (b.dateApplied || "").localeCompare(a.dateApplied || ""),
    };
    return [...list].sort(sorters[sort] || byAction);
  }, [items, filter, sort]);

  const exportCSV = () => {
    const cols = ["company","role","location","status","dateApplied","nextAction","nextActionDate","contact","comp","link","notes"];
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [cols.join(",")].concat(items.map((i) => cols.map((c) => esc(i[c])).join(",")));
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `job-pipeline-${todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="jt-root">
      <style>{CSS}</style>

      <header className="jt-head">
        <div className="jt-head-l">
          <div className="jt-kicker">Recruiting pipeline</div>
          <h1 className="jt-title">Application Ledger</h1>
        </div>
        <div className="jt-head-r">
          <div className="jt-savebadge" data-state={saveState}>
            {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : saveState === "error" ? "Save failed" : "Auto-saved"}
          </div>
          <button className="jt-btn jt-btn-primary" onClick={() => setEditing(blank())}>+ Add application</button>
        </div>
      </header>

      {/* Pipeline bar */}
      <section className="jt-pipe">
        {STATUSES.filter((s) => OPEN_KEYS.includes(s.key)).map((s) => (
          <button
            key={s.key}
            className="jt-pipe-cell"
            onClick={() => setFilter(s.key)}
            style={{ borderTopColor: s.color }}
          >
            <span className="jt-pipe-n" style={{ color: s.color }}>{counts[s.key] || 0}</span>
            <span className="jt-pipe-l">{s.label}</span>
          </button>
        ))}
        <div className="jt-pipe-cell jt-pipe-total">
          <span className="jt-pipe-n">{openCount}</span>
          <span className="jt-pipe-l">Open total</span>
        </div>
      </section>

      {/* Attention strip */}
      {attention.length > 0 && (
        <section className="jt-attn">
          <div className="jt-attn-h">Needs attention</div>
          <ul className="jt-attn-list">
            {attention.map((i) => {
              const overdue = i.d < 0;
              const today = i.d === 0;
              return (
                <li key={i.id} className="jt-attn-item" onClick={() => setEditing(i)}>
                  <span className={"jt-attn-when " + (overdue ? "is-over" : today ? "is-today" : "is-soon")}>
                    {overdue ? `${Math.abs(i.d)}d overdue` : today ? "Today" : `in ${i.d}d`}
                  </span>
                  <span className="jt-attn-co">{i.company}</span>
                  <span className="jt-attn-act">{i.nextAction}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Toolbar */}
      <section className="jt-tools">
        <div className="jt-chips">
          {["Open", "All", ...STATUSES.map((s) => s.key)].map((k) => {
            const n = k === "Open" ? openCount : k === "All" ? items.length : counts[k] || 0;
            return (
              <button
                key={k}
                className={"jt-chip " + (filter === k ? "is-on" : "")}
                onClick={() => setFilter(k)}
              >
                {k} <span className="jt-chip-n">{n}</span>
              </button>
            );
          })}
        </div>
        <div className="jt-tools-r">
          <label className="jt-sort">
            Sort
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="action">Next action (soonest)</option>
              <option value="stage">Stage</option>
              <option value="company">Company A–Z</option>
              <option value="applied">Recently applied</option>
            </select>
          </label>
          <button className="jt-btn jt-btn-ghost" onClick={exportCSV}>Export CSV</button>
        </div>
      </section>

      {/* Table / cards */}
      {!loaded ? (
        <div className="jt-empty">Loading your pipeline…</div>
      ) : visible.length === 0 ? (
        <div className="jt-empty">
          Nothing here yet. {filter !== "All" && filter !== "Open" ? "Try a different filter, or add one." : "Add your first application to start tracking."}
        </div>
      ) : (
        <div className="jt-table" role="table">
          <div className="jt-tr jt-thead" role="row">
            <div className="jt-th c-co">Company / Role</div>
            <div className="jt-th c-st">Stage</div>
            <div className="jt-th c-ap">Applied</div>
            <div className="jt-th c-na">Next action</div>
            <div className="jt-th c-x"></div>
          </div>
          {visible.map((i) => {
            const m = statusMeta(i.status);
            const d = i.nextActionDate ? daysUntil(i.nextActionDate) : null;
            const flag = d === null ? "" : d < 0 ? "is-over" : d <= 2 ? "is-soon" : "";
            return (
              <div className="jt-tr" role="row" key={i.id} onClick={() => setEditing(i)}>
                <div className="jt-td c-co" data-label="Company / Role">
                  <div className="jt-co">{i.company || "Untitled"}</div>
                  <div className="jt-ro">{i.role}{i.location ? ` · ${i.location}` : ""}</div>
                </div>
                <div className="jt-td c-st" data-label="Stage">
                  <span className="jt-pill" style={{ color: m.color, borderColor: m.color }}>{m.label}</span>
                </div>
                <div className="jt-td c-ap jt-mono" data-label="Applied">{i.dateApplied ? fmtDate(i.dateApplied) : "—"}</div>
                <div className="jt-td c-na" data-label="Next action">
                  {i.nextAction ? (
                    <>
                      <span className="jt-na-txt">{i.nextAction}</span>
                      {i.nextActionDate && (
                        <span className={"jt-na-date " + flag}>{fmtDate(i.nextActionDate)}</span>
                      )}
                    </>
                  ) : (
                    <span className="jt-muted">—</span>
                  )}
                </div>
                <div className="jt-td c-x" data-label="">
                  <button
                    className="jt-del"
                    title="Delete"
                    onClick={(e) => { e.stopPropagation(); remove(i.id); }}
                  >×</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <footer className="jt-foot">
        {items.length} application{items.length === 1 ? "" : "s"} tracked · data is saved privately to this app
      </footer>

      {editing && (
        <EditPanel
          record={editing}
          onCancel={() => setEditing(null)}
          onSave={upsert}
          onDelete={editing && items.some((i) => i.id === editing.id) ? () => { remove(editing.id); setEditing(null); } : null}
        />
      )}
    </div>
  );
}

// ---- Edit / add panel ---------------------------------------------------
function EditPanel({ record, onCancel, onSave, onDelete }) {
  const [r, setR] = useState(record);
  const set = (k) => (e) => setR({ ...r, [k]: e.target.value });
  const isNew = !onDelete;

  return (
    <div className="jt-overlay" onClick={onCancel}>
      <div className="jt-panel" onClick={(e) => e.stopPropagation()}>
        <div className="jt-panel-h">
          <h2>{isNew ? "Add application" : "Edit application"}</h2>
          <button className="jt-x" onClick={onCancel}>×</button>
        </div>

        <div className="jt-grid">
          <Field label="Company / Organization" wide>
            <input value={r.company} onChange={set("company")} placeholder="e.g. Hillsdale High School" autoFocus />
          </Field>
          <Field label="Role" wide>
            <input value={r.role} onChange={set("role")} placeholder="e.g. Secondary Math Teacher" />
          </Field>
          <Field label="Location">
            <input value={r.location} onChange={set("location")} placeholder="City, State" />
          </Field>
          <Field label="Stage">
            <select value={r.status} onChange={set("status")}>
              {STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </Field>
          <Field label="Date applied">
            <input type="date" value={r.dateApplied} onChange={set("dateApplied")} />
          </Field>
          <Field label="Contact">
            <input value={r.contact} onChange={set("contact")} placeholder="Recruiter / referral" />
          </Field>
          <Field label="Next action" wide>
            <input value={r.nextAction} onChange={set("nextAction")} placeholder="e.g. Follow up on rec letters" />
          </Field>
          <Field label="Next action date">
            <input type="date" value={r.nextActionDate} onChange={set("nextActionDate")} />
          </Field>
          <Field label="Comp / notes on pay">
            <input value={r.comp} onChange={set("comp")} placeholder="e.g. $78–86k" />
          </Field>
          <Field label="Posting link" wide>
            <input value={r.link} onChange={set("link")} placeholder="https://" />
          </Field>
          <Field label="Notes" wide>
            <textarea value={r.notes} onChange={set("notes")} rows={3} placeholder="Anything worth remembering" />
          </Field>
        </div>

        <div className="jt-panel-f">
          {onDelete && <button className="jt-btn jt-btn-danger" onClick={onDelete}>Delete</button>}
          <div className="jt-spacer" />
          <button className="jt-btn jt-btn-ghost" onClick={onCancel}>Cancel</button>
          <button className="jt-btn jt-btn-primary" onClick={() => onSave(r)} disabled={!r.company.trim()}>
            {isNew ? "Add" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, wide, children }) {
  return (
    <label className={"jt-field " + (wide ? "wide" : "")}>
      <span className="jt-field-l">{label}</span>
      {children}
    </label>
  );
}

// ---- Styles -------------------------------------------------------------
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=Inter:wght@400;500;600&family=Space+Mono:wght@400;700&display=swap');

.jt-root{
  --paper:#F3F2EC; --ink:#17191C; --ink2:#4A4D52; --muted:#83868B;
  --line:#DEDCD3; --line2:#E9E7DF; --card:#FBFAF6;
  --pine:#1F5C4A; --rust:#B8482E; --amber:#B5822A;
  font-family:'Inter',system-ui,sans-serif; color:var(--ink);
  background:var(--paper); padding:26px clamp(14px,4vw,40px) 60px;
  min-height:100%; box-sizing:border-box; -webkit-font-smoothing:antialiased;
}
.jt-root *{box-sizing:border-box}

.jt-head{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:22px}
.jt-kicker{font-family:'Space Mono',monospace;font-size:11px;letter-spacing:.22em;text-transform:uppercase;color:var(--pine);margin-bottom:4px}
.jt-title{font-family:'Space Grotesk',sans-serif;font-weight:600;font-size:clamp(26px,4vw,38px);letter-spacing:-.02em;margin:0;line-height:1}
.jt-head-r{display:flex;align-items:center;gap:12px}
.jt-savebadge{font-family:'Space Mono',monospace;font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);padding:3px 8px;border:1px solid var(--line);border-radius:100px}
.jt-savebadge[data-state="saved"]{color:var(--pine);border-color:var(--pine)}
.jt-savebadge[data-state="error"]{color:var(--rust);border-color:var(--rust)}

.jt-btn{font-family:'Space Grotesk',sans-serif;font-weight:500;font-size:13.5px;padding:9px 15px;border-radius:8px;border:1px solid transparent;cursor:pointer;transition:.15s}
.jt-btn-primary{background:var(--ink);color:var(--paper)}
.jt-btn-primary:hover{background:var(--pine)}
.jt-btn-primary:disabled{opacity:.4;cursor:not-allowed}
.jt-btn-ghost{background:transparent;border-color:var(--line);color:var(--ink2)}
.jt-btn-ghost:hover{border-color:var(--ink2)}
.jt-btn-danger{background:transparent;border-color:var(--rust);color:var(--rust)}
.jt-btn-danger:hover{background:var(--rust);color:#fff}

/* pipeline */
.jt-pipe{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin-bottom:18px}
.jt-pipe-cell{background:var(--card);border:1px solid var(--line);border-top:3px solid var(--line);border-radius:9px;padding:12px 10px 10px;text-align:left;cursor:pointer;transition:.15s;display:flex;flex-direction:column;gap:2px}
.jt-pipe-cell:hover{transform:translateY(-1px);box-shadow:0 4px 14px rgba(23,25,28,.06)}
.jt-pipe-total{cursor:default;border-top-color:var(--ink)}
.jt-pipe-total:hover{transform:none;box-shadow:none}
.jt-pipe-n{font-family:'Space Grotesk',sans-serif;font-weight:600;font-size:24px;line-height:1;color:var(--ink)}
.jt-pipe-l{font-size:11px;color:var(--muted);letter-spacing:.02em}

/* attention */
.jt-attn{background:var(--card);border:1px solid var(--line);border-radius:11px;padding:14px 16px;margin-bottom:20px}
.jt-attn-h{font-family:'Space Mono',monospace;font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:var(--rust);margin-bottom:9px}
.jt-attn-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
.jt-attn-item{display:flex;align-items:baseline;gap:12px;padding:6px 8px;margin:0 -8px;border-radius:6px;cursor:pointer}
.jt-attn-item:hover{background:var(--line2)}
.jt-attn-when{font-family:'Space Mono',monospace;font-size:11px;font-weight:700;min-width:78px;letter-spacing:.02em}
.jt-attn-when.is-over{color:var(--rust)}
.jt-attn-when.is-today{color:var(--amber)}
.jt-attn-when.is-soon{color:var(--pine)}
.jt-attn-co{font-weight:600;font-size:13.5px;white-space:nowrap}
.jt-attn-act{color:var(--ink2);font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

/* toolbar */
.jt-tools{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:12px}
.jt-chips{display:flex;flex-wrap:wrap;gap:6px}
.jt-chip{font-family:'Inter';font-size:12.5px;font-weight:500;color:var(--ink2);background:transparent;border:1px solid var(--line);border-radius:100px;padding:5px 11px;cursor:pointer;transition:.12s}
.jt-chip:hover{border-color:var(--ink2)}
.jt-chip.is-on{background:var(--ink);color:var(--paper);border-color:var(--ink)}
.jt-chip-n{font-family:'Space Mono',monospace;font-size:11px;opacity:.7;margin-left:2px}
.jt-tools-r{display:flex;align-items:center;gap:10px}
.jt-sort{font-size:12px;color:var(--muted);display:flex;align-items:center;gap:6px}
.jt-sort select,.jt-field select,.jt-field input,.jt-field textarea{font-family:'Inter';font-size:13px;color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:7px;padding:7px 9px}
.jt-sort select{cursor:pointer}

/* table */
.jt-table{border:1px solid var(--line);border-radius:11px;overflow:hidden;background:var(--card)}
.jt-tr{display:grid;grid-template-columns:2.4fr 1fr .9fr 2.1fr 40px;align-items:center;gap:12px;padding:12px 16px;border-top:1px solid var(--line2);cursor:pointer;transition:background .12s}
.jt-tr:not(.jt-thead):hover{background:var(--line2)}
.jt-thead{background:transparent;border-top:none;cursor:default;padding-top:11px;padding-bottom:11px}
.jt-thead:hover{background:transparent}
.jt-th{font-family:'Space Mono',monospace;font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}
.jt-co{font-family:'Space Grotesk',sans-serif;font-weight:600;font-size:14.5px;letter-spacing:-.01em}
.jt-ro{font-size:12.5px;color:var(--ink2);margin-top:1px}
.jt-mono{font-family:'Space Mono',monospace;font-size:12px;color:var(--ink2)}
.jt-pill{display:inline-block;font-size:11.5px;font-weight:600;padding:2px 9px;border:1px solid;border-radius:100px;background:transparent}
.jt-na-txt{font-size:13px;display:block;line-height:1.3}
.jt-na-date{font-family:'Space Mono',monospace;font-size:11px;color:var(--muted)}
.jt-na-date.is-soon{color:var(--pine);font-weight:700}
.jt-na-date.is-over{color:var(--rust);font-weight:700}
.jt-muted{color:var(--muted)}
.jt-del{font-size:18px;line-height:1;color:var(--muted);background:transparent;border:none;cursor:pointer;width:26px;height:26px;border-radius:6px;opacity:0;transition:.12s}
.jt-tr:hover .jt-del{opacity:1}
.jt-del:hover{background:var(--rust);color:#fff}

.jt-empty{border:1px dashed var(--line);border-radius:11px;padding:40px;text-align:center;color:var(--muted);font-size:14px;background:var(--card)}
.jt-foot{margin-top:16px;font-family:'Space Mono',monospace;font-size:11px;color:var(--muted);letter-spacing:.02em}

/* overlay + panel */
.jt-overlay{position:fixed;inset:0;background:rgba(23,25,28,.42);display:flex;align-items:flex-start;justify-content:center;padding:40px 16px;z-index:50;overflow-y:auto}
.jt-panel{background:var(--paper);border-radius:14px;width:min(640px,100%);box-shadow:0 24px 60px rgba(0,0,0,.28);overflow:hidden}
.jt-panel-h{display:flex;justify-content:space-between;align-items:center;padding:18px 20px;border-bottom:1px solid var(--line)}
.jt-panel-h h2{font-family:'Space Grotesk',sans-serif;font-weight:600;font-size:18px;margin:0}
.jt-x{font-size:24px;line-height:1;background:transparent;border:none;color:var(--muted);cursor:pointer}
.jt-x:hover{color:var(--ink)}
.jt-grid{display:grid;grid-template-columns:1fr 1fr;gap:13px;padding:20px}
.jt-field{display:flex;flex-direction:column;gap:5px}
.jt-field.wide{grid-column:1/-1}
.jt-field-l{font-family:'Space Mono',monospace;font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.jt-field input,.jt-field select,.jt-field textarea{width:100%}
.jt-field input:focus,.jt-field select:focus,.jt-field textarea:focus,.jt-sort select:focus{outline:2px solid var(--pine);outline-offset:1px;border-color:var(--pine)}
.jt-field textarea{resize:vertical;font-family:'Inter'}
.jt-panel-f{display:flex;align-items:center;gap:10px;padding:16px 20px;border-top:1px solid var(--line)}
.jt-spacer{flex:1}

@media (max-width:760px){
  .jt-pipe{grid-template-columns:repeat(3,1fr)}
  .jt-thead{display:none}
  .jt-tr{grid-template-columns:1fr;gap:6px;position:relative}
  .jt-td{display:flex;justify-content:space-between;gap:14px}
  .jt-td[data-label]::before{content:attr(data-label);font-family:'Space Mono',monospace;font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
  .jt-td.c-co{flex-direction:column;align-items:flex-start}
  .jt-td.c-co::before{display:none}
  .jt-td.c-x{position:absolute;top:10px;right:10px}
  .jt-td.c-x::before{display:none}
  .jt-del{opacity:1}
  .jt-grid{grid-template-columns:1fr}
}
@media (prefers-reduced-motion:reduce){.jt-root *{transition:none!important}}
`;
