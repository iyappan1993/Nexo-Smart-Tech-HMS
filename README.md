<<<<<<< HEAD
# Nexo Smart Tech Hospital Billing Module (Demo)

A simple full-stack Hospital Management System demo for **Nexo Smart Tech**.

- **Backend**: Node.js + Express + MongoDB (Mongoose) + JWT auth
- **Frontend**: React (Vite) + React Router + Axios

## Modules

1. **Auth** — login for Admin / Receptionist roles
2. **Dashboard** — key stats (patients, doctors, appointments, revenue)
3. **Patients** — register, search, view, delete patient records
4. **Doctors** — manage doctors by department (admin only to add/remove)
5. **Appointments** — book, complete, cancel appointments
6. **Billing** — generate invoices, mark as paid
7. **OPD / IPD / Bed Management** — outpatient queue, inpatient admissions, bed allocation, discharge summary and bill
8. **Emergency Care** — casualty arrivals, triage board, treatment notes, charges, disposition (admit to IPD, discharge, refer, LAMA, deceased)
9. **ICU** — ICU census (admitted patients in ICU-ward beds), monitoring flow sheet (vitals, GCS, ventilator, intake/output), automatic alerts for out-of-range readings
10. **Dialysis** — session scheduling with machine/shift allocation, pre/post-dialysis records, billing on completion
11. **Medicine** — medicine catalogue with batches, expiry, price, stock, low-stock/expiry tracking
12. **Pharmacy** — dispense medicines (decrements stock) and bill to an open visit, a separate invoice, or as a cash walk-in sale
13. **Discharge Summary** — all in-patients (IPD) and out-patients (OPD) with filters, and a printable summary per visit

## Getting Started

### 0. Database

Requires MongoDB running locally on the default port:

```
mongodb://localhost:27017/nexo_smart_tech
```

The connection string lives in `backend/.env` as `MONGO_URI`. The database and collections are created automatically on first write — no manual setup needed, just make sure `mongod` (or the MongoDB service) is running.

### 1. Backend

```bash
cd backend
npm install
npm run seed    # clears & loads demo data + demo users into MongoDB
npm run seed:master-data   # adds the language, state and country lists (safe to re-run)
npm run dev      # starts API on http://localhost:5000
```

Demo logins:
- Admin: `admin` / `admin123`
- Receptionist: `reception` / `reception123`

### 2. Frontend

```bash
cd frontend
npm install
npm run dev      # starts app on http://localhost:5173
```

Open http://localhost:5173 and log in with the demo credentials above.

The Vite dev server proxies `/api` requests to the backend at `http://localhost:5000`.

## Notes

- Data is stored in MongoDB (database `nexo_smart_tech` on `localhost:27017`) — re-run `npm run seed` anytime to reset demo data.
- This is a demo/sample project — not hardened for production (no rate limiting, minimal validation, etc).
=======
# NexoSmarttech_HMS
  