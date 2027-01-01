# LabIssue Tracker

Students report computer faults from a lab desk or phone. Administrators assign or reassign tickets and monitor progress. Only the assigned technician can update repair status, add remarks, resolve or close a ticket. Technicians can only view and work on tickets currently assigned to them. Reopening removes the assignment until an administrator assigns the ticket again. Administrators manage the inventory and use ticket data to identify recurring faults.

[Final project report (PDF)](TYCS17_NoSQL_Project_Report.pdf) · [Narrated demo (MP4, 4:36)](docs/video.mp4) · [Database design notes](docs/report.md) · [Screenshots](docs/screenshots) · [Database results](docs/query-results.json)

The narrated walkthrough follows a keyboard fault across the student, administrator and technician dashboards. It then demonstrates CRUD operations, five MongoDB queries with their results, and an indexed ticket lookup. It uses isolated sample data and includes optional English captions. If GitHub does not preview the video, use **Download raw file** on the video page.

![Landing page](docs/screenshots/home.png)

## Run the application

Use Node.js 24 and pnpm 11. Run commands at the repository root. Dependencies and the server-rendered asset paths use the hoisted layout in pnpm-workspace.yaml.

1. Run `pnpm install --frozen-lockfile`.
2. On a fresh checkout, copy `.env.example` to `.env`. Keep any existing local configuration. Set MONGODB_URI to a MongoDB Atlas connection string including the database name. Grant the application user readWrite on just that database. Allow the application server's outbound IP in the Atlas network settings. Use an Atlas cluster supporting transactions.
3. Set JWT_SECRET to a fresh random value. For example, generate one locally with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Keep it in the private environment only.
4. Create the first administrator once. In PowerShell run `./scripts/create-admin.ps1` from the project root. Enter a name, email, employee ID and password at the prompts. Alternatively inject ADMIN_NAME, ADMIN_EMAIL, ADMIN_ID and ADMIN_PASSWORD through a private process environment, run `pnpm admin` and clear those variables. The script refuses when an admin exists.
5. Run `pnpm start`, wait for MongoDB ready and open [localhost](http://localhost:3000). The server binds to the loopback interface only. Use the exact configured origin.
6. Log in as the administrator. Add a laboratory, register computers, create a technician, then register a student in a separate browser profile. From Computers choose Print QR. Local QR links work only on the computer running the app. A separate phone cannot reach this local server.

## Try the isolated demo

Run `pnpm demo`. It starts a temporary MongoDB replica set on the local machine and a separate server at http://127.0.0.1:3300. The first run downloads a MongoDB binary. Use the random per-run password printed in that terminal with one of the synthetic addresses below. Stop with Ctrl+C. The application uses Atlas during normal startup. Demo mode does not touch the configured Atlas database.

| Role | Demo email |
| --- | --- |
| Student | isha@example.test |
| Technician | rahul@example.test |
| Administrator | asha@example.test |

For a persistent development fixture only, set NODE_ENV=development, provide a dedicated empty development database with a name ending in `_demo`, set SEED_PASSWORD in the process environment and run `pnpm seed`. Use an account scoped to that demo database. The development seed contains 32 tickets, 30 computers, three labs, five accounts and their associated repairs and notifications. No automatic seed runs on app startup.

## Architecture

- `client/index.html` loads locally installed Bootstrap, Bootstrap Icons, Manrope and Chart.js. Vanilla JS modules implement hash routes, role navigation, forms, data tables, and charts. No client-side database or stored authentication token is used.
- `server/routes/api.js` defines the REST endpoints and authorization middleware. Responses use a data property on success and an error property on failure. CSV, QR codes and images are binary or text responses.
- `server/models` defines the Mongoose schema and indexes. `server/controllers` handles authentication, inventory, reporting and analytics. `server/services` handles transactions, status rules and image processing.
- API lists use page and limit, with a default page size of 12 and maximum of 100. Ticket filters include q, labId, computerId, category, priority, status, mine, unassigned, sort, from and to. Dates use inclusive UTC calendar days.
- Same-origin browser access is required. Include X-LabIssue with value 1 for writes and send the session cookie. The browser client handles this automatically.

## Tests and evidence

| Command | Purpose |
| --- | --- |
| `pnpm test` | API and database integration tests in an isolated MongoDB replica set |
| `pnpm browser` | Headless Edge test, temporary fixture, desktop and mobile screenshots |
| `pnpm evidence` | Re-run database CRUD, five queries and explain, then save their results and rendered screenshots |
| `pnpm exec playwright install ffmpeg` | Install the optional Playwright recording encoder |

The browser scripts default to Microsoft Edge. Set BROWSER_CHANNEL=chrome for an installed Google Chrome. Set RECORD=yes before running the browser script to save a separate silent test recording in .cache/browser-demo.webm. Tests require permission to start a local mongod process. The QR workflow starts from the decoded URL. Physical printing and camera scanning require a reachable host.

## Local configuration

- The app listens only on 127.0.0.1. Keep APP_URL set to http://localhost:3000 when using the default port. Atlas still requires an internet connection and access from this computer.
- Set SMTP_URL and MAIL_FROM to enable email reset links. Without SMTP, the recovery page directs users to an administrator. Admins can set replacement passwords via account editing. Reset links expire in 15 minutes. Notifications are in-app only.
- Set CLOUDINARY_URL for authenticated Cloudinary uploads. By default, new photos are stored in the issue_photos collection of the configured MongoDB database. Legacy file attachments still need their original uploads/ directory. Image access requires the corresponding ticket permission. Photos are limited to 5 MB, 25 megapixels and JPEG, PNG or WebP. The server re-encodes them as JPEG.
- Keep secrets and uploads outside version control. Student registration accepts self-reported roll numbers. Disable registration in Settings for administrator-managed enrollment.
