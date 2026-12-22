import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Copy,
  Check,
  Upload,
  Headphones,
  Loader2,
  ArrowDownLeft,
  ArrowUpRight,
  History,
  CreditCard,
  Image as ImageIcon,
  X,
} from 'lucide-react';
import { apiRequest, fileToDataUrl } from '../utils/api';
import { copyText, formatDateTime, formatEgp, statusLabelAr } from '../utils/format';
import { MIN_DEPOSIT_EGP, validateDepositAmount } from '../game/rules';
import type {
  DepositRequest,
  PaymentMethod,
  PublicUser,
  TransactionItem,
  WithdrawalRequest,
} from '../types';

interface WalletViewProps {
  user: PublicUser;
  initialTab?: 'deposit' | 'withdraw' | 'history';
  onBack: () => void;
  onOpenSupport: () => void;
  onBalanceChange: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

interface WalletOverview {
  balance: number;
  minDeposit: number;
  minWithdraw: number;
  deposits: DepositRequest[];
  withdrawals: WithdrawalRequest[];
  transactions: TransactionItem[];
}

export function WalletView({
  user,
  initialTab = 'deposit',
  onBack,
  onOpenSupport,
  onBalanceChange,
  onNotify,
}: WalletViewProps) {
  const [tab, setTab] = useState<'deposit' | 'withdraw' | 'history'>(initialTab);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod | null>(null);
  const [overview, setOverview] = useState<WalletOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState('');

  // 4-field Deposit Form state
  const [senderPhone, setSenderPhone] = useState('');
  const [depositAmount, setDepositAmount] = useState('200');
  const [receiptDataUrl, setReceiptDataUrl] = useState('');
  const [receiptName, setReceiptName] = useState('');
  const [submittingDeposit, setSubmittingDeposit] = useState(false);

  // Withdraw Form state (synced strictly with admin-configured methods)
  const [withdrawMethod, setWithdrawMethod] = useState('');
  const [withdrawPhone, setWithdrawPhone] = useState(user.phone);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [submittingWithdraw, setSubmittingWithdraw] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [pm, ov] = await Promise.all([
        apiRequest<PaymentMethod[]>('/api/public/payment-methods'),
        apiRequest<WalletOverview>('/api/wallet/overview'),
      ]);
      setMethods(pm);
      setOverview(ov);
      setSelectedMethod((prev) => {
        if (!prev) return null;
        return pm.find((m) => m.id === prev.id) || null;
      });
      setWithdrawMethod((prev) => {
        if (pm.length === 0) return '';
        return pm.some((m) => m.name === prev) ? prev : pm[0].name;
      });
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id, tab]);

  const handleCopy = async (key: string, value: string) => {
    const ok = await copyText(value);
    if (ok) {
      setCopiedKey(key);
      onNotify('success', 'تم نسخ الرقم.');
      setTimeout(() => setCopiedKey(''), 1800);
    }
  };

  const handleReceiptChange = async (file: File | null) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      onNotify('error', 'يُسمح فقط بصور PNG أو JPG أو WEBP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      onNotify('error', 'حجم الصورة يجب ألا يتجاوز 5 ميجابايت.');
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      setReceiptDataUrl(dataUrl);
      setReceiptName(file.name);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const handleDepositSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedMethod) return;
    const minReq = Math.max(MIN_DEPOSIT_EGP, selectedMethod.minDeposit || MIN_DEPOSIT_EGP);
    const numAmount = Number(depositAmount);
    const check = validateDepositAmount(numAmount, minReq);
    if (!check.ok) {
      onNotify('error', check.error || 'مبلغ الإيداع غير صحيح.');
      return;
    }
    if (!senderPhone.trim()) {
      onNotify('error', 'يرجى إدخال الرقم الذي تم التحويل منه.');
      return;
    }
    if (!receiptDataUrl) {
      onNotify('error', 'يرجى إرفاق صورة إيصال التحويل.');
      return;
    }

    setSubmittingDeposit(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/wallet/deposits', {
        method: 'POST',
        body: JSON.stringify({
          paymentMethodId: selectedMethod.id,
          senderPhone: senderPhone.trim(),
          amount: numAmount,
          receiptDataUrl,
        }),
      });
      onNotify('success', res.message);
      setSenderPhone('');
      setDepositAmount(String(minReq));
      setReceiptDataUrl('');
      setReceiptName('');
      setSelectedMethod(null);
      await loadData();
      setTab('history');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSubmittingDeposit(false);
    }
  };

  const handleWithdrawSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!withdrawMethod) {
      onNotify('error', 'لا توجد وسائل سحب متاحة حالياً.');
      return;
    }
    const num = Number(withdrawAmount);
    const minW = overview?.minWithdraw ?? 100;
    if (!Number.isFinite(num) || num < minW) {
      onNotify('error', `الحد الأدنى للسحب هو ${minW} ج.م.`);
      return;
    }
    setSubmittingWithdraw(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/wallet/withdrawals', {
        method: 'POST',
        body: JSON.stringify({
          methodName: withdrawMethod,
          destinationPhone: withdrawPhone.trim(),
          amount: num,
        }),
      });
      onNotify('success', res.message);
      setWithdrawAmount('');
      onBalanceChange();
      await loadData();
      setTab('history');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSubmittingWithdraw(false);
    }
  };

  const minDepositDisplay = Math.max(MIN_DEPOSIT_EGP, overview?.minDeposit ?? MIN_DEPOSIT_EGP);

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-5 py-4 sm:py-6 pb-24 lg:pb-12">
      {/* Header matching reference deposit view */}
      <div className="bg-white rounded-2xl border border-[#dce6f2] p-4 sm:p-5 shadow-sm mb-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => (selectedMethod ? setSelectedMethod(null) : onBack())}
              aria-label="رجوع"
              className="w-9 h-9 rounded-xl bg-[#eef3f9] hover:bg-[#e1eaf4] flex items-center justify-center text-[#0e3c6e]"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-[#0c2d52]">
                {selectedMethod ? `الإيداع عبر ${selectedMethod.name}` : 'إيداعات الحساب والمحفظة'}
              </h1>
              <div className="flex items-center gap-2 text-xs text-[#546d8a] mt-0.5">
                <span>رقم الحساب:</span>
                <span className="font-extrabold text-[#0c2d52] tabular" dir="ltr">
                  {user.accountNumber}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('acc', user.accountNumber)}
                  aria-label="نسخ رقم الحساب"
                  className="text-[#1484d0] hover:text-[#0e3c6e]"
                >
                  {copiedKey === 'acc' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>

          <div className="text-left bg-[#eef4fb] px-3.5 py-2 rounded-xl border border-[#d6e4f2]">
            <p className="text-[11px] font-bold text-[#546d8a]">رصيدك الحالي</p>
            <p className="text-lg font-black text-[#0e3c6e] tabular">
              {formatEgp(user.balance)} <span className="text-xs font-bold">ج.م</span>
            </p>
          </div>
        </div>

        {/* Support Banner */}
        <button
          type="button"
          onClick={onOpenSupport}
          className="mt-4 w-full rounded-xl bg-gradient-to-l from-[#0a4b8c] to-[#1a8cd8] text-white px-4 py-3 flex items-center justify-between hover:brightness-105 transition"
        >
          <span className="text-sm font-extrabold">للتواصل مع فريق الدعم بخصوص الإيداع والسحب</span>
          <span className="w-9 h-9 rounded-full bg-white text-[#1484d0] flex items-center justify-center shrink-0">
            <Headphones className="w-5 h-5" />
          </span>
        </button>

        {/* Sub-Tabs */}
        {!selectedMethod && (
          <div className="grid grid-cols-3 gap-2 mt-4 p-1 bg-[#eef3f9] rounded-xl">
            <button
              type="button"
              onClick={() => setTab('deposit')}
              className={`flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-colors ${
                tab === 'deposit' ? 'bg-white text-[#0e3c6e] shadow-sm' : 'text-[#5b728e]'
              }`}
            >
              <ArrowDownLeft className="w-4 h-4 text-[#31b854]" />
              <span>إيداع</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('withdraw')}
              className={`flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-colors ${
                tab === 'withdraw' ? 'bg-white text-[#0e3c6e] shadow-sm' : 'text-[#5b728e]'
              }`}
            >
              <ArrowUpRight className="w-4 h-4 text-[#1484d0]" />
              <span>سحب</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-colors ${
                tab === 'history' ? 'bg-white text-[#0e3c6e] shadow-sm' : 'text-[#5b728e]'
              }`}
            >
              <History className="w-4 h-4 text-[#0e3c6e]" />
              <span>السجل</span>
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-[#dce6f2] p-12 flex items-center justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-[#1484d0]" />
        </div>
      ) : tab === 'deposit' && !selectedMethod ? (
        /* Payment Methods Grid closely matching reference screenshot */
        <div className="bg-[#dce7f2] rounded-2xl p-3.5 sm:p-5 border border-[#c8d8e8] shadow-inner">
          <div className="flex items-center justify-between gap-2 mb-3.5 px-1">
            <p className="text-xs sm:text-sm font-extrabold text-[#1f3b5c]">
              اختر وسيلة الإيداع
            </p>
            <span className="text-[11px] font-bold text-[#0e3c6e] bg-white/80 border border-[#c8d8e8] px-2.5 py-1 rounded-lg tabular">
              الحد الأدنى {formatEgp(minDepositDisplay)} ج.م
            </span>
          </div>
          {methods.length === 0 ? (
            <div className="bg-white rounded-2xl p-8 text-center text-sm font-bold text-[#546d8a]">
              لا توجد وسائل دفع متاحة حالياً. يرجى التواصل مع الدعم الفني.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-3.5">
              {methods.map((m) => (
                <div
                  key={m.id}
                  className="group bg-white rounded-xl overflow-hidden shadow-[0_3px_10px_rgba(12,45,82,0.08)] hover:shadow-[0_6px_18px_rgba(14,60,110,0.18)] border border-[#d2dfec] hover:border-[#2a93dc] transition-all flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMethod(m);
                      setDepositAmount(String(Math.max(MIN_DEPOSIT_EGP, m.minDeposit || MIN_DEPOSIT_EGP)));
                    }}
                    className="w-full text-right flex flex-col focus:outline-none active:scale-[0.99] transition-transform"
                  >
                    <div className="relative h-24 sm:h-28 w-full bg-white flex items-center justify-center overflow-hidden">
                      {m.badgeText &&
                        !(
                          m.logoUrl?.endsWith('/instapay.jpg') ||
                          m.logoUrl?.endsWith('/vodafone.jpg')
                        ) && (
                          <span className="absolute top-0 right-0 z-10 bg-[#e11d48] text-white text-[10px] font-extrabold px-2.5 py-0.5 rounded-bl-lg tracking-wider shadow-sm">
                            {m.badgeText}
                          </span>
                        )}
                      {m.logoUrl ? (
                        <img
                          src={m.logoUrl}
                          alt={m.name}
                          referrerPolicy="no-referrer"
                          className={`group-hover:scale-105 transition-transform duration-200 ${
                            m.logoUrl.endsWith('/instapay.jpg') || m.logoUrl.endsWith('/vodafone.jpg')
                              ? 'w-full h-full object-contain'
                              : 'max-h-16 sm:max-h-20 max-w-[85%] object-contain p-2.5'
                          }`}
                        />
                      ) : (
                        <div className="flex flex-col items-center gap-1 text-[#0e3c6e]">
                          <CreditCard className="w-8 h-8" />
                          <span className="text-xs font-extrabold">{m.name}</span>
                        </div>
                      )}
                    </div>
                    <div className="w-full py-2 px-2 bg-[#4a85b8] group-hover:bg-[#3370a6] text-white text-xs sm:text-sm font-extrabold text-center transition-colors">
                      {m.name}
                    </div>
                  </button>

                  {/* Copyable Admin-Configured Deposit Number directly on the card */}
                  <div className="p-2.5 bg-[#f4f8fc] border-t border-[#e1ebf5] flex flex-col gap-2 mt-auto">
                    <div className="flex items-center gap-1.5 bg-white border border-[#cfe0f0] rounded-lg px-2 py-1.5">
                      <span
                        className="flex-1 text-xs sm:text-[13px] font-black text-[#0c2d52] tabular truncate select-all text-right"
                        dir="ltr"
                        title={m.accountNumber}
                      >
                        {m.accountNumber}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(`card-${m.id}`, m.accountNumber)}
                        aria-label={`نسخ رقم ${m.name}`}
                        className={`px-2 py-1 rounded-md text-[11px] font-extrabold flex items-center gap-1 shrink-0 transition-colors ${
                          copiedKey === `card-${m.id}`
                            ? 'bg-[#16a34a] text-white'
                            : 'bg-[#e8f2fc] hover:bg-[#d2e6fa] text-[#0e3c6e]'
                        }`}
                      >
                        {copiedKey === `card-${m.id}` ? (
                          <>
                            <Check className="w-3 h-3" />
                            <span>تم</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>نسخ</span>
                          </>
                        )}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedMethod(m);
                        setDepositAmount(String(Math.max(MIN_DEPOSIT_EGP, m.minDeposit || MIN_DEPOSIT_EGP)));
                      }}
                      className="w-full h-8 rounded-lg bg-[#31b854] hover:bg-[#28a048] text-white text-xs font-extrabold transition-colors"
                    >
                      إيداع عبر {m.name}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : tab === 'deposit' && selectedMethod ? (
        /* Exact 4-Field Deposit Form */
        <form
          onSubmit={handleDepositSubmit}
          className="bg-white rounded-2xl border border-[#dce6f2] p-5 sm:p-6 shadow-sm space-y-5"
        >
          {/* Quick switch strip between active methods */}
          {methods.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {methods.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setSelectedMethod(m);
                    setDepositAmount(String(Math.max(MIN_DEPOSIT_EGP, m.minDeposit || MIN_DEPOSIT_EGP)));
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 border transition-colors ${
                    m.id === selectedMethod.id
                      ? 'bg-[#0e3c6e] text-white border-[#0e3c6e]'
                      : 'bg-[#f4f8fc] text-[#35506d] border-[#d6e3f0] hover:border-[#4a85b8]'
                  }`}
                >
                  {m.name}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#e8eff7]">
            <div className="flex items-center gap-3">
              {selectedMethod.logoUrl ? (
                <img
                  src={selectedMethod.logoUrl}
                  alt={selectedMethod.name}
                  referrerPolicy="no-referrer"
                  className="h-12 w-20 object-contain rounded-xl border border-[#dce7f3] p-1 bg-white"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-[#eef4fb] flex items-center justify-center text-[#0e3c6e]">
                  <CreditCard className="w-6 h-6" />
                </div>
              )}
              <div>
                <h2 className="text-base font-extrabold text-[#0c2d52]">{selectedMethod.name}</h2>
                <p className="text-xs text-[#5b728e] tabular">
                  الحد الأدنى للإيداع: {formatEgp(Math.max(MIN_DEPOSIT_EGP, selectedMethod.minDeposit))} ج.م
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedMethod(null);
                loadData();
              }}
              className="text-xs font-bold text-[#1484d0] hover:underline shrink-0"
            >
              كل الوسائل
            </button>
          </div>

          {selectedMethod.instructions && (
            <p className="text-xs font-semibold text-[#35506d] bg-[#f4f8fc] border border-[#dce7f3] rounded-xl px-4 py-3 leading-relaxed">
              {selectedMethod.instructions}
            </p>
          )}

          {/* Field 1: Destination number (prominent & copyable) */}
          <div>
            <label className="flex items-center gap-2 text-sm font-extrabold text-[#0c2d52] mb-2">
              <span className="w-6 h-6 rounded-full bg-[#0e3c6e] text-white text-xs flex items-center justify-center shrink-0">
                1
              </span>
              <span>الرقم الذي سيتم التحويل إليه</span>
            </label>
            <div className="flex items-center gap-2 bg-[#eaf3fd] border-2 border-[#7eb3e6] rounded-2xl p-3 shadow-sm">
              <span
                className="flex-1 text-xl font-black text-[#0a2f59] tracking-wide tabular px-2 select-all text-right"
                dir="ltr"
              >
                {selectedMethod.accountNumber}
              </span>
              <button
                type="button"
                onClick={() => handleCopy('dest', selectedMethod.accountNumber)}
                className={`flex items-center gap-1.5 px-4 h-11 rounded-xl text-white text-xs font-extrabold shrink-0 transition-colors ${
                  copiedKey === 'dest'
                    ? 'bg-[#16a34a]'
                    : 'bg-[#0e3c6e] hover:bg-[#144c8a]'
                }`}
              >
                {copiedKey === 'dest' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedKey === 'dest' ? 'تم النسخ' : 'نسخ الرقم'}</span>
              </button>
            </div>
          </div>

          {/* Field 2: Sender phone/account */}
          <div>
            <label className="flex items-center gap-2 text-sm font-extrabold text-[#0c2d52] mb-2" htmlFor="dep-sender">
              <span className="w-6 h-6 rounded-full bg-[#0e3c6e] text-white text-xs flex items-center justify-center shrink-0">
                2
              </span>
              <span>الرقم الذي تم التحويل منه</span>
            </label>
            <input
              id="dep-sender"
              type="text"
              required
              dir="ltr"
              value={senderPhone}
              onChange={(e) => setSenderPhone(e.target.value)}
              placeholder="010XXXXXXXX"
              className="w-full h-12 px-4 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-base font-bold text-right tabular focus:outline-none focus:border-[#1484d0] focus:bg-white"
            />
          </div>

          {/* Field 3: Amount (min 200 EGP) */}
          <div>
            <label className="flex items-center gap-2 text-sm font-extrabold text-[#0c2d52] mb-2" htmlFor="dep-amount">
              <span className="w-6 h-6 rounded-full bg-[#0e3c6e] text-white text-xs flex items-center justify-center shrink-0">
                3
              </span>
              <span>المبلغ (الحد الأدنى {formatEgp(Math.max(MIN_DEPOSIT_EGP, selectedMethod.minDeposit))} ج.م)</span>
            </label>
            <input
              id="dep-amount"
              type="number"
              required
              min={Math.max(MIN_DEPOSIT_EGP, selectedMethod.minDeposit)}
              step="1"
              value={depositAmount}
              onChange={(e) => setDepositAmount(e.target.value)}
              placeholder="200"
              className="w-full h-12 px-4 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-base font-black tabular focus:outline-none focus:border-[#1484d0] focus:bg-white"
            />
            <div className="flex flex-wrap gap-2 mt-2">
              {[200, 300, 500, 1000, 2000].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setDepositAmount(String(v))}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold tabular transition-colors ${
                    Number(depositAmount) === v
                      ? 'bg-[#0e3c6e] text-white'
                      : 'bg-[#eef3f9] hover:bg-[#dce8f5] text-[#0e3c6e]'
                  }`}
                >
                  {v} ج.م
                </button>
              ))}
            </div>
          </div>

          {/* Field 4: Receipt image upload */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <label className="flex items-center gap-2 text-sm font-extrabold text-[#0c2d52]" htmlFor="dep-receipt">
                <span className="w-6 h-6 rounded-full bg-[#0e3c6e] text-white text-xs flex items-center justify-center shrink-0">
                  4
                </span>
                <span>صورة إيصال التحويل</span>
              </label>
              {receiptDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setReceiptDataUrl('');
                    setReceiptName('');
                  }}
                  className="text-xs font-bold text-[#dc2626] hover:underline flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>إزالة</span>
                </button>
              )}
            </div>
            <label
              htmlFor="dep-receipt"
              className={`flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-5 cursor-pointer transition-colors ${
                receiptDataUrl
                  ? 'border-[#31b854] bg-[#f0fdf4]'
                  : 'border-[#b9cde3] bg-[#f8fbff] hover:border-[#1484d0]'
              }`}
            >
              {receiptDataUrl ? (
                <>
                  <img
                    src={receiptDataUrl}
                    alt="معاينة الإيصال"
                    className="max-h-48 rounded-xl border border-[#bbf7d0] object-contain"
                  />
                  <span className="text-xs font-bold text-[#15803d] flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4" />
                    {receiptName || 'تم إرفاق صورة التحويل (اضغط للتغيير)'}
                  </span>
                </>
              ) : (
                <>
                  <Upload className="w-7 h-7 text-[#1484d0]" />
                  <span className="text-sm font-bold text-[#0e3c6e]">اضغط هنا لرفع صورة التحويل</span>
                  <span className="text-xs text-[#647b96]">PNG أو JPG أو WEBP (بحد أقصى 5 ميجابايت)</span>
                </>
              )}
              <input
                id="dep-receipt"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => handleReceiptChange(e.target.files?.[0] || null)}
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={submittingDeposit}
            className="w-full h-12 rounded-xl bg-[#31b854] hover:bg-[#28a048] disabled:opacity-60 text-white font-extrabold text-base flex items-center justify-center gap-2 shadow-sm transition-colors"
          >
            {submittingDeposit && <Loader2 className="w-5 h-5 animate-spin" />}
            <span>إرسال طلب الإيداع</span>
          </button>
        </form>
      ) : tab === 'withdraw' ? (
        /* Withdrawal Form */
        <form
          onSubmit={handleWithdrawSubmit}
          className="bg-white rounded-2xl border border-[#dce6f2] p-5 sm:p-6 shadow-sm space-y-4"
        >
          <h2 className="text-base font-extrabold text-[#0c2d52]">إنشاء طلب سحب جديد</h2>
          <p className="text-xs text-[#647b96]">
            الحد الأدنى للسحب {formatEgp(overview?.minWithdraw ?? 100)} ج.م · رصيدك المتاح {formatEgp(user.balance)} ج.م
          </p>

          {methods.length === 0 ? (
            <div className="bg-[#f8fbff] border border-[#dce6f2] rounded-xl p-5 text-center text-sm font-bold text-[#546d8a]">
              لا توجد وسائل سحب مفعّلة حالياً. يرجى التواصل مع الدعم الفني.
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-bold text-[#2b4666] mb-1.5" htmlFor="wd-method">
                  وسيلة السحب
                </label>
                <select
                  id="wd-method"
                  value={withdrawMethod}
                  onChange={(e) => setWithdrawMethod(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm font-bold focus:outline-none focus:border-[#1484d0]"
                >
                  {methods.map((m) => (
                    <option key={m.id} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#2b4666] mb-1.5" htmlFor="wd-phone">
                  رقم الهاتف أو الحساب المستلم
                </label>
                <input
                  id="wd-phone"
                  type="text"
                  required
                  dir="ltr"
                  value={withdrawPhone}
                  onChange={(e) => setWithdrawPhone(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm font-bold text-right tabular focus:outline-none focus:border-[#1484d0]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#2b4666] mb-1.5" htmlFor="wd-amount">
                  المبلغ المطلوب سحبه (ج.م)
                </label>
                <input
                  id="wd-amount"
                  type="number"
                  required
                  min={overview?.minWithdraw ?? 100}
                  step="1"
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  placeholder="100"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm font-black tabular focus:outline-none focus:border-[#1484d0]"
                />
              </div>

              <button
                type="submit"
                disabled={submittingWithdraw}
                className="w-full h-11 rounded-xl bg-[#0e3c6e] hover:bg-[#144c8a] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2"
              >
                {submittingWithdraw && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>تأكيد طلب السحب</span>
              </button>
            </>
          )}
        </form>
      ) : (
        /* History Tab */
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#dce6f2] p-4 sm:p-5 shadow-sm">
            <h2 className="text-base font-extrabold text-[#0c2d52] mb-3">طلبات الإيداع</h2>
            {!overview?.deposits.length ? (
              <p className="text-sm text-[#647b96]">لا توجد طلبات إيداع حتى الآن.</p>
            ) : (
              <div className="divide-y divide-[#ebf1f7]">
                {overview.deposits.map((d) => (
                  <div key={d.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-[#0c2d52]">
                        {d.paymentMethodName} · <span className="tabular">{formatEgp(d.amount)} ج.م</span>
                      </p>
                      <p className="text-xs text-[#647b96] tabular">
                        من {d.senderPhone} · {formatDateTime(d.createdAt)}
                      </p>
                      {d.adminNote && <p className="text-xs text-[#0e3c6e] mt-0.5">ملاحظة: {d.adminNote}</p>}
                    </div>
                    <span
                      className={`text-xs font-extrabold px-2.5 py-1 rounded-lg ${
                        d.status === 'approved'
                          ? 'bg-[#ecfdf5] text-[#047857]'
                          : d.status === 'rejected'
                          ? 'bg-[#fef2f2] text-[#b91c1c]'
                          : 'bg-[#fef9c3] text-[#854d0e]'
                      }`}
                    >
                      {statusLabelAr(d.status)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[#dce6f2] p-4 sm:p-5 shadow-sm">
            <h2 className="text-base font-extrabold text-[#0c2d52] mb-3">طلبات السحب</h2>
            {!overview?.withdrawals.length ? (
              <p className="text-sm text-[#647b96]">لا توجد طلبات سحب حتى الآن.</p>
            ) : (
              <div className="divide-y divide-[#ebf1f7]">
                {overview.withdrawals.map((w) => (
                  <div key={w.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-[#0c2d52]">
                        {w.methodName} · <span className="tabular">{formatEgp(w.amount)} ج.م</span>
                      </p>
                      <p className="text-xs text-[#647b96] tabular">
                        إلى {w.destinationPhone} · {formatDateTime(w.createdAt)}
                      </p>
                      {w.adminNote && <p className="text-xs text-[#0e3c6e] mt-0.5">ملاحظة: {w.adminNote}</p>}
                    </div>
                    <span
                      className={`text-xs font-extrabold px-2.5 py-1 rounded-lg ${
                        w.status === 'approved'
                          ? 'bg-[#ecfdf5] text-[#047857]'
                          : w.status === 'rejected'
                          ? 'bg-[#fef2f2] text-[#b91c1c]'
                          : 'bg-[#fef9c3] text-[#854d0e]'
                      }`}
                    >
                      {statusLabelAr(w.status)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[#dce6f2] p-4 sm:p-5 shadow-sm">
            <h2 className="text-base font-extrabold text-[#0c2d52] mb-3">حركة الرصيد</h2>
            {!overview?.transactions.length ? (
              <p className="text-sm text-[#647b96]">لا توجد حركات مسجلة.</p>
            ) : (
              <div className="divide-y divide-[#ebf1f7]">
                {overview.transactions.map((t) => (
                  <div key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0c2d52] truncate">{t.description}</p>
                      <p className="text-[11px] text-[#647b96]">
                        {statusLabelAr(t.type)} · {formatDateTime(t.createdAt)}
                      </p>
                    </div>
                    <div className="text-left shrink-0 tabular">
                      <p className={`text-sm font-black ${t.amount >= 0 ? 'text-[#15803d]' : 'text-[#b91c1c]'}`}>
                        {t.amount >= 0 ? '+' : ''}
                        {formatEgp(t.amount)}
                      </p>
                      <p className="text-[11px] text-[#647b96]">الرصيد: {formatEgp(t.balanceAfter)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
