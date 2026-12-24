import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { claimRole } from '../../lib/api';
import { AuthContext } from './authContextValue';

// The trusted role and approval status are in app_metadata, which only the
// server can set. user_metadata.role is only the role the person asked for
// at sign-up; it is used to finish setting up the account, never to grant access.
const readRole = (user) => user?.app_metadata?.role ?? null;
const readStatus = (user) => user?.app_metadata?.status ?? null;
const requestedRole = (user) => {
  const r = user?.user_metadata?.role;
  return r === 'buyer' || r === 'supplier' ? r : null;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const claiming = useRef(false);

  const logout = useCallback(async () => {
    await supabase.auth.signOut();
    setUser(null);
  }, []);

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.refreshSession();
    setUser(data.session?.user ?? null);
    return data.session?.user ?? null;
  }, []);

  useEffect(() => {
    const apply = async (session) => {
      const current = session?.user ?? null;
      // Finish setup for an account that picked a role at sign-up but has no
      // trusted role yet (also covers accounts made before this change).
      if (current && !readRole(current) && requestedRole(current) && !claiming.current) {
        claiming.current = true;
        try {
          const updated = await claimRole(requestedRole(current));
          setUser(updated ?? current);
        } catch {
          setUser(current);
        } finally {
          claiming.current = false;
          setLoading(false);
        }
        return;
      }
      setUser(current);
      setLoading(false);
    };

    supabase.auth.getSession().then(({ data: { session } }) => apply(session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      // refreshSession() from claimRole fires TOKEN_REFRESHED; that session already has the role.
      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        setUser(session?.user ?? null);
        return;
      }
      // Run outside the auth callback, as supabase-js advises, to avoid deadlocks.
      setTimeout(() => apply(session), 0);
    });
    return () => subscription.unsubscribe();
  }, []);

  const value = { user, role: readRole(user), status: readStatus(user), loading, logout, refresh };

  return <AuthContext.Provider value={value}>{!loading && children}</AuthContext.Provider>;
};
