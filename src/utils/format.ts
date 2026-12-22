export function formatEgp(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const normalized = iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.focus();
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export function statusLabelAr(status: string): string {
  if (status === 'pending') return 'قيد المراجعة';
  if (status === 'approved') return 'مقبول';
  if (status === 'rejected') return 'مرفوض';
  if (status === 'open') return 'مفتوحة';
  if (status === 'answered') return 'تم الرد';
  if (status === 'closed') return 'مغلقة';
  if (status === 'active') return 'نشط';
  if (status === 'disabled') return 'معطل';
  if (status === 'win') return 'فوز';
  if (status === 'cashout') return 'سحب ربح';
  if (status === 'loss') return 'خسارة';
  if (status === 'deposit') return 'إيداع';
  if (status === 'withdrawal') return 'سحب';
  if (status === 'bet') return 'رهان';
  if (status === 'refund') return 'استرداد';
  if (status === 'adjustment') return 'تعديل رصيد';
  return status;
}
