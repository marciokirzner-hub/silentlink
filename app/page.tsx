import Link from "next/link";

export default function HomePage() {
  return (
    <main className="shell">
      <section className="hero-card">
        <p className="eyebrow">SilentLink MVP</p>
        <h1>Silent parties, live DJ audio, and instant listener join by QR code.</h1>
        <p className="lede">
          SilentLink lets an organizer capture audio from a laptop or interface,
          stream it over WebRTC, and share a mobile join page with guests in seconds.
        </p>

        <div className="hero-actions">
          <Link href="/organizer" className="primary-link">
            Open organizer
          </Link>
          <a href="#mvp-notes" className="secondary-link">
            MVP notes
          </a>
        </div>

        <div id="mvp-notes" className="card-note home-note">
          <strong>What&apos;s included</strong>
          <span>
            Organizer event creation, WebSocket signaling, WebRTC audio, QR joining,
            listener reconnect logic, and developer docs for local setup.
          </span>
        </div>
      </section>
    </main>
  );
}
