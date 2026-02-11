import Link from "next/link";

export default function Home() {
  return (
    <div>
      <header>
        <div>
          <h1>Transit Game Control Room</h1>
          <small>Admin console for live matches and rulesets.</small>
        </div>
        <nav>
          <Link href="/">Home</Link>
          <Link href="/rulesets">Rulesets</Link>
          <Link href="/content">Content Packs</Link>
          <Link href="/matches">Matches</Link>
          <Link href="/live">Live Monitor</Link>
        </nav>
      </header>
      <main className="main">
        <section className="card">
          <h2>Quick Start</h2>
          <p>Spin up a preset ruleset, load a content pack, then launch a match from the Matches tab.</p>
          <div className="grid">
            <div>
              <span className="badge">Rulesets</span>
              <p>Create or edit JSON-configured rulesets for each game mode.</p>
            </div>
            <div>
              <span className="badge">Content</span>
              <p>Manage challenges, questions, curses, and powerups.</p>
            </div>
            <div>
              <span className="badge">Live</span>
              <p>Monitor location pings, trust flags, and timers in real time.</p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}