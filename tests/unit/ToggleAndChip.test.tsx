import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Chip, MatchCard, Toggle, type MatchCardData } from '@/components/Ui';

function ToggleHarness() {
  const [enabled, setEnabled] = useState(false);
  return <Toggle on={enabled} onChange={setEnabled} label="Match alerts" />;
}

describe('Toggle, Chip & MatchCard Reminder (click interactions)', () => {
  it('toggles switch state when clicked', async () => {
    const user = userEvent.setup();
    render(<ToggleHarness />);

    const toggle = screen.getByRole('switch', { name: 'Match alerts' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
  });

  it('updates filter Chip pressed state and triggers onClick', async () => {
    const user = userEvent.setup();
    const handleSelect = vi.fn();

    function FilterHarness() {
      const [active, setActive] = useState(false);
      return (
        <Chip
          on={active}
          count={4}
          onClick={() => {
            setActive((prev) => !prev);
            handleSelect();
          }}
        >
          Live matches
        </Chip>
      );
    }

    render(<FilterHarness />);
    const chip = screen.getByRole('button', { name: /Live matches/i });
    expect(chip).toHaveAttribute('aria-pressed', 'false');

    await user.click(chip);
    expect(handleSelect).toHaveBeenCalledTimes(1);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
  });

  it('invokes onRemind when clicking the reminder button on an upcoming match', async () => {
    const user = userEvent.setup();
    const onRemind = vi.fn();
    const upcomingMatch: MatchCardData = {
      id: 'match-202',
      home: 'Dadar XI',
      away: 'Bandra Blasters',
      status: 'upcoming',
      venue: 'Shivaji Park',
      starts: 'Sat, 7:00 pm',
    };

    const { rerender } = render(
      <MatchCard match={upcomingMatch} onRemind={onRemind} remindOn={false} />
    );

    const remindBtn = screen.getByRole('button', { name: 'Remind me' });
    expect(remindBtn).toHaveAttribute('aria-pressed', 'false');

    await user.click(remindBtn);
    expect(onRemind).toHaveBeenCalledTimes(1);

    rerender(<MatchCard match={upcomingMatch} onRemind={onRemind} remindOn />);
    const setBtn = screen.getByRole('button', { name: 'Reminder set' });
    expect(setBtn).toHaveAttribute('aria-pressed', 'true');
  });
});
