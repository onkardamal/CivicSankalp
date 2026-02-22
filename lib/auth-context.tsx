import React, { createContext, useContext, useState, useEffect, useMemo, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { UserProfile } from './types';
import { getUserProfile, updateUserProfile, initializeData } from './data-store';

interface AuthContextValue {
  user: UserProfile | null;
  isLoading: boolean;
  isOnboarded: boolean;
  login: (name: string, phone: string) => Promise<void>;
  updateProfile: (updates: Partial<UserProfile>) => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isOnboarded, setIsOnboarded] = useState(false);

  useEffect(() => {
    loadUser();
  }, []);

  async function loadUser() {
    try {
      await initializeData();
      const onboarded = await AsyncStorage.getItem('civicsankalp_onboarded');
      if (onboarded === 'true') {
        const profile = await getUserProfile();
        setUser(profile);
        setIsOnboarded(true);
      }
    } catch (e) {
      console.error('Failed to load user:', e);
    } finally {
      setIsLoading(false);
    }
  }

  async function login(name: string, phone: string) {
    await initializeData();
    const profile = await updateUserProfile({ fullName: name, phone });
    setUser(profile);
    setIsOnboarded(true);
    await AsyncStorage.setItem('civicsankalp_onboarded', 'true');
  }

  async function updateProfileFn(updates: Partial<UserProfile>) {
    const updated = await updateUserProfile(updates);
    setUser(updated);
  }

  async function refreshUser() {
    const profile = await getUserProfile();
    setUser(profile);
  }

  const value = useMemo(() => ({
    user,
    isLoading,
    isOnboarded,
    login,
    updateProfile: updateProfileFn,
    refreshUser,
  }), [user, isLoading, isOnboarded]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
