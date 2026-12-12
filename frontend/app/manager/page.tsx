"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AuthUser,
  getCurrentAccount,
  getManagerProperties,
  refreshAccount,
  Property,
  propertyLocation,
  propertyName
} from "../../lib/api";

export default function ManagerPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [properties, setProperties] = useState<Property[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        let account = await refreshAccount();
        if (!account) {
          setError("Sign in with an authorized property manager account to continue.");
          return;
        }

        account = await getCurrentAccount();
        if (!active) return;
        setUser(account);

        if (!["property_manager", "platform_admin"].includes(account.role)) {
          setError("Access denied. This portal is restricted to property managers and platform administrators.");
          return;
        }

        const rows = await getManagerProperties();
        if (active) setProperties(rows);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Unable to load manager properties.");
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => { active = false; };
  }, []);

  return (
    <main className="container page-container">
      <div className="page-heading">
        <span className="eyebrow">PROPERTY DIRECTORY &amp; OPERATIONS</span>
        <h1>Property manager portal</h1>
        <p>Only assigned properties are returned by the authenticated manager API.</p>
      </div>

      {loading && <p>Loading secure manager workspace...</p>}

      {error && (
        <section className="content-card">
          <h2>Manager access unavailable</h2>
          <p className="form-error" role="alert">{error}</p>
          <Link className="button" href="/account">Go to account sign in</Link>
        </section>
      )}

      {user && !error && !loading && (
        <section className="content-card">
          <h2>Welcome, {user.fullName}</h2>
          <p>{user.email} Â· {user.role}</p>
          <h3>Your assigned properties</h3>
          {properties.length === 0 && <p>No properties are currently assigned to this account.</p>}
          <div className="property-grid">
            {properties.map(property => (
              <article className="property-card" key={property.id}>
                <div className="property-card-content">
                  <h3>{propertyName(property)}</h3>
                  <p>{propertyLocation(property)}</p>
                  <p>Status: {property.is_active === false ? "Inactive" : "Active"}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}