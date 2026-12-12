export async function enqueueEmail(queryable, {
  reservationId = null,
  recipient,
  subject,
  body
}) {
  if (typeof recipient !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    throw new TypeError("A valid email recipient is required.");
  }

  if (typeof subject !== "string" || !subject.trim() || subject.length > 200) {
    throw new TypeError("A valid email subject is required.");
  }

  if (typeof body !== "string" || !body.trim() || body.length > 10000) {
    throw new TypeError("A valid email body is required.");
  }

  const result = await queryable.query(
    `INSERT INTO notifications (
       reservation_id,
       user_id,
       channel,
       recipient,
       subject,
       body,
       status,
       attempts
     )
     VALUES ($1, NULL, 'email', $2, $3, $4, 'pending', 0)
     RETURNING id, reservation_id, channel, recipient, status, attempts, created_at`,
    [reservationId, recipient.trim(), subject.trim(), body]
  );

  return {
    provider: "tripsphere-email-outbox",
    mode: "mock",
    delivery: "queued",
    notification: result.rows[0]
  };
}

export async function dispatchMockEmailBatch(queryable, limit = 20) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 20));

  const result = await queryable.query(
    `WITH pending AS (
       SELECT id
       FROM notifications
       WHERE channel = 'email'
         AND status = 'pending'
       ORDER BY created_at
       FOR UPDATE SKIP LOCKED
       LIMIT $1
     )
     UPDATE notifications n
     SET status = 'sent',
         attempts = attempts + 1
     FROM pending
     WHERE n.id = pending.id
     RETURNING n.id, n.recipient, n.subject, n.status, n.attempts`,
    [safeLimit]
  );

  return {
    provider: "tripsphere-email-outbox",
    mode: "mock",
    realEmailSent: false,
    processed: result.rowCount,
    notifications: result.rows
  };
}
