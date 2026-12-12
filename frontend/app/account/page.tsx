"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import {
  AuthUser,
  getCurrentAccount,
  loginAccount,
  logoutAccount,
  refreshAccount,
  registerAccount,
  lookupBooking
} from "../../lib/api";

type BookingRecord = Record<string, unknown>;

export default function AccountPage() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [lookupEmail, setLookupEmail] = useState("");
  const [reference, setReference] = useState("");
  const [booking, setBooking] = useState<BookingRecord | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    async function restore() {
      const restored = await refreshAccount();
      if (!active || !restored) return;
      setUser(restored);
      try {
        const current = await getCurrentAccount();
        if (active) setUser(current);
      } catch {
        if (active) setUser(null);
      }
    }
    restore();
    return () => { active = false; };
  }, []);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);

    try {
      const account = mode === "register"
        ? await registerAccount({ fullName: fullName.trim(), email: email.trim(), password })
        : await loginAccount({ email: email.trim(), password });

      setUser(account);
      setPassword("");
      setNotice(mode === "register"
        ? "Your traveler account has been created."
        : "You are signed in.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  async function signOut() {
    setError("");
    setLoading(true);
    try {
      await logoutAccount();
      setUser(null);
      setNotice("You have been signed out.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign out failed.");
    } finally {
      setLoading(false);
    }
  }

  async function submitLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBooking(null);
    setLoading(true);
    try {
      const result = await lookupBooking(lookupEmail.trim(), reference.trim());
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
        <h1>Your TripSphere account</h1>
        <p>Manage your traveler identity and retrieve guest reservations.</p>
      </div>

      <div className="account-layout">
        <aside className="account-sidebar">
          <div className="avatar">T</div>
          <h3>{user ? user.fullName : "Traveler account"}</h3>
          <p className="muted">
            {user ? user.email : "Sign in or create a traveler account."}
          </p>
          {user && <p className="fine-print">Role: {user.role}</p>}
          <Link href="/search" className="button button-full">Find a stay</Link>
        </aside>

        <section className="content-card account-content">
          {user ? (
            <>
              <h2>Welcome back</h2>
              <div className="profile-row">
                <span>Name</span><strong>{user.fullName}</strong>
              </div>
              <div className="profile-row">
                <span>Email</span><strong>{user.email}</strong>
              </div>
              <div className="profile-row">
                <span>Account role</span><strong>{user.role}</strong>
              </div>
              <p className="fine-print">
                Your access token is held in memory. The refresh session is stored
                in a Secure-in-production, HttpOnly cookie.
              </p>
              <button className="button" onClick={signOut} disabled={loading}>
                {loading ? "Signing out..." : "Sign out"}
              </button>
            </>
          ) : (
            <>
              <h2>{mode === "login" ? "Sign in" : "Create traveler account"}</h2>
              <div style={{ display: "flex", gap: 12, marginBottom: 20 }}>
                <button type="button" className="button" onClick={() => { setMode("login"); setError(""); }}>
                  Sign in
                </button>
                <button type="button" className="button button-secondary" onClick={() => { setMode("register"); setError(""); }}>
                  Register
                </button>
              </div>

              <form onSubmit={submitAuth}>
                {mode === "register" && (
                  <>
                    <label htmlFor="auth-name">Full name</label>
                    <input id="auth-name" value={fullName} onChange={event => setFullName(event.target.value)} minLength={2} maxLength={150} required />
                  </>
                )}
                <label htmlFor="auth-email">Email</label>
                <input id="auth-email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required />
                <label htmlFor="auth-password">Password</label>
                <input id="auth-password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "register" ? 12 : 1} maxLength={128} value={password} onChange={event => setPassword(event.target.value)} required />
                {mode === "register" && <p className="fine-print">Use at least 12 characters. Public registration always creates a traveler role.</p>}
                <button className="button" disabled={loading}>
                  {loading ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}
                </button>
              </form>
            </>
          )}

          {notice && <p role="status">{notice}</p>}
          {error && <p className="form-error" role="alert">{error}</p>}
        </section>
      </div>

      <section className="content-card" style={{ marginTop: 28 }}>
        <h2>Your booking lookup</h2>
        <p>Retrieve a reservation using the booking email and booking reference.</p>
        <p className="fine-print">Guest lookup is not user authentication.</p>
        <form onSubmit={submitLookup}>
          <label htmlFor="lookup-email">Booking email</label>
          <input id="lookup-email" type="email" value={lookupEmail} onChange={event => setLookupEmail(event.target.value)} required />
          <label htmlFor="lookup-reference">Booking reference</label>
          <input id="lookup-reference" value={reference} onChange={event => setReference(event.target.value)} placeholder="TS-XXXXXXXXXX" required />
          <button className="button" disabled={loading}>{loading ? "Looking up..." : "Find booking"}</button>
        </form>

        {booking && (
          <div className="state-card" role="status">
            <h3>{String(booking.property_name ?? "Reservation")}</h3>
            {[
              ["Booking reference", booking.booking_reference],
              ["Traveler", booking.full_name],
              ["Room", booking.room_name],
              ["Location", booking.city],
              ["Check-in", booking.check_in],
              ["Check-out", booking.check_out],
              ["Reservation", booking.status],
              ["Payment", booking.payment_status],
              ["Total amount", `${String(booking.currency ?? "")} ${String(booking.total_amount ?? "")}`]
            ].map(([label, value]) => (
              <div className="profile-row" key={String(label)}>
                <span>{String(label)}</span><strong>{String(value ?? "Ã¢â‚¬â€")}</strong>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}