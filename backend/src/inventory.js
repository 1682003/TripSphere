/**
 * Daily inventory ledger.
 * The database migration maintains room_inventory transactionally
 * whenever holds or reservation states change.
 */
export async function getNightlyAvailability(
  queryable,
  roomTypeId,
  checkIn,
  checkOut,
  totalRooms
) {
  if (!roomTypeId || !checkIn || !checkOut || checkOut <= checkIn) {
    throw new Error("Invalid inventory availability range.");
  }

  // Refresh creates missing future dates and reconciles the ledger.
  await queryable.query(
    `SELECT tripsphere_refresh_room_inventory($1, $2::date, $3::date)`,
    [roomTypeId, checkIn, checkOut]
  );

  const result = await queryable.query(
    `SELECT
       inventory_date AS stay_date,
       available_units AS available,
       total_units AS total
     FROM room_inventory
     WHERE room_type_id = $1
       AND inventory_date >= $2::date
       AND inventory_date < $3::date
     ORDER BY inventory_date`,
    [roomTypeId, checkIn, checkOut]
  );

  const expectedNights = Math.round(
    (Date.parse(`${checkOut}T00:00:00Z`) -
     Date.parse(`${checkIn}T00:00:00Z`)) / 86400000
  );

  if (result.rowCount !== expectedNights) {
    throw new Error("Daily inventory ledger is incomplete for the requested stay.");
  }

  const nights = result.rows.map((row) => ({
    stay_date: row.stay_date,
    available: Number(row.available),
    total: Number(row.total)
  }));

  return {
    nights,
    availableRooms: Math.min(...nights.map((row) => row.available))
  };
}