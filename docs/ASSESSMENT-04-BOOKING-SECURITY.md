# Assessment 04 — Booking Security

## Implemented controls

- Passwords are hashed using Node.js scrypt with per-password random salts.
- Public registration can only create the `traveler` role.
- Privileged roles cannot be selected through public registration.
- Access tokens use HS256, a configured server secret, issuer, audience and expiry.
- Access tokens expire after 15 minutes.
- Authenticated requests reload the active user and role from PostgreSQL.
- Refresh tokens are random high-entropy values.
- Only SHA-256 hashes of refresh tokens are stored in PostgreSQL.
- Refresh tokens expire after seven days.
- Refresh token rotation revokes the previous token in the same transaction.
- Refresh tokens are delivered using an HttpOnly cookie, not JSON or browser storage.
- Refresh cookies use SameSite=Lax and Secure when NODE_ENV is production.
- Cookie-authenticated refresh and logout require a double-submit CSRF token.
- CSRF tokens are generated with cryptographically secure random bytes.
- Access tokens are held in frontend JavaScript memory only.
- The frontend sends credentials with API requests and adds bearer access tokens when available.
- Frontend refresh requests are coalesced to reduce parallel refresh races.
- Manager endpoints are restricted to property managers and administrators.
- Property managers only see properties assigned to their account.
- The manager frontend uses the authenticated manager endpoint, not the public property directory.
- Platform administrator user listing excludes password hashes and token data.
- Authentication events are recorded in audit_logs.
- Login attempts are throttled per process and IP/email key.

## API endpoints

| Method | Endpoint | Access |
|---|---|---|
| POST | /api/v1/auth/register | Public; creates traveler |
| POST | /api/v1/auth/login | Public |
| POST | /api/v1/auth/refresh | Refresh cookie + CSRF |
| POST | /api/v1/auth/logout | Refresh cookie + CSRF |
| GET | /api/v1/auth/me | Bearer access token |
| GET | /api/v1/manager/properties | property_manager / platform_admin |
| GET | /api/v1/admin/users | platform_admin |

## Environment

`JWT_ACCESS_SECRET` must contain at least 32 bytes.
Do not commit `.env` or real credentials.

## Security limitations

- Login throttling currently uses process memory. Multi-instance production deployment requires shared Redis-backed rate limiting.
- Access tokens are short-lived but are not individually stored or revoked. Account deactivation is enforced on each authenticated request. Refresh tokens are persisted and revocable.
- The first administrator must be provisioned through a trusted operator procedure. Public registration cannot create privileged roles.
- Guest booking and guest itinerary verification remain separate from registered-account authentication.
- Payment and refund workflows remain sandbox-only.
- The CSRF double-submit design assumes HTTPS in production and an exact configured CORS origin. Deployments should also enforce an explicit Origin allow-list at the reverse proxy/API boundary.
- In-memory access tokens are lost on a full browser reload; the browser restores the session using the HttpOnly refresh cookie.
- The login limiter is process-local and is not a substitute for distributed abuse controls.

## Migration

`0002_auth_refresh_tokens.sql` adds refresh-token persistence.
The already-applied `0001_baseline.sql` remains unchanged.