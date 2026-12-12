const express = require('express');
const Bed = require('../models/Bed');
const Visit = require('../models/Visit');
const IcuChart = require('../models/IcuChart');
const { auth, requireRole } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');
const { cleanVitals, isValidId } = require('../utils/clinical');
const { userName } = require('../utils/visits');

const router = express.Router();
router.use(auth);

const DAY_MS = 24 * 60 * 60 * 1000;
const CHARTERS = ['admin', 'doctor', 'nurse'];
const ICU_WARD = 'ICU';

const sendError = (err, res, next) => {
  const handled = mongooseErrorResponse(err);
  if (handled) return res.status(handled.status).json({ message: handled.message });
  return next(err);
};

// Flags values outside safe ranges so the board can highlight patients who need attention.
function alertsFor(chart) {
  if (!chart) return [];
  const v = chart.vitals || {};
  const out = [];
  if (v.spo2 != null && v.spo2 < 90) out.push(`SpO2 ${v.spo2}%`);
  if (v.pulse != null && (v.pulse > 130 || v.pulse < 40)) out.push(`Pulse ${v.pulse}`);
  if (v.respRate != null && (v.respRate > 30 || v.respRate < 8)) out.push(`RR ${v.respRate}`);
  if (v.temperature != null && (v.temperature > 103 || v.temperature < 95)) out.push(`Temp ${v.temperature}°F`);
  if (v.bp) {
    const sys = parseInt(String(v.bp).split('/')[0], 10);
    if (Number.isFinite(sys) && (sys < 90 || sys > 180)) out.push(`BP ${v.bp}`);
  }
  if (chart.gcs != null && chart.gcs <= 8) out.push(`GCS ${chart.gcs}`);
  return out;
}

const chartView = (c) => ({
  id: c.id,
  visitId: c.visit,
  recordedAt: c.recordedAt,
  vitals: c.vitals || {},
  gcs: c.gcs ?? null,
  onVentilator: c.onVentilator,
  ventMode: c.ventMode,
  fio2: c.fio2 ?? null,
  peep: c.peep ?? null,
  intake: c.intake,
  output: c.output,
  infusions: c.infusions,
  notes: c.notes,
  byName: c.byName,
  byRole: c.byRole,
  alerts: alertsFor(c)
});

// Admitted IPD visits whose current bed is in the ICU ward.
async function icuVisits() {
  const beds = await Bed.find({ ward: ICU_WARD }).select('_id bedNumber status currentAdmission dailyCharge');
  const occupied = beds.filter((b) => b.currentAdmission);
  const visits = await Visit.find({ type: 'IPD', status: 'Admitted', admission: { $in: occupied.map((b) => b.currentAdmission) } })
    .populate('patient', 'name patientId age gender primaryPhone')
    .populate('doctor', 'name')
    .populate({ path: 'admission', populate: { path: 'bed', select: 'bedNumber ward' } });
  return { beds, visits };
}

// GET /api/icu/patients - ICU census with the latest chart and 24h fluid balance
router.get('/patients', async (req, res) => {
  const { beds, visits } = await icuVisits();
  const since = new Date(Date.now() - DAY_MS);
  const ids = visits.map((v) => v._id);

  const [latest, balance] = await Promise.all([
    IcuChart.aggregate([
      { $match: { visit: { $in: ids } } },
      { $sort: { recordedAt: -1 } },
      { $group: { _id: '$visit', chart: { $first: '$$ROOT' } } }
    ]),
    IcuChart.aggregate([
      { $match: { visit: { $in: ids }, recordedAt: { $gte: since } } },
      { $group: { _id: '$visit', intake: { $sum: '$intake' }, output: { $sum: '$output' } } }
    ])
  ]);
  const latestBy = new Map(latest.map((l) => [String(l._id), l.chart]));
  const balanceBy = new Map(balance.map((b) => [String(b._id), b]));

  const data = visits
    .map((v) => {
      const chart = latestBy.get(String(v._id));
      const bal = balanceBy.get(String(v._id));
      return {
        id: v.id,
        visitNo: v.visitNo,
        patientId: v.patient?._id,
        patientName: v.patient?.name || 'Unknown',
        patientCode: v.patient?.patientId || '',
        age: v.patient?.age ?? null,
        gender: v.patient?.gender || '',
        doctorName: v.doctor?.name || '',
        diagnosis: v.diagnosis || v.complaint || '',
        bedNumber: v.admission?.bed?.bedNumber || '',
        admittedAt: v.startedAt || v.createdAt,
        latest: chart ? { ...chartView(chart), id: String(chart._id) } : null,
        alerts: alertsFor(chart),
        intake24h: bal?.intake || 0,
        output24h: bal?.output || 0
      };
    })
    .sort((a, b) => b.alerts.length - a.alerts.length || a.bedNumber.localeCompare(b.bedNumber, undefined, { numeric: true }));

  res.json({
    data,
    summary: {
      totalBeds: beds.filter((b) => b.status !== 'Maintenance').length,
      occupied: beds.filter((b) => b.status === 'Occupied').length,
      available: beds.filter((b) => b.status === 'Available').length,
      critical: data.filter((d) => d.alerts.length > 0).length,
      ventilated: data.filter((d) => d.latest?.onVentilator).length
    }
  });
});

// A chart can only be added for an admitted patient who is currently in an ICU bed.
async function icuVisit(req, res) {
  if (!isValidId(req.params.visitId)) {
    res.status(404).json({ message: 'ICU patient not found' });
    return null;
  }
  const visit = await Visit.findOne({ _id: req.params.visitId, type: 'IPD' }).populate({ path: 'admission', populate: { path: 'bed', select: 'ward' } });
  if (!visit) {
    res.status(404).json({ message: 'ICU patient not found' });
    return null;
  }
  return visit;
}

router.get('/patients/:visitId/charts', async (req, res, next) => {
  try {
    const visit = await icuVisit(req, res);
    if (!visit) return;
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const charts = await IcuChart.find({ visit: visit._id }).sort({ recordedAt: -1 }).limit(limit);
    res.json(charts.map(chartView));
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/icu/patients/:visitId/charts { vitals, gcs, onVentilator, ventMode, fio2, peep, intake, output, infusions, notes }
router.post('/patients/:visitId/charts', requireRole(...CHARTERS), async (req, res, next) => {
  try {
    const visit = await icuVisit(req, res);
    if (!visit) return;
    if (visit.status !== 'Admitted') return res.status(400).json({ message: `This admission is already ${visit.status.toLowerCase()}` });
    if (visit.admission?.bed?.ward !== ICU_WARD) return res.status(400).json({ message: 'This patient is not in an ICU bed' });

    const b = req.body;
    const vitals = cleanVitals(b.vitals);
    const hasData = Object.keys(vitals).length || b.gcs || b.intake || b.output || String(b.notes || '').trim() || String(b.infusions || '').trim();
    if (!hasData) return res.status(400).json({ message: 'Enter at least one reading or note' });

    const onVentilator = b.onVentilator === true || b.onVentilator === 'true';
    const num = (v) => (v === undefined || v === null || v === '' ? undefined : Number(v));
    const chart = await IcuChart.create({
      visit: visit._id,
      patient: visit.patient,
      vitals,
      gcs: num(b.gcs),
      onVentilator,
      ventMode: onVentilator ? b.ventMode || '' : '',
      fio2: onVentilator ? num(b.fio2) : undefined,
      peep: onVentilator ? num(b.peep) : undefined,
      intake: num(b.intake) || 0,
      output: num(b.output) || 0,
      infusions: b.infusions || '',
      notes: b.notes || '',
      byName: userName(req.user),
      byRole: req.user.role
    });
    res.status(201).json(chartView(chart));
  } catch (err) {
    sendError(err, res, next);
  }
});

module.exports = router;
