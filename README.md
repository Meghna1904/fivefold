# Fivefold

A little for everything that matters.

## Run locally

Requires Node.js 24. Run `npm install`, then `npm run dev` and open the URL printed in the terminal. The development server tries ports 5173 through 5183 when a port is in use. Create an account or sign in to open your personal workspace. New accounts start with an empty ledger. Local records are stored in `data/fivefold.sqlite`. `npm test` runs accounting and API tests. `npm run build` and `npm start` run the production frontend on the local server.

## Run with Neon Postgres

Link the checkout to the intended Neon project and branch with `neon init`, then run `neon deploy`. Keep the generated environment file private. The server reads the pooled `DATABASE_URL` from the environment, `.env.local`, or `.env`, in that order. Run `npm run db:migrate` to create Fivefold’s schema using the direct `DATABASE_URL_UNPOOLED`. Then build and start Fivefold with `npm run build` and `npm start`.

When Neon is configured, Fivefold stores its existing email/password accounts, sessions, and ledgers in Postgres. Existing SQLite accounts and records stay in their local database. The server uses SQLite when `DATABASE_URL` is unset. Run `npm run test:neon` after building to start an isolated app process, verify registration and ledger persistence against the configured database, and remove the temporary test records.

## Install on a phone

Open the HTTPS deployment. On iPhone, use Safari’s **Share → Add to Home Screen** and turn on **Open as Web App** if shown. On Android, use Chrome’s **⋮ → Add to Home screen → Install**. Launch Fivefold from its home-screen icon for the standalone view. The installed app uses the same website and sign-in.

## Architecture and accounting

React and TypeScript render the app. A shared finance module validates commands and calculates balances in integer paise. The authenticated API stores one versioned ledger per owner. Updates use a compare-and-swap revision, so an account transfer, salary confirmation, or bill payment is one atomic write. The ledger contains profile and preferences, accounts, postings, salary cycles with allocation snapshots, budget transfers, and recurring schedules. The Node backend stores password hashes and expiring session token hashes. The Sites adapter uses Sites sign-in and supports Neon through a server-side `DATABASE_URL` secret. It uses D1 when that secret is absent.

- Confirmed salary creates one income posting and an allocation snapshot. An expected payday has no cash effect. Cycle dates and bill due dates use IST.
- A transfer has equal opposite postings between two accounts. Credit card repayments are transfers. Only purchases and refunds affect expense totals.
- A scheduled bill has no cash effect until it is paid. Each schedule and due-date pair can be linked to only one expense.
- Envelopes are budgets. Actual savings are the recorded balances of savings accounts. Safe-to-spend reserves protected allocations, expected essential bills and estimated essential costs, then caps the result by the remaining Enjoy and Learn budgets.
- Local personal records and hosted personal records use different databases.

## Roadmap

- Phase 1 covers accounts, onboarding, salary cycles, budgets, daily activity, recurring payments and the dashboard.
- Phase 2 adds contacts, shared splits, lending and settlements.
- Phase 3 adds savings goals, purchase planning, wishlist persistence and relocation planning.
- Phase 4 expands insights, reviews and financial data portability.
