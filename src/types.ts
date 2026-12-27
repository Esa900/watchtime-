import type { Timestamp } from 'firebase/firestore';

export type PlanId = '6_months' | '1_year' | 'lifetime';
export type PaymentMethod = 'bkash' | 'nagad';
export type PaymentStatus = 'pending' | 'approved' | 'rejected';
export type MembershipStatus = 'active' | 'revoked';
export type ScreenCount = 4 | 6 | 10 | 20;

export type AppView = 'home' | 'payment' | 'studio' | 'admin';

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

export interface UserDoc {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface MembershipDoc {
  uid: string;
  userEmail: string;
  planId: PlanId;
  status: MembershipStatus;
  approvedPaymentId: string;
  activatedAt: Timestamp;
  expiresAt: Timestamp | null;
  updatedAt: Timestamp;
  updatedBy: string;
}

export interface PaymentDoc {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  planId: PlanId;
  amountBdt: number;
  method: PaymentMethod;
  senderNumber: string;
  trxId: string;
  status: PaymentStatus;
  adminNote?: string;
  reviewedBy?: string;
  reviewedAt?: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface VideoSessionDoc {
  id: string;
  userId: string;
  videoId: string;
  videoUrl: string;
  title: string;
  screenCount: ScreenCount;
  createdAt: Timestamp;
}
