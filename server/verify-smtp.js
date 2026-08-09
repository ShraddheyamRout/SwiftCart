import dotenv from "dotenv";
import { isEmailConfigured, verifyEmailTransport } from "./notifications.js";

dotenv.config({ quiet: true });

function redact(value) {
  let output = String(value || "").replace(/(password|pass|secret|token)=([^&\s]+)/gi, "$1=[redacted]");
  if (process.env.SMTP_PASS) {
    output = output.split(process.env.SMTP_PASS).join("[redacted]");
  }
  return output;
}

if (!isEmailConfigured()) {
  console.error("SMTP verification failed: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and NOTIFICATION_FROM_EMAIL are required.");
  process.exit(1);
}

try {
  await verifyEmailTransport();
  console.log("SMTP verification passed.");
} catch (error) {
  const code = error.code || error.responseCode || "ERROR";
  const message = redact(error.message || error);
  console.error(`SMTP verification failed: ${code} ${message}`.slice(0, 500));
  if (/unauthorized ip/i.test(message)) {
    console.error("Brevo is rejecting this machine or server IP. Authorize the outbound IP in Brevo Settings > Security > Authorized IPs, then run this command again.");
  }
  process.exit(1);
}
