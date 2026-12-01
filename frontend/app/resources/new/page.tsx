import { redirect } from 'next/navigation';

export default function NewResourcePage() {
  redirect('/?create=offer');
}
