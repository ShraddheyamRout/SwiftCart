# StudentCart Delivery Handoff

## Delivery Status

StudentCart is ready as a complete working marketplace application for client review and single-instance deployment.

## Included Portals

Customer portal:
- Public home/shop page that works immediately without signup.
- Optional customer signup/login with JWT auth.
- Product search, categories, subcategories, brands, price/rating/discount filters.
- Product detail, cart, wishlist, coupons, QR/UPI payment, orders, cancellation, refund request, PDF invoices, reviews, addresses, notifications, support tickets.
- Guest checkout requires customer name, phone/contact number, and delivery address, which are shown to the owner.
- 50% advance payment at checkout and 50% balance payment after delivery.

Owner portal:
- Dashboard analytics with revenue, orders, customers, AOV, trends, top products, category revenue, funnel, low-stock alerts, forecasts, and launch health.
- Product add/edit/remove with category, subcategory, brand, pricing, discount, stock, image URLs or local multi-image upload, SKU, barcode, supplier, warehouse, expiry, weight, and dimensions.
- Orders, QR payment verification, payments, refunds, invoices, customers, support tickets, coupons, notifications, reports, backups, exports, and audit logs.

## Local Setup

```bash
npm install
npm run seed
npm run dev
```

Open:

```text
http://localhost:5173
```

The home page opens directly for customers. Use the header sign in/signup options only when a customer wants an account. Owner signup is disabled; owner access is limited to the two seeded owner email accounts through sign in.

## Final QA Command

```bash
npm run preflight
```

This runs API tests and a production frontend build.

## Production Checklist

Before delivery to real users:

- Set strong `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`.
- Set a private `INITIAL_OWNER_PASSWORD` before first production seed.
- Create PostgreSQL and set `DATABASE_URL`.
- Set `POSTGRES_SSL=true` for managed cloud databases that require SSL.
- Set `CLIENT_ORIGIN` to the deployed website URL.
- Set `PUBLIC_APP_URL` to the deployed website URL for `robots.txt` and `sitemap.xml`.
- Set `GOOGLE_SITE_VERIFICATION` from Google Search Console.
- Confirm `UPI_PAYEE_NAME` and `UPI_QR_IMAGE_URL`.
- Set `UPLOAD_DIR=/data/uploads` on production hosting and confirm the host has persistent disk/storage for uploaded product photos.
- Confirm `UPLOAD_MAX_FILES`, `UPLOAD_MAX_IMAGE_MB`, and `JSON_BODY_LIMIT` are large enough for owner image uploads.
- Add SMTP settings for password reset OTP and customer/owner email notifications.
- Add Twilio settings only if SMS OTP/notifications are required. Email and in-app notifications can run without SMS when `REQUIRE_SMS_NOTIFICATIONS=false`.
- Set `ENABLE_DAILY_BACKUPS=true`, `BACKUP_DIR`, and backup retention settings.
- Set a private `METRICS_TOKEN` for `/api/metrics`.
- Confirm only the two approved owner accounts are present and using a private password.
- Run `npm run migrate:postgres` if moving existing JSON data to PostgreSQL.
- Run `npm run backup` once before launch and confirm the archive is created.
- Test restore once in a safe staging/local copy with `npm run restore:backup -- <backup-file> --confirm`.
- Run `npm run preflight` before shipping.

## Render Deployment

Use `render.yaml` as a Blueprint. It creates:

- Docker web service.
- Persistent `/data` disk for compressed backups.
- Health check at `/api/health`.
- Required environment variable slots.

## Payment Operations

- Customers pay 50% advance by QR / UPI before ordering.
- QR / UPI orders enter payment review until the owner verifies the submitted reference.
- Owner must verify the advance in Payments before packing/shipping/delivery.
- After delivery, customers can pay the remaining 50% by QR / UPI.
- QR / UPI balance payments also appear in owner Payments for verification.

## Public Link And Google

- Share the deployed app URL directly with customers.
- For Google indexing, submit `/sitemap.xml` in Google Search Console.
- Keep `PUBLIC_APP_URL` aligned with the final public domain.
- Follow `GO_LIVE.md` for the complete public launch runbook.

## Docker Deployment

```bash
docker build -t studentcart-marketplace .
docker run -p 5000:5000 --env-file .env studentcart-marketplace
```

Open:

```text
http://localhost:5000
```

## Current Data Store

Local development can still use the JSON file. Production is configured for PostgreSQL through `DATABASE_URL`, with daily compressed backups written to `BACKUP_DIR`.
