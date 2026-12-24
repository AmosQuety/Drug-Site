import axios from './axios';
import { API_URL } from '../config';
import { supabase } from './supabase';

// Calls the PharmaSearch API with the signed-in user's token.
export async function api(method, path, data) {
  const { data: { session } } = await supabase.auth.getSession();
  const headers = session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {};
  const res = await axios.request({ method, url: `${API_URL}${path}`, data, headers, timeout: 20000 });
  return res.data;
}

// Ask the server to give this account a role (buyer or supplier), then
// refresh the session so the new role is in the token. Safe to call twice.
export async function claimRole(role, profile = {}) {
  try {
    await api('post', '/api/me/role', { role, ...profile });
  } catch (err) {
    if (err?.response?.status !== 409) throw err; // 409: role already set
  }
  const { data, error } = await supabase.auth.refreshSession();
  if (error) throw error;
  return data.session?.user ?? null;
}
