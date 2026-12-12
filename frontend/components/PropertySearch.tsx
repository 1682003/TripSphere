"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export default function PropertySearch() {
  const router = useRouter();

  const [destination, setDestination] = useState("");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [guests, setGuests] = useState("2");
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!destination.trim()) {
      setError("Please enter a destination.");
      return;
    }

    if (checkIn && checkOut && checkOut <= checkIn) {
      setError("Check-out must be after check-in.");
      return;
    }

    if (checkIn && !checkOut) {
      setError("Please select a check-out date.");
      return;
    }

    if (checkOut && !checkIn) {
      setError("Please select a check-in date.");
      return;
    }

    const params = new URLSearchParams({
      destination: destination.trim(),
      guests,
    });

    if (checkIn) params.set("checkIn", checkIn);
    if (checkOut) params.set("checkOut", checkOut);

    router.push(`/search?${params.toString()}`);
  }

  return (
    <form className="search-panel" onSubmit={submit}>
      <div className="search-field destination-field">
        <label htmlFor="destination">Where are you going?</label>
        <input
          id="destination"
          value={destination}
          onChange={(event) => setDestination(event.target.value)}
          placeholder="City, destination or property"
          autoComplete="off"
        />
      </div>

      <div className="search-field">
        <label htmlFor="checkin">Check-in</label>
        <input
          id="checkin"
          type="date"
          min={new Date().toISOString().slice(0, 10)}
          value={checkIn}
          onChange={(event) => setCheckIn(event.target.value)}
        />
      </div>

      <div className="search-field">
        <label htmlFor="checkout">Check-out</label>
        <input
          id="checkout"
          type="date"
          min={checkIn || new Date().toISOString().slice(0, 10)}
          value={checkOut}
          onChange={(event) => setCheckOut(event.target.value)}
        />
      </div>

      <div className="search-field guests-field">
        <label htmlFor="guests">Guests</label>
        <select
          id="guests"
          value={guests}
          onChange={(event) => setGuests(event.target.value)}
        >
          {[1, 2, 3, 4, 5, 6, 7, 8].map((number) => (
            <option key={number} value={number}>
              {number} {number === 1 ? "guest" : "guests"}
            </option>
          ))}
        </select>
      </div>

      <button className="button search-button" type="submit">
        Search stays
      </button>

      {error && (
        <p className="form-error search-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}