const DESTINATIONS = {
  indore: { latitude: 22.7196, longitude: 75.8577, city: "Indore", country: "India" },
  mumbai: { latitude: 19.0760, longitude: 72.8777, city: "Mumbai", country: "India" },
  delhi: { latitude: 28.6139, longitude: 77.2090, city: "Delhi", country: "India" },
  bengaluru: { latitude: 12.9716, longitude: 77.5946, city: "Bengaluru", country: "India" },
  bangalore: { latitude: 12.9716, longitude: 77.5946, city: "Bengaluru", country: "India" },
  jaipur: { latitude: 26.9124, longitude: 75.7873, city: "Jaipur", country: "India" },
  goa: { latitude: 15.2993, longitude: 74.1240, city: "Goa", country: "India" },
  pune: { latitude: 18.5204, longitude: 73.8567, city: "Pune", country: "India" },
  hyderabad: { latitude: 17.3850, longitude: 78.4867, city: "Hyderabad", country: "India" },
  chennai: { latitude: 13.0827, longitude: 80.2707, city: "Chennai", country: "India" },
  kolkata: { latitude: 22.5726, longitude: 88.3639, city: "Kolkata", country: "India" },
  agra: { latitude: 27.1767, longitude: 78.0081, city: "Agra", country: "India" },
  shimla: { latitude: 31.1048, longitude: 77.1734, city: "Shimla", country: "India" },
  manali: { latitude: 32.2432, longitude: 77.1892, city: "Manali", country: "India" },
  udaipur: { latitude: 24.5854, longitude: 73.7125, city: "Udaipur", country: "India" }
};

export function normalizeLocation(value) {
  if (typeof value !== "string") {
    throw new TypeError("Location must be a string.");
  }

  const normalized = value.trim().replace(/\s+/g, " ");

  if (normalized.length < 2 || normalized.length > 120) {
    throw new RangeError("Location must contain 2 to 120 characters.");
  }

  return normalized;
}

export function mockGeocode(value) {
  const query = normalizeLocation(value);
  const key = query.toLowerCase();

  const match = DESTINATIONS[key];

  if (!match) {
    return {
      provider: "tripsphere-mock-geocoder",
      mode: "mock",
      query,
      matched: false,
      result: null
    };
  }

  return {
    provider: "tripsphere-mock-geocoder",
    mode: "mock",
    query,
    matched: true,
    result: { ...match }
  };
}
