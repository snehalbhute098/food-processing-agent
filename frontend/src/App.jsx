import { useState, useRef, useEffect } from "react";
import Papa from "papaparse";

// ─────────────────────────────────────────────────────────────────────────────
// CONFIG — Place CSV files in: frontend/public/data/
//   → crop_production.csv
//   → infrastructure.csv
//   → schemes.csv
//   → cold_storage.csv
// ─────────────────────────────────────────────────────────────────────────────
const PROXY_URL = "https://food-processing-agent-1.onrender.com/api/chat";
const CSV_FILES = {
  crops:          "/data/crop_production.csv",
  infrastructure: "/data/infrastructure.csv",
  schemes:        "/data/schemes.csv",
  coldStorage:    "/data/cold_storage.csv",
};

// ── CSV loader ────────────────────────────────────────────────────────────────
function loadCSV(path) {
  return new Promise((resolve, reject) => {
    Papa.parse(path, {
      download: true,
      header: true,
      skipEmptyLines: true,
      complete: r => resolve(r.data),
      error:    e => reject(e),
    });
  });
}

// ── Query data using YOUR exact column names ──────────────────────────────────
// Crop:         State_Name, District_Name, Crop_Year, Season, Crop, Area, Production
// Infra:        infrastructure_id, state, district, facility_type,
//               capacity_tpd, cold_storage_capacity_mt, processing_units,
//               operational_status, last_updated_year
// Schemes:      scheme_id, scheme_name, state, district, sector,
//               subsidy_percent, max_funding_inr, beneficiary_type, application_mode
// Cold Storage: Name of the State/UT,
//               2014-15 to 2017-18 - NHB, NHM - Number,
//               2014-15 to 2017-18 - NHB, NHM - Capacity (MT),
//               2014-15 to 2017-18 - MoFPI - Number,
//               2014-15 to 2017-18 - MoFPI - Capacity (MT),
//               Total - Number, Total - Capacity (MT)
function queryData(userMsg, db) {
  const msg     = userMsg.toLowerCase();
  const results = {};
  if (!db.crops.length) return results;

  const districts = [...new Set(db.crops.map(c => c.District_Name).filter(Boolean))];
  const crops     = [...new Set(db.crops.map(c => c.Crop).filter(Boolean))];
  const states    = [...new Set(db.crops.map(c => c.State_Name).filter(Boolean))];

  const foundDistrict = districts.find(d => d && msg.includes(d.toLowerCase()));
  const foundCrop     = crops.find(c => c && msg.includes(c.toLowerCase()));
  const foundState    = states.find(s => s && msg.includes(s.toLowerCase()));

  if (foundDistrict) {
    results.district       = foundDistrict;
    results.crops          = db.crops.filter(c => c.District_Name === foundDistrict).slice(0, 10);
    results.infrastructure = db.infrastructure
      .filter(i => i.district?.toLowerCase() === foundDistrict.toLowerCase());
    if (!results.infrastructure.length) {
      const st = results.crops[0]?.State_Name;
      results.infrastructure = db.infrastructure
        .filter(i => i.state?.toLowerCase() === st?.toLowerCase()).slice(0, 5);
    }
    // Cold storage by state
    const stateForCS = results.crops[0]?.State_Name || "";
    results.coldStorage = db.coldStorage.filter(cs =>
      cs["Name of the State/UT"]?.toLowerCase().includes(stateForCS.toLowerCase())
    );
  }

  if (foundCrop) {
    results.crop     = foundCrop;
    results.cropData = db.crops.filter(c => c.Crop === foundCrop).slice(0, 10);
    results.relevantSchemes = db.schemes.filter(s =>
      s.sector?.toLowerCase().includes(foundCrop.toLowerCase()) ||
      ["all","horticulture","agriculture"].some(k => s.sector?.toLowerCase().includes(k))
    ).slice(0, 4);
  }

  if (foundState) {
    results.state      = foundState;
    results.stateCrops = db.crops.filter(c => c.State_Name === foundState).slice(0, 10);
    results.stateInfra = db.infrastructure
      .filter(i => i.state?.toLowerCase() === foundState.toLowerCase()).slice(0, 5);
    results.coldStorage = db.coldStorage.filter(cs =>
      cs["Name of the State/UT"]?.toLowerCase().includes(foundState.toLowerCase())
    );
  }

  if (msg.includes("cold storage") || msg.includes("nhb") || msg.includes("nhm") || msg.includes("mofpi")) {
    results.coldStorage = db.coldStorage.slice(0, 10);
  }
  if (msg.includes("scheme") || msg.includes("subsid") || msg.includes("fund") ||
      msg.includes("grant") || msg.includes("government") || msg.includes("support")) {
    results.schemes = db.schemes.slice(0, 6);
  }
  if (msg.includes("startup")) {
    results.schemes = db.schemes
      .filter(s => s.beneficiary_type?.toLowerCase().includes("startup")).slice(0, 5);
  }
  if (msg.includes("infrastructure") || msg.includes("warehouse") ||
      msg.includes("food park") || msg.includes("facility")) {
    results.infrastructure = db.infrastructure.slice(0, 8);
  }

  return results;
}

// ── Groq via proxy ────────────────────────────────────────────────────────────
async function callAI(messages, dataContext) {
  const systemPrompt = `You are an expert AI Agent for India's Food Processing Intelligence Platform.
Help farmers, entrepreneurs, and startups find government schemes, infrastructure, and processing opportunities.

Real government CSV data for this query:
${JSON.stringify(dataContext, null, 2)}

Cold storage column reference:
- "Name of the State/UT" = state name
- "2014-15 to 2017-18 - NHB, NHM - Number" = cold storage units funded by NHB/NHM
- "2014-15 to 2017-18 - NHB, NHM - Capacity (MT)" = NHB/NHM storage capacity in metric tonnes
- "2014-15 to 2017-18 - MoFPI - Number" = units funded by Ministry of Food Processing
- "2014-15 to 2017-18 - MoFPI - Capacity (MT)" = MoFPI storage capacity
- "Total - Number" = total cold storage units in state
- "Total - Capacity (MT)" = total cold storage capacity in state

RESPONSE STYLE:
- Be specific — use real numbers from the data
- Use emojis for readability
- For cold storage: mention Total capacity, NHB/NHM vs MoFPI breakdown
- For schemes: mention subsidy_percent, max_funding_inr, beneficiary_type, application_mode
- For infrastructure: mention facility_type, cold_storage_capacity_mt, operational_status
- End with 1-2 concrete next steps
- Use ₹ for currency, keep response 200-350 words`;

  const resp = await fetch(PROXY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [{ role: "system", content: systemPrompt }, ...messages]
    })
  });
  const data = await resp.json();
  if (data.error) return `⚠️ Error: ${data.error}. Make sure server.js is running on port 3001.`;
  return data?.reply || "Sorry, I couldn't process that.";
}

const SUGGESTIONS = [
  "🌾 Schemes for onion farmers in Pune",
  "🧊 Cold storage capacity in Maharashtra",
  "💰 Subsidies for food startups",
  "🏭 Food parks in Punjab",
  "🌶️ Infrastructure in Guntur district",
  "📊 Crops in Uttar Pradesh",
  "🧊 NHB NHM cold storage units",
  "💼 Schemes for FPO beneficiaries",
];

const FACILITY_COLORS = {
  "Cold Storage":            "#06b6d4",
  "Mega Food Park":          "#8b5cf6",
  "Agro Processing Cluster": "#f59e0b",
  "Warehouse":               "#10b981",
  "Food Processing Zone":    "#f97316",
  "Food Processing Unit":    "#ec4899",
};

// ── Responsive styles ─────────────────────────────────────────────────────────
const responsive = `
  * { box-sizing: border-box; }

  /* ── Desktop (laptop+) ── */
  .app-layout    { display: flex; flex: 1; min-height: 0; }

  /* Sidebar: fixed height, never scrolls */
  .sidebar       { width: 220px; flex-shrink: 0;
                   height: calc(100vh - 64px);
                   position: sticky; top: 64px;
                   overflow-y: auto; overflow-x: hidden;
                   display: flex; flex-direction: column; }

  /* Main: fills remaining space, only inner areas scroll */
  .main-content  { flex: 1; display: flex; flex-direction: column;
                   min-width: 0; height: calc(100vh - 64px); overflow: hidden; }

  .header-tabs   { display: flex; gap: 8px; }
  .chat-input-row { display: flex; gap: 10px; }

  /* Card grids */
  .cards-grid-infra  { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; }
  .cards-grid-crops  { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px; }
  .cards-grid-cs     { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px; }
  .cards-grid-scheme { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 16px; }
  .msg-bubble    { max-width: 72%; }

  /* ── Tablet (≤ 900px) ── */
  @media (max-width: 900px) {
    .app-layout    { flex-direction: column; height: auto; }
    .sidebar       { width: 100%; height: auto; position: static;
                     flex-direction: row; flex-wrap: wrap; overflow-x: auto; overflow-y: visible;
                     border-right: none; border-bottom: 1px solid rgba(134,239,172,0.1);
                     padding: 10px 12px; gap: 6px; }
    .sidebar-stat  { padding: 6px 10px !important; min-width: 80px; flex-shrink: 0; }
    .sidebar-stat .stat-val { font-size: 14px !important; }
    .sidebar-legend { display: none !important; }
    .main-content  { height: auto; flex: 1; min-height: 70vh; }
    .header-tabs button { padding: 5px 10px !important; font-size: 11px !important; }
    .header-title  { font-size: 14px !important; }
    .cards-grid-infra  { grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); }
    .cards-grid-crops  { grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); }
    .cards-grid-cs     { grid-template-columns: 1fr; }
    .cards-grid-scheme { grid-template-columns: 1fr; }
    .msg-bubble    { max-width: 85%; }
  }

  /* ── Mobile (≤ 480px) ── */
  @media (max-width: 480px) {
    .sidebar       { padding: 8px; gap: 4px; }
    .sidebar-stat  { min-width: 70px !important; }
    .header        { padding: 0 12px !important; height: 56px !important; }
    .header-logo   { width: 32px !important; height: 32px !important; font-size: 16px !important; }
    .header-title  { font-size: 13px !important; }
    .header-subtitle { display: none !important; }
    .header-tabs button { padding: 4px 8px !important; font-size: 10px !important; }
    .chat-messages { padding: 12px !important; }
    .chat-input-area { padding: 8px 12px 14px !important; }
    .chat-input-row input { padding: 10px 14px !important; font-size: 13px !important; }
    .send-btn      { width: 40px !important; height: 40px !important; }
    .msg-bubble    { max-width: 92%; font-size: 13px !important; }
    .suggestion-chips { padding: 0 12px 10px !important; }
    .tab-content   { padding: 12px !important; }
    .cards-grid-infra  { grid-template-columns: 1fr; }
    .cards-grid-crops  { grid-template-columns: 1fr; }
    .cs-row-grid   { grid-template-columns: repeat(2, 1fr) !important; }
  }

  @keyframes bounce { 0%,60%,100%{transform:translateY(0)} 30%{transform:translateY(-6px)} }
  @keyframes fadeIn { from{opacity:0;transform:translateY(8px)} to{opacity:1;transform:translateY(0)} }
  ::-webkit-scrollbar { width: 4px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: rgba(134,239,172,0.2); border-radius: 2px; }
  input::placeholder { color: rgba(134,239,172,0.4); }
  input:focus { border-color: rgba(134,239,172,0.6) !important; box-shadow: 0 0 0 2px rgba(34,197,94,0.15); }
`;

export default function App() {
  const [db, setDb] = useState({ crops: [], infrastructure: [], schemes: [], coldStorage: [] });
  const [loadingData, setLoadingData] = useState(true);
  const [loadError,   setLoadError]   = useState(null);
  const [messages, setMessages] = useState([{
    role: "assistant", isWelcome: true,
    content: `🌾 **Namaste! I'm your Food Processing Intelligence Agent.**\n\nLoading your government CSV datasets... ⏳`
  }]);
  const [input,     setInput]     = useState("");
  const [loading,   setLoading]   = useState(false);
  const [activeTab, setActiveTab] = useState("chat");
  const [csTab,     setCsTab]     = useState("infra"); // sub-tab inside Data
  const bottomRef = useRef();
  const inputRef  = useRef();

  useEffect(() => {
    async function loadAll() {
      try {
        const [crops, infrastructure, schemes, coldStorage] = await Promise.all([
          loadCSV(CSV_FILES.crops),
          loadCSV(CSV_FILES.infrastructure),
          loadCSV(CSV_FILES.schemes),
          loadCSV(CSV_FILES.coldStorage),
        ]);
        setDb({ crops, infrastructure, schemes, coldStorage });
        setLoadingData(false);
        setMessages([{
          role: "assistant", isWelcome: true,
          content: `🌾 **Namaste! I'm your Food Processing Intelligence Agent.**

✅ **Government data loaded successfully!**
- 🌿 **${crops.length.toLocaleString()}** crop production records
- 🏭 **${infrastructure.length.toLocaleString()}** infrastructure facilities
- 🧊 **${coldStorage.length.toLocaleString()}** cold storage state records
- 📋 **${schemes.length.toLocaleString()}** government schemes

**Ask me anything like:**
- *"Cold storage capacity in Maharashtra?"*
- *"What schemes apply to FPO beneficiaries?"*
- *"Show infrastructure in Guntur district"*
- *"Crops in Punjab with processing opportunities"*`
        }]);
      } catch (err) {
        setLoadError("⚠️ Could not load CSV files. Put them in frontend/public/data/ folder.");
        setLoadingData(false);
      }
    }
    loadAll();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  async function sendMessage(text) {
    const userText = text || input.trim();
    if (!userText || loading) return;
    setInput("");
    const userMsg     = { role: "user", content: userText };
    const updatedMsgs = [...messages.filter(m => !m.isWelcome), userMsg];
    setMessages(prev => [...prev, userMsg]);
    setLoading(true);
    try {
      const reply = await callAI(
        updatedMsgs.map(m => ({ role: m.role, content: m.content })),
        queryData(userText, db)
      );
      setMessages(prev => [...prev, { role: "assistant", content: reply }]);
    } catch {
      setMessages(prev => [...prev, { role: "assistant", content: "⚠️ Network error. Make sure proxy server is running on port 3001." }]);
    }
    setLoading(false);
  }

  function renderMarkdown(text) {
    return text
      .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.*?)\*/g, "<em>$1</em>")
      .replace(/\n/g, "<br/>");
  }

  const stats = {
    crops:          [...new Set(db.crops.map(c => c.Crop))].length,
    districts:      [...new Set(db.crops.map(c => c.District_Name))].length,
    states:         [...new Set(db.crops.map(c => c.State_Name))].length,
    infrastructure: db.infrastructure.length,
    schemes:        db.schemes.length,
    records:        db.crops.length,
    coldStorageTotal: db.coldStorage.reduce((a, r) => a + (Number(r["Total - Number"]) || 0), 0),
    coldCapacityTotal: db.coldStorage.reduce((a, r) => a + (Number(r["Total - Capacity (MT)"]) || 0), 0),
  };

  const sidebarStats = [
    ["🌿 Crops",        stats.crops],
    ["🗺️ Districts",    stats.districts],
    ["📦 Records",      stats.records.toLocaleString()],
    ["🏭 Infra",        stats.infrastructure],
    ["🧊 CS Units",     stats.coldStorageTotal.toLocaleString()],
    ["📋 Schemes",      stats.schemes],
  ];

  return (
    <div style={{
      fontFamily: "'Georgia', 'Times New Roman', serif",
      background: "linear-gradient(135deg, #0f2027 0%, #1a3a2a 50%, #0f2027 100%)",
      height: "100vh", display: "flex", flexDirection: "column", color: "#e8f5e9", overflow: "hidden"
    }}>
      <style>{responsive}</style>

      {/* ── Header ── */}
      <header className="header" style={{
        background: "rgba(0,0,0,0.4)", backdropFilter: "blur(12px)",
        borderBottom: "1px solid rgba(134,239,172,0.2)",
        padding: "0 24px", display: "flex", alignItems: "center",
        justifyContent: "space-between", height: 64, flexShrink: 0,
        position: "sticky", top: 0, zIndex: 100
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div className="header-logo" style={{
            width: 40, height: 40, borderRadius: 10,
            background: "linear-gradient(135deg, #22c55e, #16a34a)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 20, boxShadow: "0 0 20px rgba(34,197,94,0.4)"
          }}>🌾</div>
          <div>
            <div className="header-title" style={{ fontWeight: 700, fontSize: 16, color: "#86efac" }}>
              AgroIntel Agent
            </div>
            <div className="header-subtitle" style={{ fontSize: 11, color: "#4ade80", opacity: 0.7 }}>
              {loadingData ? "Loading datasets..." : loadError ? "⚠️ Load error" : `${db.crops.length.toLocaleString()} records ✅`}
            </div>
          </div>
        </div>
        <div className="header-tabs">
          {[
            ["chat",    "💬 Agent"],
            ["data",    "📊 Data"],
            ["schemes", "🏛️ Schemes"],
          ].map(([tab, label]) => (
            <button key={tab} onClick={() => setActiveTab(tab)} style={{
              padding: "6px 16px", borderRadius: 20, border: "1px solid rgba(134,239,172,0.3)",
              background: activeTab === tab ? "rgba(34,197,94,0.25)" : "transparent",
              color: activeTab === tab ? "#86efac" : "#4ade80",
              cursor: "pointer", fontSize: 12, fontFamily: "inherit", transition: "all 0.2s"
            }}>{label}</button>
          ))}
        </div>
      </header>

      <div className="app-layout">

        {/* ── Sidebar ── */}
        <aside className="sidebar" style={{
          background: "rgba(0,0,0,0.3)", borderRight: "1px solid rgba(134,239,172,0.1)",
          padding: 16,
        }}>
          <div style={{ fontSize: 10, color: "#4ade80", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 10, flexBasis: "100%" }}>
            📈 Stats
          </div>
          {loadError
            ? <div style={{ fontSize: 11, color: "#f87171", background: "rgba(239,68,68,0.1)", padding: 10, borderRadius: 8 }}>{loadError}</div>
            : sidebarStats.map(([label, val]) => (
              <div key={label} className="sidebar-stat" style={{
                background: "rgba(34,197,94,0.08)", borderRadius: 8,
                padding: "8px 12px", marginBottom: 8, marginRight: 6,
                border: "1px solid rgba(34,197,94,0.15)"
              }}>
                <div style={{ fontSize: 10, color: "#86efac", opacity: 0.7 }}>{label}</div>
                <div className="stat-val" style={{ fontSize: 18, fontWeight: 700, color: "#4ade80" }}>
                  {loadingData ? "..." : val}
                </div>
              </div>
            ))
          }
          <div className="sidebar-legend" style={{ marginTop: 16, flexBasis: "100%" }}>
            <div style={{ fontSize: 10, color: "#4ade80", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8 }}>
              🏭 Facility Types
            </div>
            {Object.entries(FACILITY_COLORS).map(([type, color]) => (
              <div key={type} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 5 }}>
                <div style={{ width: 8, height: 8, borderRadius: "50%", background: color, flexShrink: 0 }} />
                <span style={{ fontSize: 10, color: "#86efac", opacity: 0.8 }}>{type}</span>
              </div>
            ))}
          </div>
        </aside>

        {/* ── Main ── */}
        <main className="main-content">

          {/* ══ CHAT TAB ══ */}
          {activeTab === "chat" && (
            <>
              <div className="chat-messages" style={{ flex: 1, overflowY: "auto", padding: "20px 24px" }}>
                {messages.map((msg, i) => (
                  <div key={i} style={{
                    display: "flex", justifyContent: msg.role === "user" ? "flex-end" : "flex-start",
                    marginBottom: 16, animation: "fadeIn 0.3s ease"
                  }}>
                    {msg.role === "assistant" && (
                      <div style={{
                        width: 32, height: 32, borderRadius: 8, flexShrink: 0,
                        background: "linear-gradient(135deg, #22c55e, #16a34a)",
                        display: "flex", alignItems: "center", justifyContent: "center",
                        fontSize: 16, marginRight: 10, marginTop: 2
                      }}>🌾</div>
                    )}
                    <div className="msg-bubble" style={{
                      background: msg.role === "user" ? "linear-gradient(135deg, #16a34a, #15803d)" : "rgba(255,255,255,0.06)",
                      borderRadius: msg.role === "user" ? "18px 18px 4px 18px" : "4px 18px 18px 18px",
                      padding: "12px 16px",
                      border: msg.role === "user" ? "none" : "1px solid rgba(134,239,172,0.15)",
                      fontSize: 14, lineHeight: 1.7, color: "#e8f5e9",
                      boxShadow: msg.role === "user" ? "0 4px 20px rgba(22,163,74,0.3)" : "none"
                    }} dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.content) }} />
                  </div>
                ))}
                {loading && (
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
                    <div style={{
                      width: 32, height: 32, borderRadius: 8,
                      background: "linear-gradient(135deg, #22c55e, #16a34a)",
                      display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16
                    }}>🌾</div>
                    <div style={{ background: "rgba(255,255,255,0.06)", borderRadius: "4px 18px 18px 18px", padding: "12px 20px", border: "1px solid rgba(134,239,172,0.15)" }}>
                      <div style={{ display: "flex", gap: 4 }}>
                        {[0,1,2].map(i => (
                          <div key={i} style={{ width: 8, height: 8, borderRadius: "50%", background: "#4ade80", animation: `bounce 1.2s ${i*0.2}s infinite` }} />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>

              {messages.length <= 1 && (
                <div className="suggestion-chips" style={{ padding: "0 24px 12px", display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {SUGGESTIONS.map(s => (
                    <button key={s} onClick={() => sendMessage(s)} style={{
                      padding: "6px 14px", borderRadius: 20, border: "1px solid rgba(134,239,172,0.3)",
                      background: "rgba(34,197,94,0.08)", color: "#86efac", cursor: "pointer",
                      fontSize: 12, fontFamily: "inherit", transition: "all 0.2s"
                    }}>{s}</button>
                  ))}
                </div>
              )}

              <div className="chat-input-area" style={{ padding: "12px 24px 20px", borderTop: "1px solid rgba(134,239,172,0.1)", background: "rgba(0,0,0,0.2)" }}>
                <div className="chat-input-row">
                  <input
                    ref={inputRef} value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && !e.shiftKey && sendMessage()}
                    placeholder="Ask about crops, schemes, cold storage, infrastructure..."
                    disabled={loadingData}
                    style={{
                      flex: 1, padding: "12px 18px", borderRadius: 24,
                      border: "1px solid rgba(134,239,172,0.3)",
                      background: "rgba(255,255,255,0.06)", color: "#e8f5e9",
                      fontSize: 14, fontFamily: "inherit", outline: "none",
                      opacity: loadingData ? 0.5 : 1
                    }}
                  />
                  <button className="send-btn" onClick={() => sendMessage()}
                    disabled={loading || !input.trim() || loadingData} style={{
                    width: 48, height: 48, borderRadius: 24,
                    background: loading || !input.trim() || loadingData ? "rgba(34,197,94,0.2)" : "linear-gradient(135deg, #22c55e, #16a34a)",
                    border: "none", cursor: "pointer", fontSize: 20,
                    display: "flex", alignItems: "center", justifyContent: "center", transition: "all 0.2s",
                    flexShrink: 0
                  }}>➤</button>
                </div>
              </div>
            </>
          )}

          {/* ══ DATA TAB ══ */}
          {activeTab === "data" && (
            <div className="tab-content" style={{ flex: 1, overflowY: "auto", padding: 24 }}>

              {/* Sub-tabs */}
              <div style={{ display: "flex", gap: 8, marginBottom: 24, flexWrap: "wrap" }}>
                {[
                  ["infra",  "🏭 Infrastructure"],
                  ["cs",     "🧊 Cold Storage"],
                  ["crops",  "🌾 Crops"],
                ].map(([key, label]) => (
                  <button key={key} onClick={() => setCsTab(key)} style={{
                    padding: "7px 18px", borderRadius: 20, border: "1px solid rgba(134,239,172,0.3)",
                    background: csTab === key ? "rgba(34,197,94,0.25)" : "transparent",
                    color: csTab === key ? "#86efac" : "#4ade80",
                    cursor: "pointer", fontSize: 13, fontFamily: "inherit", transition: "all 0.2s"
                  }}>{label}</button>
                ))}
              </div>

              {/* Infrastructure sub-tab */}
              {csTab === "infra" && (
                <>
                  <h2 style={{ color: "#86efac", marginBottom: 16, fontWeight: 400, fontSize: 18 }}>
                    🏭 Infrastructure Facilities
                    <span style={{ fontSize: 13, marginLeft: 10, opacity: 0.6 }}>({db.infrastructure.length} records)</span>
                  </h2>
                  <div className="cards-grid-infra">
                    {db.infrastructure.slice(0, 60).map((inf, i) => (
                      <div key={i} style={{
                        background: "rgba(255,255,255,0.05)", borderRadius: 12, padding: 16,
                        border: `1px solid ${FACILITY_COLORS[inf.facility_type] || "#86efac"}33`
                      }}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8, flexWrap: "wrap", gap: 4 }}>
                          <span style={{
                            fontSize: 10, padding: "2px 8px", borderRadius: 10,
                            background: `${FACILITY_COLORS[inf.facility_type] || "#86efac"}22`,
                            color: FACILITY_COLORS[inf.facility_type] || "#86efac"
                          }}>{inf.facility_type}</span>
                          <span style={{
                            fontSize: 10, padding: "2px 8px", borderRadius: 10,
                            background: inf.operational_status === "Operational" ? "rgba(34,197,94,0.2)" : "rgba(245,158,11,0.2)",
                            color: inf.operational_status === "Operational" ? "#4ade80" : "#fbbf24"
                          }}>{inf.operational_status}</span>
                        </div>
                        <div style={{ fontSize: 12, color: "#86efac", opacity: 0.8, marginBottom: 8 }}>📍 {inf.district}, {inf.state}</div>
                        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 12 }}>
                          {inf.cold_storage_capacity_mt && <div>
                            <div style={{ fontSize: 10, color: "#4ade80", opacity: 0.6 }}>Cold Storage</div>
                            <div style={{ color: "#e8f5e9" }}>{Number(inf.cold_storage_capacity_mt).toLocaleString()} MT</div>
                          </div>}
                          {inf.capacity_tpd && <div>
                            <div style={{ fontSize: 10, color: "#4ade80", opacity: 0.6 }}>TPD</div>
                            <div style={{ color: "#e8f5e9" }}>{inf.capacity_tpd}</div>
                          </div>}
                          {inf.processing_units && <div>
                            <div style={{ fontSize: 10, color: "#4ade80", opacity: 0.6 }}>Units</div>
                            <div style={{ color: "#e8f5e9" }}>{inf.processing_units}</div>
                          </div>}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* Cold Storage sub-tab */}
              {csTab === "cs" && (
                <>
                  <h2 style={{ color: "#86efac", marginBottom: 8, fontWeight: 400, fontSize: 18 }}>
                    🧊 Cold Storage Capacity by State
                    <span style={{ fontSize: 13, marginLeft: 10, opacity: 0.6 }}>({db.coldStorage.length} states)</span>
                  </h2>
                  {/* Summary banner */}
                  <div style={{
                    display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap"
                  }}>
                    {[
                      ["🧊 Total Units",    stats.coldStorageTotal.toLocaleString()],
                      ["📦 Total Capacity", (stats.coldCapacityTotal/1000).toFixed(0)+"K MT"],
                    ].map(([label, val]) => (
                      <div key={label} style={{
                        background: "rgba(6,182,212,0.1)", border: "1px solid rgba(6,182,212,0.3)",
                        borderRadius: 10, padding: "10px 18px", flex: "1 1 140px"
                      }}>
                        <div style={{ fontSize: 11, color: "#67e8f9", opacity: 0.8 }}>{label}</div>
                        <div style={{ fontSize: 22, fontWeight: 700, color: "#06b6d4" }}>{val}</div>
                      </div>
                    ))}
                  </div>
                  <div className="cards-grid-cs">
                    {db.coldStorage.map((row, i) => {
                      const nhbNum  = Number(row["2014-15 to 2017-18 - NHB, NHM - Number"]) || 0;
                      const nhbCap  = Number(row["2014-15 to 2017-18 - NHB, NHM - Capacity (MT)"]) || 0;
                      const mofpiNum= Number(row["2014-15 to 2017-18 - MoFPI - Number"]) || 0;
                      const mofpiCap= Number(row["2014-15 to 2017-18 - MoFPI - Capacity (MT)"]) || 0;
                      const totNum  = Number(row["Total - Number"]) || 0;
                      const totCap  = Number(row["Total - Capacity (MT)"]) || 0;
                      return (
                        <div key={i} style={{
                          background: "rgba(255,255,255,0.05)", borderRadius: 14, padding: 18,
                          border: "1px solid rgba(6,182,212,0.2)"
                        }}>
                          <div style={{ fontWeight: 700, color: "#67e8f9", fontSize: 15, marginBottom: 12 }}>
                            🏛️ {row["Name of the State/UT"]}
                          </div>
                          {/* Summary row */}
                          <div style={{ display: "flex", gap: 16, marginBottom: 12 }}>
                            <div style={{ background: "rgba(6,182,212,0.15)", borderRadius: 8, padding: "8px 12px", flex: 1 }}>
                              <div style={{ fontSize: 10, color: "#67e8f9", opacity: 0.7 }}>Total Units</div>
                              <div style={{ fontSize: 20, fontWeight: 700, color: "#06b6d4" }}>{totNum.toLocaleString()}</div>
                            </div>
                            <div style={{ background: "rgba(6,182,212,0.15)", borderRadius: 8, padding: "8px 12px", flex: 1 }}>
                              <div style={{ fontSize: 10, color: "#67e8f9", opacity: 0.7 }}>Total Capacity</div>
                              <div style={{ fontSize: 20, fontWeight: 700, color: "#06b6d4" }}>{totCap >= 1000 ? (totCap/1000).toFixed(0)+"K" : totCap} MT</div>
                            </div>
                          </div>
                          {/* Fund breakdown */}
                          <div className="cs-row-grid" style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8 }}>
                            <div style={{ background: "rgba(139,92,246,0.1)", borderRadius: 8, padding: "8px 10px", border: "1px solid rgba(139,92,246,0.2)" }}>
                              <div style={{ fontSize: 10, color: "#c4b5fd", marginBottom: 2 }}>🏦 NHB / NHM</div>
                              <div style={{ fontSize: 13, color: "#e8f5e9" }}>{nhbNum} units</div>
                              <div style={{ fontSize: 11, color: "#c4b5fd", opacity: 0.8 }}>{nhbCap.toLocaleString()} MT</div>
                            </div>
                            <div style={{ background: "rgba(249,115,22,0.1)", borderRadius: 8, padding: "8px 10px", border: "1px solid rgba(249,115,22,0.2)" }}>
                              <div style={{ fontSize: 10, color: "#fdba74", marginBottom: 2 }}>🏭 MoFPI</div>
                              <div style={{ fontSize: 13, color: "#e8f5e9" }}>{mofpiNum} units</div>
                              <div style={{ fontSize: 11, color: "#fdba74", opacity: 0.8 }}>{mofpiCap.toLocaleString()} MT</div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Crops sub-tab */}
              {csTab === "crops" && (
                <>
                  <h2 style={{ color: "#86efac", marginBottom: 16, fontWeight: 400, fontSize: 18 }}>
                    🌾 Crop Production Records
                    <span style={{ fontSize: 13, marginLeft: 10, opacity: 0.6 }}>({db.crops.length.toLocaleString()} total — showing first 40)</span>
                  </h2>
                  <div className="cards-grid-crops">
                    {db.crops.slice(0, 40).map((c, i) => (
                      <div key={i} style={{
                        background: "rgba(255,255,255,0.05)", borderRadius: 12,
                        padding: 16, border: "1px solid rgba(134,239,172,0.15)"
                      }}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                          <span style={{ color: "#4ade80", fontWeight: 700, fontSize: 14 }}>🌿 {c.Crop}</span>
                          <span style={{ fontSize: 10, background: "rgba(34,197,94,0.2)", color: "#86efac", padding: "2px 8px", borderRadius: 10 }}>{c.Season}</span>
                        </div>
                        <div style={{ fontSize: 12, color: "#86efac", opacity: 0.8, marginBottom: 8 }}>📍 {c.District_Name}, {c.State_Name}</div>
                        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                          <div>
                            <div style={{ fontSize: 10, color: "#4ade80", opacity: 0.6 }}>Area (Ha)</div>
                            <div style={{ fontSize: 12, color: "#e8f5e9" }}>{Number(c.Area || 0).toLocaleString()}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: 10, color: "#4ade80", opacity: 0.6 }}>Production (T)</div>
                            <div style={{ fontSize: 12, color: "#e8f5e9" }}>{Number(c.Production || 0).toLocaleString()}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: 10, color: "#4ade80", opacity: 0.6 }}>Year</div>
                            <div style={{ fontSize: 12, color: "#e8f5e9" }}>{c.Crop_Year}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ══ SCHEMES TAB ══ */}
          {activeTab === "schemes" && (
            <div className="tab-content" style={{ flex: 1, overflowY: "auto", padding: 24 }}>
              <h2 style={{ color: "#86efac", marginBottom: 20, fontWeight: 400, fontSize: 18 }}>
                🏛️ Government Schemes & Subsidies
                <span style={{ fontSize: 13, marginLeft: 10, opacity: 0.6 }}>({db.schemes.length} records)</span>
              </h2>
              <div className="cards-grid-scheme">
                {db.schemes.map((s, i) => (
                  <div key={i} style={{
                    background: "rgba(255,255,255,0.05)", borderRadius: 16,
                    padding: 20, border: "1px solid rgba(134,239,172,0.15)"
                  }}>
                    <div style={{ fontSize: 11, color: "#4ade80", opacity: 0.7, marginBottom: 4 }}>
                      {s.sector} • {s.state || "All India"}
                    </div>
                    <div style={{ fontWeight: 700, color: "#86efac", fontSize: 14, marginBottom: 10 }}>{s.scheme_name}</div>
                    <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
                      {s.subsidy_percent && Number(s.subsidy_percent) > 0 && (
                        <span style={{ fontSize: 10, padding: "3px 10px", borderRadius: 10, background: "rgba(34,197,94,0.2)", color: "#4ade80" }}>
                          {s.subsidy_percent}% subsidy
                        </span>
                      )}
                      {s.beneficiary_type && (
                        <span style={{ fontSize: 10, padding: "3px 10px", borderRadius: 10, background: "rgba(139,92,246,0.2)", color: "#c4b5fd" }}>
                          {s.beneficiary_type}
                        </span>
                      )}
                    </div>
                    {s.max_funding_inr && Number(s.max_funding_inr) > 0 && (
                      <div style={{ fontSize: 13, color: "#fbbf24", marginBottom: 8, fontWeight: 600 }}>
                        Max: ₹{Number(s.max_funding_inr) >= 10000000
                          ? (Number(s.max_funding_inr)/10000000).toFixed(1)+"Cr"
                          : Number(s.max_funding_inr) >= 100000
                          ? (Number(s.max_funding_inr)/100000).toFixed(1)+"L"
                          : Number(s.max_funding_inr).toLocaleString()}
                      </div>
                    )}
                    {s.application_mode && (
                      <div style={{ fontSize: 11, color: "#4ade80", opacity: 0.7 }}>🌐 {s.application_mode}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

        </main>
      </div>
    </div>
  );
}