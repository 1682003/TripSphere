"use client";

import Link from "next/link";
import { FormEvent, Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";

function CheckoutContent() {
  const params = useSearchParams();

  const propertyId = params.get("propertyId") || "";
  const roomId = params.get("roomId") || "";
  const checkIn = params.get("checkIn") || "";
  const checkOut = params.get("checkOut") || "";
  const guests = params.get("guests") || "2";

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [specialRequest, setSpecialRequest] = useState("");
  const [error, setError] = useState("");
  const [validated, setValidated] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setValidated(false);

    if (!propertyId || !roomId || !checkIn || !checkOut) {
      setError("Your stay details are incomplete. Return to the property page.");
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

    if (!/^[0-9+()\-\s]{8,20}$/.test(phone)) {
      setError("Enter a valid contact number.");
      return;
    }

    setValidated(true);
  }

  return (
    <main className="container page-container">
      <div className="page-heading">
        <span className="eyebrow">YOUR TRIP</span>
        <h1>Booking checkout</h1>
        <p>Review your stay details and traveler information.</p>
      </div>

      <div className="checkout-layout">
        <form className="content-card checkout-form" onSubmit={submit}>
          <h2>Traveler information</h2>

          <label htmlFor="traveler-name">Full name</label>
          <input
            id="traveler-name"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            placeholder="Enter your full name"
            required
            minLength={2}
          />

          <label htmlFor="traveler-email">Email address</label>
          <input
            id="traveler-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            required
          />

          <label htmlFor="traveler-phone">Contact number</label>
          <input
            id="traveler-phone"
            type="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="+91 00000 00000"
            required
          />

          <label htmlFor="special-request">Special requests (optional)</label>
          <textarea
            id="special-request"
            rows={4}
            value={specialRequest}
            onChange={(event) => setSpecialRequest(event.target.value)}
            placeholder="Any requests for your stay?"
          />

          {error && <p className="form-error" role="alert">{error}</p>}

          <button className="button button-full" type="submit">
            Validate checkout details
          </button>

          {validated && (
            <div className="notice-box" role="status">
              <strong>Traveler details validated.</strong>
              <p>
                Your checkout information is ready. No booking or payment
                has been submitted because the reservation and payment
                endpoints belong to Assessment 02 and Assessment 08.
              </p>
            </div>
          )}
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
            <strong>Payment not collected</strong>
            <p>
              This is a checkout UI preview. No real payment credentials
              should be entered here.
            </p>
          </div>

          <Link href="/search" className="text-link">
            Continue exploring →
          </Link>
        </aside>
      </div>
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