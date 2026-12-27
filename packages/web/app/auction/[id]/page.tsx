'use client';

import { useParams } from 'next/navigation';
import AuctionSpatialStage from '@/components/AuctionSpatialStage';

export default function AuctionDetailPage() {
  const params = useParams();
  const id = String(params?.id || '').trim();
  return <AuctionSpatialStage selectedId={id} />;
}
