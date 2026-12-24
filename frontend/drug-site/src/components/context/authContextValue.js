import { createContext, useContext } from 'react';

export const AuthContext = createContext({
  user: null,
  role: null,
  status: null,
  loading: true,
  logout: async () => {},
  refresh: async () => {},
});

export const useAuth = () => useContext(AuthContext);
