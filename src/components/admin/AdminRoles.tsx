import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, Trash2, UserPlus, Shield } from 'lucide-react';
import { apiRequest } from '../../utils/api';
import { formatDateTime } from '../../utils/format';

interface AdminEntry {
  id: number;
  full_name: string;
  phone: string;
  role_slug: string;
  role_name: string;
  created_at: string;
}

interface RoleRow {
  id: number;
  slug: string;
  name: string;
  description: string;
}

interface AuditRow {
  id: number;
  admin_name: string | null;
  admin_phone: string | null;
  action: string;
  target_type: string;
  details: string;
  created_at: string;
}

interface AdminRolesProps {
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function AdminRoles({ onNotify }: AdminRolesProps) {
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [admins, setAdmins] = useState<AdminEntry[]>([]);
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [phone, setPhone] = useState('');
  const [roleSlug, setRoleSlug] = useState('users_admin');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [r, l] = await Promise.all([
        apiRequest<{ roles: RoleRow[]; admins: AdminEntry[] }>('/api/admin/roles'),
        apiRequest<AuditRow[]>('/api/admin/audit-logs'),
      ]);
      setRoles(r.roles);
      setAdmins(r.admins);
      setLogs(l);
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

  const handleAssign = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/admins', {
        method: 'POST',
        body: JSON.stringify({ phone, roleSlug }),
      });
      setPhone('');
      onNotify('success', 'تم تعيين صلاحية المشرف.');
      await load();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  const handleRemove = async (id: number) => {
    try {
      await apiRequest(`/api/admin/admins/${id}`, { method: 'DELETE' });
      onNotify('success', 'تم إزالة الصلاحية.');
      await load();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-[#0c2d52]">الصلاحيات وسجل العمليات</h1>
        <p className="text-sm text-[#647b96] mt-0.5">تعيين مشرفين جدد ومراجعة سجل العمليات الإدارية.</p>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-[#dce6f2] p-10 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#1484d0]" />
        </div>
      ) : (
        <>
          <form
            onSubmit={handleAssign}
            className="bg-white rounded-2xl border border-[#dce6f2] p-5 shadow-sm flex flex-col sm:flex-row gap-3 items-stretch sm:items-end"
          >
            <div className="flex-1">
              <label className="block text-xs font-bold text-[#2b4666] mb-1">رقم هاتف حساب مسجل</label>
              <input
                type="tel"
                required
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="w-full h-10 px-3 rounded-xl border border-[#cfdbe9] text-sm text-right tabular"
              />
            </div>
            <div className="sm:w-56">
              <label className="block text-xs font-bold text-[#2b4666] mb-1">الصلاحية</label>
              <select
                value={roleSlug}
                onChange={(e) => setRoleSlug(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#cfdbe9] text-sm font-bold"
              >
                {roles.map((r) => (
                  <option key={r.slug} value={r.slug}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="h-10 px-4 rounded-xl bg-[#0e3c6e] text-white text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" />
              <span>تعيين مشرف</span>
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-[#dce6f2] p-5 shadow-sm space-y-2.5">
            <h2 className="text-base font-extrabold text-[#0c2d52] flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#0e3c6e]" /> المشرفون الحاليون
            </h2>
            {admins.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#f8fbff] border border-[#e5edf6]">
                <div>
                  <p className="text-sm font-extrabold text-[#0c2d52]">
                    {a.full_name} · <span className="tabular text-[#546d8a]" dir="ltr">{a.phone}</span>
                  </p>
                  <p className="text-xs font-bold text-[#1484d0]">{a.role_name}</p>
                </div>
                {a.role_slug !== 'super_admin' && (
                  <button
                    type="button"
                    onClick={() => handleRemove(a.id)}
                    aria-label="إزالة الصلاحية"
                    className="p-2 rounded-lg text-[#b91c1c] hover:bg-[#fee2e2]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="bg-white rounded-2xl border border-[#dce6f2] p-5 shadow-sm overflow-x-auto">
            <h2 className="text-base font-extrabold text-[#0c2d52] mb-3">سجل العمليات</h2>
            <table className="w-full text-xs text-right">
              <thead>
                <tr className="border-b border-[#e5edf6] text-[#647b96]">
                  <th className="py-2 px-2">المشرف</th>
                  <th className="py-2 px-2">الإجراء</th>
                  <th className="py-2 px-2">التفاصيل</th>
                  <th className="py-2 px-2">الوقت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ebf1f7]">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 px-2 font-bold whitespace-nowrap">{l.admin_name || 'النظام'}</td>
                    <td className="py-2 px-2 font-mono text-[#0e3c6e] whitespace-nowrap">{l.action}</td>
                    <td className="py-2 px-2 text-[#35506d]">{l.details}</td>
                    <td className="py-2 px-2 text-[#647b96] whitespace-nowrap">{formatDateTime(l.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
