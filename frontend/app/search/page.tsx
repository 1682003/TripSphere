"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import PropertyCard from "../../components/PropertyCard";
import {
  getProperties,
  Property,
  propertyPrice,
} from "../../lib/api";
import PropertySearch from "../../components/PropertySearch";

function SearchResults() {
  const params = useSearchParams();

  const destination = params.get("destination") || "";
  const checkIn = params.get("checkIn") || "";
  const checkOut = params.get("checkOut") || "";
  const guests = params.get("guests") || "2";

  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [maxPrice, setMaxPrice] = useState("all");
  const [minimumRating, setMinimumRating] = useState("0");
  const [sort, setSort] = useState("recommended");

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const data = await getProperties({
          destination,
          limit: 100,
        });

        if (active) setProperties(data);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load properties."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();

    return () => {
      active = false;
    };
  }, [destination]);

  const filtered = useMemo(() => {
    let result = [...properties];

    if (destination.trim()) {
      const term = destination.toLowerCase();

      result = result.filter((property) => {
        const searchable = [
          property.name,
          property.title,
          property.city,
          property.destination,
          property.country,
          property.address,
        ].filter(Boolean).join(" ").toLowerCase();

        return searchable.includes(term);
      });
    }

    if (maxPrice !== "all") {
      result = result.filter(
        (property) => propertyPrice(property) <= Number(maxPrice)
      );
    }

    result = result.filter(
      (property) =>
        Number(property.rating ?? property.star_rating ?? 0) >=
        Number(minimumRating)
    );

    if (sort === "price-low") {
      result.sort((a, b) => propertyPrice(a) - propertyPrice(b));
    }

    if (sort === "price-high") {
      result.sort((a, b) => propertyPrice(b) - propertyPrice(a));
    }

    if (sort === "rating") {
      result.sort(
        (a, b) =>
          Number(b.rating ?? b.star_rating ?? 0) -
          Number(a.rating ?? a.star_rating ?? 0)
      );
    }

    return result;
  }, [properties, destination, maxPrice, minimumRating, sort]);

  return (
    <main className="container page-container">
      <div className="page-heading">
        <span className="eyebrow">DISCOVER YOUR NEXT STAY</span>
        <h1>Explore properties</h1>
        <p>Search destinations and compare places to stay.</p>
      </div>

      <PropertySearch />

      <div className="search-context">
        <div>
          <strong>
            {destination ? `Results for ${destination}` : "All properties"}
          </strong>
          <p>
            {checkIn && checkOut
              ? `${checkIn} → ${checkOut} · ${guests} guests`
              : "Choose your dates to plan your stay."}
          </p>
        </div>
        <span>{filtered.length} properties</span>
      </div>

      <div className="results-layout">
        <aside className="filter-panel">
          <h3>Filters</h3>

          <label htmlFor="price-filter">Maximum nightly price</label>
          <select
            id="price-filter"
            value={maxPrice}
            onChange={(event) => setMaxPrice(event.target.value)}
          >
            <option value="all">Any price</option>
            <option value="2000">Up to ₹2,000</option>
            <option value="5000">Up to ₹5,000</option>
            <option value="10000">Up to ₹10,000</option>
            <option value="20000">Up to ₹20,000</option>
          </select>

          <label htmlFor="rating-filter">Minimum rating</label>
          <select
            id="rating-filter"
            value={minimumRating}
            onChange={(event) => setMinimumRating(event.target.value)}
          >
            <option value="0">Any rating</option>
            <option value="3">3+ stars</option>
            <option value="4">4+ stars</option>
            <option value="4.5">4.5+ stars</option>
          </select>

          <label htmlFor="sort-filter">Sort by</label>
          <select
            id="sort-filter"
            value={sort}
            onChange={(event) => setSort(event.target.value)}
          >
            <option value="recommended">Recommended</option>
            <option value="price-low">Price: low to high</option>
            <option value="price-high">Price: high to low</option>
            <option value="rating">Guest rating</option>
          </select>

          <button
            className="button button-outline filter-reset"
            onClick={() => {
              setMaxPrice("all");
              setMinimumRating("0");
              setSort("recommended");
            }}
          >
            Reset filters
          </button>
        </aside>

        <section className="results-content">
          {loading && (
            <div className="state-card" role="status">
              <div className="loader" />
              <h3>Finding your stays...</h3>
              <p>Loading property information.</p>
            </div>
          )}

          {!loading && error && (
            <div className="state-card error-state" role="alert">
              <h3>We couldn&apos;t load properties.</h3>
              <p>{error}</p>
              <p>
                Check that the TripSphere backend is running and its API
                address is configured.
              </p>
            </div>
          )}

          {!loading && !error && filtered.length === 0 && (
            <div className="state-card">
              <h3>No matching properties found.</h3>
              <p>Try another destination or adjust your filters.</p>
            </div>
          )}

          {!loading && !error && filtered.length > 0 && (
            <div className="property-grid">
              {filtered.map((property) => (
                <PropertyCard
                  key={property.id}
                  property={property}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <main className="container page-container">
          <div className="state-card">Loading search...</div>
        </main>
      }
    >
      <SearchResults />
    </Suspense>
  );
}