import React, { createContext, useContext, useState, useEffect } from 'react';
import { authService } from '../services/api';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    const savedUser = localStorage.getItem('folioverse_user');
    return savedUser ? JSON.parse(savedUser) : null;
  });
  const [token, setToken] = useState(() => localStorage.getItem('folioverse_token') || null);
  const [loading, setLoading] = useState(true);

  // Validate stored token on mount and fetch authoritative profile
  useEffect(() => {
    const initAuth = async () => {
      if (token) {
        try {
          const res = await authService.getProfile();
          const profileData = res.data;
          const rawRole = profileData.role || (profileData.is_staff || profileData.is_superuser ? 'admin' : 'buyer');
          const authoritativeRole = (rawRole === 'seller' || profileData.is_staff || profileData.is_superuser) ? 'admin' : rawRole;
          const enrichedUser = { ...profileData, role: authoritativeRole };
          setUser(enrichedUser);
          localStorage.setItem('folioverse_user', JSON.stringify(enrichedUser));
          localStorage.setItem('folioverse_role', authoritativeRole);
        } catch (err) {
          console.warn('Session expired or invalid token:', err);
          logout();
        }
      }
      setLoading(false);
    };

    initAuth();
  }, [token]);

  const login = async (username, password) => {
    const res = await authService.login({ username, password });
    const { token: newToken, user: userData } = res.data;
    const rawRole = userData.role || (userData.is_staff || userData.is_superuser ? 'admin' : 'buyer');
    const authoritativeRole = (rawRole === 'seller' || userData.is_staff || userData.is_superuser) ? 'admin' : rawRole;
    const enrichedUser = { ...userData, role: authoritativeRole };
    setToken(newToken);
    setUser(enrichedUser);
    localStorage.setItem('folioverse_token', newToken);
    localStorage.setItem('folioverse_role', authoritativeRole);
    localStorage.setItem('folioverse_user', JSON.stringify(enrichedUser));
    return res.data;
  };

  const register = async (username, email, password, passwordConfirm) => {
    const res = await authService.register({
      username,
      email,
      password,
      password_confirm: passwordConfirm,
    });
    const { token: newToken, user: userData } = res.data;
    const authoritativeRole = userData.role || 'buyer';
    const enrichedUser = { ...userData, role: authoritativeRole };
    setToken(newToken);
    setUser(enrichedUser);
    localStorage.setItem('folioverse_token', newToken);
    localStorage.setItem('folioverse_role', authoritativeRole);
    localStorage.setItem('folioverse_user', JSON.stringify(enrichedUser));
    return res.data;
  };

  const logout = async () => {
    try {
      if (token) {
        await authService.logout();
      }
    } catch {
      // Ignore network errors on logout
    } finally {
      setToken(null);
      setUser(null);
      localStorage.removeItem('folioverse_token');
      localStorage.removeItem('folioverse_user');
      localStorage.removeItem('folioverse_role');
    }
  };

  // Single-vendor RBAC: Seller and Admin operate identically as Store Managers
  const isAdmin = Boolean(
    user?.role === 'admin' ||
    user?.role === 'seller' ||
    user?.is_staff ||
    user?.is_superuser
  );
  const isSeller = isAdmin;
  const isBuyer = Boolean(!isAdmin);
  const canManageBooks = isAdmin;

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!token,
        isAdmin,
        isSeller,
        isBuyer,
        canManageBooks,
        loading,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
