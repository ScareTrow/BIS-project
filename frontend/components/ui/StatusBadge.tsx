import type { RequestStatus } from '@/lib/api';
import { REQUEST_STATUS } from '@/lib/categories';
import { Badge } from './Badge';

export function StatusBadge({ status }: { status: RequestStatus }) {
  const meta = REQUEST_STATUS[status] || { label: status, tone: 'neutral' as const };
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}
