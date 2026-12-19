'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AuthTokensDto, AuthenticatedUserDto } from '@casa/shared-types';
import { apiClient } from './api-client';

interface AuthContextValue {
  user: AuthenticatedUserDto | null;
  accessToken: string | null;
  loading: boolean;
  openAccess: boolean;
  login: (name: string, pin: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const ACCESS_TOKEN_KEY = 'casa.accessToken';
const REFRESH_TOKEN_KEY = 'casa.refreshToken';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthenticatedUserDto | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [openAccess, setOpenAccess] = useState(false);

  const applySession = useCallback(async (tokens: AuthTokensDto) => {
    const profile = await apiClient.me(tokens.accessToken);
    // Só a sessão do admin fica salva; visitante ganha uma nova a cada visita.
    if (profile.isAdmin) {
      localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
      localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
    }
    setAccessToken(tokens.accessToken);
    setUser(profile);
  }, []);

  const clearStored = useCallback(() => {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
  }, []);

  // Retoma a sessão do admin; sem ela, entra como visitante (se a API permitir).
  const restore = useCallback(async () => {
    const storedRefresh = localStorage.getItem(REFRESH_TOKEN_KEY);
    if (storedRefresh) {
      try {
        await applySession(await apiClient.refresh(storedRefresh));
        return;
      } catch {
        clearStored();
      }
    }

    try {
      await applySession(await apiClient.openLogin());
      setOpenAccess(true);
    } catch {
      // acesso sem PIN desligado: cai na tela de login
    }
  }, [applySession, clearStored]);

  useEffect(() => {
    apiClient
      .openLogin()
      .then(() => setOpenAccess(true))
      .catch(() => undefined)
      .then(restore)
      .finally(() => setLoading(false));
  }, [restore]);

  // O token de acesso dura 15 minutos; renova antes disso.
  useEffect(() => {
    if (!accessToken) return;
    const timer = setTimeout(() => void restore(), 10 * 60 * 1000);
    return () => clearTimeout(timer);
  }, [accessToken, restore]);

  const login = useCallback(
    async (name: string, pin: string) => {
      await applySession(await apiClient.pinLogin(name, pin));
    },
    [applySession],
  );

  const logout = useCallback(() => {
    clearStored();
    if (openAccess) {
      void restore(); // volta a ser visitante
      return;
    }
    setAccessToken(null);
    setUser(null);
  }, [openAccess, clearStored, restore]);

  return (
    <AuthContext.Provider value={{ user, accessToken, loading, openAccess, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser usado dentro de <AuthProvider>');
  }
  return ctx;
}
