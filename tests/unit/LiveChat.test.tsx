import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LiveChat from '@/components/LiveChat';

describe('LiveChat (form input & submission)', () => {
  it('updates character count, enables submit on text input, calls onSend, and clears input', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();

    render(<LiveChat messages={[]} connected onSend={onSend} />);

    expect(screen.getByText(/No messages yet\./i)).toBeInTheDocument();
    expect(screen.getByText('0/200')).toBeInTheDocument();

    const input = screen.getByPlaceholderText('Write a message');
    const sendButton = screen.getByRole('button', { name: 'Send message' });

    expect(sendButton).toBeDisabled();

    await user.type(input, '   ');
    expect(sendButton).toBeDisabled();

    await user.clear(input);
    await user.type(input, 'What a sixer!');

    expect(input).toHaveValue('What a sixer!');
    expect(screen.getByText('13/200')).toBeInTheDocument();
    expect(sendButton).toBeEnabled();

    await user.click(sendButton);

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith('What a sixer!', 'Guest');
    expect(input).toHaveValue('');
    expect(screen.getByText('0/200')).toBeInTheDocument();
    expect(sendButton).toBeDisabled();
  });
});
