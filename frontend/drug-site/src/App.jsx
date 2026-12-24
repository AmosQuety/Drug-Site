import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Activity } from 'lucide-react';
import { Toaster } from 'react-hot-toast';
import { AuthProvider } from './components/context/AuthContext';
import { useAuth } from './components/context/authContextValue';
import { HomePage } from './pages/Home';
import { ResultsPage } from './pages/Results';

// Pages most visitors never open are loaded only when needed, so the search
// page loads faster on mobile data.
const Login = lazy(() => import('./pages/Login').then((m) => ({ default: m.Login })));
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const BuyerDashboard = lazy(() => import('./pages/BuyerDashboard').then((m) => ({ default: m.BuyerDashboard })));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
const AuthCallback = lazy(() => import('./pages/AuthCallback').then((m) => ({ default: m.AuthCallback })));
const About = lazy(() => import('./pages/About').then((m) => ({ default: m.About })));

const Spinner = () => (
  <div className="min-h-screen flex items-center justify-center bg-slate-50">
    <Activity className="w-8 h-8 text-blue-600 animate-spin" />
  </div>
);

const RoleBasedDashboard = () => {
  const { role } = useAuth();
  if (role === 'buyer') return <BuyerDashboard />;
  if (role === 'supplier') return <Dashboard />;
  if (role === 'admin') return <Navigate to="/admin" replace />;
  return <Navigate to="/login" replace />;
};

const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  return children;
};

const AdminRoute = ({ children }) => {
  const { user, role, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user || role !== 'admin') return <Navigate to="/" replace />;
  return children;
};

function App() {
  return (
    <AuthProvider>
      <Toaster position="top-center" reverseOrder={false} />
      <Router>
        <Suspense fallback={<Spinner />}>
          <Routes>
            {/* Pharmacists can browse without logging in */}
            <Route path="/" element={<HomePage />} />
            <Route path="/search" element={<ResultsPage />} />
            <Route path="/login" element={<Login />} />
            <Route path="/about" element={<About />} />
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <RoleBasedDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <AdminRoute>
                  <AdminDashboard />
                </AdminRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Router>
    </AuthProvider>
  );
}

export default App;
