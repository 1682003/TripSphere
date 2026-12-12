"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { lookupBooking } from "../../lib/api";

type BookingRecord = Record<string, unknown>;

export default function AccountPage() {
  const [email, setEmail] = useState("");
  const [reference, setReference] = useState("");
  const [booking, setBooking] = useState<BookingRecord | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBooking(null);
    setLoading(true);

    try {
      const result = await lookupBooking(email.trim(), reference.trim());
      setBooking(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Booking lookup failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="container page-container">
      <div className="page-heading">
        <span className="eyebrow">TRAVELER SPACE</span>
        <h1>Your booking</h1>
        <p>Retrieve a guest reservation using its email and booking reference.</p>
      </div>

      <div className="account-layout">
        <aside className="account-sidebar">
          <div className="avatar">T</div>
          <h3>Guest booking access</h3>
          <p className="muted">No authenticated account is currently connected.</p>
          <Link href="/search" className="button button-full">Find a stay</Link>
        </aside>

        <section className="content-card account-content">
          <h2>Find your reservation</h2>

          <form onSubmit={submit}>
            <label htmlFor="lookup-email">Booking email</label>
            <input
              id="lookup-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />

            <label htmlFor="lookup-reference">Booking reference</label>
            <input
              id="lookup-reference"
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder="TS-XXXXXXXXXX"
              required
            />

            <button className="button" disabled={loading}>
              {loading ? "Looking up..." : "Find booking"}
            </button>
          </form>

          {error && <p className="form-error" role="alert">{error}</p>}

          {booking && (
            <div className="state-card" role="status">
              <h3>{String(booking.property_name)}</h3>
              <div className="profile-row">
                <span>Booking reference</span>
                <strong>{String(booking.booking_reference)}</strong>
              </div>
              <div className="profile-row">
                <span>Traveler</span>
                <strong>{String(booking.full_name)}</strong>
              </div>
              <div className="profile-row">
                <span>Room</span>
                <strong>{String(booking.room_name)}</strong>
              </div>
              <div className="profile-row">
                <span>Location</span>
                <strong>{String(booking.city)}</strong>
              </div>
              <div className="profile-row">
                <span>Check-in</span>
                <strong>{String(booking.check_in).slice(0, 10)}</strong>
              </div>
              <div className="profile-row">
                <span>Check-out</span>
                <strong>{String(booking.check_out).slice(0, 10)}</strong>
              </div>
              <div className="profile-row">
                <span>Reservation</span>
                <strong>{String(booking.status)}</strong>
              </div>
              <div className="profile-row">
                <span>Payment</span>
                <strong>{String(booking.payment_status)}</strong>
              </div>
              <div className="profile-row">
                <span>Total amount</span>
                <strong>{String(booking.currency)} {String(booking.total_amount)}</strong>
              </div>
            </div>
          )}

          <p className="fine-print">
            Guest lookup is not user authentication. A production account
            system must use verified identity and server-side authorization.
          </p>
        </section>
      </div>
    </main>
  );
}
