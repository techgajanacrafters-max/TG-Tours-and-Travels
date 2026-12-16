# Targets and achievements

The admin and manager dashboard includes a Targets section for booking,
completed-booking, revenue, profit, new-customer, and traveler goals. Targets
are stored in the existing Firestore database under `targets`; no separate
database or migration is required. Target writes are authenticated, role
restricted, soft-deleted, and recorded in the existing audit log.

Revenue follows the dashboard and Finance report: non-cancelled booking totals,
grouped by the booking travel-start date and the target currency. Profit uses
that revenue less the booking's package cost and linked expenses, plus company
expenses dated in the target range, following the dashboard's currency and
exchange-rate rules. Booking-count goals use booking creation dates; completed
booking goals additionally require `completed` status. Traveler totals use
travel-start dates, and new-customer goals use customer creation dates. This
application does not currently have a separate orders collection, so there is
no orders goal.

Daily, Monday–Sunday weekly, calendar monthly, quarterly, half-yearly, yearly,
and custom periods are saved as fixed inclusive dates in India time. Business
record changes refresh the dashboard. When an active target first reaches its
goal, a Firestore transaction records the completion and notification timestamps
before the dashboard displays its celebration, preventing duplicate popups.

To try it, sign in as an admin or manager, open **Targets** or the dashboard
section, and create a target for an existing period/metric (for example a
monthly booking target). The live value is calculated from existing records;
create or update a booking/customer/expense in that range and revisit the
dashboard to see refreshed progress. For a celebration, choose a target value
at or below the current actual value for its period. Targets are tenant-wide
because this application currently represents a single business.

# Firebase local configuration

Next.js reads local environment variables from `.env.local` in the repository
root. The Firebase CLI project in `.firebaserc` does not automatically configure
the app's runtime environment. Set the Firebase web app values from the Firebase
console for `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`,
`NEXT_PUBLIC_FIREBASE_PROJECT_ID`, and `NEXT_PUBLIC_FIREBASE_APP_ID`.

Firebase Admin uses either Google Application Default Credentials (for example,
`gcloud auth application-default login` locally or the runtime identity in
deployment) or all three service-account variables:
`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY`.
When using a service-account key in `.env.local`, encode its line breaks as
`\n`. Keep the private key server-side and never commit `.env.local` or expose
the key through a `NEXT_PUBLIC_` variable.

### GitHub Codespaces (without `.env.local`)

Add these as **Codespaces secrets** under the repository's **Settings → Secrets
and variables → Codespaces** (not Actions secrets), and grant the repository
access:

- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- `FIREBASE_PROJECT_ID`
- `FIREBASE_CLIENT_EMAIL`
- `FIREBASE_PRIVATE_KEY`

Get the first four values from the Firebase Console under **Project settings →
General → Your apps**. The project ID should match the Firebase project selected
in `.firebaserc`. Get the Admin service-account values from the service account
you use for this app; the private key must remain server-side. Rebuild the
Codespace after adding or changing secrets so they are injected into the
environment, then restart `npm run dev`. These environment variables are read
directly by Next.js, so no `.env.local` file is needed.

# R2 package image storage

Package image uploads use Cloudflare R2's S3-compatible API. Set these server-side
variables in `.env.local` and in the deployment environment:

```env
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=
R2_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
R2_PUBLIC_BASE_URL=https://<public-bucket-domain>
```

Configure the bucket's public domain in Cloudflare and set `R2_PUBLIC_BASE_URL`
to that HTTPS origin (or origin plus path prefix). `R2_ENDPOINT` is the private
S3 API endpoint and cannot be used as the image URL. The public domain preserves
the existing behavior where package images can be displayed from their saved
URLs. Never expose the R2 access key or secret in a `NEXT_PUBLIC_` variable.

## Shared About Us & Contact photos

The six About Us & Contact photos are shared by every brochure and are stored
in the single Firestore document `aboutUsContactPhotos/shared`. Image files use
the `about-us-contact/shared/` prefix in the package image bucket. The editor
uses authenticated server routes and a Firestore snapshot stream; legacy
package-level About photos are preserved in saved records but are not rendered
as the shared gallery.

Configure these server-only variables for the package image bucket:

```env
R2_PACKAGE_BUCKET_NAME=
R2_PACKAGE_ACCESS_KEY_ID=
R2_PACKAGE_SECRET_ACCESS_KEY=
R2_PACKAGE_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
```

`R2_PACKAGE_ENDPOINT` may include the bucket path; the server normalizes it to
the account endpoint before making S3-compatible requests. Do not expose these
credentials to browser code.

Invoice attachments, expense receipts, and booking-member Aadhaar images use a
**private** R2 bucket. Set a bucket-scoped
R2 API token with object read/write permission for that bucket in server-only
environment variables:

```env
R2_INVOICE_BUCKET_NAME=
R2_INVOICE_ACCESS_KEY_ID=
R2_INVOICE_SECRET_ACCESS_KEY=
```

Private document storage reuses `R2_ACCOUNT_ID` and `R2_ENDPOINT`, but not the
package image bucket or its public URL. Do not enable public access or configure
a public domain for this bucket. Downloads are served only through authenticated
application routes. Aadhaar images are limited to JPEG, PNG, or WebP up to 10 MB;
viewing requires access to the Bookings module and is audit logged.

# Employee access

Admins can create employee email/password accounts in **Settings → Employee
access**, select one or more sidebar modules, update access later, or disable an
account. Assign each employee **Editor** or **Viewer** access: editors can
change data in their assigned modules, while viewers can only view it.
Employees use the existing login page. Module grants and edit access are
enforced on server-rendered pages and server actions; hiding a sidebar link is
not the only access check. Settings remains admin-only.
The admin can set or reset an employee password in Settings. Newly set
credentials are shown only for the current Settings session; passwords are not
stored in readable form, and an existing password cannot be retrieved.

# Finance

The Finance page is available to admins and managers, and to employees explicitly
granted the Finance module. Weekly reports use
Monday–Sunday; monthly and custom date ranges are also available. Invoice
revenue and pending balances are grouped by invoice issue date, while advances
are grouped by payment date. Amounts remain separated by currency.

Set a default cost per booking on each package. Linked invoices prefill that
cost and allow an override; the saved cost and payment exchange rates are
snapshotted. Finance reports show package revenue, direct package cost, and
profit by package, and include direct costs in expenses. Manually entered
expenses can include a private PDF or image receipt stored in the invoice R2
bucket.

The separate **Company Expenses** page tracks costs not linked to bookings,
including staff salaries, rent, purchases, and utilities. Each record includes
an employee or vendor name; admins and managers can add or remove records, and
employees with Finance access can review them.

Deploy the Firestore indexes in `firestore.indexes.json` when applying schema
changes:

```sh
firebase deploy --only firestore:indexes
```
#   T G - T o u r s - a n d - T r a v e l s  
 