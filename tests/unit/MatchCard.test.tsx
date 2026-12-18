import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MatchCard, StatusBadge, type MatchCardData } from '@/components/Ui';

describe('MatchCard & StatusBadge (render)', () => {
  const liveMatch: MatchCardData = {
    id: 'match-101',
    home: 'Mumbai Strikers',
    away: 'Pune Royals',
    status: 'live',
    venue: 'Azad Maidan Turf',
    homeScore: '142/4',
    homeOvers: '15.2 ov',
    awayScore: '148/6',
    awayOvers: '20.0 ov',
    batting: 'home',
    chasing: true,
    overTag: 'over 15.2',
    viewers: 124,
    lastBalls: ['1', '4', '6', 'W'],
    chase: 'Need 7 off 28 balls',
  };

  it('renders live match details, scores, balls, and link', () => {
    render(<MatchCard match={liveMatch} href="/match/match-101/watch" wide />);

    expect(screen.getByText('Mumbai Strikers')).toBeInTheDocument();
    expect(screen.getByText('Pune Royals')).toBeInTheDocument();
    expect(screen.getByText('142/4')).toBeInTheDocument();
    expect(screen.getByText('148/6')).toBeInTheDocument();
    expect(screen.getByText(/Live, over 15\.2/)).toBeInTheDocument();
    expect(screen.getByText('124 watching')).toBeInTheDocument();
    expect(screen.getByText('Need 7 off 28 balls')).toBeInTheDocument();

    expect(screen.getByRole('img', { name: '4' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '6' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'W' })).toBeInTheDocument();

    const cardLink = screen.getByRole('link', { name: 'Mumbai Strikers vs Pune Royals' });
    expect(cardLink).toHaveAttribute('href', '/match/match-101/watch');
  });

  it('renders StatusBadge variants with readable labels', () => {
    const { rerender } = render(<StatusBadge status="live" />);
    expect(screen.getByText('Live')).toBeInTheDocument();

    rerender(<StatusBadge status="upcoming" />);
    expect(screen.getByText('Upcoming')).toBeInTheDocument();

    rerender(<StatusBadge status="done" />);
    expect(screen.getByText('Completed')).toBeInTheDocument();
  });
});
