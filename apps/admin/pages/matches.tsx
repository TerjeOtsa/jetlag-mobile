import Link from "next/link";
import { useState } from "react";

export default function Matches() {
  const [token, setToken] = useState("");
  const [rulesets, setRulesets] = useState<any[]>([]);
  const [rulesetId, setRulesetId] = useState("");
  const [mode, setMode] = useState("tag_across_transit");
  const [timezone, setTimezone] = useState("UTC");
  const [status, setStatus] = useState<string | null>(null);
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

  const loadRulesets = async () => {
    const response = await fetch(`${apiUrl}/rulesets`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!response.ok) {
      setStatus("Failed to load rulesets.");
      return;
    }
    const data = (await response.json()) as any[];
    setRulesets(data);
    if (data[0]?.id) {
      setRulesetId(data[0].id);
      setMode(data[0].mode);
    }
    setStatus(`Loaded ${data.length} rulesets.`);
  };

  const createMatch = async () => {
    const response = await fetch(`${apiUrl}/matches`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ rulesetId, mode, timezone })
    });
    if (!response.ok) {
      setStatus("Failed to create match.");
      return;
    }
    const data = await response.json();
    setStatus(`Match created: ${data.id}`);
  };

  return (
    <div>
      <header>
        <div>
          <h1>Matches</h1>
          <small>Create, start, and monitor matches.</small>
        </div>
        <nav>
          <Link href="/">Home</Link>
          <Link href="/rulesets">Rulesets</Link>
          <Link href="/content">Content Packs</Link>
        </nav>
      </header>
      <main className="main">
        <section className="card">
          <label>Auth Token</label>
          <input
            value={token}
            onChange={(event) => setToken((event.target as HTMLInputElement).value)}
            placeholder="Bearer token"
          />
          <div style={{ marginTop: 12, display: "flex", gap: 12 }}>
            <button onClick={loadRulesets}>Load Rulesets</button>
          </div>
          {status && <p><small>{status}</small></p>}
        </section>
        <section className="card">
          <h2>Create Match</h2>
          <div className="grid">
            <div>
              <label>Mode</label>
              <select value={mode} onChange={(event) => setMode((event.target as HTMLSelectElement).value)}>
                <option value="tag_across_transit">Tag Across Transit</option>
                <option value="hide_seek">Hide + Seek</option>
                <option value="classic_tag">Classic Tag</option>
              </select>
            </div>
            <div>
              <label>Ruleset ID</label>
              <select
                value={rulesetId}
                onChange={(event) => setRulesetId((event.target as HTMLSelectElement).value)}
              >
                {rulesets.length === 0 && <option value="">Load rulesets</option>}
                {rulesets.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label>Timezone</label>
              <input
                value={timezone}
                onChange={(event) => setTimezone((event.target as HTMLInputElement).value)}
              />
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <button onClick={createMatch}>Provision Match</button>
          </div>
        </section>
      </main>
    </div>
  );
}
