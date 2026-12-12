"use client";

import Link from "next/link";
import { useState } from "react";

export default function AccountPage() {
  const [showProfile, setShowProfile] = useState(true);

  return (
    <main className="container page-container">
      <div className="page-heading">
        <span className="eyebrow">TRAVELER SPACE</span>
        <h1>Your account</h1>
        <p>Manage traveler information and keep track of your journeys.</p>
      </div>

      <div className="account-layout">
        <aside className="account-sidebar">
          <div className="avatar">T</div>
          <h3>Traveler account</h3>
          <p className="muted">Guest profile preview</p>

          <button
            className="account-nav active"
            onClick={() => setShowProfile(true)}
          >
            Profile information
          </button>

          <button
            className="account-nav"
            onClick={() => setShowProfile(false)}
          >
            My trips
          </button>

          <Link href="/search" className="button button-full">
            Find a stay
          </Link>
        </aside>

        <section className="content-card account-content">
          {showProfile ? (
            <>
              <span className="eyebrow">PERSONAL SPACE</span>
              <h2>Traveler profile</h2>
              <p>
                This page is the traveler account interface. Secure
                authentication and profile persistence will be connected
                through the authentication implementation.
              </p>

              <div className="profile-row">
                <span>Account type</span>
                <strong>Traveler</strong>
              </div>
              <div className="profile-row">
                <span>Profile status</span>
                <strong>Preview — not authenticated</strong>
              </div>
              <div className="profile-row">
                <span>Booking history</span>
                <strong>Connected in booking workflow</strong>
              </div>
            </>
          ) : (
            <>
              <span className="eyebrow">YOUR JOURNEYS</span>
              <h2>My trips</h2>
              <div className="state-card">
                <h3>No trips to display yet.</h3>
                <p>
                  Confirmed reservations will appear here once the
                  booking and account services are connected.
                </p>
                <Link href="/search" className="button">
                  Explore properties
                </Link>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}