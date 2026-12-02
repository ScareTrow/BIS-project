import { CATEGORY_META } from '@/lib/categories';
import type { ApplicationCategory } from '@/lib/api';

export default function CategoryBadge({ category }: { category: ApplicationCategory }) {
  const { Icon, color, label } = CATEGORY_META[category] || CATEGORY_META.household;
  return <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border bg-white px-2.5 py-1 text-xs font-semibold"
    style={{ color, borderColor: color }}>
    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /><span className="min-w-0 truncate">{label}</span>
  </span>;
}
