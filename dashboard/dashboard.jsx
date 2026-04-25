import { useState, useEffect, useCallback } from "react";

// ─── Mock Supabase client (replace with real @supabase/supabase-js) ─────────
const mockUser = { id: "demo-user-123", email: "founder@mycompany.com" };
const mockLeads = [
  { id: "1", title: "We're drowning in spreadsheets for client reporting — need automation ASAP", subreddit: "entrepreneur", ai_score: 94, pain_points: ["manual reporting", "client management", "time waste"], suggested_reply: "Hey! This is exactly the problem we solve. Our tool auto-generates client reports from your existing data. What type of reports are you creating most often?", url: "https://reddit.com/r/entrepreneur/example1", source: "reddit", created_at: new Date().toISOString() },
  { id: "2", title: "Anyone know a good tool for tracking SaaS metrics without paying Mixpanel prices?", subreddit: "SaaS", ai_score: 87, pain_points: ["cost sensitivity", "analytics", "SaaS metrics"], suggested_reply: "Great question! A lot of early-stage founders use [your tool] as a Mixpanel alternative — full event tracking at a fraction of the cost. Happy to share a comparison if useful?", url: "https://reddit.com/r/SaaS/example2", source: "reddit", created_at: new Date(Date.now() - 3600000).toISOString() },
  { id: "3", title: "Our sales team keeps dropping leads because we don't have a proper CRM. Budget: ~$50/mo", subreddit: "sales", ai_score: 81, pain_points: ["lead management", "CRM needed", "defined budget"], suggested_reply: "That budget is realistic for a solid CRM! Key questions: how many users and do you need email automation built-in? That narrows it down significantly.", url: "https://reddit.com/r/sales/example3", source: "hackernews", created_at: new Date(Date.now() - 7200000).toISOString() },
  { id: "4", title: "What's the best way to do B2B outreach without being marked as spam in 2025?", subreddit: "b2b", ai_score: 73, pain_points: ["deliverability", "outreach", "spam issues"], suggested_reply: "The key shift is warm outreach via communities vs cold email — much better response rates. Want me to break down the approach that's been working for our users?", url: "https://reddit.com/r/b2b/example4", source: "reddit", created_at: new Date(Date.now() - 14400000).toISOString() },
  { id: "5", title: "Looking for recommendations on project management for a remote team of 15", subreddit: "remote", ai_score: 68, pain_points: ["remote work", "team management", "tool search"], suggested_reply: "For a 15-person remote team, the async-first tools work best. What's the biggest friction point — task visibility, communication overhead, or time-zone coordination?", url: "https://reddit.com/r/remote/example5", source: "reddit", created_at: new Date(Date.now() - 86400000).toISOString() },
];

// ─── Components ──────────────────────────────────────────────────────────────

const ScoreBadge = ({ score }) => {
  const color = score >= 85 ? "#00ff88" : score >= 70 ? "#00e5ff" : "#fbbf24";
  return (
    <div style={{
      width: 52, height: 52, border: `2px solid ${color}`,
      display: "flex", flexDirection: "column", alignItems: "center",
      justifyContent: "center", flexShrink: 0,
      background: `${color}10`
    }}>
      <span style={{ fontFamily: "'Syne', sans-serif", fontSize: 18, fontWeight: 800, color, lineHeight: 1 }}>{score}</span>
      <span style={{ fontSize: 8, color: "#475569", letterSpacing: "0.1em" }}>SCORE</span>
    </div>
  );
};

const Tag = ({ label, color = "#00e5ff" }) => (
  <span style={{
    background: `${color}10`, border: `1px solid ${color}25`,
    color, fontSize: 10, padding: "2px 8px", letterSpacing: "0.08em", borderRadius: 2
  }}>{label}</span>
);

const Spinner = () => (
  <div style={{
    width: 20, height: 20, border: "2px solid #141e30",
    borderTopColor: "#00e5ff", borderRadius: "50%",
    animation: "spin 0.8s linear infinite",
  }} />
);

// ─── Main Dashboard ───────────────────────────────────────────────────────────
export default function Dashboard() {
  const [tab, setTab] = useState("scan");
  const [keyword, setKeyword] = useState("");
  const [icp, setIcp] = useState("");
  const [scanning, setScanning] = useState(false);
  const [leads, setLeads] = useState([]);
  const [savedLeads, setSavedLeads] = useState(mockLeads);
  const [credits, setCredits] = useState(47);
  const [plan, setPlan] = useState("starter");
  const [expandedLead, setExpandedLead] = useState(null);
  const [filterScore, setFilterScore] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [copySuccess, setCopySuccess] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const runScan = async () => {
    if (!keyword.trim() || credits < 1) return;
    setScanning(true);
    setLeads([]);

    // Simulate API call with streaming-like reveal
    await new Promise(r => setTimeout(r, 2000));

    const results = mockLeads.filter(l => l.ai_score >= 60).slice(0, 4);
    for (let i = 0; i < results.length; i++) {
      await new Promise(r => setTimeout(r, 300));
      setLeads(prev => [...prev, results[i]]);
    }

    setCredits(c => c - 1);
    setScanning(false);
    showToast(`Found ${results.length} qualified leads!`);
  };

  const copyReply = (id, text) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopySuccess(id);
      setTimeout(() => setCopySuccess(null), 2000);
      showToast("Reply copied to clipboard!");
    });
  };

  const filteredLeads = savedLeads
    .filter(l => l.ai_score >= filterScore)
    .filter(l => !searchQuery || l.title.toLowerCase().includes(searchQuery.toLowerCase()) || l.subreddit?.toLowerCase().includes(searchQuery.toLowerCase()));

  const avgScore = Math.round(savedLeads.reduce((a, b) => a + b.ai_score, 0) / savedLeads.length);

  const S = {
    root: { fontFamily: "'JetBrains Mono', monospace", background: "#04080f", minHeight: "100vh", color: "#e8f4f8", display: "flex", flexDirection: "column" },
    topbar: { background: "#080d18", borderBottom: "1px solid #141e30", padding: "0 24px", display: "flex", alignItems: "center", height: 56, gap: 24, flexShrink: 0 },
    logo: { fontFamily: "'Syne', sans-serif", fontWeight: 800, fontSize: 18, color: "#e8f4f8", display: "flex", alignItems: "center", gap: 8 },
    logoDot: { width: 7, height: 7, background: "#00e5ff", borderRadius: "50%", boxShadow: "0 0 8px rgba(0,229,255,0.8)" },
    tabRow: { display: "flex", gap: 0, borderBottom: "1px solid #141e30", flexShrink: 0, background: "#04080f" },
    tabBtn: (active) => ({
      background: "none", border: "none", borderBottom: `2px solid ${active ? "#00e5ff" : "transparent"}`,
      color: active ? "#00e5ff" : "#4a6380", padding: "14px 20px", cursor: "pointer",
      fontFamily: "inherit", fontSize: 11, letterSpacing: "0.1em", transition: "all .2s"
    }),
    body: { flex: 1, padding: 24, overflow: "auto" },
    card: { background: "#080d18", border: "1px solid #141e30", borderRadius: 6, padding: 20, marginBottom: 16 },
    input: { background: "#0c1220", border: "1px solid #141e30", color: "#e8f4f8", padding: "10px 14px", fontFamily: "inherit", fontSize: 13, outline: "none", width: "100%" },
    btn: (variant = "primary") => ({
      background: variant === "primary" ? "#00e5ff" : "transparent",
      border: variant === "primary" ? "none" : "1px solid #00e5ff",
      color: variant === "primary" ? "#04080f" : "#00e5ff",
      padding: "10px 24px", fontFamily: "'Syne', sans-serif", fontWeight: 700,
      fontSize: 12, letterSpacing: "0.08em", cursor: "pointer", transition: "all .2s"
    }),
    label: { fontSize: 11, color: "#4a6380", letterSpacing: "0.1em", marginBottom: 6, display: "block" },
  };

  return (
    <div style={S.root}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Syne:wght@700;800&family=JetBrains+Mono:wght@300;400;500&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes slideDown { from { opacity:0; transform:translateY(-8px); } to { opacity:1; transform:translateY(0); } }
        @keyframes fadeIn { from { opacity:0; } to { opacity:1; } }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: #04080f; }
        ::-webkit-scrollbar-thumb { background: #141e30; }
        input:focus { border-color: #00e5ff !important; }
        textarea:focus { border-color: #00e5ff !important; }
      `}</style>

      {/* Toast */}
      {toast && (
        <div style={{
          position: "fixed", top: 16, right: 16, zIndex: 9999,
          background: toast.type === "success" ? "#00ff8820" : "#ff6b3520",
          border: `1px solid ${toast.type === "success" ? "#00ff88" : "#ff6b35"}`,
          color: toast.type === "success" ? "#00ff88" : "#ff6b35",
          padding: "10px 20px", fontSize: 12, letterSpacing: "0.05em",
          animation: "slideDown 0.3s ease"
        }}>{toast.msg}</div>
      )}

      {/* Topbar */}
      <div style={S.topbar}>
        <div style={S.logo}>
          <div style={S.logoDot} />
          LeadRadar
        </div>
        <div style={{ flex: 1 }} />
        {/* Credit badge */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 120, height: 4, background: "#141e30", borderRadius: 2, overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${(credits / 100) * 100}%`, background: credits > 20 ? "#00e5ff" : "#ff6b35", transition: "width 0.5s ease" }} />
          </div>
          <span style={{ fontSize: 11, color: "#4a6380" }}>{credits} credits</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, background: "#0c1220", border: "1px solid #141e30", padding: "6px 12px" }}>
          <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#00ff88" }} />
          <span style={{ fontSize: 11, color: "#4a6380", textTransform: "uppercase", letterSpacing: "0.1em" }}>{plan}</span>
        </div>
        <span style={{ fontSize: 11, color: "#4a6380" }}>founder@mycompany.com</span>
      </div>

      {/* Tab navigation */}
      <div style={S.tabRow}>
        {[["scan", "⌖ New Scan"], ["leads", `▤ Leads (${savedLeads.length})`], ["analytics", "◈ Analytics"], ["settings", "◎ Settings"]].map(([id, label]) => (
          <button key={id} style={S.tabBtn(tab === id)} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      <div style={S.body}>

        {/* ── SCAN TAB ── */}
        {tab === "scan" && (
          <div style={{ maxWidth: 720 }}>
            <div style={{ marginBottom: 24 }}>
              <h1 style={{ fontFamily: "'Syne', sans-serif", fontSize: 22, fontWeight: 800, color: "#e8f4f8", marginBottom: 4 }}>
                Find new leads
              </h1>
              <p style={{ fontSize: 12, color: "#4a6380" }}>1 scan = 1 credit · Results in ~3 seconds</p>
            </div>

            <div style={S.card}>
              <div style={{ display: "grid", gap: 16 }}>
                <div>
                  <label style={S.label}>KEYWORD / TOPIC</label>
                  <input
                    style={S.input}
                    placeholder="e.g. 'project management tool', 'CRM alternative', 'automate invoicing'"
                    value={keyword}
                    onChange={e => setKeyword(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && runScan()}
                  />
                </div>
                <div>
                  <label style={S.label}>YOUR ICP (IDEAL CUSTOMER PROFILE) — Optional</label>
                  <textarea
                    style={{ ...S.input, resize: "vertical", minHeight: 64, fontFamily: "inherit" }}
                    placeholder="e.g. 'B2B SaaS founders with 5-50 employees looking for automation tools under $200/mo'"
                    value={icp}
                    onChange={e => setIcp(e.target.value)}
                  />
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                  <button
                    style={{
                      ...S.btn("primary"),
                      opacity: scanning || !keyword.trim() || credits < 1 ? 0.5 : 1,
                      display: "flex", alignItems: "center", gap: 8
                    }}
                    onClick={runScan}
                    disabled={scanning || !keyword.trim() || credits < 1}
                  >
                    {scanning ? <><Spinner /> SCANNING...</> : "⌖ RUN SCAN →"}
                  </button>
                  {credits < 1 && (
                    <span style={{ fontSize: 11, color: "#ff6b35" }}>No credits remaining — <a href="/pricing" style={{ color: "#00e5ff" }}>upgrade</a></span>
                  )}
                </div>
              </div>
            </div>

            {/* Scan results */}
            {(leads.length > 0 || scanning) && (
              <div>
                <div style={{ fontSize: 11, color: "#4a6380", marginBottom: 12, letterSpacing: "0.1em" }}>
                  {scanning ? "▸ SCANNING REDDIT + HN..." : `▸ FOUND ${leads.length} QUALIFIED LEADS`}
                </div>
                {leads.map(lead => (
                  <LeadCard
                    key={lead.id} lead={lead}
                    expanded={expandedLead === lead.id}
                    onToggle={() => setExpandedLead(expandedLead === lead.id ? null : lead.id)}
                    onCopy={copyReply}
                    copySuccess={copySuccess}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── LEADS TAB ── */}
        {tab === "leads" && (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
              <h1 style={{ fontFamily: "'Syne', sans-serif", fontSize: 20, fontWeight: 800, color: "#e8f4f8" }}>
                Lead History
              </h1>
              <div style={{ flex: 1 }} />
              <input
                style={{ ...S.input, width: 240, fontSize: 12 }}
                placeholder="Search leads..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 11, color: "#4a6380" }}>Min score:</span>
                <select
                  style={{ ...S.input, width: 80, fontSize: 12 }}
                  value={filterScore}
                  onChange={e => setFilterScore(Number(e.target.value))}
                >
                  <option value={0}>All</option>
                  <option value={60}>60+</option>
                  <option value={70}>70+</option>
                  <option value={80}>80+</option>
                  <option value={90}>90+</option>
                </select>
              </div>
              <button style={S.btn("outline")} onClick={() => {
                const csv = ["Score,Title,Subreddit,URL,Pain Points"].concat(
                  filteredLeads.map(l => `${l.ai_score},"${l.title.replace(/"/g,'""')}",${l.subreddit || ""},${l.url},"${l.pain_points.join(';')}"`)
                ).join("\n");
                const a = document.createElement("a");
                a.href = "data:text/csv;charset=utf-8," + encodeURIComponent(csv);
                a.download = "leadradar-leads.csv";
                a.click();
                showToast("CSV exported!");
              }}>↓ Export CSV</button>
            </div>

            <div style={{ fontSize: 11, color: "#4a6380", marginBottom: 16 }}>
              {filteredLeads.length} leads · avg score {avgScore}
            </div>

            {filteredLeads.map(lead => (
              <LeadCard
                key={lead.id} lead={lead}
                expanded={expandedLead === lead.id}
                onToggle={() => setExpandedLead(expandedLead === lead.id ? null : lead.id)}
                onCopy={copyReply}
                copySuccess={copySuccess}
              />
            ))}
          </div>
        )}

        {/* ── ANALYTICS TAB ── */}
        {tab === "analytics" && (
          <div style={{ maxWidth: 800 }}>
            <h1 style={{ fontFamily: "'Syne', sans-serif", fontSize: 20, fontWeight: 800, color: "#e8f4f8", marginBottom: 24 }}>
              Analytics
            </h1>

            {/* KPI Row */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 24 }}>
              {[
                { label: "Total Leads", value: savedLeads.length, color: "#00e5ff" },
                { label: "Avg Score", value: avgScore, color: "#00ff88" },
                { label: "Credits Left", value: credits, color: "#fbbf24" },
                { label: "High Intent (80+)", value: savedLeads.filter(l => l.ai_score >= 80).length, color: "#a78bfa" },
              ].map(kpi => (
                <div key={kpi.label} style={{ ...S.card, marginBottom: 0, textAlign: "center" }}>
                  <div style={{ fontFamily: "'Syne', sans-serif", fontSize: 32, fontWeight: 800, color: kpi.color, lineHeight: 1 }}>
                    {kpi.value}
                  </div>
                  <div style={{ fontSize: 10, color: "#4a6380", marginTop: 6, letterSpacing: "0.1em" }}>
                    {kpi.label.toUpperCase()}
                  </div>
                </div>
              ))}
            </div>

            {/* Score Distribution */}
            <div style={S.card}>
              <div style={{ fontSize: 11, color: "#00e5ff", letterSpacing: "0.15em", marginBottom: 16 }}>SCORE DISTRIBUTION</div>
              {[
                { range: "90–100", count: savedLeads.filter(l => l.ai_score >= 90).length, color: "#00ff88" },
                { range: "80–89", count: savedLeads.filter(l => l.ai_score >= 80 && l.ai_score < 90).length, color: "#00e5ff" },
                { range: "70–79", count: savedLeads.filter(l => l.ai_score >= 70 && l.ai_score < 80).length, color: "#fbbf24" },
                { range: "60–69", count: savedLeads.filter(l => l.ai_score >= 60 && l.ai_score < 70).length, color: "#4a6380" },
              ].map(row => (
                <div key={row.range} style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
                  <span style={{ fontSize: 11, color: "#4a6380", width: 60 }}>{row.range}</span>
                  <div style={{ flex: 1, height: 6, background: "#141e30", borderRadius: 2, overflow: "hidden" }}>
                    <div style={{
                      height: "100%",
                      width: `${(row.count / savedLeads.length) * 100}%`,
                      background: row.color,
                      transition: "width 0.8s ease"
                    }} />
                  </div>
                  <span style={{ fontSize: 12, color: row.color, width: 20, textAlign: "right" }}>{row.count}</span>
                </div>
              ))}
            </div>

            {/* Top Sources */}
            <div style={S.card}>
              <div style={{ fontSize: 11, color: "#00e5ff", letterSpacing: "0.15em", marginBottom: 16 }}>SOURCE PERFORMANCE</div>
              {[
                { source: "Reddit", count: savedLeads.filter(l => l.source === "reddit").length, avg: 79, color: "#ff6b35" },
                { source: "Hacker News", count: savedLeads.filter(l => l.source === "hackernews").length, avg: 81, color: "#fbbf24" },
              ].map(src => (
                <div key={src.source} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 0", borderBottom: "1px solid #141e30" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ width: 8, height: 8, borderRadius: "50%", background: src.color }} />
                    <span style={{ fontSize: 13, color: "#e8f4f8" }}>{src.source}</span>
                  </div>
                  <div style={{ display: "flex", gap: 24 }}>
                    <span style={{ fontSize: 11, color: "#4a6380" }}>{src.count} leads</span>
                    <span style={{ fontSize: 11, color: src.color }}>avg {src.avg}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── SETTINGS TAB ── */}
        {tab === "settings" && (
          <div style={{ maxWidth: 600 }}>
            <h1 style={{ fontFamily: "'Syne', sans-serif", fontSize: 20, fontWeight: 800, color: "#e8f4f8", marginBottom: 24 }}>
              Account Settings
            </h1>

            <div style={S.card}>
              <div style={{ fontSize: 11, color: "#00e5ff", letterSpacing: "0.15em", marginBottom: 16 }}>SUBSCRIPTION</div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <div>
                  <div style={{ fontSize: 14, color: "#e8f4f8", fontWeight: 600, textTransform: "capitalize" }}>{plan} Plan</div>
                  <div style={{ fontSize: 11, color: "#4a6380" }}>{credits} / 100 credits remaining this month</div>
                </div>
                <button style={S.btn("outline")} onClick={() => window.location.href = "/pricing"}>Upgrade →</button>
              </div>
              <div style={{ height: 4, background: "#141e30", borderRadius: 2 }}>
                <div style={{ height: "100%", width: `${(credits / 100) * 100}%`, background: "#00e5ff", borderRadius: 2 }} />
              </div>
            </div>

            <div style={S.card}>
              <div style={{ fontSize: 11, color: "#00e5ff", letterSpacing: "0.15em", marginBottom: 16 }}>BILLING</div>
              <button style={S.btn("outline")} onClick={async () => {
                const res = await fetch("/api/portal", { method: "POST", headers: { Authorization: "Bearer demo_token" } });
                const { url } = await res.json().catch(() => ({}));
                if (url) window.location.href = url;
                else showToast("Configure Stripe in production", "error");
              }}>Manage Billing →</button>
            </div>

            <div style={S.card}>
              <div style={{ fontSize: 11, color: "#00e5ff", letterSpacing: "0.15em", marginBottom: 16 }}>DEFAULT ICP</div>
              <div style={{ fontSize: 11, color: "#4a6380", marginBottom: 8 }}>Save your ICP description so you don't have to re-enter it each scan.</div>
              <textarea
                style={{ ...S.input, resize: "vertical", minHeight: 80, fontFamily: "inherit", fontSize: 12 }}
                placeholder="Describe your ideal customer..."
                defaultValue="B2B SaaS founders with 5-50 employees looking for productivity and automation tools under $200/mo"
              />
              <button style={{ ...S.btn("primary"), marginTop: 12 }} onClick={() => showToast("ICP saved!")}>Save ICP</button>
            </div>

            <div style={S.card}>
              <div style={{ fontSize: 11, color: "#4a6380", marginBottom: 4 }}>ACCOUNT</div>
              <div style={{ fontSize: 13, color: "#e8f4f8", marginBottom: 16 }}>{mockUser.email}</div>
              <button style={{ background: "none", border: "1px solid #ff6b3540", color: "#ff6b35", padding: "8px 16px", cursor: "pointer", fontSize: 11, fontFamily: "inherit" }}>Sign out</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Lead Card Component ──────────────────────────────────────────────────────
function LeadCard({ lead, expanded, onToggle, onCopy, copySuccess }) {
  const scoreColor = lead.ai_score >= 85 ? "#00ff88" : lead.ai_score >= 70 ? "#00e5ff" : "#fbbf24";
  const timeAgo = (iso) => {
    const diff = Date.now() - new Date(iso).getTime();
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return `${Math.floor(diff / 86400000)}d ago`;
  };

  return (
    <div style={{
      background: "#080d18", border: `1px solid ${expanded ? scoreColor + "40" : "#141e30"}`,
      borderLeft: `3px solid ${scoreColor}`,
      marginBottom: 10,
      transition: "border-color 0.2s",
      animation: "fadeIn 0.4s ease both"
    }}>
      {/* Card header */}
      <div
        style={{ padding: 16, cursor: "pointer", display: "flex", gap: 14, alignItems: "flex-start" }}
        onClick={onToggle}
      >
        <ScoreBadge score={lead.ai_score} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, color: "#e8f4f8", lineHeight: 1.4, marginBottom: 8, fontWeight: 500 }}>
            {lead.title}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
            {lead.pain_points?.map(p => <Tag key={p} label={p} color={scoreColor} />)}
          </div>
          <div style={{ fontSize: 10, color: "#4a6380", display: "flex", gap: 12 }}>
            <span>r/{lead.subreddit || "HN"}</span>
            <span>·</span>
            <span>{timeAgo(lead.created_at)}</span>
            <span>·</span>
            <span style={{ color: lead.source === "hackernews" ? "#fbbf24" : "#ff6b35" }}>
              {lead.source === "hackernews" ? "HackerNews" : "Reddit"}
            </span>
          </div>
        </div>
        <span style={{ color: "#4a6380", fontSize: 16, flexShrink: 0 }}>{expanded ? "▲" : "▼"}</span>
      </div>

      {/* Expanded reply */}
      {expanded && (
        <div style={{ padding: "0 16px 16px", animation: "slideDown 0.2s ease" }}>
          <div style={{ background: "#0c1220", border: "1px solid #141e30", padding: 16, marginBottom: 12 }}>
            <div style={{ fontSize: 9, color: "#00ff88", letterSpacing: "0.15em", marginBottom: 8 }}>✦ AI-GENERATED REPLY</div>
            <p style={{ fontSize: 12, color: "#94a3b8", lineHeight: 1.8 }}>{lead.suggested_reply}</p>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button
              style={{
                background: copySuccess === lead.id ? "#00ff8820" : "transparent",
                border: `1px solid ${copySuccess === lead.id ? "#00ff88" : "#00e5ff"}`,
                color: copySuccess === lead.id ? "#00ff88" : "#00e5ff",
                padding: "8px 16px", cursor: "pointer", fontFamily: "inherit", fontSize: 11, letterSpacing: "0.08em",
                transition: "all .2s"
              }}
              onClick={() => onCopy(lead.id, lead.suggested_reply)}
            >
              {copySuccess === lead.id ? "✓ Copied!" : "Copy Reply"}
            </button>
            <a
              href={lead.url} target="_blank" rel="noreferrer"
              style={{ border: "1px solid #141e30", color: "#4a6380", padding: "8px 16px", fontSize: 11, textDecoration: "none", letterSpacing: "0.08em" }}
            >
              View Post ↗
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
