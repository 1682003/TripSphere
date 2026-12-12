"use client";

import Link from "next/link";
import { FormEvent, Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createBooking, paySandbox, Booking } from "../../lib/api";

function CheckoutContent() {
  const params = useSearchParams();

  const propertyId = params.get("propertyId") || "";
  const roomId = params.get("roomId") || "";
  const checkIn = params.get("checkIn") || "";
  const checkOut = params.get("checkOut") || "";
  const guests = Number(params.get("guests") || "2");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [rooms, setRooms] = useState("1");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!propertyId || !roomId || !checkIn || !checkOut) {
      setError("Stay details are incomplete. Return to the property page.");
      return;
    }

    if (checkOut <= checkIn) {
      setError("Check-out must be after check-in.");
      return;
    }

    if (fullName.trim().length < 2) {
      setError("Enter your full name.");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Enter a valid email address.");
      return;
    }

    if (!/^[0-9+()\-\s]{8,40}$/.test(phone)) {
      setError("Enter a valid contact number.");
      return;
    }

    setLoading(true);

    try {
      const idempotencyKey = crypto.randomUUID();

      const created = await createBooking({
        propertyId,
        roomTypeId: roomId,
        checkIn,
        checkOut,
        guests,
        rooms: Number(rooms),
        guest: {
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
        },
      }, idempotencyKey);

      setBooking(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create booking.");
    } finally {
      setLoading(false);
    }
  }

  async function confirmSandboxPayment() {
    if (!booking) return;

    setLoading(true);
    setError("");

    try {
      await paySandbox(booking.id);
      setConfirmed(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sandbox payment failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="container page-container">
      <div className="page-heading">
        <span className="eyebrow">YOUR TRIP</span>
        <h1>Booking checkout</h1>
        <p>Create a reservation and confirm it using the payment sandbox.</p>
      </div>

      {!booking ? (
        <div className="checkout-layout">
          <form className="content-card checkout-form" onSubmit={submit}>
            <h2>Traveler information</h2>

            <label htmlFor="traveler-name">Full name</label>
            <input
              id="traveler-name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              required
              minLength={2}
              maxLength={150}
            />

            <label htmlFor="traveler-email">Email address</label>
            <input
              id="traveler-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />

            <label htmlFor="traveler-phone">Contact number</label>
            <input
              id="traveler-phone"
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              required
              minLength={8}
            />

            <label htmlFor="booking-rooms">Number of rooms</label>
            <select
              id="booking-rooms"
              value={rooms}
              onChange={(event) => setRooms(event.target.value)}
            >
              {[1, 2, 3, 4, 5].map((number) => (
                <option key={number} value={number}>{number}</option>
              ))}
            </select>

            {error && <p className="form-error" role="alert">{error}</p>}

            <button className="button button-full" type="submit" disabled={loading}>
              {loading ? "Creating reservation..." : "Create reservation"}
            </button>
          </form>

          <aside className="booking-panel">
            <span className="eyebrow">STAY SUMMARY</span>
            <h2>Your selection</h2>

            <div className="summary-row">
              <span>Property ID</span>
              <strong>{propertyId || "Not selected"}</strong>
            </div>
            <div className="summary-row">
              <span>Room ID</span>
              <strong>{roomId || "Not selected"}</strong>
            </div>
            <div className="summary-row">
              <span>Check-in</span>
              <strong>{checkIn || "Not selected"}</strong>
            </div>
            <div className="summary-row">
              <span>Check-out</span>
              <strong>{checkOut || "Not selected"}</strong>
            </div>
            <div className="summary-row">
              <span>Guests</span>
              <strong>{guests}</strong>
            </div>

            <div className="notice-box">
              <strong>Sandbox payment only</strong>
              <p>No real payment credentials or real money are involved.</p>
            </div>

            <Link href="/search" className="text-link">Continue exploring →</Link>
          </aside>
        </div>
      ) : (
        <section className="content-card">
          <span className="eyebrow">RESERVATION CREATED</span>
          <h2>{confirmed ? "Booking confirmed" : "Reservation pending payment"}</h2>

          <div className="profile-row">
            <span>Booking reference</span>
            <strong>{booking.bookingReference}</strong>
          </div>
          <div className="profile-row">
            <span>Reservation status</span>
            <strong>{confirmed ? "Confirmed" : booking.status}</strong>
          </div>
          <div className="profile-row">
            <span>Room</span>
            <strong>{booking.roomName}</strong>
          </div>
          <div className="profile-row">
            <span>Base amount</span>
            <strong>{booking.currency} {Number(booking.pricing.baseAmount).toLocaleString("en-IN")}</strong>
          </div>
          <div className="profile-row">
            <span>Taxes</span>
            <strong>{booking.currency} {Number(booking.pricing.taxes).toLocaleString("en-IN")}</strong>
          </div>
          <div className="profile-row">
            <span>Total</span>
            <strong>{booking.currency} {Number(booking.pricing.totalAmount).toLocaleString("en-IN")}</strong>
          </div>

          {!confirmed && (
            <div className="notice-box">
              <strong>Simulate sandbox payment</strong>
              <p>This action records a simulated payment and confirms the reservation. No real money is charged.</p>
              <button
                className="button"
                onClick={confirmSandboxPayment}
                disabled={loading}
              >
                {loading ? "Processing..." : "Confirm using payment sandbox"}
              </button>
            </div>
          )}

          {confirmed && (
            <div className="notice-box" role="status">
              <strong>Reservation successfully confirmed.</strong>
              <p>Save your booking reference and email. You will need both to retrieve this guest booking.</p>
              <Link className="button" href="/account">View booking lookup</Link>
            </div>
          )}

          {error && <p className="form-error" role="alert">{error}</p>}
        </section>
      )}
    </main>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense fallback={<main className="container page-container">Loading checkout...</main>}>
      <CheckoutContent />
    </Suspense>
  );
}
