export type PlanId = '6_months' | '1_year' | 'lifetime';
export type PaymentMethod = 'bkash' | 'nagad';
export type PaymentStatus = 'pending' | 'approved' | 'rejected';
export type MembershipStatus = 'active' | 'revoked';
export type ScreenCount = 4 | 6 | 10 | 20;

export type AppView = 'home' | 'auth' | 'payment' | 'studio' | 'admin';

export interface PlanDefinition {
  id: PlanId;
  nameBn: string;
  nameEn: string;
  priceBdt: number;
  durationDays: number | null;
  durationLabelBn: string;
  durationLabelEn: string;
  audience: string;
  maxScreens: number;
  recommended?: boolean;
  features: string[];
}

export interface AuthUser {
  id: string;
  fullName: string;
  username: string;
  phone: string;
  createdAt: string;
}

export interface MembershipRecord {
  userId: string;
  username: string;
  fullName: string;
  planId: PlanId;
  status: MembershipStatus;
  approvedPaymentId: string;
  activatedAt: string;
  expiresAt: string | null;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  userId: string;
  username: string;
  fullName: string;
  planId: PlanId;
  amountBdt: number;
  method: PaymentMethod;
  senderNumber: string;
  trxId: string;
  status: PaymentStatus;
  adminNote?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface VideoSessionRecord {
  id: string;
  userId: string;
  videoId: string;
  videoUrl: string;
  title: string;
  screenCount: ScreenCount;
  createdAt: string;
}

export interface AdminUserSummary extends AuthUser {
  membership: MembershipRecord | null;
  paymentCount: number;
}

export interface AdminOverviewResponse {
  users: AdminUserSummary[];
  payments: PaymentRecord[];
  memberships: MembershipRecord[];
  metrics: {
    approvedRevenue: number;
    pendingCount: number;
    activeMembers: number;
    totalUsers: number;
  };
}
