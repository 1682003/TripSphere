export type Property = {
  id: string | number;
  name?: string;
  title?: string;
  description?: string;
  destination?: string;
  city?: string;
  country?: string;
  address?: string;
  image_url?: string;
  imageUrl?: string;
  rating?: number;
  star_rating?: number;
  price_per_night?: number;
  pricePerNight?: number;
  currency?: string;
  amenities?: string[];
  property_type?: string;
  type?: string;
};

export type RoomType = {
  id: string | number;
  name?: string;
  room_name?: string;
  description?: string;
  capacity?: number;
  max_occupancy?: number;
  price_per_night?: number;
  currency?: string;
  amenities?: string[];
};

export type ApiResult<T> = {
  data: T;
  requestId?: string;
};

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:14011";

async function apiRequest<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      Accept: "application/json",
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(
      `Travel API request failed (${response.status}). Please try again.`
    );
  }

  return response.json() as Promise<T>;
}

function queryString(values: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();

  Object.entries(values).forEach(([key, value]) => {
    if (value !== undefined && String(value).trim() !== "") {
      params.set(key, String(value));
    }
  });

  return params.toString();
}

export async function getProperties(options: {
  destination?: string;
  page?: number;
  limit?: number;
} = {}): Promise<Property[]> {
  const query = queryString({
    destination: options.destination,
    page: options.page ?? 1,
    limit: options.limit ?? 50,
  });

  const result = await apiRequest<{
    data?: Property[];
    properties?: Property[];
  }>(`/api/v1/properties?${query}`);

  return Array.isArray(result.data)
    ? result.data
    : Array.isArray(result.properties)
      ? result.properties
      : [];
}

export async function getProperty(id: string): Promise<Property> {
  const result = await apiRequest<ApiResult<Property>>(
    `/api/v1/properties/${encodeURIComponent(id)}`
  );

  return result.data;
}

export async function getRoomTypes(
  propertyId?: string
): Promise<RoomType[]> {
  const query = propertyId
    ? `?${queryString({ propertyId })}`
    : "";

  const result = await apiRequest<{
    data?: RoomType[];
  }>(`/api/v1/room-types${query}`);

  return Array.isArray(result.data) ? result.data : [];
}

export function propertyName(property: Property) {
  return property.name || property.title || "Unnamed property";
}

export function propertyLocation(property: Property) {
  return [
    property.city || property.destination,
    property.country,
  ].filter(Boolean).join(", ") || property.address || "Location unavailable";
}

export function propertyPrice(property: Property) {
  return Number(
    property.price_per_night ?? property.pricePerNight ?? 0
  );
}

export function propertyImage(property: Property) {
  return (
    property.image_url ||
    property.imageUrl ||
    "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=1000"
  );
}