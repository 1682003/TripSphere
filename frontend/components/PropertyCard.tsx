import Link from "next/link";
import {
  Property,
  propertyImage,
  propertyLocation,
  propertyName,
  propertyPrice,
} from "../lib/api";

export default function PropertyCard({
  property,
}: {
  property: Property;
}) {
  const id = String(property.id);
  const rating = Number(property.rating ?? property.star_rating ?? 0);

  return (
    <article className="property-card">
      <Link
        href={`/properties/${encodeURIComponent(id)}`}
        className="property-image-link"
        aria-label={`View ${propertyName(property)}`}
      >
        <img
          className="property-image"
          src={propertyImage(property)}
          alt={propertyName(property)}
        />
        <span className="image-badge">TripSphere Stay</span>
      </Link>

      <div className="property-card-body">
        <div className="property-card-top">
          <span className="property-location">
            {propertyLocation(property)}
          </span>
          {rating > 0 && (
            <span className="property-rating">★ {rating.toFixed(1)}</span>
          )}
        </div>

        <Link
          href={`/properties/${encodeURIComponent(id)}`}
          className="property-title"
        >
          {propertyName(property)}
        </Link>

        <p className="property-description">
          {property.description || "Explore this property and discover your next stay."}
        </p>

        <div className="property-card-footer">
          <div>
            <strong>
              {property.currency || "INR"}{" "}
              {propertyPrice(property).toLocaleString("en-IN")}
            </strong>
            <span className="muted"> / night</span>
          </div>

          <Link
            href={`/properties/${encodeURIComponent(id)}`}
            className="button button-small"
          >
            View stay
          </Link>
        </div>
      </div>
    </article>
  );
}