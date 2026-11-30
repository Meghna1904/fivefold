# Fivefold

A little for everything that matters.

## Run locally

Requires Node.js 24. Run `npm install`, then `npm run dev` and open the URL printed in the terminal. The development server tries ports 5173 through 5183 when a port is in use. Create an account or sign in to open your personal workspace. New accounts start with an empty ledger. Local records are stored in `data/fivefold.sqlite`. `npm test` runs accounting and API tests. `npm run build` and `npm start` run the production frontend on the local server.

## Architecture and accounting

React and TypeScript render the app. A shared finance module validates commands and calculates balances in integer paise. The authenticated API stores one versioned ledger per owner. Updates use a compare-and-swap revision, so an account transfer, salary confirmation, or bill payment is one atomic write. The ledger contains profile and preferences, accounts, postings, salary cycles with allocation snapshots, budget transfers, and recurring schedules. The local database also stores password hashes and expiring session token hashes. The hosted adapter uses Sites sign-in and D1.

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
