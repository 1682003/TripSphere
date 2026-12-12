"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getProperties, Property, propertyLocation, propertyName } from "../../lib/api";

export default function ManagerPage() {
  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    getProperties({ limit: 100 })
      .then((data) => {
        if (active) setProperties(data);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load property records."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="container page-container">
      <div className="page-heading">
        <span className="eyebrow">PROPERTY OPERATIONS</span>
        <h1>Property manager portal</h1>
        <p>Review property records and access property operations.</p>
      </div>

      <div className="manager-stats">
        <div className="stat-card">
          <span>Properties returned by API</span>
          <strong>{loading ? "..." : properties.length}</strong>
        </div>
        <div className="stat-card">
          <span>Inventory controls</span>
          <strong>Next module</strong>
        </div>
        <div className="stat-card">
          <span>Reservation operations</span>
          <strong>Next module</strong>
        </div>
      </div>

      <section className="content-card">
        <div className="section-heading">
          <div>
            <span className="eyebrow">PROPERTY DIRECTORY</span>
            <h2>Managed property records</h2>
          </div>
          <Link href="/search" className="text-link">
            View traveler search →
          </Link>
        </div>

        {loading && <p role="status">Loading property records...</p>}

        {error && (
          <div className="state-card error-state" role="alert">
            <h3>Unable to load property records.</h3>
            <p>{error}</p>
          </div>
        )}

        {!loading && !error && properties.length === 0 && (
          <div className="state-card">
            No property records were returned by the backend.
          </div>
        )}

        {!loading && !error && properties.length > 0 && (
          <div className="manager-property-list">
            {properties.map((property) => (
              <div className="manager-property-row" key={property.id}>
                <div>
                  <strong>{propertyName(property)}</strong>
                  <span>{propertyLocation(property)}</span>
                </div>
                <Link
                  href={`/properties/${encodeURIComponent(String(property.id))}`}
                  className="button button-small button-outline"
                >
                  View
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="notice-box manager-notice">
        Property write permissions, inventory updates and staff
        authorization must be enforced by authenticated backend APIs.
        This assessment delivers the portal interface; it does not
        grant unauthenticated users permission to modify inventory.
      </div>
    </main>
  );
}