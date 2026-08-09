# StudentCart Free Production Readiness Guide

This guide explains, step by step, how to fix the remaining production gaps with free or free-tier tools wherever possible.

It is written for someone with no prior deployment experience.

Important: free plans change. Before launch, open the official pricing pages linked below and confirm the limits still work for your expected traffic.

## Current Status

The app already has:

- Customer signup, signin, signout.
- Owner-only access for the approved owner accounts.
- Product/category/cart/wishlist/order/coupon/review/invoice flows.
- QR / UPI only payments with 50% advance and 50% after delivery.
- Owner payment verification.
- PostgreSQL support through `DATABASE_URL`.
- Email/SMS integration code.
- Backup creation.
- Backup restore command.
- Metrics endpoint.
- Deployment config.

Recently completed in code:

- Razorpay was fully removed.
- SMS is now optional unless `REQUIRE_SMS_NOTIFICATIONS=true`.
- `npm run restore:backup -- <backup-file> --confirm` was added for restore testing.

## Beginner Words

- Database: the place where users, products, orders, coupons, and payments are stored.
- PostgreSQL: a professional database used by real apps.
- Environment variable: a private setting like a password or API key.
- `DATABASE_URL`: the private link your app uses to connect to PostgreSQL.
- SMTP: a way for the app to send email.
- OTP: a one-time password/code.
- Backup: a saved copy of your app data.
- Restore: putting data back from a backup.
- Monitoring: a tool that checks whether your website is alive.
- Relational tables: proper database tables like `users`, `products`, `orders`, instead of one big JSON document.

## Free Tools You Can Use

Use these only after checking the current official limits:

- PostgreSQL: [Neon Free Plan](https://neon.com/pricing) or [Supabase Free Plan](https://supabase.com/pricing)
- Image upload: [Cloudinary Free Plan](https://cloudinary.com/pricing)
- Email: [Brevo Free SMTP](https://www.brevo.com/free-smtp-server/)
- SMS trial only: [Twilio Trial](https://www.twilio.com/docs/usage/tutorials/how-to-use-your-free-trial-account)
- Uptime monitoring: [UptimeRobot](https://uptimerobot.com/) or [Better Stack Uptime](https://betterstack.com/uptime)
- Error monitoring: [Sentry Free Developer Plan](https://sentry.io/pricing/)
- Security checklist: [OWASP Web Security Testing Guide](https://owasp.org/www-project-web-security-testing-guide/)

## 1. Connect Real PostgreSQL

### What This Fixes

Right now local development can use a JSON file. That is okay for testing, but production should use PostgreSQL so data survives deployment and can scale better.

### Free Option

Use Neon or Supabase free PostgreSQL.

### Step By Step

1. Go to [Neon](https://neon.com/pricing) or [Supabase](https://supabase.com/pricing).
2. Create a free account.
3. Create a new PostgreSQL project.
4. Find the connection string. It usually looks like this:

```text
postgresql://user:password@host/database?sslmode=require
```

5. In your hosting provider, add:

```text
DATABASE_URL=postgresql://...
POSTGRES_SSL=true
```

6. If you want a fresh production database:

```bash
npm run seed
```

7. If you want to copy your current local data into PostgreSQL:

```bash
npm run migrate:postgres
```

8. Verify:

```bash
npm run preflight
```

9. Open:

```text
https://your-domain.com/api/health
```

You should see database mode as PostgreSQL.

### What I Can Do For You

I can run the migration command after you provide the real `DATABASE_URL`.

### What You Must Do

You must create the Neon/Supabase account yourself because I cannot create external accounts or see private credentials unless you provide them.

## 2. Payments

### Current Decision

Razorpay has been removed. The project now uses only QR / UPI payment.

### How It Works Now

1. Customer checks out.
2. Customer scans the QR code.
3. Customer pays 50% advance.
4. Customer enters the UPI transaction/reference ID.
5. Owner verifies the payment in the owner Payments screen.
6. After delivery, customer pays the remaining 50%.
7. Owner verifies the balance payment.

### Free Option

QR / UPI is the free option. No payment gateway fees are needed inside the app.

### What Still Needs Setup

Make sure these are correct:

```text
UPI_PAYEE_NAME=Your Store UPI Name
UPI_QR_IMAGE_URL=/bharatpe-payment-qr.jpeg
```

### What I Can Do For You

Already done:

- Removed Razorpay.
- Made checkout QR-only.
- Made balance payment QR-only.
- Updated tests and docs.

## 3. Email OTP And Notifications

### What This Fixes

Users need email OTPs for password reset and notifications for order/payment updates.

### Free Option

Brevo has a free SMTP option. Check current limits at [Brevo Free SMTP](https://www.brevo.com/free-smtp-server/).

### Step By Step

1. Create a free Brevo account.
2. Verify your sender email/domain in Brevo.
3. Open Brevo SMTP settings.
4. Copy SMTP host, port, username, and password.
5. Add these environment variables:

```text
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-brevo-smtp-login
SMTP_PASS=your-brevo-smtp-key
NOTIFICATION_FROM_EMAIL=orders@your-domain.com
```

Brevo requires an SMTP key as `SMTP_PASS`. A blank password or the text `No Password` will fail authentication.

6. Restart/redeploy the app.
7. Test forgot password OTP and order notifications.

### What I Can Do For You

I can configure `.env` or Render variables after you provide the SMTP values.

### What You Must Do

You must create and verify the Brevo account/sender.

## 4. SMS OTP And SMS Notifications

### What This Fixes

SMS is useful, but it is not usually free forever.

### Free Reality

Twilio has a trial, but production SMS normally becomes paid. Official Twilio trial details are here: [Twilio Trial](https://www.twilio.com/docs/usage/tutorials/how-to-use-your-free-trial-account).

### Recommended Free Launch Setup

Launch with:

```text
REQUIRE_SMS_NOTIFICATIONS=false
```

This means:

- Email notifications can work.
- In-app notifications can work.
- SMS can be added later.
- Production launch is not blocked by missing SMS keys.

### If You Want SMS Later

Set:

```text
SMS_PROVIDER=twilio
REQUIRE_SMS_NOTIFICATIONS=true
TWILIO_ACCOUNT_SID=your_sid
TWILIO_AUTH_TOKEN=your_token
TWILIO_FROM_NUMBER=your_twilio_number
```

### What I Can Do For You

Already done:

- Made SMS optional unless `REQUIRE_SMS_NOTIFICATIONS=true`.

## 5. Change Owner Password

### What This Fixes

The password shared in chat should not be used for real production.

### Step By Step

1. Make a strong password with at least 12 characters.
2. Use uppercase, lowercase, numbers, and symbols.
3. Set this before production seed:

```text
INITIAL_OWNER_PASSWORD=your-private-strong-password
```

4. Run:

```bash
npm run seed
```

5. Login as owner using the new password.

### Important

Do not put real passwords in GitHub, screenshots, or chat messages.

## 6. Product Image Upload Storage

### What This Fixes

Owners can now add image URLs or upload one/multiple images directly from the product form. The app stores uploaded images on the server and serves them from `/uploads/...`.

### Current Free Option Already Implemented

Use persistent disk storage from your host.

For Render, this project uses:

```text
UPLOAD_DIR=/data/uploads
UPLOAD_MAX_FILES=8
UPLOAD_MAX_IMAGE_MB=5
JSON_BODY_LIMIT=30mb
```

The included `render.yaml` mounts `/data`, so uploaded product photos and backups survive redeploys.

### Better Future Option

For bigger traffic, use Cloudinary free plan or S3-compatible storage so uploads are stored outside the web server. Official pricing: [Cloudinary Pricing](https://cloudinary.com/pricing).

### Beginner Flow Already In The App

1. Owner clicks Upload from device.
2. Owner selects one or multiple images.
3. App uploads the images to the owner-only backend route.
4. App saves the returned image URLs in the product.
5. Customers see the uploaded image.

### Production Checklist

1. Set `UPLOAD_DIR` to a persistent folder, not a temporary folder.
2. Keep `UPLOAD_MAX_IMAGE_MB` low enough to avoid huge files.
3. Run `npm run preflight`.
4. Add a product as owner and upload 2 images.
5. Open the customer home page and confirm those images load.

## 7. Backups And Restore Testing

### What This Fixes

A backup is only useful if you know you can restore it.

### Already Available

Create a backup:

```bash
npm run backup
```

Restore a backup:

```bash
npm run restore:backup -- server/backups/your-backup-file.json.gz --confirm
```

The restore command creates a safety backup before replacing active data.

### Free Production Setup

On Render, keep:

```text
ENABLE_DAILY_BACKUPS=true
BACKUP_DIR=/data/backups
BACKUP_RETENTION_DAYS=14
```

### Better Free/Low-Cost Safety

At least once per week:

1. Download the newest backup file.
2. Store it in Google Drive, OneDrive, or another safe place.
3. Test restore locally.

### Restore Test Steps

1. Download one backup file.
2. Put it in:

```text
server/backups/
```

3. Run:

```bash
npm run restore:backup -- server/backups/the-file-name.json.gz --confirm
```

4. Start the app:

```bash
npm run dev
```

5. Check products, orders, users, and owner dashboard.

### What I Can Do For You

Already done:

- Added `npm run restore:backup`.
- Added a safety backup before restore.

## 8. Monitoring And Logging

### What This Fixes

You need to know when the website is down or when the API has errors.

### Free Option 1: UptimeRobot

Official site: [UptimeRobot](https://uptimerobot.com/)

Steps:

1. Create a free UptimeRobot account.
2. Add a new HTTP monitor.
3. Use this URL:

```text
https://your-domain.com/api/health
```

4. Set check interval.
5. Add your email for alerts.

### Free Option 2: Better Stack Uptime

Official site: [Better Stack Uptime](https://betterstack.com/uptime)

Use the same health URL:

```text
https://your-domain.com/api/health
```

### Error Monitoring With Sentry

Official site: [Sentry Pricing](https://sentry.io/pricing/)

Beginner steps:

1. Create a Sentry account.
2. Create a Node.js project for the backend.
3. Copy the Sentry DSN.
4. Add:

```text
SENTRY_DSN=your-sentry-dsn
```

5. Add Sentry setup code to the Express server.

### What I Can Do For You

I can add Sentry code after you give me the DSN or ask me to add placeholder support.

## 9. Legal And Business Pages

### What This Fixes

Real stores should show policies clearly so customers know what happens with privacy, cancellation, delivery, and refunds.

### Pages To Add

- Privacy Policy
- Terms & Conditions
- Refund/Cancellation Policy
- Shipping/Delivery Policy
- Contact/About Page
- GST/business details if selling in India

### Free Way To Do It

Create simple pages in the app and fill them with your real business details.

### Information You Need

Prepare:

```text
Business name:
Owner/legal name:
Business address:
Support email:
Support phone:
GST number if available:
Delivery locations:
Delivery time estimate:
Refund rules:
Cancellation rules:
Data deletion/contact process:
```

### Simple Privacy Policy Template

```text
We collect customer name, email, phone, address, cart, order, payment reference, and support messages to process orders and provide customer support.

We do not sell customer data.

Customers can contact us at [support email] for account, order, privacy, or deletion requests.
```

### Simple Refund/Cancellation Template

```text
Customers may cancel before an order is packed or shipped.

Refund requests after delivery are reviewed by the owner.

QR/UPI payments are manually verified before order processing.

Approved refunds are processed to the original UPI/payment source or another agreed method.
```

### Important

These templates are not legal advice. For serious business launch, ask a local lawyer or CA to review them.

### What I Can Do For You

I can create the actual app pages after you give me the business details.

## 10. Security Review

### What This Fixes

Before serious traffic, you want to reduce the chance of account takeover, data leak, fake orders, or owner-panel abuse.

### Already Present

- Password hashing.
- JWT auth.
- Owner role protection.
- Owner signup disabled.
- API rate limiting.
- Helmet.
- Audit logs.

### Free Security Improvements To Do Next

1. Use strong production secrets:

```text
JWT_ACCESS_SECRET=long-random-secret
JWT_REFRESH_SECRET=another-long-random-secret
METRICS_TOKEN=private-random-token
```

2. Keep HTTPS enabled on your host.
3. Add stricter Content Security Policy after deployment.
4. Hash OTPs instead of storing plain OTPs.
5. Add OTP attempt limits.
6. Review audit logs weekly.
7. Run a basic OWASP checklist: [OWASP Web Security Testing Guide](https://owasp.org/www-project-web-security-testing-guide/)

### What I Can Do For You

I can implement:

- Hashed OTP storage.
- OTP attempt limits.
- Stricter CSP.
- Security headers tuned for the final domain.
- Admin audit review UI.

Some of these need your final production domain first.

## 11. Better Database Structure

### What This Means

The app currently supports PostgreSQL, but stores all app state in one `jsonb` row.

This is okay for MVP launch.

For serious scale, use relational tables:

```text
users
products
product_images
categories
carts
cart_items
orders
order_items
payments
coupons
reviews
notifications
support_tickets
audit_logs
```

### Why It Matters

Relational tables make it easier to:

- Search fast.
- Report sales accurately.
- Avoid data conflicts.
- Export data.
- Scale to more customers.
- Add multiple owners/vendors later.

### Free Development Plan

Do this after the first launch:

1. Design table schema.
2. Create migration files.
3. Move data from JSON state into tables.
4. Update API reads/writes table by table.
5. Add indexes for product search and owner analytics.
6. Run tests after every module migration.

### Suggested Order

1. Users and auth.
2. Products and product images.
3. Carts.
4. Orders and order items.
5. Payments.
6. Reviews.
7. Notifications.
8. Reports and analytics.

### What I Can Do For You

I can do this, but it is a larger refactor. It should be done carefully in phases so existing features do not break.

## 12. Recommended Free Launch Path

Follow this order:

1. Create Neon or Supabase PostgreSQL.
2. Set `DATABASE_URL` and `POSTGRES_SSL=true`.
3. Set strong JWT and owner passwords.
4. Set QR payment name and QR image.
5. Set Brevo SMTP email.
6. Keep SMS optional with `REQUIRE_SMS_NOTIFICATIONS=false`.
7. Deploy the app.
8. Run `npm run migrate:postgres` or `npm run seed`.
9. Run `npm run preflight`.
10. Run `npm run backup`.
11. Test restore locally.
12. Add UptimeRobot monitor for `/api/health`.
13. Add legal pages.
14. Optionally move uploaded images to Cloudinary/S3 when traffic grows.
15. Add Sentry error monitoring.
16. Do a security review.
17. Later, convert PostgreSQL JSON storage into relational tables.

## 13. What Is Already Done By Codex

- Razorpay removed.
- QR-only checkout completed.
- QR-only balance payment completed.
- SMS made optional for production.
- Backup restore command added.
- Owner local multi-image upload added.
- Guest customer checkout added with mandatory name, phone, and address.
- Sentry backend/frontend error monitoring added through environment variables.
- Docs updated for QR-only payment and restore testing.

## 14. What I Need From You To Continue End-To-End

Give me these when you are ready:

```text
Final website/domain:
PostgreSQL DATABASE_URL:
SMTP host:
SMTP port: 587
SMTP user:
SMTP password:
Sender email:
Cloudinary/S3 details if you want external image storage later:
Sentry DSN if using Sentry:
Business legal name:
Business address:
Support email:
Support phone:
GST number if any:
Refund rules:
Delivery locations:
Delivery time promise:
```

Do not send private secrets in public chat. Use your hosting provider's environment variable screen when possible.
