import type { Entitlements } from './entitlements';

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  onboardingCompleted?: boolean;
  profileSetupCompleted?: boolean;
  accountType?: 'individual' | 'organisation';
  orgName?: string;
  orgLogo?: string;
  orgWebsite?: string;
  orgAccentColor?: string;
  orgDescription?: string;
}

export interface AuthState {
  token: string | null;
  user: User | null;
  entitlements: Entitlements | null;
  setAuth: (token: string, user: User) => void;
  setUser: (user: User) => void;
  setEntitlements: (e: Entitlements | null) => void;
  logout: () => void;
}

export interface LoginPayload {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface RegisterPayload {
  name: string;
  email: string;
  phone?: string;
  password: string;
  otp: string;
  accountType?: 'individual' | 'organisation';
}

export interface AuthResponse {
  token: string;
  user: User;
}
