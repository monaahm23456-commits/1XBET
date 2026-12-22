import {
  Users,
  Gamepad2,
  CreditCard,
  ArrowDownLeft,
  ArrowUpRight,
  Headphones,
  Wallet,
  Activity,
} from 'lucide-react';
import { formatEgp } from '../../utils/format';

export interface AdminOverviewData {
  totalUsers: number;
  activeUsers: number;
  newUsersToday: number;
  totalGames: number;
  totalRounds: number;
  totalBalance: number;
  pendingDeposits: number;
  pendingWithdrawals: number;
  openTickets: number;
  activePaymentMethods: number;
  pendingResets: number;
}

interface AdminOverviewProps {
  data: AdminOverviewData | null;
  onNavigate: (tab: string) => void;
}

export function AdminOverview({ data, onNavigate }: AdminOverviewProps) {
  const stats = [
    { label: 'إجمالي المستخدمين', value: data?.totalUsers ?? 0, sub: `نشط: ${data?.activeUsers ?? 0} · اليوم: ${data?.newUsersToday ?? 0}`, icon: Users, color: 'text-[#0e3c6e] bg-[#eef4fb]' },
    { label: 'إجمالي الأرصدة', value: `${formatEgp(data?.totalBalance ?? 0)} ج.م`, sub: 'مجموع محافظ العملاء', icon: Wallet, color: 'text-[#047857] bg-[#ecfdf5]' },
    { label: 'طلبات الإيداع المعلقة', value: data?.pendingDeposits ?? 0, sub: 'بانتظار المراجعة والاعتماد', icon: ArrowDownLeft, color: 'text-[#b45309] bg-[#fffbeb]', click: 'requests' },
    { label: 'طلبات السحب المعلقة', value: data?.pendingWithdrawals ?? 0, sub: 'بانتظار التنفيذ', icon: ArrowUpRight, color: 'text-[#1d4ed8] bg-[#eff6ff]', click: 'requests' },
    { label: 'وسائل الدفع الفعالة', value: data?.activePaymentMethods ?? 0, sub: 'ظاهرة للعملاء عند الإيداع', icon: CreditCard, color: 'text-[#0f766e] bg-[#f0fdfa]', click: 'payments' },
    { label: 'عدد الجولات المسجلة', value: data?.totalRounds ?? 0, sub: `ضمن ${data?.totalGames ?? 4} ألعاب`, icon: Activity, color: 'text-[#0e3c6e] bg-[#eef4fb]', click: 'games' },
    { label: 'تذاكر الدعم المفتوحة', value: data?.openTickets ?? 0, sub: `استعادة كلمة مرور: ${data?.pendingResets ?? 0}`, icon: Headphones, color: 'text-[#be123c] bg-[#fff1f2]', click: 'support' },
    { label: 'الألعاب الرئيسية', value: data?.totalGames ?? 4, sub: 'Crash · Gems · Dice · Apple', icon: Gamepad2, color: 'text-[#0e3c6e] bg-[#eef4fb]', click: 'games' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-[#0c2d52]">نظرة عامة</h1>
        <p className="text-sm text-[#647b96] mt-0.5">ملخص سريع للعملاء والطلبات والألعاب.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {stats.map((s) => {
          const Icon = s.icon;
          const card = (
            <div className="bg-white rounded-2xl border border-[#dce6f2] p-4 shadow-sm hover:border-[#1484d0]/50 transition-colors h-full flex flex-col justify-between text-right">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-bold text-[#546d8a]">{s.label}</p>
                <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${s.color}`}>
                  <Icon className="w-5 h-5" />
                </span>
              </div>
              <p className="text-2xl font-black text-[#0c2d52] mt-3 tabular">{s.value}</p>
              <p className="text-[11px] font-semibold text-[#7a90a8] mt-1">{s.sub}</p>
            </div>
          );
          return s.click ? (
            <button key={s.label} type="button" onClick={() => onNavigate(s.click!)} className="text-right">
              {card}
            </button>
          ) : (
            <div key={s.label}>{card}</div>
          );
        })}
      </div>

      {/* Quick Action Shortcuts */}
      <div className="bg-white rounded-2xl border border-[#dce6f2] p-5 shadow-sm">
        <h2 className="text-base font-extrabold text-[#0c2d52] mb-3.5">اختصارات سريعة</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('payments')}
            className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#0e3c6e] hover:bg-[#144c8a] text-white text-sm font-bold"
          >
            <CreditCard className="w-4 h-4" />
            <span>وسائل الدفع والإيداع</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('requests')}
            className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#31b854] hover:bg-[#28a048] text-white text-sm font-bold"
          >
            <ArrowDownLeft className="w-4 h-4" />
            <span>مراجعة الإيداع والسحب</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('script')}
            className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#1484d0] hover:bg-[#0f70b3] text-white text-sm font-bold"
          >
            <Gamepad2 className="w-4 h-4" />
            <span>التحكم في SCRIPT</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('content')}
            className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#eef3f9] hover:bg-[#dce8f5] text-[#0e3c6e] text-sm font-bold"
          >
            <span>اسم الماركة والشعار</span>
          </button>
        </div>
      </div>
    </div>
  );
}
