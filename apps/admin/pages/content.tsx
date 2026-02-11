import Link from "next/link";
import { useState } from "react";
import { sampleContentPack } from "@transit/shared";

export default function Content() {
  const [token, setToken] = useState("");
  const [packs, setPacks] = useState<any[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

  const loadPacks = async () => {
    setStatus("Loading content packs...");
    const response = await fetch(`${apiUrl}/content-packs`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!response.ok) {
      setStatus("Failed to load content packs.");
      return;
    }
    const data = (await response.json()) as any[];
    setPacks(data);
    setStatus(`Loaded ${data.length} packs.`);
  };

  const uploadSample = async () => {
    const response = await fetch(`${apiUrl}/content-packs`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(sampleContentPack)
    });
    if (!response.ok) {
      setStatus("Failed to upload sample pack.");
      return;
    }
    setStatus("Sample pack uploaded.");
    await loadPacks();
  };

  return (
    <div>
      <header>
        <div>
          <h1>Content Packs</h1>
          <small>Manage challenges, questions, curses, and powerups.</small>
        </div>
        <nav>
          <Link href="/">Home</Link>
          <Link href="/rulesets">Rulesets</Link>
          <Link href="/matches">Matches</Link>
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
            <button onClick={loadPacks}>Load Packs</button>
            <button className="secondary" onClick={uploadSample}>Upload Sample Pack</button>
          </div>
          {status && <p><small>{status}</small></p>}
        </section>
        <section className="card">
          <h2>{sampleContentPack.name}</h2>
          <div className="grid">
            <div>
              <span className="badge">Challenges</span>
              <p>{sampleContentPack.challenges.length} sample challenges ready.</p>
            </div>
            <div>
              <span className="badge">Questions</span>
              <p>{sampleContentPack.questions.length} sample questions ready.</p>
            </div>
            <div>
              <span className="badge">Powerups</span>
              <p>{sampleContentPack.powerUps.length} powerups configured.</p>
            </div>
            <div>
              <span className="badge">Curses</span>
              <p>{sampleContentPack.curses.length} curses configured.</p>
            </div>
          </div>
        </section>
        <section className="card">
          <h2>Existing Packs</h2>
          {packs.length === 0 && <small>No packs loaded yet.</small>}
          {packs.map((pack) => (
            <div key={pack.id} style={{ marginTop: 12 }}>
              <strong>{pack.name}</strong>
              <div><small>ID: {pack.id}</small></div>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
