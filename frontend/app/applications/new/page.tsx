import { redirect } from 'next/navigation';

export default function NewApplicationPage() {
  redirect('/?create=need');
}
