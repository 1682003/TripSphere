# TripSphere API Domain Coverage

Route-name matching only; a match does not prove complete business behavior.

| Domain | Matching routes | Review status |
|---|---|---|
| Property search | GET /api/v1/properties<br>GET /api/v1/properties/{id}<br>GET /manager/properties<br>GET /api/v1/search/properties | Found Ã¢â‚¬â€ verify handler |
| Availability | GET /api/v1/room-types<br>GET /availability<br>GET /integrations/inventory/{roomTypeId} | Found Ã¢â‚¬â€ verify handler |
| Inventory holds | POST /inventory-holds | Found Ã¢â‚¬â€ verify handler |
| Reservations | POST /api/v1/reservations<br>POST /api/v1/reservations/{id}/sandbox-payment<br>POST /api/v1/reservations/lookup<br>POST /reservations/{id}/cancel<br>GET /reservations/{id}/itinerary<br>POST /reservations/{id}/refund | Found Ã¢â‚¬â€ verify handler |
| Payments | POST /api/v1/reservations/{id}/sandbox-payment<br>POST /integrations/payment/callback | Found Ã¢â‚¬â€ verify handler |
| Cancellation | POST /reservations/{id}/cancel<br>POST /api/v1/pricing/cancellation-fee | Found Ã¢â‚¬â€ verify handler |
| Refunds | POST /reservations/{id}/refund | Found Ã¢â‚¬â€ verify handler |
| Property inventory | GET /api/v1/room-types<br>GET /integrations/inventory/{roomTypeId}<br>POST /inventory-holds | Found Ã¢â‚¬â€ verify handler |
