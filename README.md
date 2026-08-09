# StudentCart Marketplace

A Blinkit/Amazon-style general marketplace application with separate customer and owner access.

## What is included

- JWT email/password auth with public customer signup and assigned owner accounts.
- Role-based API protection for owner-only catalog, order, coupon, customer, report, and analytics routes.
- Public customer storefront that opens directly on the home/shop page, with optional customer signup/signin, search, filters, category rails, deal shelves, recommendations, recently viewed products, product details, cart, wishlist, coupons, QR/UPI payment, order tracking, cancellations, refunds, reviews, PDF invoices, profile, addresses, notifications, and support tickets.
- Owner dashboard with revenue, orders, customers, AOV, profit margin, inventory value, refunds, sales trend graph, top products, category revenue, sales funnel, low-stock alerts, forecasts, and AI-style insights.
- Owner product management with image URLs or local multi-image upload, description, price, discount, category, brand, SKU, barcode, warehouse, supplier, expiry, dimensions, and stock.
- Owner operations for orders, customers, QR payment verification, payments, refunds, invoices, support tickets, coupons, notifications, exports, backups, audit logs, and launch health.
- Split QR/UPI payment workflow: 50% advance is compulsory at checkout, and the remaining 50% becomes payable after delivery.
- Production middleware: Helmet, compression, CORS origin control, API/auth rate limiting, PostgreSQL storage, SMTP/Twilio notifications, daily backups, metrics, health checks, Dockerfile, and Render deployment config.

## Account Setup

Customers can browse, search, wishlist, add to cart, and place guest orders without signup. During checkout, every customer must provide name, phone/contact number, and delivery address so the owner can fulfil the order.

Customers can optionally create accounts from the signup screen for synced profile, invoices, support, reviews, and order history.

Owner signup is disabled in the UI and API. Only the two seeded owner accounts can access owner features:

- `subhalaxmia294@gmail.com`
- `shraddheyamrout@gmail.com`

## Run locally

```bash
npm install
npm run dev
```

Frontend: `http://localhost:5173`

API: `http://localhost:5000/api`

## Payments

Customers must pay 50% advance before an order is accepted.

QR / UPI is the only payment method. The checkout shows the bundled BharatPe QR image, asks the customer for a UPI reference ID, and sends it to the owner for manual verification.

After the owner marks the order delivered, the customer can pay the remaining 50% by QR / UPI. Balance payments also require owner verification.

## QR / UPI Setup

The app includes the provided QR image at:

```text
public/bharatpe-payment-qr.jpeg
```

Optional environment variables:

```text
UPI_PAYEE_NAME=Your Store UPI Name
UPI_QR_IMAGE_URL=/bharatpe-payment-qr.jpeg
```

If you replace the QR image later, keep the same file name or update `UPI_QR_IMAGE_URL`.

## Data

Local development uses the JSON database at:

```text
server/data/db.json
```

Production uses PostgreSQL when `DATABASE_URL` is set. The app stores the current marketplace state in a PostgreSQL `jsonb` row so all existing customer and owner features work without a frontend rewrite.

Useful commands:

```bash
npm run seed              # seed the active data store
npm run migrate:postgres  # copy the current JSON data into PostgreSQL
npm run backup            # create a compressed backup archive
npm run verify:smtp       # verify SMTP credentials before launch
```

## Production environment

Set these variables before going live:

```text
NODE_ENV=production
PORT=5000
STORE_NAME=StudentCart
CLIENT_ORIGIN=https://your-domain.com
PUBLIC_APP_URL=https://your-domain.com
GOOGLE_SITE_VERIFICATION=google-search-console-token
JWT_ACCESS_SECRET=long-random-secret
JWT_REFRESH_SECRET=another-long-random-secret
INITIAL_OWNER_PASSWORD=private-strong-owner-password
OWNER_LOGIN_PASSWORD=assigned-owner-password
REQUIRE_PRIVATE_OWNER_PASSWORD=false
DATABASE_URL=postgresql://user:password@host:5432/database
POSTGRES_SSL=true
UPI_PAYEE_NAME=Your Store UPI Name
UPI_QR_IMAGE_URL=/bharatpe-payment-qr.jpeg
UPLOAD_DIR=/data/uploads
UPLOAD_MAX_FILES=8
UPLOAD_MAX_IMAGE_MB=5
JSON_BODY_LIMIT=30mb
SMTP_HOST=smtp.your-provider.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-smtp-user
SMTP_PASS=your-smtp-password
NOTIFICATION_FROM_EMAIL=orders@your-domain.com
REQUIRE_EMAIL_NOTIFICATIONS=false
SMS_PROVIDER=twilio
REQUIRE_SMS_NOTIFICATIONS=false
TWILIO_ACCOUNT_SID=your_twilio_sid
TWILIO_AUTH_TOKEN=your_twilio_token
TWILIO_FROM_NUMBER=+10000000000
ENABLE_DAILY_BACKUPS=true
BACKUP_DIR=/data/backups
BACKUP_TIME_UTC=02:00
BACKUP_RETENTION_DAYS=14
METRICS_TOKEN=private-random-token
SENTRY_DSN=https://public@sentry.example/project
SENTRY_TRACES_SAMPLE_RATE=0.05
VITE_SENTRY_DSN=https://public@sentry.example/project
VITE_SENTRY_TRACES_SAMPLE_RATE=0.05
```

Owner access is restricted to the approved seeded owner emails. Do not expose owner signup publicly.

The app automatically keeps these two owner accounts available in production:

```text
subhalaxmia294@gmail.com
shraddheyamrout@gmail.com
```

They use `OWNER_LOGIN_PASSWORD` when it is set. If `OWNER_LOGIN_PASSWORD` is blank, the assigned project password is used so the two owners can still access the live dashboard without signup.

## Deploy with Docker

```bash
docker build -t studentcart-marketplace .
docker run -p 5000:5000 --env-file .env studentcart-marketplace
```

Then open:

```text
http://localhost:5000
```

## Deploy on Render

1. Push this folder to a Git repository.
2. Create a Render Blueprint from `render.yaml`.
3. Create or connect a PostgreSQL database and set `DATABASE_URL`.
4. Add `CLIENT_ORIGIN` and `PUBLIC_APP_URL` after the service URL is known.
5. Add SMTP credentials, Twilio credentials, UPI display name, upload settings, Sentry DSN, `GOOGLE_SITE_VERIFICATION`, and `INITIAL_OWNER_PASSWORD`.
6. Run `npm run verify:smtp` after adding SMTP values. It must pass before password reset OTP and order notification emails can be trusted in production.
7. Open `/api/health` to confirm PostgreSQL, QR payments, notifications, backups, Sentry, and launch health.
8. Use `Authorization: Bearer <METRICS_TOKEN>` to scrape `/api/metrics`.

For the current Brevo account, set these in Render's Environment screen:

```text
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=b4f127001@smtp-brevo.com
SMTP_PASS=<your Brevo SMTP key>
NOTIFICATION_FROM_EMAIL=subhalaxmia294@gmail.com
REQUIRE_EMAIL_NOTIFICATIONS=false
```

Keep the real `SMTP_PASS` only in Render and your local `.env`, not in GitHub.

## Google Search / Public Access

After deployment, anyone can access the app from your public link. For Google discovery:

1. Set `PUBLIC_APP_URL` to the final deployed URL.
2. Confirm these URLs work:

```text
https://your-domain.com/robots.txt
https://your-domain.com/sitemap.xml
```

3. Add the Search Console meta verification token as `GOOGLE_SITE_VERIFICATION`.
4. Submit the public URL and sitemap in Google Search Console.
5. If you use a custom domain, point DNS to your hosting provider and set the same domain in `CLIENT_ORIGIN` and `PUBLIC_APP_URL`.

## Useful scripts

```bash
npm run dev      # API and Vite frontend
npm run build    # production frontend build
npm test         # API smoke tests
npm run preflight # tests + production build
npm run seed     # reset active data store to sample catalog and QA records
npm run migrate:postgres # migrate JSON data into PostgreSQL
npm run backup   # create a compressed backup
npm run verify:smtp # verify SMTP login before launch
npm run restore:backup -- <backup-file> --confirm # restore a backup after creating a safety backup
npm start        # serve API and built frontend in production
```

See `DELIVERY.md` for the client handoff checklist.
See `GO_LIVE.md` for the step-by-step public launch runbook.
