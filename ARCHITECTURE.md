# Nexo Smart Tech HMS - Architecture

## System overview

```mermaid
flowchart TB
    staff["Hospital staff browser<br/>admin, receptionist, doctor, nurse"]

    subgraph FE["Frontend - React 18 + Vite (port 5173)"]
        pages["Pages and components<br/>React Router, protected by role"]
        ctx["Contexts: auth, toast, confirm"]
        axios["Axios client<br/>adds JWT, signs out on 401"]
        pages --> ctx
        pages --> axios
    end

    subgraph BE["Backend - Node.js + Express (port 5000)"]
        mw["auth / requireRole middleware"]
        subgraph R["Routes under /api"]
            clinical["Clinical<br/>visits, beds, emergency, icu, dialysis,<br/>lab-results, discharge-summaries, mch"]
            desk["Front desk<br/>patients, appointments, slots"]
            money["Money<br/>billing, pharmacy, medicines, lab-tests"]
            admin["Admin<br/>auth, users, doctors, nurses, attendance,<br/>dashboard, reports, notifications, master-data"]
        end
        utils["Shared services<br/>visits, prescriptions, pharmacy sales,<br/>allergy check, one-at-a-time queue,<br/>invoice PDF, notify, mailer, password vault"]
        cron["Appointment reminder job<br/>node-cron, hourly"]
        models["Mongoose models<br/>with soft delete"]
        mw --> R
        R --> utils
        R --> models
        cron --> utils
        cron --> models
    end

    db[("MongoDB")]
    disk[("Server disk<br/>public/invoices, uploads/health-vault")]
    twilio["Twilio - WhatsApp"]
    smtp["SMTP server - email"]

    staff --> pages
    axios -- "REST /api, proxied by Vite" --> mw
    models --> db
    utils --> disk
    utils --> twilio
    utils --> smtp
    twilio -. "downloads invoice PDF by public URL" .-> disk
```

## A typical request

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as Express API
    participant D as MongoDB
    participant W as Twilio
    B->>A: POST /api/auth/login
    A->>D: find user, check password hash
    A-->>B: JWT (8 hours by default)
    B->>A: POST /api/billing with token
    A->>A: verify token and role
    A->>D: save invoice
    A-->>B: invoice (Unpaid)
    A->>W: send WhatsApp message
    A->>D: log notification
    B->>A: PUT /api/billing/:id/pay
    A->>D: mark paid, record who collected
    A-->>B: paid invoice
    A->>A: generate invoice PDF
    A->>W: send the PDF link
```

Reachable without a token: login, password reset, `/api/health` and the Twilio delivery-status webhook under `/api/notifications`.

How patients and bills move through these parts is in [FLOW.md](FLOW.md).

## Folders

| Folder | Contents |
|---|---|
| `frontend/src/pages` | One file per screen |
| `frontend/src/components` | Shared UI: sidebar, modals, tables, inputs |
| `frontend/src/context`, `api` | Login state, toasts, Axios client |
| `backend/routes` | REST endpoints, one file per module |
| `backend/models` | Database schemas |
| `backend/utils`, `jobs` | Shared logic, seed scripts, scheduled reminder |
| `backend/config`, `middleware` | Database connection, token and role checks |

## Configuration (`backend/.env`, not in git)

| Setting | Purpose |
|---|---|
| `MONGO_URI` | Database (defaults to local `nexo_smart_tech`) |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Login tokens |
| `PASSWORD_SECRET` | Encryption of admin-viewable passwords (falls back to `JWT_SECRET`) |
| `PORT`, `BASE_URL` | API port and public address used in invoice links |
| `TWILIO_*` | WhatsApp sending |
| `SMTP_*` | Email sending |

## Points to be aware of

- Invoice PDFs under `/invoices/` are served without a login (WhatsApp has to fetch them); their names carry an unguessable code.
- `TWILIO_TRIAL_MODE` in `backend/utils/notify.js` records failed WhatsApp sends as "Sent".
- `npm run seed` deletes existing users, patients, doctors, nurses, appointments and invoices.
