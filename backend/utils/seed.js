require('dotenv').config();
const bcrypt = require('bcryptjs');
const connectDB = require('../config/db');
const User = require('../models/User');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const Nurse = require('../models/Nurse');
const Appointment = require('../models/Appointment');
const Invoice = require('../models/Invoice');
const InsuranceClaim = require('../models/InsuranceClaim');
const PatientAdvance = require('../models/PatientAdvance');

async function seed() {
  await connectDB();

  await Promise.all([
    User.deleteMany({}),
    Patient.deleteMany({}),
    Doctor.deleteMany({}),
    Nurse.deleteMany({}),
    Appointment.deleteMany({}),
    Invoice.deleteMany({}),
    InsuranceClaim.deleteMany({}),
    PatientAdvance.deleteMany({})
  ]);

  const admin = await User.create({
    username: 'admin',
    email: 'admin@nexosmarttech.com',
    passwordHash: bcrypt.hashSync('admin123', 10),
    name: 'Hospital Administrator',
    role: 'admin',
    qualification: 'MHA Healthcare Administration',
    gender: 'Male',
    dob: '1985-01-01',
    aadhar: '123456789012',
    pan: 'ABCDE1234F'
  });

  await User.create({
    username: 'reception',
    email: 'reception@nexosmarttech.com',
    passwordHash: bcrypt.hashSync('reception123', 10),
    name: 'Front Desk',
    role: 'receptionist',
    qualification: 'B.Com',
    gender: 'Female',
    dob: '1992-01-01',
    aadhar: '123456789013',
    pan: 'ABCDE1235F'
  });

  const doctors = await Doctor.insertMany([
    { name: 'Dr. Ramesh Kumar', department: 'Cardiology', qualification: 'MD, DM Cardiology', phone: '9876500001', email: 'ramesh.kumar@nexosmarttech.com', fee: 800 },
    { name: 'Dr. Priya Sharma', department: 'Pediatrics', qualification: 'MBBS, MD Pediatrics', phone: '9876500002', email: 'priya.sharma@nexosmarttech.com', fee: 500 },
    { name: 'Dr. Suresh Babu', department: 'Orthopedics', qualification: 'MS Ortho', phone: '9876500003', email: 'suresh.babu@nexosmarttech.com', fee: 700 },
    { name: 'Dr. Anitha Reddy', department: 'Gynecology', qualification: 'MBBS, MD OBG', phone: '9876500004', email: 'anitha.reddy@nexosmarttech.com', fee: 600 },
    { name: 'Dr. Kiran Rao', department: 'General Medicine', qualification: 'MBBS, MD', phone: '9876500005', email: 'kiran.rao@nexosmarttech.com', fee: 400 }
  ]);

  await Nurse.insertMany([
    { name: 'Nurse Meena Iyer', department: 'Cardiology', shift: 'Morning', wardAssigned: 'Ward A1', qualification: 'B.Sc Nursing', phone: '9876600001', email: 'meena.iyer@nexosmarttech.com', gender: 'Female', dob: '1990-04-12', aadhar: '234567890123', pan: 'ABCDE2345F' },
    { name: 'Nurse Devika Nair', department: 'Pediatrics', shift: 'Evening', wardAssigned: 'Ward B2', qualification: 'GNM', phone: '9876600002', email: 'devika.nair@nexosmarttech.com', gender: 'Female', dob: '1991-06-20', aadhar: '234567890124', pan: 'ABCDE2346F' },
    { name: 'Nurse Saravanan Pillai', department: 'Orthopedics', shift: 'Night', wardAssigned: 'Ward C1', qualification: 'B.Sc Nursing', phone: '9876600003', email: 'saravanan.pillai@nexosmarttech.com', gender: 'Male', dob: '1988-09-05', aadhar: '234567890125', pan: 'ABCDE2347F' },
    { name: 'Nurse Revathi Krishnan', department: 'General Medicine', shift: 'Morning', wardAssigned: 'Ward D3', qualification: 'GNM', phone: '9876600004', email: 'revathi.krishnan@nexosmarttech.com', gender: 'Female', dob: '1993-11-30', aadhar: '234567890126', pan: 'ABCDE2348F' }
  ]);

  const patients = await Patient.insertMany([
    { patientId: 'SRH-P-0001', name: 'Arun Vel', age: 34, gender: 'Male', primaryPhone: '9944400001', heartRate: 72, bloodPressure: '120/80', address: 'Chennai', bloodGroup: 'B+' },
    { patientId: 'SRH-P-0002', name: 'Lakshmi Narayanan', age: 58, gender: 'Female', primaryPhone: '9944400002', heartRate: 78, bloodPressure: '130/85', address: 'Coimbatore', bloodGroup: 'O+' },
    { patientId: 'SRH-P-0003', name: 'Karthik Subramanian', age: 8, gender: 'Male', primaryPhone: '9944400003', heartRate: 90, bloodPressure: '100/70', address: 'Madurai', bloodGroup: 'A+' }
  ]);

  const today = new Date().toISOString().slice(0, 10);
  await Appointment.insertMany([
    { patientId: patients[0].id, doctorId: doctors[0].id, date: today, time: '10:00', reason: 'Chest pain follow-up', status: 'Scheduled' },
    { patientId: patients[1].id, doctorId: doctors[3].id, date: today, time: '11:30', reason: 'Routine checkup', status: 'Scheduled' },
    { patientId: patients[2].id, doctorId: doctors[1].id, date: today, time: '09:15', reason: 'Fever', status: 'Completed' }
  ]);

  await Invoice.insertMany([
    {
      invoiceNo: 'SRH-INV-0001',
      patientId: patients[2].id,
      items: [{ description: 'Consultation - Pediatrics', amount: 500 }, { description: 'Lab Test - CBC', amount: 300 }],
      subtotal: 800,
      discount: 0,
      total: 800,
      status: 'Paid',
      paidAt: new Date()
    },
    {
      invoiceNo: 'SRH-INV-0002',
      patientId: patients[0].id,
      items: [{ description: 'Consultation - Cardiology', amount: 800 }, { description: 'ECG', amount: 400 }],
      subtotal: 1200,
      discount: 100,
      total: 1100,
      status: 'Unpaid'
    }
  ]);

  console.log('Seed complete.');
  console.log('Admin login -> username: admin, password: admin123');
  console.log('Receptionist login -> username: reception, password: reception123');

  process.exit(0);
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
