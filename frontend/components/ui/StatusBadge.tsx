import type { RequestStatus } from '@/lib/api';
import { REQUEST_STATUS } from '@/lib/categories';
import { Badge } from './Badge';

export function StatusBadge({ status }: { status: RequestStatus }) {
  const meta = REQUEST_STATUS[status] || { label: status, tone: 'neutral' as const };
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

/** SOS goes live before review; never call it "approved" until a moderator has looked at it. */
export function SosBadge({ reviewed }: { reviewed: boolean }) {
  return <Badge tone="danger">{reviewed ? 'SOS · проверено модератором' : 'SOS · ещё не проверено'}</Badge>;
}
