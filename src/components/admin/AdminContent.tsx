import { useEffect, useState, type FormEvent } from 'react';
import { Upload, Save, Trash2, Plus, Send, Loader2 } from 'lucide-react';
import { apiRequest, fileToDataUrl } from '../../utils/api';
import { BrandLogo } from '../BrandLogo';
import type { AnnouncementItem, PlatformBrand } from '../../types';

interface AdminContentProps {
  brand: PlatformBrand;
  onChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function AdminContent({ brand, onChanged, onNotify }: AdminContentProps) {
  const [brandName, setBrandName] = useState(brand.brandName);
  const [supportNote, setSupportNote] = useState(brand.supportNote);
  const [minDeposit, setMinDeposit] = useState(String(brand.minDeposit));
  const [minWithdraw, setMinWithdraw] = useState(String(brand.minWithdraw));
  const [logoDataUrl, setLogoDataUrl] = useState('');
  const [clearLogo, setClearLogo] = useState(false);
  const [savingBrand, setSavingBrand] = useState(false);

  useEffect(() => {
    setBrandName(brand.brandName);
    setSupportNote(brand.supportNote);
    setMinDeposit(String(brand.minDeposit));
    setMinWithdraw(String(brand.minWithdraw));
  }, [brand]);

  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');

  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [notifPhone, setNotifPhone] = useState('');

  const loadAnnouncements = async () => {
    try {
      const rows = await apiRequest<Array<{ id: number; title: string; body: string; is_active: number; created_at: string }>>(
        '/api/admin/announcements'
      );
      setAnnouncements(
        rows.map((r) => ({ id: r.id, title: r.title, body: r.body, isActive: Boolean(r.is_active), createdAt: r.created_at }))
      );
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadAnnouncements();
  }, []);

  const handleSaveBrand = async (e: FormEvent) => {
    e.preventDefault();
    setSavingBrand(true);
    try {
      await apiRequest('/api/admin/brand', {
        method: 'PUT',
        body: JSON.stringify({
          brandName,
          supportNote,
          minDeposit: Math.max(200, Number(minDeposit) || 200),
          minWithdraw: Math.max(100, Number(minWithdraw) || 100),
          logoDataUrl: logoDataUrl || undefined,
          clearLogo,
        }),
      });
      setLogoDataUrl('');
      setClearLogo(false);
      onNotify('success', 'تم تحديث هوية المنصة والإعدادات.');
      onChanged();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSavingBrand(false);
    }
  };

  const handleAddAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({ title: annTitle, body: annBody }),
      });
      setAnnTitle('');
      setAnnBody('');
      onNotify('success', 'تم نشر الإعلان.');
      await loadAnnouncements();
      onChanged();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const handleDeleteAnnouncement = async (id: number) => {
    try {
      await apiRequest(`/api/admin/announcements/${id}`, { method: 'DELETE' });
      onNotify('success', 'تم حذف الإعلان.');
      await loadAnnouncements();
      onChanged();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const handleSendNotification = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/notifications', {
        method: 'POST',
        body: JSON.stringify({ title: notifTitle, body: notifBody, phone: notifPhone.trim() || undefined }),
      });
      setNotifTitle('');
      setNotifBody('');
      setNotifPhone('');
      onNotify('success', 'تم إرسال الإشعار بنجاح.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const previewLogoUrl = clearLogo ? null : logoDataUrl || brand.logoUrl;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-[#0c2d52]">المحتوى وهوية الماركة</h1>
        <p className="text-sm text-[#647b96] mt-0.5">
          تعديل اسم المنصة ورفع الشعار مع معاينة فورية، وإدارة الإعلانات والإشعارات.
        </p>
      </div>

      {/* Brand Identity & Logo Upload */}
      <form
        onSubmit={handleSaveBrand}
        className="bg-white rounded-2xl border border-[#dce6f2] p-5 shadow-sm space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#ebf1f7]">
          <h2 className="text-base font-extrabold text-[#0c2d52]">اسم الماركة والشعار</h2>
          <div className="bg-[#f8fbff] px-4 py-2 rounded-xl border border-[#dce6f2]">
            <BrandLogo brandName={brandName} logoUrl={previewLogoUrl} size="md" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-[#2b4666] mb-1">اسم المنصة</label>
            <input
              type="text"
              required
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm font-extrabold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#2b4666] mb-1">صورة الشعار</label>
            <div className="flex items-center gap-2">
              <label className="flex-1 flex items-center justify-center gap-2 h-11 px-3 rounded-xl border border-dashed border-[#b9cde3] bg-[#f8fbff] text-xs font-bold text-[#0e3c6e] cursor-pointer hover:border-[#1484d0]">
                <Upload className="w-4 h-4" />
                <span>{logoDataUrl ? 'تم اختيار الشعار' : 'رفع شعار جديد'}</span>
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
              {(brand.logoUrl || logoDataUrl) && (
                <button
                  type="button"
                  onClick={() => {
                    setLogoDataUrl('');
                    setClearLogo(true);
                  }}
                  className="h-11 px-3 rounded-xl bg-[#fef2f2] text-[#b91c1c] text-xs font-bold"
                >
                  حذف
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#2b4666] mb-1">الحد الأدنى للإيداع (ج.م)</label>
            <input
              type="number"
              min="200"
              value={minDeposit}
              onChange={(e) => setMinDeposit(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm font-bold tabular"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#2b4666] mb-1">الحد الأدنى للسحب (ج.م)</label>
            <input
              type="number"
              min="100"
              value={minWithdraw}
              onChange={(e) => setMinWithdraw(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm font-bold tabular"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-bold text-[#2b4666] mb-1">رسالة الدعم</label>
            <input
              type="text"
              value={supportNote}
              onChange={(e) => setSupportNote(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-[#cfdbe9] bg-[#f8fbff] text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={savingBrand}
          className="px-6 h-11 rounded-xl bg-[#0e3c6e] hover:bg-[#144c8a] text-white text-sm font-bold flex items-center gap-2"
        >
          {savingBrand ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>حفظ هوية المنصة</span>
        </button>
      </form>

      {/* Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-[#dce6f2] p-5 shadow-sm space-y-3">
          <h2 className="text-base font-extrabold text-[#0c2d52]">الإعلانات في الصفحة الرئيسية</h2>
          <form onSubmit={handleAddAnnouncement} className="space-y-2.5">
            <input
              type="text"
              required
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="عنوان الإعلان"
              className="w-full h-10 px-3 rounded-xl border border-[#cfdbe9] text-sm"
            />
            <textarea
              required
              rows={2}
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              placeholder="نص الإعلان"
              className="w-full px-3 py-2 rounded-xl border border-[#cfdbe9] text-sm"
            />
            <button type="submit" className="px-4 h-10 rounded-xl bg-[#31b854] text-white text-xs font-bold flex items-center gap-1.5">
              <Plus className="w-4 h-4" />
              <span>نشر الإعلان</span>
            </button>
          </form>

          <div className="space-y-2 pt-2">
            {announcements.map((a) => (
              <div key={a.id} className="flex items-start justify-between gap-2 p-3 rounded-xl bg-[#f8fbff] border border-[#e5edf6]">
                <div>
                  <p className="text-xs font-extrabold text-[#0c2d52]">{a.title}</p>
                  <p className="text-xs text-[#546d8a]">{a.body}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteAnnouncement(a.id)}
                  aria-label="حذف الإعلان"
                  className="p-1.5 text-[#b91c1c] hover:bg-[#fee2e2] rounded-lg"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Send Notification */}
        <form
          onSubmit={handleSendNotification}
          className="bg-white rounded-2xl border border-[#dce6f2] p-5 shadow-sm space-y-3"
        >
          <h2 className="text-base font-extrabold text-[#0c2d52]">إرسال إشعار للعملاء</h2>
          <input
            type="text"
            value={notifPhone}
            onChange={(e) => setNotifPhone(e.target.value)}
            dir="ltr"
            placeholder="رقم هاتف محدد (اتركه فارغاً للإرسال للجميع)"
            className="w-full h-10 px-3 rounded-xl border border-[#cfdbe9] text-sm text-right tabular"
          />
          <input
            type="text"
            required
            value={notifTitle}
            onChange={(e) => setNotifTitle(e.target.value)}
            placeholder="عنوان الإشعار"
            className="w-full h-10 px-3 rounded-xl border border-[#cfdbe9] text-sm"
          />
          <textarea
            required
            rows={3}
            value={notifBody}
            onChange={(e) => setNotifBody(e.target.value)}
            placeholder="نص الإشعار"
            className="w-full px-3 py-2 rounded-xl border border-[#cfdbe9] text-sm"
          />
          <button type="submit" className="px-4 h-10 rounded-xl bg-[#0e3c6e] text-white text-xs font-bold flex items-center gap-1.5">
            <Send className="w-4 h-4" />
            <span>إرسال الإشعار</span>
          </button>
        </form>
      </div>
    </div>
  );
}
