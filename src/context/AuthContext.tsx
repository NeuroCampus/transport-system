import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase/client';
import { getCurrentUser, PARENT_SELECTED_STUDENT_KEY, type UserProfile } from '@/src/lib/api';

interface AuthContextValue {
  user: UserProfile | null;
  authLoading: boolean;
  refreshUser: () => Promise<void>;
  switchParentStudent: (studentId: string) => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<UserProfile | null>>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const u = await getCurrentUser();
    setUser(u);
    setAuthLoading(false);
  }, []);

  const switchParentStudent = useCallback(async (studentId: string) => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(PARENT_SELECTED_STUDENT_KEY, studentId);
    }
    await refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    refreshUser();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        setUser(null);
        setAuthLoading(false);
      } else {
        getCurrentUser().then((u) => {
          setUser(u);
          setAuthLoading(false);
        });
      }
    });
    return () => subscription.unsubscribe();
  }, [refreshUser]);

  return (
    <AuthContext.Provider value={{ user, authLoading, refreshUser, switchParentStudent, setUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
