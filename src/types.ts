export type GameSlug = 'crash' | 'gems' | 'dice' | 'apple';

export type AdminRoleSlug = 'super_admin' | 'users_admin' | 'games_admin' | 'content_admin';

export interface PublicUser {
  id: number;
  accountNumber: string;
  phone: string;
  fullName: string;
  avatarUrl: string | null;
  balance: number;
  status: 'active' | 'disabled';
  createdAt: string;
  isAdmin: boolean;
  adminRole?: AdminRoleSlug | null;
  adminPermissions?: string[];
}

export interface GameItem {
  id: number;
  slug: string;
  name: string;
  subtitle: string;
  categorySlug: string;
  categoryName: string;
  imageUrl: string;
  maxMultiplierLabel: string;
  rtpLabel: string;
  isPopular: boolean;
  isNew: boolean;
  isActive: boolean;
  sortOrder: number;
  minBet: number;
  maxBet: number;
  scriptEnabled: boolean;
}

export interface PaymentMethod {
  id: number;
  slug: string;
  name: string;
  accountNumber: string;
  logoUrl: string | null;
  badgeText: string;
  instructions: string;
  minDeposit: number;
  isActive: boolean;
  sortOrder: number;
}

export interface AnnouncementItem {
  id: number;
  title: string;
  body: string;
  isActive: boolean;
  createdAt: string;
}

export interface PlatformBrand {
  brandName: string;
  logoUrl: string | null;
  supportNote: string;
  minDeposit: number;
  minWithdraw: number;
  announcements: AnnouncementItem[];
}

export interface NotificationItem {
  id: number;
  userId: number | null;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export interface TransactionItem {
  id: number;
  type: 'deposit' | 'withdrawal' | 'bet' | 'win' | 'refund' | 'adjustment';
  amount: number;
  balanceAfter: number;
  description: string;
  referenceType: string | null;
  referenceId: number | null;
  createdAt: string;
}

export interface DepositRequest {
  id: number;
  userId?: number;
  userName?: string;
  userPhone?: string;
  accountNumber?: string;
  paymentMethodId: number | null;
  paymentMethodName: string;
  destinationNumber: string;
  senderPhone: string;
  amount: number;
  receiptPath: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface WithdrawalRequest {
  id: number;
  userId?: number;
  userName?: string;
  userPhone?: string;
  accountNumber?: string;
  methodName: string;
  destinationPhone: string;
  amount: number;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface GameRoundRecord {
  id: number;
  gameSlug: string;
  gameName: string;
  betAmount: number;
  multiplier: number;
  payoutAmount: number;
  outcome: 'win' | 'loss' | 'cashout' | 'spectate';
  summary: string;
  createdAt: string;
}

export interface SupportTicket {
  id: number;
  userId: number;
  userName?: string;
  userPhone?: string;
  subject: string;
  message: string;
  adminReply: string | null;
  status: 'open' | 'answered' | 'closed';
  createdAt: string;
  updatedAt: string;
}

export interface ScriptOutcomeCrash {
  gameSlug: 'crash';
  crashPoint: number;
  roundCode: string;
}

export interface ScriptOutcomeGems {
  gameSlug: 'gems';
  mineCount: number;
  mines: number[]; // 0..24 indices
  roundCode: string;
}

export interface ScriptOutcomeDice {
  gameSlug: 'dice';
  die1: number; // 1..6
  die2: number; // 1..6
  total: number;
  roundCode: string;
}

export interface ScriptOutcomeApple {
  gameSlug: 'apple';
  badColsByRow: number[][]; // 10 rows (index 0 = bottom row 1). Each entry lists bad column indices (0..4)
  roundCode: string;
}

export type ScriptOutcome =
  | ScriptOutcomeCrash
  | ScriptOutcomeGems
  | ScriptOutcomeDice
  | ScriptOutcomeApple;
