import { useNavigate } from 'react-router-dom';
import { Pill, LogIn, Activity, ShieldCheck, Heart } from 'lucide-react';
import { Autocomplete } from '../components/Autocomplete';
import { useAuth } from '../components/context/authContextValue';
import { SUPPORT_EMAIL } from '../config';

export const HomePage = () => {
  const navigate = useNavigate();
  const { user, role } = useAuth();

  const handleSearch = (query) => {
    if (query?.trim()) navigate(`/search?q=${encodeURIComponent(query.trim())}`);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center">
      <header className="w-full bg-white border-b border-slate-200 px-4 sm:px-6 py-4 mb-auto">
        <div className="max-w-6xl mx-auto flex flex-wrap justify-between items-center gap-3">
          <div className="flex items-center gap-2">
            <Pill className="w-6 h-6 text-blue-600" />
            <span className="text-xl font-bold text-slate-800 tracking-tight">PharmaSearch</span>
          </div>
          <div className="flex items-center gap-3">
            {role === 'admin' && (
              <button
                onClick={() => navigate('/admin')}
                className="flex items-center gap-2 bg-slate-900 border border-slate-800 text-white px-3 py-2 rounded-xl text-sm font-bold shadow-lg hover:bg-slate-800 transition"
              >
                <ShieldCheck className="w-4 h-4 text-blue-400" /> Admin
              </button>
            )}
            {!user ? (
              <>
                <button
                  onClick={() => navigate('/login')}
                  className="flex items-center gap-2 bg-white px-4 py-2.5 rounded-xl shadow-sm border border-slate-200 text-slate-700 text-sm font-bold hover:bg-slate-50 transition"
                >
                  <LogIn className="w-4 h-4 text-blue-600" /> Login
                </button>
                <button
                  onClick={() => navigate('/login?signup=true')}
                  className="hidden sm:flex items-center gap-2 bg-blue-600 px-5 py-2.5 rounded-xl shadow-md border border-blue-500 text-white text-sm font-bold hover:bg-blue-700 transition"
                >
                  Join Us
                </button>
              </>
            ) : role === 'supplier' ? (
              <button
                onClick={() => navigate('/dashboard')}
                className="flex items-center gap-2 bg-white px-4 py-2.5 rounded-xl shadow-sm border border-slate-200 text-slate-700 text-sm font-bold hover:bg-slate-50 transition"
              >
                <Activity className="w-4 h-4 text-blue-600" /> Dashboard
              </button>
            ) : role === 'buyer' ? (
              <button
                onClick={() => navigate('/dashboard')}
                className="flex items-center gap-2 bg-white px-4 py-2.5 rounded-xl shadow-sm border border-slate-200 text-slate-700 text-sm font-bold hover:bg-slate-50 transition"
              >
                <Heart className="w-4 h-4 text-red-500" /> My Essentials
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <main className="w-full flex-1 flex flex-col items-center justify-center p-6 max-w-4xl mb-auto">
        <div className="flex items-center gap-2 mb-10">
          <div className="bg-blue-600 p-3 rounded-2xl shadow-xl shadow-blue-200">
            <Pill className="w-10 h-10 text-white" />
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">PharmaSearch</h1>
        </div>

        <div className="w-full max-w-2xl">
          <Autocomplete onSelect={handleSearch} />
        </div>

        <p className="mt-8 text-slate-500 font-medium text-center mb-8">Find medicines and suppliers across Uganda instantly</p>

        <div className="flex items-center justify-center gap-8 border-t border-slate-200/60 pt-8 w-full max-w-md">
          <a href="/about" className="text-slate-500 hover:text-blue-600 transition font-semibold text-sm hover:underline decoration-2 underline-offset-4">About</a>
          {SUPPORT_EMAIL && (
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="text-slate-500 hover:text-blue-600 transition font-semibold text-sm hover:underline decoration-2 underline-offset-4"
            >
              Need Help?
            </a>
          )}
          {!user && (
            <button
              onClick={() => navigate('/login?signup=true')}
              className="text-slate-500 hover:text-blue-600 transition font-semibold text-sm hover:underline decoration-2 underline-offset-4"
            >
              Create Account
            </button>
          )}
        </div>
      </main>

      <footer className="w-full p-8 text-center text-slate-400 text-xs font-medium">
        © {new Date().getFullYear()} PharmaSearch • Connecting Healthcare
      </footer>
    </div>
  );
};
