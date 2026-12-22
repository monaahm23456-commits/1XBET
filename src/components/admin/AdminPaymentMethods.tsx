import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2, Edit3, Power, Upload, Loader2, CreditCard, X, Copy, Check } from 'lucide-react';
import { apiRequest, fileToDataUrl } from '../../utils/api';
import { copyText } from '../../utils/format';
import { MIN_DEPOSIT_EGP } from '../../game/rules';
import type { PaymentMethod } from '../../types';

interface AdminPaymentMethodsProps {
  onChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function AdminPaymentMethods({ onChanged, onNotify }: AdminPaymentMethodsProps) {
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<PaymentMethod | null>(null);
  const [showForm, setShowForm] = useState(false);

  // Form state
  const [name, setName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [badgeText, setBadgeText] = useState('');
  const [instructions, setInstructions] = useState('');
  const [minDeposit, setMinDeposit] = useState('200');
  const [sortOrder, setSortOrder] = useState('1');
  const [isActive, setIsActive] = useState(true);
  const [logoDataUrl, setLogoDataUrl] = useState('');
  const [clearLogo, setClearLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiRequest<PaymentMethod[]>('/api/admin/payment-methods');
      setMethods(data);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setAccountNumber('');
    setBadgeText('FAST');
    setInstructions('حوّل المبلغ ثم أدخل رقمك المحوّل منه وارفق صورة الإيصال.');
    setMinDeposit('200');
    setSortOrder(String(methods.length + 1));
    setIsActive(true);
    setLogoDataUrl('');
    setClearLogo(false);
    setShowForm(true);
  };

  const openEdit = (m: PaymentMethod) => {
    setEditing(m);
    setName(m.name);
    setAccountNumber(m.accountNumber);
    setBadgeText(m.badgeText || '');
    setInstructions(m.instructions || '');
    setMinDeposit(String(Math.max(MIN_DEPOSIT_EGP, m.minDeposit)));
    setSortOrder(String(m.sortOrder));
    setIsActive(m.isActive);
    setLogoDataUrl('');
    setClearLogo(false);
    setShowForm(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        accountNumber: accountNumber.trim(),
        badgeText: badgeText.trim(),
        instructions: instructions.trim(),
        minDeposit: Math.max(MIN_DEPOSIT_EGP, Number(minDeposit) || MIN_DEPOSIT_EGP),
        sortOrder: Number(sortOrder) || 0,
        isActive,
        logoDataUrl: logoDataUrl || undefined,
        clearLogo: editing && clearLogo ? true : undefined,
      };
      if (editing) {
        await apiRequest(`/api/admin/payment-methods/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'تم تحديث وسيلة الدفع.');
      } else {
        await apiRequest('/api/admin/payment-methods', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'تمت إضافة وسيلة الدفع الجديدة.');
      }
      setShowForm(false);
      await load();
      onChanged();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (m: PaymentMethod) => {
    try {
      await apiRequest(`/api/admin/payment-methods/${m.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !m.isActive }),
      });
      onNotify('success', m.isActive ? 'تم إيقاف الوسيلة.' : 'تم تفعيل الوسيلة.');
      await load();
      onChanged();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const handleDelete = async (m: PaymentMethod) => {
    try {
      await apiRequest(`/api/admin/payment-methods/${m.id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      onNotify('success', 'تم حذف وسيلة الدفع.');
      await load();
      onChanged();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#0c2d52]">وسائل الدفع والإيداع</h1>
          <p className="text-sm text-[#647b96] mt-0.5">
            أضف أو عدّل أو أوقف أو احذف وسائل الدفع وأرقام التحويل التي تظهر للعملاء (الحد الأدنى 200 ج.م).
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="flex items-center gap-2 px-4 h-11 rounded-xl bg-[#31b854] hover:bg-[#28a048] text-white text-sm font-bold shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة وسيلة جديدة</span>
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSave}
          className="bg-white rounded-2xl border-2 border-[#1484d0]/40 p-5 shadow-md space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-[#0c2d52]">
              {editing ? `تعديل وسيلة: ${editing.name}` : 'إضافة وسيلة دفع جديدة'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              aria-label="إغلاق النموذج"
              className="w-8 h-8 rounded-lg hover:bg-[#eef3f9] flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#2b4666] mb-1">اسم الوسيلة</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: Vodafone Cash"
                className="w-full h-11 px-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#2b4666] mb-1">الرقم الذي سيتم التحويل إليه</label>
              <input
                type="text"
                required
                dir="ltr"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="w-full h-11 px-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm font-black text-right tabular"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#2b4666] mb-1">الحد الأدنى للإيداع (ج.م)</label>
              <input
                type="number"
                min={MIN_DEPOSIT_EGP}
                value={minDeposit}
                onChange={(e) => setMinDeposit(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm font-bold tabular"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#2b4666] mb-1">شارة اختيارية (مثال: FAST)</label>
              <input
                type="text"
                value={badgeText}
                onChange={(e) => setBadgeText(e.target.value)}
                placeholder="FAST"
                className="w-full h-11 px-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#2b4666] mb-1">تعليمات للعميل</label>
              <input
                type="text"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#2b4666] mb-1">ترتيب الظهور</label>
              <input
                type="number"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm font-bold tabular"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#2b4666] mb-1">شعار الوسيلة</label>
              <div className="flex items-center gap-2">
                <label className="flex-1 flex items-center justify-center gap-2 h-11 px-3 rounded-xl border border-dashed border-[#b9cde3] bg-[#f8fbff] text-xs font-bold text-[#0e3c6e] cursor-pointer hover:border-[#1484d0]">
                  <Upload className="w-4 h-4" />
                  <span>{logoDataUrl ? 'تم اختيار صورة' : 'رفع شعار (PNG/JPG/WEBP)'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(f.type)) {
                        onNotify('error', 'يُسمح فقط بصور PNG أو JPG أو WEBP.');
                        return;
                      }
                      if (f.size > 5 * 1024 * 1024) {
                        onNotify('error', 'حجم الصورة يجب ألا يتجاوز 5 ميجابايت.');
                        return;
                      }
                      setClearLogo(false);
                      setLogoDataUrl(await fileToDataUrl(f));
                    }}
                  />
                </label>
                {((editing?.logoUrl && !clearLogo) || logoDataUrl) && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogoDataUrl('');
                      setClearLogo(true);
                    }}
                    className="h-11 px-3 rounded-xl bg-[#fef2f2] text-[#b91c1c] text-xs font-bold shrink-0"
                  >
                    حذف
                  </button>
                )}
              </div>
              {((logoDataUrl) || (editing?.logoUrl && !clearLogo)) && (
                <div className="mt-2 flex items-center gap-2">
                  <img
                    src={logoDataUrl || editing?.logoUrl || ''}
                    alt="معاينة الشعار"
                    className="h-10 w-16 rounded-lg border border-[#dce6f2] bg-white object-contain p-1"
                  />
                  <span className="text-[11px] text-[#647b96]">معاينة الشعار</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-4 pt-5">
              <label className="flex items-center gap-2 text-sm font-bold text-[#0c2d52] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="w-4 h-4 accent-[#31b854]"
                />
                <span>فعالة وظاهرة للعملاء</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 h-10 rounded-xl bg-[#eef3f9] text-[#35506d] text-sm font-bold"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 h-10 rounded-xl bg-[#0e3c6e] hover:bg-[#144c8a] text-white text-sm font-bold flex items-center gap-2"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{editing ? 'حفظ التعديلات' : 'إضافة الوسيلة'}</span>
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-[#dce6f2] p-10 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#1484d0]" />
        </div>
      ) : methods.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#dce6f2] p-10 text-center text-sm font-bold text-[#647b96]">
          لا توجد وسائل دفع مضافة بعد. اضغط «إضافة وسيلة جديدة» للبدء.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {methods.map((m) => (
            <div
              key={m.id}
              className={`bg-white rounded-2xl border p-4 shadow-sm flex flex-col gap-3 ${
                m.isActive ? 'border-[#dce6f2]' : 'border-[#fecaca] opacity-75'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-20 h-14 rounded-xl bg-[#f8fbff] border border-[#e2ebf5] flex items-center justify-center p-1.5 shrink-0">
                  {m.logoUrl ? (
                    <img
                      src={m.logoUrl}
                      alt={m.name}
                      referrerPolicy="no-referrer"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <CreditCard className="w-6 h-6 text-[#0e3c6e]" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-extrabold text-[#0c2d52] truncate">{m.name}</h3>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                        m.isActive ? 'bg-[#ecfdf5] text-[#047857]' : 'bg-[#fef2f2] text-[#b91c1c]'
                      }`}
                    >
                      {m.isActive ? 'فعالة' : 'متوقفة'}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <span className="text-sm font-black text-[#1484d0] tabular inline-block" dir="ltr">
                      {m.accountNumber}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        if (await copyText(m.accountNumber)) {
                          setCopiedId(m.id);
                          onNotify('success', 'تم نسخ الرقم.');
                          setTimeout(() => setCopiedId(null), 1500);
                        }
                      }}
                      aria-label="نسخ الرقم"
                      className="text-[#647b96] hover:text-[#0e3c6e]"
                    >
                      {copiedId === m.id ? <Check className="w-3.5 h-3.5 text-[#15803d]" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <p className="text-[11px] text-[#647b96]">
                    الحد الأدنى: {Math.max(MIN_DEPOSIT_EGP, m.minDeposit)} ج.م
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#edf2f8]">
                <button
                  type="button"
                  onClick={() => openEdit(m)}
                  className="flex items-center justify-center gap-1 h-9 rounded-xl bg-[#eef4fb] hover:bg-[#dce8f5] text-[#0e3c6e] text-xs font-bold"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>تعديل</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleToggle(m)}
                  className="flex items-center justify-center gap-1 h-9 rounded-xl bg-[#fef9c3] hover:bg-[#fef08a] text-[#854d0e] text-xs font-bold"
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>{m.isActive ? 'إيقاف' : 'تفعيل'}</span>
                </button>
                {confirmDeleteId === m.id ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleDelete(m)}
                      className="flex-1 h-9 rounded-xl bg-[#dc2626] hover:bg-[#b91c1c] text-white text-[11px] font-bold"
                    >
                      تأكيد
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2 h-9 rounded-xl bg-[#eef3f9] text-[#35506d] text-[11px] font-bold"
                    >
                      تراجع
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(m.id)}
                    className="flex items-center justify-center gap-1 h-9 rounded-xl bg-[#fef2f2] hover:bg-[#fee2e2] text-[#b91c1c] text-xs font-bold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
