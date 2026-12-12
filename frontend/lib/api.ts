import { getAccessToken, setAccessToken } from "./session";
export type Property = {
  id: string;
  is_active?: boolean;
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
  average_rating?: number | string;
  star_rating?: number | string;
  price_per_night?: number;
  pricePerNight?: number;
  starting_price?: number | string;
  currency?: string;
  amenities?: string[];
  property_type?: string;
  type?: string;
  rooms?: RoomType[];
};

export type RoomType = {
  id: string;
  property_id?: string;
  name?: string;
  room_name?: string;
  description?: string;
  capacity?: number;
  max_occupancy?: number;
  max_guests?: number;
  price_per_night?: number | string;
  base_price?: number | string;
  price?: number | string;
  currency?: string;
  amenities?: string[];
};

export type BookingInput = {
  propertyId: string;
  roomTypeId: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  rooms: number;
  guest: {
    fullName: string;
    email: string;
    phone: string;
  };
};

export type Booking = {
  id: string;
  bookingReference: string;
  status: string;
  paymentStatus: string;
  roomName?: string;
  propertyName?: string | null;
  checkIn: string;
  checkOut: string;
  guests: number;
  rooms: number;
  currency: string;
  pricing: {
    baseAmount: string;
    taxes: string;
    totalAmount: string;
  };
  holdExpiresAt: string;
};

export type ApiResult<T> = {
  data: T;
  requestId?: string;
  idempotentReplay?: boolean;
};

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:14011";

async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAccessToken();
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
    cache: "no-store",
  });

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      body?.error?.message ||
      `Travel API request failed (${response.status}).`
    );
  }

  return body as T;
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
    q: options.destination,
    page: options.page ?? 1,
    limit: options.limit ?? 50,
  });

  const result = await apiRequest<{ data?: Property[] }>(
    `/api/v1/properties?${query}`
  );

  return Array.isArray(result.data) ? result.data : [];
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

  const result = await apiRequest<{ data?: RoomType[] }>(
    `/api/v1/room-types${query}`
  );

  return Array.isArray(result.data) ? result.data : [];
}

export async function createBooking(
  input: BookingInput,
  idempotencyKey: string
): Promise<Booking> {
  const result = await apiRequest<ApiResult<Booking>>(
    "/api/v1/reservations",
    {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(input),
    }
  );

  return result.data;
}

export async function paySandbox(bookingId: string) {
  const result = await apiRequest<ApiResult<{
    bookingReference: string;
    status: string;
    paymentStatus: string;
    sandbox: boolean;
    message?: string;
  }>>(
    `/api/v1/reservations/${encodeURIComponent(bookingId)}/sandbox-payment`,
    { method: "POST", body: JSON.stringify({}) }
  );

  return result.data;
}

export async function lookupBooking(
  email: string,
  bookingReference: string
) {
  const result = await apiRequest<ApiResult<Record<string, unknown>>>(
    "/api/v1/reservations/lookup",
    {
      method: "POST",
      body: JSON.stringify({ email, bookingReference }),
    }
  );

  return result.data;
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
    property.starting_price ??
    property.price_per_night ??
    property.pricePerNight ??
    0
  );
}

export function roomPrice(room: RoomType) {
  return Number(room.price ?? room.base_price ?? room.price_per_night ?? 0);
}

export function roomCapacity(room: RoomType) {
  return Number(room.max_guests ?? room.max_occupancy ?? room.capacity ?? 2);
}

export function propertyImage(property: Property) {
  return (
    property.image_url ||
    property.imageUrl ||
    "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=1000"
  );
}


export type AuthUser = {
  id: string;
  fullName: string;
  email: string;
  role: string;
  createdAt?: string;
};

type AuthResponse = {
  data: {
    user: AuthUser;
    accessToken: string;
    tokenType: string;
    expiresIn: number;
    csrfToken: string;
  };
};

function csrfCookieValue() {
  if (typeof document === "undefined") return "";
  const entry = document.cookie.split(";")
    .map(value => value.trim())
    .find(value => value.startsWith("ts_csrf="));
  return entry ? decodeURIComponent(entry.slice("ts_csrf=".length)) : "";
}

let refreshPromise: Promise<AuthUser | null> | null = null;

export async function registerAccount(input: {
  fullName: string;
  email: string;
  password: string;
}): Promise<AuthUser> {
  const result = await apiRequest<AuthResponse>("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify(input)
  });
  setAccessToken(result.data.accessToken);
  return result.data.user;
}

export async function loginAccount(input: {
  email: string;
  password: string;
}): Promise<AuthUser> {
  const result = await apiRequest<AuthResponse>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify(input)
  });
  setAccessToken(result.data.accessToken);
  return result.data.user;
}

export async function refreshAccount(): Promise<AuthUser | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const csrfToken = csrfCookieValue();
    if (!csrfToken) {
      setAccessToken(null);
      return null;
    }

    try {
      const result = await apiRequest<AuthResponse>("/api/v1/auth/refresh", {
        method: "POST",
        headers: { "X-CSRF-Token": csrfToken },
        body: JSON.stringify({})
      });
      setAccessToken(result.data.accessToken);
      return result.data.user;
    } catch {
      setAccessToken(null);
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function getCurrentAccount(): Promise<AuthUser> {
  const result = await apiRequest<ApiResult<{ user: AuthUser }>>(
    "/api/v1/auth/me"
  );
  return result.data.user;
}

export async function logoutAccount() {
  const csrfToken = csrfCookieValue();

  try {
    await apiRequest("/api/v1/auth/logout", {
      method: "POST",
      headers: { "X-CSRF-Token": csrfToken },
      body: JSON.stringify({})
    });
  } finally {
    setAccessToken(null);
  }
}

export async function getManagerProperties(): Promise<Property[]> {
  const result = await apiRequest<{ data?: Property[] }>(
    "/api/v1/manager/properties"
  );
  return Array.isArray(result.data) ? result.data : [];
}