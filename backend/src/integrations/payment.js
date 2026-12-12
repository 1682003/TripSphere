import { createHmac, timingSafeEqual } from "node:crypto";

export function paymentWebhookSecret() {
  const configured = process.env.PAYMENT_WEBHOOK_SECRET;

  if (configured && configured.length >= 32) {
    return configured;
  }

  const jwtSecret = process.env.JWT_ACCESS_SECRET;

  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error("Payment webhook signing secret is not configured.");
  }

  return createHmac("sha256", jwtSecret)
    .update("TripSphere:A08:payment-webhook:v1")
    .digest("hex");
}

export function createPaymentSignature(payload, secret = paymentWebhookSecret()) {
  const body = typeof payload === "string"
    ? payload
    : JSON.stringify(payload);

  return createHmac("sha256", secret)
    .update(body)
    .digest("hex");
}

export function verifyPaymentSignature(payload, suppliedSignature, secret = paymentWebhookSecret()) {
  if (typeof suppliedSignature !== "string") return false;

  const normalized = suppliedSignature.replace(/^sha256=/i, "").trim();

  if (!/^[a-f0-9]{64}$/i.test(normalized)) return false;

  const expected = Buffer.from(createPaymentSignature(payload, secret), "hex");
  const supplied = Buffer.from(normalized, "hex");

  return expected.length === supplied.length &&
    timingSafeEqual(expected, supplied);
}
