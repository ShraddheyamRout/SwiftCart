# StudentCart Go-Live Runbook

This project is ready to deploy, but a public launch needs real service accounts and secrets. The code cannot become publicly reachable until it is connected to hosting, PostgreSQL, payments, email/SMS, and a public URL.

## 1. Create Hosting

Recommended path:

1. Push `quick-commerce-marketplace` to a private Git repository.
2. Create a Render Blueprint from `render.yaml`.
3. Create or connect a managed PostgreSQL database.
4. Set every required environment variable listed in `.env.example`.

## 2. Required Production Variables

Set these in the hosting provider:

```text
NODE_ENV=production
PORT=5000
STORE_NAME=StudentCart
DATABASE_URL=postgresql://...
POSTGRES_SSL=true
CLIENT_ORIGIN=https://your-domain.com
PUBLIC_APP_URL=https://your-domain.com
GOOGLE_SITE_VERIFICATION=google-search-console-token
JWT_ACCESS_SECRET=long-random-secret
JWT_REFRESH_SECRET=another-long-random-secret
INITIAL_OWNER_PASSWORD=private-strong-owner-password
OWNER_LOGIN_PASSWORD=assigned-owner-password
REQUIRE_PRIVATE_OWNER_PASSWORD=false
UPI_PAYEE_NAME=Your Store UPI Name
UPI_QR_IMAGE_URL=/bharatpe-payment-qr.jpeg
UPLOAD_DIR=/data/uploads
UPLOAD_MAX_FILES=8
UPLOAD_MAX_IMAGE_MB=5
JSON_BODY_LIMIT=30mb
SMTP_HOST=smtp-provider-host
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=smtp-user
SMTP_PASS=smtp-password
NOTIFICATION_FROM_EMAIL=orders@your-domain.com
REQUIRE_EMAIL_NOTIFICATIONS=false
SMS_PROVIDER=twilio
REQUIRE_SMS_NOTIFICATIONS=false
TWILIO_ACCOUNT_SID=twilio_sid
TWILIO_AUTH_TOKEN=twilio_token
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

For Brevo, `SMTP_PASS` must be the generated Brevo SMTP key. Brevo rejects blank passwords or the text `No Password`.

Verify email before launch:

```bash
npm run verify:smtp
```

If this fails with `535 Authentication failed`, regenerate the Brevo SMTP key and copy the matching Brevo SMTP login exactly from the Brevo SMTP settings page.

If this fails with `525 Unauthorized IP address`, Brevo accepted the login format but blocked the server IP. In Brevo, open Settings > Security > Authorized IPs and authorize the outbound IP of your local machine or hosting server, then run `npm run verify:smtp` again.

## Render SMTP Startup Error

If Render shows:

```text
Production configuration missing: SMTP_* and NOTIFICATION_FROM_EMAIL
```

the deployment is missing SMTP environment variables in Render. Add these in Render > your service > Environment:

```text
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=b4f127001@smtp-brevo.com
SMTP_PASS=<your Brevo SMTP key>
NOTIFICATION_FROM_EMAIL=subhalaxmia294@gmail.com
REQUIRE_EMAIL_NOTIFICATIONS=false
```

Do not put the real `SMTP_PASS` in GitHub. Add it only in Render's Environment screen.

## Owner Login In Production

Owner signup is disabled. The backend automatically creates or repairs only these two owner accounts in the live database:

```text
subhalaxmia294@gmail.com
shraddheyamrout@gmail.com
```

Set `OWNER_LOGIN_PASSWORD` in Render if you want to control their owner password from Render. If it is blank, the assigned project password is used.

## 3. Seed Or Migrate Data

For a fresh production database:

```bash
npm run seed
```

For moving the current local JSON data to PostgreSQL:

```bash
npm run migrate:postgres
```

## 4. Payment Setup

Confirm `UPI_PAYEE_NAME` and `UPI_QR_IMAGE_URL` point to the correct QR payment details before launch. Customers pay 50% advance by QR / UPI, and owners manually verify the submitted UPI reference from the Payments screen.

## 5. Product Image Upload Storage

Owners can upload one or multiple product images from the product form. On Render, keep the persistent disk mounted at `/data` and set `UPLOAD_DIR=/data/uploads` so uploaded images survive redeploys.

## 6. Verify Public URLs

After deployment, open:

```text
https://your-domain.com
https://your-domain.com/api/health
https://your-domain.com/robots.txt
https://your-domain.com/sitemap.xml
```

Check metrics with:

```bash
curl -H "Authorization: Bearer <METRICS_TOKEN>" https://your-domain.com/api/metrics
```

## 7. Google Search

1. Add the domain in Google Search Console.
2. Use the meta tag verification token as `GOOGLE_SITE_VERIFICATION`.
3. Redeploy after setting the variable.
4. Submit:

```text
https://your-domain.com/sitemap.xml
```

Google indexing is not instant and is not guaranteed just because the sitemap is submitted, but this setup makes the site crawlable and verifiable.

## 8. Final Preflight

Before announcing the public link:

```bash
npm run preflight
npm audit --omit=dev
npm run backup
npm run restore:backup -- <backup-file> --confirm
```
