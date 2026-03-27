import React, { createContext, useContext, useState, useEffect, useMemo, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { UserProfile } from './types';
import { getUserProfile, upsertUserProfile, updateUserProfile, deleteAccount } from './data-store';
import * as Crypto from 'expo-crypto';

const USER_ID_KEY = 'civicsankalp_user_id';
const ONBOARDED_KEY = 'civicsankalp_onboarded';

interface AuthContextValue {
  user: UserProfile | null;
  userId: string | null;
  isLoading: boolean;
  isOnboarded: boolean;
  login: (name: string, phone: string, ward?: string, phoneConsent?: boolean) => Promise<void>;
  updateProfile: (updates: Partial<UserProfile>, phoneConsent?: boolean) => Promise<void>;
  refreshUser: () => Promise<void>;
  /** Clears session and returns user to onboarding (does not delete server data). */
  logout: () => Promise<void>;
  deleteUserAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isOnboarded, setIsOnboarded] = useState(false);

  useEffect(() => {
    loadUser();
  }, []);

  async function getOrCreateUserId(): Promise<string> {
    let id = await AsyncStorage.getItem(USER_ID_KEY);
    if (!id) {
      id = await Crypto.randomUUID();
      await AsyncStorage.setItem(USER_ID_KEY, id);
    }
    return id;
  }

  async function loadUser() {
    try {
      const onboarded = await AsyncStorage.getItem(ONBOARDED_KEY);
      if (onboarded === 'true') {
        const id = await getOrCreateUserId();
        setUserId(id);
        const profile = await getUserProfile(id);
        if (profile) {
          setUser(profile);
          setIsOnboarded(true);
        }
      }
    } catch (e) {
      console.error('Failed to load user:', e);
    } finally {
      setIsLoading(false);
    }
  }

  async function login(name: string, phone: string, ward?: string, phoneConsent?: boolean) {
    const id = await getOrCreateUserId();
    setUserId(id);
    const profile = await upsertUserProfile(id, name.trim(), phone, ward, phoneConsent);
    setUser(profile);
    setIsOnboarded(true);
    await AsyncStorage.setItem(ONBOARDED_KEY, 'true');
  }

  async function updateProfileFn(updates: Partial<UserProfile>, phoneConsent?: boolean) {
    if (!userId) return;
    const updated = await updateUserProfile(userId, updates, phoneConsent);
    setUser(updated);
  }

  async function refreshUser() {
    if (!userId) return;
    const profile = await getUserProfile(userId);
    if (profile) setUser(profile);
  }

  async function logout() {
    setUser(null);
    setUserId(null);
    setIsOnboarded(false);
    await AsyncStorage.setItem(ONBOARDED_KEY, 'false');
  }

  async function deleteUserAccount() {
    if (!userId) return;
    await deleteAccount(userId);
    setUser(null);
    setUserId(null);
    setIsOnboarded(false);
    await AsyncStorage.multiRemove([USER_ID_KEY, ONBOARDED_KEY]);
  }

  const value = useMemo(() => ({
    user,
    userId,
    isLoading,
    isOnboarded,
    login,
    updateProfile: updateProfileFn,
    refreshUser,
    logout,
    deleteUserAccount,
  }), [user, userId, isLoading, isOnboarded]);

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
