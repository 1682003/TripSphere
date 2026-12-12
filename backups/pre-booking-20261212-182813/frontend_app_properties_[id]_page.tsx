"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  getProperty,
  getRoomTypes,
  Property,
  RoomType,
  propertyImage,
  propertyLocation,
  propertyName,
  propertyPrice,
} from "../../../lib/api";

export default function PropertyDetailsPage() {
  const params = useParams();
  const router = useRouter();

  const id = String(params.id || "");

  const [property, setProperty] = useState<Property | null>(null);
  const [rooms, setRooms] = useState<RoomType[]>([]);
  const [selectedRoom, setSelectedRoom] = useState("");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [guests, setGuests] = useState("2");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const [propertyData, roomData] = await Promise.all([
          getProperty(id),
          getRoomTypes(id),
        ]);

        if (!active) return;

        setProperty(propertyData);
        setRooms(roomData);
        if (roomData.length > 0) {
          setSelectedRoom(String(roomData[0].id));
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load this property."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    if (id) load();

    return () => {
      active = false;
    };
  }, [id]);

  function continueToCheckout() {
    if (!checkIn || !checkOut || checkOut <= checkIn) {
      setError("Choose valid check-in and check-out dates.");
      return;
    }

    if (!selectedRoom) {
      setError("Please select a room.");
      return;
    }

    const query = new URLSearchParams({
      propertyId: id,
      roomId: selectedRoom,
      checkIn,
      checkOut,
      guests,
    });

    router.push(`/checkout?${query.toString()}`);
  }

  if (loading) {
    return (
      <main className="container page-container">
        <div className="state-card">Loading property details...</div>
      </main>
    );
  }

  if (error && !property) {
    return (
      <main className="container page-container">
        <div className="state-card error-state">
          <h2>Property unavailable</h2>
          <p>{error}</p>
          <Link href="/search" className="button">
            Back to search
          </Link>
        </div>
      </main>
    );
  }

  if (!property) return null;

  return (
    <main className="container page-container">
      <Link href="/search" className="back-link">
        ← Back to properties
      </Link>

      <div className="property-detail-heading">
        <div>
          <span className="eyebrow">PROPERTY DETAILS</span>
          <h1>{propertyName(property)}</h1>
          <p>{propertyLocation(property)}</p>
        </div>
        {Number(property.rating ?? property.star_rating ?? 0) > 0 && (
          <span className="detail-rating">
            ★ {Number(property.rating ?? property.star_rating).toFixed(1)}
          </span>
        )}
      </div>

      <div className="detail-image-wrap">
        <img
          src={propertyImage(property)}
          alt={propertyName(property)}
          className="detail-image"
        />
      </div>

      <div className="detail-layout">
        <section className="detail-main">
          <div className="content-card">
            <span className="eyebrow">ABOUT THIS STAY</span>
            <h2>Welcome to {propertyName(property)}</h2>
            <p>
              {property.description ||
                "Explore this property and review its room options before planning your stay."}
            </p>
          </div>

          <div className="content-card">
            <span className="eyebrow">ROOM OPTIONS</span>
            <h2>Choose your room</h2>

            {rooms.length === 0 && (
              <div className="empty-inline">
                Room options are not currently available from the API.
              </div>
            )}

            {rooms.map((room) => {
              const roomName = room.name || room.room_name || "Room";
              const roomCapacity =
                room.capacity ?? room.max_occupancy ?? 2;

              return (
                <label
                  className={`room-option ${
                    selectedRoom === String(room.id) ? "room-selected" : ""
                  }`}
                  key={room.id}
                >
                  <input
                    type="radio"
                    name="room"
                    value={String(room.id)}
                    checked={selectedRoom === String(room.id)}
                    onChange={() => setSelectedRoom(String(room.id))}
                  />

                  <span className="room-option-content">
                    <strong>{roomName}</strong>
                    <span>{room.description || "Comfortable accommodation"}</span>
                    <span>Maximum occupancy: {roomCapacity}</span>
                  </span>

                  <strong>
                    {room.currency || property.currency || "INR"}{" "}
                    {Number(
                      room.price_per_night ?? propertyPrice(property)
                    ).toLocaleString("en-IN")}
                    <small> / night</small>
                  </strong>
                </label>
              );
            })}
          </div>
        </section>

        <aside className="booking-panel">
          <span className="eyebrow">PLAN YOUR STAY</span>
          <h2>Reserve your dates</h2>

          <label htmlFor="detail-checkin">Check-in</label>
          <input
            id="detail-checkin"
            type="date"
            min={new Date().toISOString().slice(0, 10)}
            value={checkIn}
            onChange={(event) => setCheckIn(event.target.value)}
          />

          <label htmlFor="detail-checkout">Check-out</label>
          <input
            id="detail-checkout"
            type="date"
            min={checkIn || new Date().toISOString().slice(0, 10)}
            value={checkOut}
            onChange={(event) => setCheckOut(event.target.value)}
          />

          <label htmlFor="detail-guests">Guests</label>
          <select
            id="detail-guests"
            value={guests}
            onChange={(event) => setGuests(event.target.value)}
          >
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n} value={n}>{n} guests</option>
            ))}
          </select>

          <div className="booking-price">
            <strong>
              {property.currency || "INR"}{" "}
              {propertyPrice(property).toLocaleString("en-IN")}
            </strong>
            <span>/ night · indicative property price</span>
          </div>

          <button
            className="button button-full"
            onClick={continueToCheckout}
          >
            Continue to checkout
          </button>

          {error && <p className="form-error" role="alert">{error}</p>}

          <p className="fine-print">
            Availability and final booking confirmation require the booking
            service. No reservation is created on this screen.
          </p>
        </aside>
      </div>
    </main>
  );
}