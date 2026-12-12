import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "TripSphere | Discover your next stay",
  description:
    "Search destinations, explore properties and plan your next journey with TripSphere.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <div className="container nav-container">
            <Link href="/" className="brand">
              <span className="brand-mark">T</span>
              TripSphere
            </Link>

            <nav className="nav-links" aria-label="Main navigation">
              <Link href="/">Home</Link>
              <Link href="/search">Explore stays</Link>
              <Link href="/account">My account</Link>
              <Link href="/manager">Property portal</Link>
              <Link href="/search" className="nav-cta">Find a stay</Link>
            </nav>
          </div>
        </header>

        {children}

        <footer className="site-footer">
          <div className="container">
            <div className="footer-content">
              <div>
                <Link href="/" className="brand">
                  <span className="brand-mark">T</span>
                  <span style={{ color: "white" }}>TripSphere</span>
                </Link>
                <p>
                  Discover places worth travelling for. Explore stays,
                  compare properties and plan your next journey.
                </p>
              </div>

              <nav className="footer-links" aria-label="Footer navigation">
                <Link href="/search">Explore</Link>
                <Link href="/account">Traveler account</Link>
                <Link href="/manager">Property manager</Link>
              </nav>
            </div>

            <div className="footer-bottom">
              TripSphere · Educational project · Synthetic data only
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}