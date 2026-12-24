import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../components/context/authContextValue';

// Landing page after Google sign-in. The auth provider has already read the
// session (and finished account setup if needed) before this renders.
export const AuthCallback = () => {
  const navigate = useNavigate();
  const { user, role } = useAuth();

  useEffect(() => {
    if (!user) {
      // supabase-js may still be exchanging the code from the URL.
      const t = setTimeout(() => navigate('/login'), 4000);
      return () => clearTimeout(t);
    }
    toast.success('Welcome back!');
    if (!role) navigate('/login'); // new Google user: pick buyer or supplier
    else if (role === 'admin') navigate('/admin');
    else if (role === 'supplier') navigate('/dashboard');
    else navigate('/');
    return undefined;
  }, [user, role, navigate]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50">
      <div className="bg-white p-12 rounded-[40px] shadow-xl flex flex-col items-center gap-6 border border-slate-100">
        <div className="bg-blue-50 p-6 rounded-full">
          <Activity className="w-12 h-12 text-blue-600 animate-spin" />
        </div>
        <div className="text-center">
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight mb-2">Authenticating</h1>
          <p className="text-slate-500 font-medium">Please wait while we secure your session...</p>
        </div>
      </div>
    </div>
  );
};
