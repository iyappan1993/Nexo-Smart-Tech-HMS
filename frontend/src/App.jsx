import { useEffect, useState } from 'react';
import { Routes, Route } from 'react-router-dom';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Patients from './pages/Patients';
import PatientDetail from './pages/PatientDetail';
import Doctors from './pages/Doctors';
import DoctorDetail from './pages/DoctorDetail';
import Nurses from './pages/Nurses';
import NurseDetail from './pages/NurseDetail';
import NurseAttendance from './pages/NurseAttendance';
import Appointments from './pages/Appointments';
import Billing from './pages/Billing';
import Claims from './pages/Claims';
import CashReport from './pages/CashReport';
import Advances from './pages/Advances';
import Stores from './pages/Stores';
import Slots from './pages/Slots';
import Beds from './pages/Beds';
import OPD from './pages/OPD';
import IPD from './pages/IPD';
import Emergency from './pages/Emergency';
import ICU from './pages/ICU';
import Dialysis from './pages/Dialysis';
import Medicine from './pages/Medicine';
import LabTests from './pages/LabTests';
import LabResults from './pages/LabResults';
import Reports from './pages/Reports';
import DischargeSummary from './pages/DischargeSummary';
import Pharmacy from './pages/Pharmacy';
import MotherChildHealth from './pages/MotherChildHealth';
import Notifications from './pages/Notifications';
import Profile from './pages/Profile';
import Users from './pages/Users';
import UserDetail from './pages/UserDetail';
import Sidebar from './components/Sidebar';
import Navbar from './components/Navbar';
import ProtectedRoute from './components/ProtectedRoute';

const isMobileViewport = () => typeof window !== 'undefined' && window.innerWidth <= 768;

function AppLayout({ children }) {
  const [collapsed, setCollapsed] = useState(isMobileViewport);

  useEffect(() => {
    const handleResize = () => {
      if (!isMobileViewport()) setCollapsed(false);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const closeOnMobile = () => {
    if (isMobileViewport()) setCollapsed(true);
  };

  return (
    <div className="app-layout">
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((v) => !v)} onNavigate={closeOnMobile} />
      {!collapsed && <div className="sidebar-backdrop" onClick={() => setCollapsed(true)} />}
      <div className="main-content">
        <Navbar onMenuClick={() => setCollapsed((v) => !v)} />
        <div className="content-area">{children}</div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AppLayout><Dashboard /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/patients"
        element={
          <ProtectedRoute>
            <AppLayout><Patients /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/patients/:id"
        element={
          <ProtectedRoute>
            <AppLayout><PatientDetail /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/doctors"
        element={
          <ProtectedRoute roles={['admin', 'receptionist']}>
            <AppLayout><Doctors /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/doctors/:id"
        element={
          <ProtectedRoute roles={['admin', 'receptionist']}>
            <AppLayout><DoctorDetail /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/nurses"
        element={
          <ProtectedRoute roles={['admin', 'receptionist', 'doctor']}>
            <AppLayout><Nurses /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/nurses/:id"
        element={
          <ProtectedRoute roles={['admin', 'receptionist', 'doctor']}>
            <AppLayout><NurseDetail /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/nurses/attendance"
        element={
          <ProtectedRoute roles={['admin', 'receptionist']}>
            <AppLayout><NurseAttendance /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/appointments"
        element={
          <ProtectedRoute>
            <AppLayout><Appointments /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/reports"
        element={
          <ProtectedRoute roles={['admin', 'receptionist']}>
            <AppLayout><Reports /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/billing"
        element={
          <ProtectedRoute roles={['admin', 'receptionist']}>
            <AppLayout><Billing /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/claims"
        element={
          <ProtectedRoute roles={['admin', 'receptionist']}>
            <AppLayout><Claims /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/stores"
        element={
          <ProtectedRoute roles={['admin', 'receptionist']}>
            <AppLayout><Stores /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/advances"
        element={
          <ProtectedRoute roles={['admin', 'receptionist']}>
            <AppLayout><Advances /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/day-end"
        element={
          <ProtectedRoute roles={['admin', 'receptionist']}>
            <AppLayout><CashReport /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/opd"
        element={
          <ProtectedRoute roles={['admin', 'receptionist', 'doctor', 'nurse']}>
            <AppLayout><OPD /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/ipd"
        element={
          <ProtectedRoute roles={['admin', 'receptionist', 'doctor', 'nurse']}>
            <AppLayout><IPD /></AppLayout>
          </ProtectedRoute>
        }
      />
      {[
        ['/emergency', Emergency],
        ['/icu', ICU],
        ['/dialysis', Dialysis],
        ['/medicine', Medicine],
        ['/lab-tests', LabTests],
        ['/lab-results', LabResults],
        ['/pharmacy', Pharmacy],
        ['/discharge-summary', DischargeSummary]
      ].map(([path, Page]) => (
        <Route
          key={path}
          path={path}
          element={
            <ProtectedRoute roles={['admin', 'receptionist', 'doctor', 'nurse']}>
              <AppLayout><Page /></AppLayout>
            </ProtectedRoute>
          }
        />
      ))}
      <Route
        path="/beds"
        element={
          <ProtectedRoute roles={['admin', 'receptionist', 'doctor', 'nurse']}>
            <AppLayout><Beds /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/slots"
        element={
          <ProtectedRoute roles={['admin', 'doctor']}>
            <AppLayout><Slots /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/mch"
        element={
          <ProtectedRoute roles={['admin', 'receptionist']}>
            <AppLayout><MotherChildHealth /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/notifications"
        element={
          <ProtectedRoute roles={['admin', 'receptionist']}>
            <AppLayout><Notifications /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <AppLayout><Profile /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/users"
        element={
          <ProtectedRoute roles={['admin']}>
            <AppLayout><Users /></AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/users/:id"
        element={
          <ProtectedRoute roles={['admin']}>
            <AppLayout><UserDetail /></AppLayout>
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}
