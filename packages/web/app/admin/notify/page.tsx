import { redirect } from 'next/navigation';

export default function AdminNotifyRedirectPage() {
  redirect('/admin/notifications?tab=test');
}
