import nodemailer from "nodemailer";
import { logger } from "./logger.js";

let transporter;

export function isEmailConfigured() {
  return Boolean(
    process.env.SMTP_HOST &&
    process.env.SMTP_PORT &&
    process.env.SMTP_USER &&
    process.env.SMTP_PASS &&
    process.env.NOTIFICATION_FROM_EMAIL
  );
}

export function isSmsConfigured() {
  return (
    process.env.SMS_PROVIDER === "twilio" &&
    Boolean(
      process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_FROM_NUMBER
    )
  );
}

export function messagingStatus() {
  return {
    email: isEmailConfigured() ? "configured" : "needs_configuration",
    sms: isSmsConfigured() ? "configured" : "needs_configuration",
    provider: {
      email: isEmailConfigured() ? "smtp" : null,
      sms: isSmsConfigured() ? "twilio" : null
    }
  };
}

function shouldSkipExternalDelivery() {
  return process.env.NODE_ENV === "test" && process.env.SEND_NOTIFICATIONS_IN_TEST !== "true";
}

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === "true",
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });
  }
  return transporter;
}

export async function verifyEmailTransport() {
  if (!isEmailConfigured()) {
    return { status: "needs_configuration" };
  }

  await getTransporter().verify();
  return { status: "verified" };
}

function normalizePhone(phone) {
  return String(phone || "").replace(/[^\d+]/g, "");
}

async function sendEmail(to, subject, text) {
  if (!to || shouldSkipExternalDelivery()) return { status: "skipped" };
  if (!isEmailConfigured()) return { status: "needs_configuration" };
  await getTransporter().sendMail({
    from: process.env.NOTIFICATION_FROM_EMAIL,
    to,
    subject,
    text
  });
  return { status: "sent" };
}

async function sendSms(to, text) {
  const phone = normalizePhone(to);
  if (!phone || shouldSkipExternalDelivery()) return { status: "skipped" };
  if (!isSmsConfigured()) return { status: "needs_configuration" };

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
  const body = new URLSearchParams({
    From: process.env.TWILIO_FROM_NUMBER,
    To: phone,
    Body: text.slice(0, 1500)
  });

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${accountSid}:${token}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Twilio SMS failed with ${response.status}: ${detail.slice(0, 300)}`);
  }

  return { status: "sent" };
}

export async function sendOtpToUser(user, otp) {
  const subject = "Your StudentCart password reset OTP";
  const text = `Your StudentCart OTP is ${otp}. It expires in 10 minutes.`;
  return sendUserMessage(user, subject, text);
}

export async function sendNotificationToUser(user, notification) {
  if (!user) return { email: { status: "missing_user" }, sms: { status: "missing_user" } };
  const subject = `${process.env.STORE_NAME || "StudentCart"}: ${notification.title}`;
  const text = `${notification.title}\n\n${notification.message}`;
  return sendUserMessage(user, subject, text);
}

export async function sendUserMessage(user, subject, text) {
  const result = {};
  try {
    result.email = await sendEmail(user.email, subject, text);
  } catch (error) {
    result.email = { status: "failed", message: error.message };
    logger.warn("email_delivery_failed", { userId: user.id, email: user.email, error: error.message });
  }

  try {
    result.sms = await sendSms(user.phone, text);
  } catch (error) {
    result.sms = { status: "failed", message: error.message };
    logger.warn("sms_delivery_failed", { userId: user.id, phone: user.phone, error: error.message });
  }

  return result;
}
