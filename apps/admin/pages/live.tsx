import Link from "next/link";

export default function Live() {
  return (
    <div>
      <header>
        <div>
          <h1>Live Monitor</h1>
          <small>Watch pings, timers, and dispute approvals.</small>
        </div>
        <nav>
          <Link href="/">Home</Link>
          <Link href="/matches">Matches</Link>
          <Link href="/rulesets">Rulesets</Link>
        </nav>
      </header>
      <main className="main">
        <section className="card">
          <h2>Live Feed</h2>
          <p>Connect to the API Socket.IO feed for realtime pings and events.</p>
        </section>
        <section className="card">
          <h2>Dispute Queue</h2>
          <p>Approve or reject tag claims and challenge completions.</p>
        </section>
      </main>
    </div>
  );
}