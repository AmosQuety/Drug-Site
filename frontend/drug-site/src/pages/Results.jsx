import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Store, Phone, MessageSquare, Activity, MapPin, ShieldCheck, ShieldAlert, X, Heart, Pill, Clock, Info } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../components/context/authContextValue';
import { Autocomplete } from '../components/Autocomplete';
import { api } from '../lib/api';
import {
  availabilityClasses,
  errorMessage,
  expiryStatus,
  formatDate,
  formatPrice,
  telLink,
  updatedAgo,
  whatsappLink,
} from '../lib/format';

const ExpiryBadge = ({ date }) => {
  const status = expiryStatus(date);
  const styles = {
    expired: 'bg-red-50 text-red-600',
    soon: 'bg-amber-50 text-amber-700',
    ok: 'bg-orange-50 text-orange-600',
    unknown: 'bg-slate-100 text-slate-500',
  };
  return (
    <div className="flex items-center gap-3">
      <div className={`p-2 rounded-xl ${styles[status]}`}>
        <ShieldCheck className="w-5 h-5" />
      </div>
      <div>
        <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Expiry Date</p>
        <p className={`font-bold ${status === 'expired' ? 'text-red-600' : 'text-slate-800'}`}>{formatDate(date)}</p>
        {status === 'soon' && <p className="text-[11px] font-bold text-amber-700">Expires within 3 months</p>}
      </div>
    </div>
  );
};

export const ResultsPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const query = searchParams.get('q') || '';
  const term = query.trim();
  // Results are stored with the term they belong to, so "loading" is simply
  // "we don't have results for this term yet".
  const [found, setFound] = useState({ term: null, results: [], error: null });
  const loading = term !== '' && found.term !== term;
  const results = found.term === term ? found.results : [];
  const error = found.term === term ? found.error : null;
  const [showGuestPrompt, setShowGuestPrompt] = useState(false);
  const { user, role } = useAuth();
  const [favorites, setFavorites] = useState(new Set());
  const [following, setFollowing] = useState(new Set());

  useEffect(() => {
    if (!user || role !== 'buyer') return;
    Promise.all([api('get', '/api/favorites'), api('get', '/api/following')])
      .then(([favs, follows]) => {
        setFavorites(new Set(favs.map((d) => d.id)));
        setFollowing(new Set(follows.map((s) => s.user_id)));
      })
      .catch(() => {});
  }, [user, role]);

  useEffect(() => {
    if (!term) return undefined;
    let cancelled = false;
    api('get', `/api/search?query=${encodeURIComponent(term)}`)
      .then((data) => {
        if (cancelled) return;
        setFound({ term, results: data, error: null });
        if (!user && !localStorage.getItem('guestPromptShown')) {
          setTimeout(() => {
            setShowGuestPrompt(true);
            localStorage.setItem('guestPromptShown', 'true');
          }, 1500);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setFound({
          term,
          results: [],
          error:
            err?.response?.status === 429
              ? errorMessage(err)
              : 'Unable to reach the server. It may be waking up, so please try again in a minute.',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [term, user]);

  const toggle = async (set, setSet, key, add, remove) => {
    if (!user) return setShowGuestPrompt(true);
    if (role !== 'buyer') return toast('Only buyer accounts can save medicines and follow suppliers.');
    const had = set.has(key);
    const next = new Set(set);
    if (had) next.delete(key);
    else next.add(key);
    setSet(next);
    try {
      await (had ? remove() : add());
    } catch (err) {
      setSet(set);
      toast.error(errorMessage(err, 'Action failed'));
    }
    return undefined;
  };

  const toggleFavorite = (drug) =>
    toggle(
      favorites,
      setFavorites,
      drug.id,
      () => api('post', '/api/favorites', { drug_id: drug.id }).then(() => toast.success('Saved to your dashboard')),
      () => api('delete', `/api/favorites/${drug.id}`).then(() => toast.success('Removed from favorites')),
    );

  const toggleFollow = (supplierId) =>
    toggle(
      following,
      setFollowing,
      supplierId,
      () => api('post', '/api/follow', { supplier_id: supplierId }).then(() => toast.success('Following supplier')),
      () => api('delete', `/api/follow/${supplierId}`).then(() => toast.success('Unfollowed supplier')),
    );

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-8">
      {showGuestPrompt && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-6">
          <div className="bg-white rounded-[32px] p-8 max-w-sm w-full shadow-2xl border border-slate-100 relative">
            <button
              onClick={() => setShowGuestPrompt(false)}
              aria-label="Close"
              className="absolute top-6 right-6 p-2 rounded-full hover:bg-slate-50 transition"
            >
              <X className="w-5 h-5 text-slate-400" />
            </button>
            <div className="bg-blue-600 w-12 h-12 rounded-2xl flex items-center justify-center mb-6 shadow-lg shadow-blue-200">
              <Activity className="text-white w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-2">Enhance your experience</h3>
            <p className="text-slate-500 font-medium mb-8">Create a free account to save your favorite medicines and track supplier updates.</p>
            <div className="flex flex-col gap-3">
              <button
                onClick={() => navigate('/login?signup=true')}
                className="w-full bg-blue-600 text-white py-4 rounded-2xl font-bold hover:bg-blue-700 transition shadow-lg shadow-blue-100"
              >
                Create Account
              </button>
              <button
                onClick={() => setShowGuestPrompt(false)}
                className="w-full bg-slate-50 text-slate-600 py-4 rounded-2xl font-bold hover:bg-slate-100 transition"
              >
                Later
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-4xl mx-auto">
        <div className="flex items-center gap-3 mb-4">
          <button onClick={() => navigate('/')} className="flex items-center gap-1.5 text-blue-600 font-bold shrink-0">
            <Pill className="w-5 h-5" /> <span className="hidden sm:inline">PharmaSearch</span>
          </button>
          <div className="flex-1">
            <Autocomplete
              key={query}
              defaultValue={query}
              compact
              onSelect={(q) => q?.trim() && navigate(`/search?q=${encodeURIComponent(q.trim())}`)}
            />
          </div>
        </div>

        <div className="flex items-start gap-2 text-xs text-slate-500 bg-white border border-slate-100 rounded-2xl px-4 py-3 mb-6">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-500" />
          <p>
            Listings come from suppliers. Expired stock is not shown. Confirm the medicine, strength, price and expiry date with
            the supplier before you buy.
          </p>
        </div>

        {query && !loading && !error && (
          <h2 className="text-lg font-bold text-slate-800 mb-4">
            {results.length} result{results.length === 1 ? '' : 's'} for "{query}"
          </h2>
        )}

        {loading ? (
          <div className="text-center py-20 bg-white rounded-3xl border border-slate-100 shadow-sm">
            <div className="inline-block animate-spin mb-4">
              <Activity className="w-8 h-8 text-blue-600" />
            </div>
            <p className="text-slate-500 font-medium">Searching verified inventory...</p>
          </div>
        ) : error ? (
          <div className="text-center py-20 px-6 bg-white rounded-3xl border border-red-100 shadow-sm">
            <div className="inline-flex bg-red-50 p-3 rounded-2xl mb-4">
              <ShieldAlert className="w-8 h-8 text-red-600" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-2">Search Error</h3>
            <p className="text-slate-500 max-w-sm mx-auto">{error}</p>
          </div>
        ) : results.length > 0 ? (
          <div className="grid gap-4">
            {results.map((drug) => {
              const price = formatPrice(drug.price);
              const wa = whatsappLink(drug.contact_method);
              const tel = telLink(drug.contact_method);
              const ago = updatedAgo(drug.last_updated);
              return (
                <div key={drug.id} className="bg-white p-5 sm:p-6 rounded-[24px] shadow-sm border border-slate-100 transition hover:shadow-md flex flex-col gap-4">
                  <div className="flex justify-between items-start gap-3">
                    <div className="min-w-0">
                      <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight mb-1 break-words">{drug.brand_name}</h3>
                      <p className="text-lg font-extrabold text-blue-600 mb-1">{price || 'Price on request'}</p>
                      <p className="text-slate-500 font-semibold text-sm flex items-center gap-2 flex-wrap">
                        <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded-lg text-xs uppercase tracking-wider font-bold">Generic</span>
                        {drug.generic_name}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <span className={`px-3 py-1.5 rounded-full text-[11px] font-bold uppercase tracking-wide ${availabilityClasses(drug.availability)}`}>
                        {drug.availability}
                      </span>
                      <button
                        onClick={() => toggleFavorite(drug)}
                        aria-label={favorites.has(drug.id) ? 'Remove from favorites' : 'Save to favorites'}
                        className={`p-3 rounded-full transition ${favorites.has(drug.id) ? 'bg-red-50 text-red-500' : 'bg-slate-50 text-slate-400 hover:bg-slate-100'}`}
                      >
                        <Heart className={`w-6 h-6 ${favorites.has(drug.id) ? 'fill-current' : ''}`} />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-3 gap-4 py-4 border-y border-slate-50">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-blue-50 rounded-xl text-blue-600">
                        <Activity className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Strength</p>
                        <p className="font-bold text-slate-800">{drug.strength}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-purple-50 rounded-xl text-purple-600">
                        <Pill className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Dosage Form</p>
                        <p className="font-bold text-slate-800">{drug.dosage_form}</p>
                      </div>
                    </div>
                    <ExpiryBadge date={drug.expiry_date} />
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between bg-slate-50 rounded-2xl p-4 border border-slate-100">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <Store className="w-5 h-5 text-blue-600" />
                        <span className="text-lg font-bold text-slate-900">{drug.wholesaler_name}</span>
                        {drug.user_id && (
                          <button
                            onClick={() => toggleFollow(drug.user_id)}
                            className={`text-xs font-bold px-3 py-1.5 rounded-md transition ${following.has(drug.user_id) ? 'bg-slate-200 text-slate-600' : 'bg-blue-50 text-blue-600 hover:bg-blue-100'}`}
                          >
                            {following.has(drug.user_id) ? 'Following' : '+ Follow'}
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-4 text-sm font-medium text-slate-500 ml-0.5 flex-wrap">
                        <span className="flex items-center gap-1.5"><MapPin className="w-4 h-4" /> {drug.city}</span>
                        {ago && <span className="flex items-center gap-1.5"><Clock className="w-4 h-4" /> Stock updated {ago}</span>}
                      </div>
                    </div>
                  </div>

                  {tel || wa ? (
                    <div className="flex gap-3">
                      {tel && (
                        <a
                          href={tel}
                          className="flex-1 flex items-center justify-center gap-2 bg-slate-900 text-white px-4 py-3.5 rounded-xl font-bold hover:bg-slate-800 transition shadow-lg shadow-slate-200 active:scale-95"
                        >
                          <Phone className="w-4 h-4" /> Call
                        </a>
                      )}
                      {wa && (
                        <a
                          href={wa}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 flex items-center justify-center gap-2 bg-green-600 text-white px-4 py-3.5 rounded-xl font-bold hover:bg-green-700 transition shadow-lg shadow-green-100 active:scale-95"
                        >
                          <MessageSquare className="w-4 h-4" /> WhatsApp
                        </a>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500">This supplier has not added a phone number yet.</p>
                  )}
                </div>
              );
            })}
          </div>
        ) : query ? (
          <div className="text-center py-20 px-6 bg-white rounded-3xl border-2 border-dashed border-slate-200">
            <p className="text-slate-700 font-bold mb-1">No supplier lists "{query}" right now.</p>
            <p className="text-slate-500 text-sm">Try the generic name, or check the spelling.</p>
          </div>
        ) : (
          <div className="text-center py-20 bg-white rounded-3xl border-2 border-dashed border-slate-200">
            <p className="text-slate-500">Type a medicine name to search.</p>
          </div>
        )}
      </div>
    </div>
  );
};
