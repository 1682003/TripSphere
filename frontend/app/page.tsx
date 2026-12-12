import Link from "next/link";
import PropertySearch from "../components/PropertySearch";

export default function HomePage() {
  return (
    <main>
      <section className="hero">
        <div className="hero-overlay">
          <div className="container hero-content">
            <span className="eyebrow">YOUR NEXT JOURNEY STARTS HERE</span>

            <h1>
              Find a stay.
              <br />
              <span>Make a memory.</span>
            </h1>

            <p className="hero-description">
              Discover places worth travelling for. Compare stays,
              explore destinations and plan your next escape.
            </p>

            <PropertySearch />
          </div>
        </div>
      </section>

      <section className="container section-spacing">
        <div className="section-heading">
          <div>
            <span className="eyebrow">EXPLORE TRIPSPHERE</span>
            <h2>Your journey, your way.</h2>
            <p>Everything you need to plan a comfortable stay.</p>
          </div>
          <Link href="/search" className="text-link">
            Explore properties →
          </Link>
        </div>

        <div className="feature-grid">
          <article className="feature-card">
            <div className="feature-icon">⌕</div>
            <h3>Discover stays</h3>
            <p>Search destinations and explore available properties.</p>
            <Link href="/search">Find properties →</Link>
          </article>

          <article className="feature-card">
            <div className="feature-icon">▦</div>
            <h3>Compare rooms</h3>
            <p>Review room options, occupancy and available amenities.</p>
            <Link href="/search">Compare stays →</Link>
          </article>

          <article className="feature-card">
            <div className="feature-icon">♧</div>
            <h3>Manage your journey</h3>
            <p>Access your traveler account and trip information.</p>
            <Link href="/account">Traveler account →</Link>
          </article>

          <article className="feature-card">
            <div className="feature-icon">⌂</div>
            <h3>Property manager portal</h3>
            <p>Access the property manager workspace.</p>
            <Link href="/manager">Open manager portal →</Link>
          </article>
        </div>
      </section>

      <section className="journey-banner">
        <div className="container journey-content">
          <div>
            <span className="eyebrow">TRAVEL WITH CONFIDENCE</span>
            <h2>Make room for something memorable.</h2>
            <p>Explore properties and start planning your next trip.</p>
          </div>
          <Link href="/search" className="button button-light">
            Explore stays
          </Link>
        </div>
      </section>
    </main>
  );
}