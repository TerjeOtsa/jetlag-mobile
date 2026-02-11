import Link from "next/link";
import { useState } from "react";

const initialJson = `{
  "mode": "tag_across_transit",
  "name": "Custom Tag Ruleset",
  "version": 1,
  "tagAcrossTransit": {
    "runnerHeadStartSeconds": 300,
    "vetoPenaltySeconds": 1800,
    "powerUpCostCoins": 250,
    "powerUpMode": "double_next_reward",
    "tagRadiusMeters": 50,
    "tagDurationSeconds": 10,
    "enableFareCost": false,
    "farePerBoardingCoins": 0,
    "allowTransit": true,
    "runnerRevealPolicy": {
      "mode": "fuzzy",
      "delaySeconds": 180,
      "fuzzMeters": 200,
      "windows": [],
      "perPlayer": {}
    }
  }
}`;

export default function Rulesets() {
  const [jsonText, setJsonText] = useState(initialJson);
  const [status, setStatus] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const [rulesets, setRulesets] = useState<any[]>([]);

  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

  const validateJson = () => {
    try {
      JSON.parse(jsonText);
      setStatus("Valid JSON. Ready to save.");
    } catch (error) {
      setStatus("Invalid JSON: " + (error as Error).message);
    }
  };

  const loadRulesets = async () => {
    setStatus("Loading rulesets...");
    const response = await fetch(`${apiUrl}/rulesets`, {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });
    if (!response.ok) {
      setStatus("Failed to load rulesets.");
      return;
    }
    const data = (await response.json()) as any[];
    setRulesets(data);
    setStatus(`Loaded ${data.length} rulesets.`);
  };

  const saveRuleset = async () => {
    try {
      const payload = JSON.parse(jsonText);
      const response = await fetch(`${apiUrl}/rulesets`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      if (!response.ok) {
        setStatus("Failed to save ruleset.");
        return;
      }
      setStatus("Ruleset saved.");
      await loadRulesets();
    } catch (error) {
      setStatus("Invalid JSON: " + (error as Error).message);
    }
  };

  return (
    <div>
      <header>
        <div>
          <h1>Ruleset Editor</h1>
          <small>Design and validate versioned rulesets for each mode.</small>
        </div>
        <nav>
          <Link href="/">Home</Link>
          <Link href="/matches">Matches</Link>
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
        </section>
        <section className="card">
          <label>Ruleset JSON</label>
          <textarea
            rows={18}
            value={jsonText}
            onChange={(event) => setJsonText((event.target as HTMLTextAreaElement).value)}
          />
          <div style={{ marginTop: 12, display: "flex", gap: 12 }}>
            <button onClick={validateJson}>Validate JSON</button>
            <button className="secondary" onClick={saveRuleset}>
              Save to API
            </button>
          </div>
          {status && <p><small>{status}</small></p>}
        </section>
        <section className="card">
          <h2>Existing Rulesets</h2>
          {rulesets.length === 0 && <small>No rulesets loaded yet.</small>}
          {rulesets.map((item) => (
            <div key={item.id} style={{ marginTop: 12 }}>
              <strong>{item.name}</strong>
              <div><small>Mode: {item.mode} · Version: {item.version}</small></div>
              <div><small>ID: {item.id}</small></div>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
