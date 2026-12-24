import { useEffect, useState } from 'react';
import axios from '../lib/axios';
import { useAuth } from '../components/context/authContextValue';
import { Activity, Plus, Trash2, Edit2, LogOut, Package, MapPin, Phone, X, ShieldAlert, Store, Building2, User, Lock, Menu, Search } from 'lucide-react';
import { AVAILABILITY_OPTIONS, availabilityClasses, errorMessage, expiryStatus, formatDate, formatPrice, todayInKampala } from '../lib/format';
import { supabase } from '../lib/supabase';
import { toast } from 'react-hot-toast';
import { API_URL } from '../config';

export const Dashboard = () => {
  const [myDrugs, setMyDrugs] = useState([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingDrug, setEditingDrug] = useState(null);
  const [loading, setLoading] = useState(true);
  
  // Profile & Security Logic
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [profileData, setProfileData] = useState({ business_name: '', city: '', phone_number: '' });
  const [newPassword, setNewPassword] = useState('');
  
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [filter, setFilter] = useState('');

  const { user, status, logout } = useAuth();
  const isApproved = status === 'approved';
  const isRejected = status === 'rejected';
  const isPending = !isApproved && !isRejected;

  const emptyForm = {
    brand_name: '',
    generic_name: '',
    strength: '',
    dosage_form: '',
    expiry_date: '',
    price: '',
    availability: 'In stock',
  };
  const [formData, setFormData] = useState(emptyForm);

  const expiredCount = myDrugs.filter((d) => expiryStatus(d.expiry_date) === 'expired').length;
  const needle = filter.trim().toLowerCase();
  const visibleDrugs = needle
    ? myDrugs.filter((d) => `${d.brand_name} ${d.generic_name}`.toLowerCase().includes(needle))
    : myDrugs;

  const fetchMyDrugs = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await axios.get(`${API_URL}/api/my-drugs`, {
        headers: { Authorization: `Bearer ${session?.access_token}` }
      });
      setMyDrugs(res.data);
    } catch (err) {
      console.error("Failed to fetch drugs", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchMyDrugs(); }, []);
  
  useEffect(() => {
    if (user?.user_metadata) {
      setProfileData({
        business_name: user.user_metadata.business_name || '',
        city: user.user_metadata.city || '',
        phone_number: user.user_metadata.phone_number || ''
      });
    }
  }, [user]);

  const handleInputChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const { data: { session } } = await supabase.auth.getSession();

    // Business name, city and phone are added by the server from your profile.
    const submissionData = { ...formData, price: formData.price === '' ? null : formData.price };

    try {
      if (editingDrug) {
        await axios.patch(`${API_URL}/api/drugs/${editingDrug.id}`, 
          submissionData,
          { headers: { Authorization: `Bearer ${session?.access_token}` } }
        );
      } else {
        await axios.post(`${API_URL}/api/drugs`, 
          submissionData,
          { headers: { Authorization: `Bearer ${session?.access_token}` } }
        );
      }
      toast.success(editingDrug ? 'Medicine updated!' : 'Medicine added!');
      setShowAddModal(false);
      setEditingDrug(null);
      resetForm();
      fetchMyDrugs();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  // Quick stock update straight from the table.
  const updateAvailability = async (drug, availability) => {
    const previous = myDrugs;
    setMyDrugs(myDrugs.map((d) => (d.id === drug.id ? { ...d, availability } : d)));
    try {
      const { data: { session } } = await supabase.auth.getSession();
      await axios.patch(`${API_URL}/api/drugs/${drug.id}`, { availability }, {
        headers: { Authorization: `Bearer ${session?.access_token}` }
      });
      toast.success(`${drug.brand_name}: ${availability}`);
    } catch (err) {
      setMyDrugs(previous);
      toast.error(errorMessage(err));
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Are you sure you want to delete this listing?')) return;
    
    const { data: { session } } = await supabase.auth.getSession();
    try {
      await axios.delete(`${API_URL}/api/drugs/${id}`, {
        headers: { Authorization: `Bearer ${session?.access_token}` }
      });
      toast.success('Listing deleted');
      fetchMyDrugs();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const startEdit = (drug) => {
    setEditingDrug(drug);
    setFormData({
      brand_name: drug.brand_name,
      generic_name: drug.generic_name,
      strength: drug.strength,
      dosage_form: drug.dosage_form,
      expiry_date: drug.expiry_date || '',
      price: drug.price ?? '',
      availability: drug.availability || 'In stock'
    });
    setShowAddModal(true);
  };

  const resetForm = () => {
    setFormData(emptyForm);
    setEditingDrug(null);
  };

  const handleProfileUpdate = async (e) => {
    e.preventDefault();
    try {
      // 1. Update Supabase Auth Metadata
      const { error } = await supabase.auth.updateUser({
        data: profileData
      });
      if (error) throw error;

      // 2. Copy the new details onto every listing (approved suppliers only)
      if (isApproved) {
        const { data: { session } } = await supabase.auth.getSession();
        await axios.patch(`${API_URL}/api/wholesaler/sync`, {}, {
          headers: { Authorization: `Bearer ${session?.access_token}` }
        });
        toast.success('Profile updated & inventory synced!');
      } else {
        toast.success('Profile updated');
      }
      setShowProfileModal(false);
      window.location.reload(); // Reload to reflect changes in UI context
    } catch (error) {
      toast.error(errorMessage(error, error.message));
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      toast.success('Password updated successfully');
      setShowPasswordModal(false);
      setNewPassword('');
    } catch (error) {
      toast.error(error.message);
    }
  };

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden relative">
      {/* MOBILE OVERLAY */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-30 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* SIDEBAR: slides in on phones, always shown on large screens */}
      <aside className={`fixed lg:static inset-y-0 left-0 w-72 bg-white border-r border-slate-200 flex flex-col z-40 transition-transform duration-300 ease-in-out ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="p-8 border-b border-slate-100">
           <div className="flex items-center gap-2 mb-1">
             <div className="bg-blue-600 p-1.5 rounded-lg">
                <Store className="w-5 h-5 text-white" />
             </div>
             <span className="text-lg font-extrabold text-slate-900 tracking-tight">PharmaSearch</span>
           </div>
           <div className="flex items-center justify-between">
             <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Supplier Portal</span>
             <button onClick={() => setIsSidebarOpen(false)} aria-label="Close menu" className="lg:hidden p-1 rounded text-slate-400 hover:text-slate-600">
               <X className="w-4 h-4" />
             </button>
           </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-8">
           {/* Supplier Identity */}
           <div>
              <div className="flex items-center justify-between mb-4">
                 <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest">Business Profile</h3>
                 <button onClick={() => setShowProfileModal(true)} className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-blue-600 transition">
                    <Edit2 className="w-3.5 h-3.5" />
                 </button>
              </div>
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                 <div className="flex items-start gap-3 mb-3">
                    <Building2 className="w-5 h-5 text-slate-400 mt-1" />
                    <div>
                       <p className="font-bold text-slate-900 leading-tight">{user?.user_metadata?.business_name || 'Business Name'}</p>
                       <p className="text-xs text-slate-500 mt-1">Lic: {user?.user_metadata?.license_number || 'N/A'}</p>
                    </div>
                 </div>
                 <div className="flex items-center gap-2 text-xs font-medium text-slate-500 bg-white p-2 rounded-xl border border-slate-100">
                    <MapPin className="w-3.5 h-3.5" /> {user?.user_metadata?.city || 'City N/A'}
                 </div>
              </div>
           </div>

           {/* Contact Details */}
           <div>
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">Public Contact Info</h3>
              <div className="space-y-4">
                 <div className="flex items-center gap-3">
                    <div className="bg-blue-50 p-2 rounded-xl text-blue-600">
                       <User className="w-4 h-4" />
                    </div>
                    <div>
                       <p className="text-[10px] font-bold text-slate-400 uppercase">Contact Person</p>
                       <p className="text-sm font-bold text-slate-700">{user?.user_metadata?.contact_person || user?.user_metadata?.business_name || 'N/A'}</p>
                    </div>
                 </div>
                 <div className="flex items-center gap-3">
                    <div className="bg-blue-50 p-2 rounded-xl text-blue-600">
                       <Phone className="w-4 h-4" />
                    </div>
                    <div>
                       <p className="text-[10px] font-bold text-slate-400 uppercase">Phone Number</p>
                       <p className="text-sm font-bold text-slate-700">{user?.user_metadata?.phone_number || 'N/A'}</p>
                    </div>
                 </div>
              </div>
           </div>
           
           {isPending && (
             <div className="bg-amber-50 border border-amber-100 p-4 rounded-2xl">
               <div className="flex items-center gap-2 mb-2">
                 <Activity className="w-4 h-4 text-amber-600" />
                 <span className="text-xs font-bold text-amber-700 uppercase">Status: Pending</span>
               </div>
               <p className="text-[11px] text-amber-600/80 leading-relaxed font-medium">
                 Your account is under review. You can add medicines once an admin approves your business.
               </p>
             </div>
           )}
           {isRejected && (
             <div className="bg-red-50 border border-red-100 p-4 rounded-2xl">
               <div className="flex items-center gap-2 mb-2">
                 <ShieldAlert className="w-4 h-4 text-red-600" />
                 <span className="text-xs font-bold text-red-700 uppercase">Status: Not approved</span>
               </div>
               <p className="text-[11px] text-red-600/80 leading-relaxed font-medium">
                 Your listings are hidden from search. Contact the PharmaSearch team if you think this is a mistake.
               </p>
             </div>
           )}
        </div>

        <div className="p-6 border-t border-slate-100 bg-slate-50/50 space-y-3">
           <button 
             onClick={() => setShowPasswordModal(true)}
             className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-bold text-slate-600 hover:bg-white hover:text-blue-600 hover:shadow-sm transition border border-transparent hover:border-slate-200"
           >
             <Lock className="w-4 h-4" /> Change Password
           </button>
           <button 
             onClick={logout}
             className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-bold text-slate-600 hover:bg-red-50 hover:text-red-600 hover:border-red-100 transition border border-transparent"
           >
             <LogOut className="w-4 h-4" /> Log out
           </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="flex-1 overflow-y-auto p-4 sm:p-8 lg:p-12 relative w-full">
         <div className="max-w-5xl mx-auto">
            {/* Header */}
            <div className="flex flex-col sm:flex-row justify-between sm:items-end gap-4 mb-6">
               <div className="flex items-center gap-4">
                  <button
                    onClick={() => setIsSidebarOpen(true)}
                    aria-label="Open menu"
                    className="lg:hidden p-2 rounded-xl bg-white border border-slate-200 text-slate-600 shadow-sm"
                  >
                    <Menu className="w-6 h-6" />
                  </button>
                  <div>
                    <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mb-1 sm:mb-2">Inventory Management</h1>
                    <p className="text-slate-500 font-medium text-sm sm:text-base">
                      {myDrugs.length} listing{myDrugs.length === 1 ? '' : 's'}
                      {expiredCount > 0 && <span className="text-red-600 font-bold"> • {expiredCount} expired and hidden from search</span>}
                    </p>
                  </div>
               </div>
               <button 
                 disabled={!isApproved}
                 onClick={() => { resetForm(); setShowAddModal(true); }}
                 className={`px-6 py-3 rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-blue-200 transition font-bold text-sm ${
                   !isApproved ? 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none' : 'bg-blue-600 text-white hover:bg-blue-700 hover:shadow-blue-300 transform hover:-translate-y-0.5'
                 }`}
               >
                 <Plus className="w-5 h-5" /> Add New
               </button>
            </div>

            {myDrugs.length > 5 && (
              <div className="relative mb-4">
                <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Filter your listings"
                  aria-label="Filter your listings"
                  className="w-full p-3 pl-11 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 bg-white text-sm"
                />
              </div>
            )}

            {loading ? (
              <div className="flex justify-center py-20">
                <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
              </div>
            ) : visibleDrugs.length > 0 ? (
               <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 overflow-hidden ring-1 ring-slate-100">
                  {/* Phones: one card per listing */}
                  <ul className="md:hidden divide-y divide-slate-100">
                    {visibleDrugs.map((drug) => {
                      const exp = expiryStatus(drug.expiry_date);
                      return (
                        <li key={drug.id} className="p-4">
                          <div className="flex justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 break-words">{drug.brand_name}</p>
                              <p className="text-sm text-slate-500 break-words">{drug.generic_name} • {drug.strength} • {drug.dosage_form}</p>
                              <p className="text-sm font-bold text-slate-800 mt-1">{formatPrice(drug.price) || 'No price'}</p>
                              <p className={`text-xs font-bold mt-1 ${exp === 'expired' ? 'text-red-600' : exp === 'soon' ? 'text-amber-700' : 'text-slate-500'}`}>
                                Expires {formatDate(drug.expiry_date)}{exp === 'expired' ? ' (expired, hidden from search)' : ''}
                              </p>
                            </div>
                            <div className="flex flex-col gap-2 shrink-0">
                              <button onClick={() => startEdit(drug)} aria-label={`Edit ${drug.brand_name}`} className="p-2 rounded-lg bg-slate-100 text-slate-500"><Edit2 className="w-4 h-4" /></button>
                              <button onClick={() => handleDelete(drug.id)} aria-label={`Delete ${drug.brand_name}`} className="p-2 rounded-lg bg-slate-100 text-slate-500"><Trash2 className="w-4 h-4" /></button>
                            </div>
                          </div>
                          <select
                            value={drug.availability || 'In stock'}
                            disabled={!isApproved}
                            onChange={(e) => updateAvailability(drug, e.target.value)}
                            aria-label={`Stock level for ${drug.brand_name}`}
                            className={`mt-3 w-full px-3 py-2 rounded-xl text-sm font-bold border-0 ${availabilityClasses(drug.availability)}`}
                          >
                            {AVAILABILITY_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                          </select>
                        </li>
                      );
                    })}
                  </ul>

                  {/* Larger screens: table */}
                  <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left">
                     <thead>
                        <tr className="bg-slate-50 border-b border-slate-200">
                           <th className="px-5 py-4 text-[11px] font-bold text-slate-500 uppercase tracking-widest">Brand Name</th>
                           <th className="px-5 py-4 text-[11px] font-bold text-slate-500 uppercase tracking-widest">Generic Name</th>
                           <th className="px-5 py-4 text-[11px] font-bold text-slate-500 uppercase tracking-widest">Strength</th>
                           <th className="px-5 py-4 text-[11px] font-bold text-slate-500 uppercase tracking-widest">Form</th>
                           <th className="px-5 py-4 text-[11px] font-bold text-slate-500 uppercase tracking-widest">Price</th>
                           <th className="px-5 py-4 text-[11px] font-bold text-slate-500 uppercase tracking-widest">Expiry</th>
                           <th className="px-5 py-4 text-[11px] font-bold text-slate-500 uppercase tracking-widest">Stock</th>
                           <th className="px-5 py-4 text-[11px] font-bold text-slate-500 uppercase tracking-widest text-right">Actions</th>
                        </tr>
                     </thead>
                     <tbody className="divide-y divide-slate-100">
                        {visibleDrugs.map((drug) => {
                           const exp = expiryStatus(drug.expiry_date);
                           return (
                           <tr key={drug.id} className="hover:bg-blue-50/30 transition group">
                              <td className="px-5 py-4 font-bold text-slate-900 text-sm">{drug.brand_name}</td>
                              <td className="px-5 py-4 font-medium text-slate-600 text-sm">{drug.generic_name}</td>
                              <td className="px-5 py-4">
                                 <span className="inline-flex px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs font-bold">{drug.strength || '—'}</span>
                              </td>
                              <td className="px-5 py-4 font-medium text-slate-600 text-sm">{drug.dosage_form || '—'}</td>
                              <td className="px-5 py-4 font-bold text-slate-900 text-sm whitespace-nowrap">{formatPrice(drug.price) || '—'}</td>
                              <td className={`px-5 py-4 text-sm font-bold whitespace-nowrap ${exp === 'expired' ? 'text-red-500' : exp === 'soon' ? 'text-amber-700' : 'text-slate-700'}`} title={exp === 'expired' ? 'Expired: hidden from search' : undefined}>
                                 {formatDate(drug.expiry_date)}
                              </td>
                              <td className="px-5 py-4">
                                 <select
                                   value={drug.availability || 'In stock'}
                                   disabled={!isApproved}
                                   onChange={(e) => updateAvailability(drug, e.target.value)}
                                   aria-label={`Stock level for ${drug.brand_name}`}
                                   className={`px-2 py-1.5 rounded-lg text-xs font-bold border-0 ${availabilityClasses(drug.availability)}`}
                                 >
                                   {AVAILABILITY_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                                 </select>
                              </td>
                              <td className="px-5 py-4 text-right">
                                 <div className="flex items-center justify-end gap-2">
                                    <button onClick={() => startEdit(drug)} aria-label={`Edit ${drug.brand_name}`} className="p-2 rounded-lg bg-slate-100 text-slate-500 hover:bg-blue-100 hover:text-blue-600 transition">
                                       <Edit2 className="w-4 h-4" />
                                    </button>
                                    <button onClick={() => handleDelete(drug.id)} aria-label={`Delete ${drug.brand_name}`} className="p-2 rounded-lg bg-slate-100 text-slate-500 hover:bg-red-100 hover:text-red-600 transition">
                                       <Trash2 className="w-4 h-4" />
                                    </button>
                                 </div>
                              </td>
                           </tr>
                           );
                        })}
                     </tbody>
                  </table>
                  </div>
               </div>
            ) : myDrugs.length > 0 ? (
               <p className="text-center py-12 text-slate-500">No listings match "{filter}".</p>
            ) : (
               <div className="text-center py-24 px-6 bg-white rounded-[32px] border-2 border-dashed border-slate-200">
                  <div className="bg-slate-50 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6">
                     <Package className="text-slate-300 w-10 h-10" />
                  </div>
                  <h3 className="text-xl font-bold text-slate-800">Your inventory is empty</h3>
                  <p className="text-slate-500 mt-2 font-medium">
                    {isApproved ? 'Add your first medicine listing to get started.' : 'You can add medicines once your business is approved.'}
                  </p>
               </div>
            )}
         </div>
      </main>

      {/* SIMPLIFIED MODAL (5 Fields) */}
      {showAddModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
           <div className="bg-white p-6 sm:p-8 rounded-[32px] w-full max-w-md shadow-2xl relative max-h-[90vh] overflow-y-auto">
              <button 
                onClick={() => { setShowAddModal(false); setEditingDrug(null); }}
                className="absolute right-6 top-6 p-2 rounded-full hover:bg-slate-100 text-slate-400 transition"
              >
                <X className="w-5 h-5" />
              </button>
              
              <h2 className="text-2xl font-extrabold text-slate-900 mb-6">{editingDrug ? 'Edit Medicine' : 'Add New Listing'}</h2>
              
              <form onSubmit={handleSubmit} className="space-y-4">
                 <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1">Brand Name</label>
                    <input 
                       name="brand_name" value={formData.brand_name} onChange={handleInputChange}
                       type="text" placeholder="e.g. Panadol" required
                       className="w-full p-3.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50/50 text-sm font-semibold text-slate-800 placeholder:font-medium"
                    />
                 </div>
                 
                 <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1">Generic Name</label>
                    <input 
                       name="generic_name" value={formData.generic_name} onChange={handleInputChange}
                       type="text" placeholder="e.g. Paracetamol" required
                       className="w-full p-3.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50/50 text-sm font-semibold text-slate-800 placeholder:font-medium"
                    />
                 </div>

                 <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                       <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1">Strength</label>
                       <input 
                          name="strength" value={formData.strength} onChange={handleInputChange}
                          type="text" placeholder="e.g. 500mg" required
                          className="w-full p-3.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50/50 text-sm font-semibold text-slate-800 placeholder:font-medium"
                       />
                    </div>
                    <div className="space-y-1.5">
                       <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1">Dosage Form</label>
                       <input 
                          name="dosage_form" value={formData.dosage_form} onChange={handleInputChange}
                          type="text" placeholder="e.g. Tablet" required
                          className="w-full p-3.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50/50 text-sm font-semibold text-slate-800 placeholder:font-medium"
                       />
                    </div>
                 </div>

                 <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1">Price (UGX)</label>
                    <input 
                       name="price" value={formData.price} onChange={handleInputChange}
                       type="number" min="0" step="any" inputMode="numeric" placeholder="e.g. 5000"
                       className="w-full p-3.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50/50 text-sm font-semibold text-slate-800 placeholder:font-medium"
                    />
                 </div>

                 <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1">Stock Level</label>
                    <select
                       name="availability" value={formData.availability} onChange={handleInputChange}
                       className="w-full p-3.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50/50 text-sm font-semibold text-slate-800"
                    >
                       {AVAILABILITY_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                 </div>

                 <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1">Expiry Date</label>
                    <input 
                       name="expiry_date" value={formData.expiry_date} onChange={handleInputChange}
                       type="date" required min={todayInKampala()}
                       className="w-full p-3.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50/50 text-sm font-semibold text-slate-800"
                    />
                 </div>

                 <div className="pt-4">
                    <button 
                       type="submit"
                       className="w-full p-4 rounded-xl font-bold bg-blue-600 text-white hover:bg-blue-700 transition shadow-lg shadow-blue-200/50 text-sm"
                    >
                       {editingDrug ? 'Save Changes' : 'Add listing to inventory'}
                    </button>
                 </div>
              </form>
           </div>
        </div>
      )}

      {/* EDIT PROFILE MODAL */}
      {showProfileModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
           <div className="bg-white p-6 sm:p-8 rounded-[32px] w-full max-w-md shadow-2xl relative max-h-[90vh] overflow-y-auto">
              <button 
                onClick={() => setShowProfileModal(false)}
                className="absolute right-6 top-6 p-2 rounded-full hover:bg-slate-100 text-slate-400 transition"
              >
                <X className="w-5 h-5" />
              </button>
              
              <h2 className="text-2xl font-extrabold text-slate-900 mb-6">Edit Business Profile</h2>
              
              <form onSubmit={handleProfileUpdate} className="space-y-4">
                 <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1">Business Name</label>
                    <input 
                       value={profileData.business_name} 
                       onChange={(e) => setProfileData({...profileData, business_name: e.target.value})}
                       type="text" required
                       className="w-full p-3.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50/50 text-sm font-semibold text-slate-800"
                    />
                 </div>
                 <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1">City / Location</label>
                    <input 
                       value={profileData.city} 
                       onChange={(e) => setProfileData({...profileData, city: e.target.value})}
                       type="text" required
                       className="w-full p-3.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50/50 text-sm font-semibold text-slate-800"
                    />
                 </div>
                 <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1">Phone Number</label>
                    <input 
                       value={profileData.phone_number} 
                       onChange={(e) => setProfileData({...profileData, phone_number: e.target.value})}
                       type="text" required
                       className="w-full p-3.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50/50 text-sm font-semibold text-slate-800"
                    />
                 </div>
                 <div className="pt-4">
                    <button type="submit" className="w-full p-4 rounded-xl font-bold bg-blue-600 text-white hover:bg-blue-700 transition shadow-lg shadow-blue-200/50 text-sm">
                       Save & Sync Inventory
                    </button>
                 </div>
              </form>
           </div>
        </div>
      )}

      {/* CHANGE PASSWORD MODAL */}
      {showPasswordModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
           <div className="bg-white p-6 sm:p-8 rounded-[32px] w-full max-w-md shadow-2xl relative max-h-[90vh] overflow-y-auto">
              <button 
                onClick={() => setShowPasswordModal(false)}
                className="absolute right-6 top-6 p-2 rounded-full hover:bg-slate-100 text-slate-400 transition"
              >
                <X className="w-5 h-5" />
              </button>
              
              <div className="flex items-center gap-3 mb-6">
                 <div className="p-3 bg-red-50 text-red-600 rounded-2xl">
                    <ShieldAlert className="w-6 h-6" />
                 </div>
                 <h2 className="text-2xl font-extrabold text-slate-900">Security</h2>
              </div>
              
              <form onSubmit={handlePasswordChange} className="space-y-4">
                 <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1">New Password</label>
                    <input 
                       value={newPassword} 
                       onChange={(e) => setNewPassword(e.target.value)}
                       type="password" required minLength={6}
                       placeholder="Enter new password"
                       className="w-full p-3.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50/50 text-sm font-semibold text-slate-800"
                    />
                 </div>
                 <div className="pt-4">
                    <button type="submit" className="w-full p-4 rounded-xl font-bold bg-slate-900 text-white hover:bg-slate-800 transition shadow-lg text-sm">
                       Update Password
                    </button>
                 </div>
              </form>
           </div>
        </div>
      )}
    </div>
  );
};
