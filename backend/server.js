require('dotenv').config();
const path = require('path');
const express = require('express');
require('./utils/asyncErrors'); // must come before the routes
const { mongooseErrorResponse } = require('./utils/mongooseError');
const cors = require('cors');
const morgan = require('morgan');
const connectDB = require('./config/db');
const { startAppointmentReminderJob } = require('./jobs/appointmentReminders');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const patientRoutes = require('./routes/patients');
const doctorRoutes = require('./routes/doctors');
const nurseRoutes = require('./routes/nurses');
const nurseAttendanceRoutes = require('./routes/nurseAttendance');
const appointmentRoutes = require('./routes/appointments');
const billingRoutes = require('./routes/billing');
const dashboardRoutes = require('./routes/dashboard');
const slotRoutes = require('./routes/slots');
const mchRoutes = require('./routes/mch');
const notificationRoutes = require('./routes/notifications');
const masterDataRoutes = require('./routes/masterData');
const bedRoutes = require('./routes/beds');
const visitRoutes = require('./routes/visits');
const medicineRoutes = require('./routes/medicines');
const labTestRoutes = require('./routes/labTests');
const labResultRoutes = require('./routes/labResults');
const reportRoutes = require('./routes/reports');
const pharmacyRoutes = require('./routes/pharmacy');
const emergencyRoutes = require('./routes/emergency');
const icuRoutes = require('./routes/icu');
const dialysisRoutes = require('./routes/dialysis');
const dischargeSummaryRoutes = require('./routes/dischargeSummary');
const claimRoutes = require('./routes/claims');
const cashReportRoutes = require('./routes/cashReport');
const advanceRoutes = require('./routes/advances');
const storeRoutes = require('./routes/stores');
const { backfillIpdVisits } = require('./utils/visits');
const { seedMasterData } = require('./utils/seedMasterData');

process.on('unhandledRejection', (err) => {
  console.error('Unhandled promise rejection:', err);
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
});

const app = express();

// Behind Nginx on the same machine, take the client address from X-Forwarded-For
// so login limits apply per visitor. The header is ignored from anywhere else.
app.set('trust proxy', 'loopback');
app.use(cors());
// Health Vault uploads arrive as base64 JSON, so that route gets a larger body limit.
app.use('/api/patients/:id/documents', express.json({ limit: '15mb' }));
app.use(express.json({ limit: '3mb' }));
app.use(morgan('dev'));
// Serves generated invoice PDFs so WaAPI can fetch them by public URL (see BASE_URL in .env)
// Only the hard-to-guess names are served; a bare invoice number would let anyone walk through every bill.
app.use('/invoices', (req, res, next) => (/^\/[\w-]+-[a-f0-9]{24}\.pdf$/.test(req.path) ? next() : res.sendStatus(404)), express.static(path.join(__dirname, 'public', 'invoices')));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', hospital: 'Nexo Smart Tech', time: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/patients', patientRoutes);
app.use('/api/doctors', doctorRoutes);
app.use('/api/nurses', nurseRoutes);
app.use('/api/nurse-attendance', nurseAttendanceRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/billing', billingRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/slots', slotRoutes);
app.use('/api/mch', mchRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/master-data', masterDataRoutes);
app.use('/api/beds', bedRoutes);
app.use('/api/visits', visitRoutes);
app.use('/api/medicines', medicineRoutes);
app.use('/api/lab-tests', labTestRoutes);
app.use('/api/lab-results', labResultRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/pharmacy', pharmacyRoutes);
app.use('/api/emergency', emergencyRoutes);
app.use('/api/icu', icuRoutes);
app.use('/api/dialysis', dialysisRoutes);
app.use('/api/discharge-summaries', dischargeSummaryRoutes);
app.use('/api/claims', claimRoutes);
app.use('/api/cash-report', cashReportRoutes);
app.use('/api/advances', advanceRoutes);
app.use('/api/stores', storeRoutes);

// Single-service hosting: serve the built React app when it exists. In local
// development there is no build and Vite serves the frontend instead.
const FRONTEND_DIST = path.join(__dirname, '..', 'frontend', 'dist');
app.use(express.static(FRONTEND_DIST));
app.get(/^\/(?!api\/|invoices\/)/, (req, res, next) => {
  res.sendFile(path.join(FRONTEND_DIST, 'index.html'), (err) => err && next());
});

app.use((req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const known = mongooseErrorResponse(err); // a bad id or value sent by the user
  if (known) return res.status(known.status).json({ message: known.message });
  console.error(err);
  res.status(500).json({ message: 'Internal server error' });
});

const PORT = process.env.PORT || 5000;

connectDB()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Nexo Smart Tech API running on http://localhost:${PORT}`);
      startAppointmentReminderJob();
      // A fresh database has no language/state/country lists, so the dropdowns would be empty.
      seedMasterData().catch((err) => console.error('[MasterData] seed failed:', err.message));
      backfillIpdVisits().catch((err) => console.error('[IPD] backfill failed:', err.message));
    });
  })
  .catch((err) => {
    console.error('Failed to connect to MongoDB:', err.message);
    process.exit(1);
  });
