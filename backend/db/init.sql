CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role VARCHAR(40) NOT NULL CHECK (
        role IN ('traveler','property_manager','booking_support','platform_admin')
    ),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS properties (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    slug VARCHAR(220) NOT NULL UNIQUE,
    description TEXT,
    property_type VARCHAR(60) NOT NULL DEFAULT 'hotel',
    city VARCHAR(100) NOT NULL,
    country VARCHAR(100) NOT NULL,
    address TEXT,
    latitude NUMERIC(10,7),
    longitude NUMERIC(10,7),
    star_rating NUMERIC(2,1) CHECK (star_rating BETWEEN 0 AND 5),
    average_rating NUMERIC(3,2) DEFAULT 0,
    review_count INTEGER NOT NULL DEFAULT 0,
    manager_id UUID REFERENCES users(id),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS room_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    description TEXT,
    max_guests INTEGER NOT NULL CHECK (max_guests > 0),
    bed_description VARCHAR(120),
    base_price NUMERIC(12,2) NOT NULL CHECK (base_price >= 0),
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    total_rooms INTEGER NOT NULL CHECK (total_rooms >= 0),
    amenities JSONB NOT NULL DEFAULT '[]',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS room_inventory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
    inventory_date DATE NOT NULL,
    total_units INTEGER NOT NULL CHECK (total_units >= 0),
    available_units INTEGER NOT NULL CHECK (
        available_units >= 0 AND available_units <= total_units
    ),
    version INTEGER NOT NULL DEFAULT 1,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(room_type_id, inventory_date)
);

CREATE TABLE IF NOT EXISTS rate_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    refundable BOOLEAN NOT NULL DEFAULT FALSE,
    breakfast_included BOOLEAN NOT NULL DEFAULT FALSE,
    cancellation_policy JSONB NOT NULL DEFAULT '{}',
    price_multiplier NUMERIC(6,3) NOT NULL DEFAULT 1.0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS guests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id),
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(255),
    phone VARCHAR(40),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_holds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_type_id UUID NOT NULL REFERENCES room_types(id),
    guest_id UUID REFERENCES guests(id),
    check_in DATE NOT NULL,
    check_out DATE NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    status VARCHAR(30) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active','converted','expired','released')),
    expires_at TIMESTAMPTZ NOT NULL,
    idempotency_key VARCHAR(200) UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (check_out > check_in)
);

CREATE INDEX IF NOT EXISTS idx_inventory_holds_expiry
ON inventory_holds(expires_at) WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_inventory_holds_room_dates
ON inventory_holds(room_type_id, check_in, check_out);

CREATE TABLE IF NOT EXISTS reservations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_reference VARCHAR(30) NOT NULL UNIQUE,
    traveler_id UUID REFERENCES users(id),
    guest_id UUID REFERENCES guests(id),
    property_id UUID NOT NULL REFERENCES properties(id),
    room_type_id UUID NOT NULL REFERENCES room_types(id),
    rate_plan_id UUID REFERENCES rate_plans(id),
    check_in DATE NOT NULL,
    check_out DATE NOT NULL,
    guests_count INTEGER NOT NULL CHECK (guests_count > 0),
    rooms_count INTEGER NOT NULL DEFAULT 1 CHECK (rooms_count > 0),
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    subtotal NUMERIC(12,2) NOT NULL CHECK (subtotal >= 0),
    taxes NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (taxes >= 0),
    total_amount NUMERIC(12,2) NOT NULL CHECK (total_amount >= 0),
    status VARCHAR(30) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','confirmed','checked_in','completed','cancelled','failed')),
    hold_id UUID REFERENCES inventory_holds(id),
    idempotency_key VARCHAR(200) UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (check_out > check_in)
);

CREATE INDEX IF NOT EXISTS idx_reservations_traveler
ON reservations(traveler_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reservations_property
ON reservations(property_id, check_in, check_out);

CREATE INDEX IF NOT EXISTS idx_reservations_status
ON reservations(status);

CREATE TABLE IF NOT EXISTS payment_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reservation_id UUID NOT NULL REFERENCES reservations(id),
    provider VARCHAR(60) NOT NULL DEFAULT 'sandbox',
    provider_reference VARCHAR(200) UNIQUE,
    amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    status VARCHAR(30) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','authorized','captured','failed','refunded')),
    idempotency_key VARCHAR(200) UNIQUE,
    provider_payload JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cancellation_policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    property_id UUID REFERENCES properties(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    rules JSONB NOT NULL DEFAULT '{}',
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS refunds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID NOT NULL REFERENCES payment_transactions(id),
    amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
    status VARCHAR(30) NOT NULL DEFAULT 'pending',
    provider_reference VARCHAR(200),
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id),
    reservation_id UUID REFERENCES reservations(id),
    channel VARCHAR(30) NOT NULL,
    recipient VARCHAR(255) NOT NULL,
    subject VARCHAR(255),
    body TEXT NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES users(id),
    entity_type VARCHAR(80) NOT NULL,
    entity_id UUID,
    action VARCHAR(80) NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}',
    request_id VARCHAR(120),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_properties_city
ON properties(city) WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_room_types_property
ON room_types(property_id) WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_room_inventory_date
ON room_inventory(inventory_date, room_type_id);

CREATE INDEX IF NOT EXISTS idx_payment_reservation
ON payment_transactions(reservation_id);

-- Demo seed properties. Synthetic data only.
INSERT INTO properties
(name, slug, description, property_type, city, country, address, star_rating, average_rating, review_count)
VALUES
('The Grand Palace', 'the-grand-palace-jaipur',
 'A premium city hotel with modern rooms and excellent hospitality.',
 'hotel', 'Jaipur', 'India', 'MI Road, Jaipur', 5, 4.8, 1240),
('Mountain View Retreat', 'mountain-view-retreat-manali',
 'A peaceful mountain retreat with beautiful valley views.',
 'resort', 'Manali', 'India', 'Old Manali, Himachal Pradesh', 4, 4.7, 860),
('Coastal Breeze Resort', 'coastal-breeze-goa',
 'A relaxing beachside property for memorable holidays.',
 'resort', 'Goa', 'India', 'Candolim Beach, Goa', 5, 4.6, 930),
('Urban Comfort Suites', 'urban-comfort-mumbai',
 'Comfortable rooms in a convenient business district location.',
 'hotel', 'Mumbai', 'India', 'Andheri East, Mumbai', 4, 4.4, 510)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO room_types
(property_id, name, description, max_guests, bed_description, base_price, total_rooms, amenities)
SELECT p.id, 'Deluxe Room', 'Comfortable room with premium amenities.',
       2, '1 King Bed', 3499, 20,
       '["WiFi","Air Conditioning","Breakfast","TV"]'::jsonb
FROM properties p
WHERE p.slug = 'the-grand-palace-jaipur'
AND NOT EXISTS (
    SELECT 1 FROM room_types r WHERE r.property_id = p.id AND r.name = 'Deluxe Room'
);

INSERT INTO room_types
(property_id, name, description, max_guests, bed_description, base_price, total_rooms, amenities)
SELECT p.id, 'Mountain View Suite', 'Spacious suite overlooking the mountains.',
       3, '1 King Bed', 4999, 12,
       '["WiFi","Mountain View","Heating","Breakfast"]'::jsonb
FROM properties p
WHERE p.slug = 'mountain-view-retreat-manali'
AND NOT EXISTS (
    SELECT 1 FROM room_types r WHERE r.property_id = p.id AND r.name = 'Mountain View Suite'
);

INSERT INTO room_types
(property_id, name, description, max_guests, bed_description, base_price, total_rooms, amenities)
SELECT p.id, 'Ocean View Room', 'Room with a relaxing ocean view.',
       2, '1 Queen Bed', 5999, 15,
       '["WiFi","Ocean View","Pool","Breakfast"]'::jsonb
FROM properties p
WHERE p.slug = 'coastal-breeze-goa'
AND NOT EXISTS (
    SELECT 1 FROM room_types r WHERE r.property_id = p.id AND r.name = 'Ocean View Room'
);

INSERT INTO room_types
(property_id, name, description, max_guests, bed_description, base_price, total_rooms, amenities)
SELECT p.id, 'Executive Room', 'Modern room for business and leisure travelers.',
       2, '1 Queen Bed', 4299, 18,
       '["WiFi","Workspace","Air Conditioning","TV"]'::jsonb
FROM properties p
WHERE p.slug = 'urban-comfort-mumbai'
AND NOT EXISTS (
    SELECT 1 FROM room_types r WHERE r.property_id = p.id AND r.name = 'Executive Room'
);
