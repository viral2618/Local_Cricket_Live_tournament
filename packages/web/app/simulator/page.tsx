import type { Metadata } from 'next';
import MatchSimulator from '@/components/MatchSimulator';

export const metadata: Metadata = {
  title: 'Match Simulator · Live Scoring Sandbox',
  description: 'Simulate live cricket matches, late-joiner sync, DRS reviews, replay jumps, and break-time fan chat without modifying production data.',
};

export default function SimulatorPage() {
  return <MatchSimulator />;
}
