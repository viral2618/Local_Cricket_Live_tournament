'use client';

import { useParams } from 'next/navigation';
import EventStage from '@/components/EventStage';

export default function EventDetailPage() {
  const params = useParams();
  const id = typeof params?.id === 'string' ? params.id : Array.isArray(params?.id) ? params.id[0] : '';
  return <EventStage selectedId={id} />;
}
