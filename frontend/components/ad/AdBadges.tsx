import type { AdKind, ApplicationCategory } from '@/lib/api';
import { CATEGORY_META, KIND_META } from '@/lib/categories';
import { AlertTriangle, Gift, HandHelping } from 'lucide-react';

export function KindBadge({ kind }: { kind: AdKind }) {
  const meta = KIND_META[kind];
  const Icon = kind === 'offer' ? Gift : HandHelping;
  return <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${meta.tint}`}>
    <Icon aria-hidden="true" className="h-3.5 w-3.5" />{meta.label}
  </span>;
}

export function UrgentBadge() {
  return <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
    <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />Срочно
  </span>;
}

export function CategoryLabel({ category }: { category: ApplicationCategory }) {
  const { Icon, color, label } = CATEGORY_META[category] || CATEGORY_META.household;
  return <span className="inline-flex min-w-0 items-center gap-1 text-xs font-medium text-gray-600">
    <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" style={{ color }} /><span className="truncate">{label}</span>
  </span>;
}
