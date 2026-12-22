import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BatchActionBar } from '../BatchActionBar';

describe('BatchActionBar', () => {
  const onApprove = vi.fn();
  const onReject = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  function renderBar(
    props: Partial<React.ComponentProps<typeof BatchActionBar>> = {},
  ) {
    return render(
      <BatchActionBar
        selectedCount={2}
        onApprove={onApprove}
        onReject={onReject}
        {...props}
      />,
    );
  }

  it('disables both buttons when nothing is selected', () => {
    renderBar({ selectedCount: 0 });

    expect(screen.getByText('0 selected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Approve Selected/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Reject Selected/i })).toBeDisabled();
  });

  it('styles the batch buttons with contrast-safe foreground tokens', () => {
    renderBar();

    const approveStyle = screen.getByRole('button', { name: /Approve Selected/i }).getAttribute('style');
    expect(approveStyle).toContain('var(--success)');
    expect(approveStyle).toContain('var(--success-fg)');

    const rejectStyle = screen.getByRole('button', { name: /Reject Selected/i }).getAttribute('style');
    expect(rejectStyle).toContain('var(--danger-transparent)');
    expect(rejectStyle).toContain('var(--danger)');
  });

  it('opens the confirmation modal when Approve Selected is clicked', () => {
    renderBar();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Approve Selected/i }));

    expect(screen.getByRole('dialog', { name: 'Confirm Validation' })).toBeInTheDocument();
    expect(screen.getByTestId('batch-affected-count')).toHaveTextContent('2 validations');
  });

  it('blocks confirmation when notes exceed 2000 characters', async () => {
    renderBar();

    fireEvent.click(screen.getByRole('button', { name: /Approve Selected/i }));
    fireEvent.change(screen.getByLabelText(/Verification Notes/i), {
      target: { value: 'a'.repeat(2001) },
    });
    fireEvent.click(screen.getByRole('button', { name: /Confirm Approve/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Notes must be 2000 characters or fewer.',
    );
    expect(onApprove).not.toHaveBeenCalled();
  });

  it('passes the entered notes to onApprove', async () => {
    renderBar();

    fireEvent.click(screen.getByRole('button', { name: /Approve Selected/i }));
    fireEvent.change(screen.getByLabelText(/Verification Notes/i), {
      target: { value: 'All milestones verified.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Confirm Approve/i }));

    await waitFor(() => {
      expect(onApprove).toHaveBeenCalledWith('All milestones verified.');
    });
    expect(onReject).not.toHaveBeenCalled();
  });

  it('shows warning state at 1800 chars, error state at 2001 chars, and announces crossing 2000 once', () => {
    renderBar();

    fireEvent.click(screen.getByRole('button', { name: /Approve Selected/i }));
    const textarea = screen.getByLabelText(/Verification Notes/i);
    const counter = screen.getByTestId('notes-char-counter');
    const live = screen.getByTestId('notes-limit-live');

    expect(textarea).toHaveAttribute('aria-describedby', expect.stringContaining(counter.id));
    expect(counter).toHaveTextContent('0 / 2000');
    expect(counter).toHaveAttribute('data-state', 'normal');
    expect(live).toHaveTextContent('');

    fireEvent.change(textarea, { target: { value: `  ${'a'.repeat(1800)}  ` } });
    expect(counter).toHaveTextContent('1800 / 2000');
    expect(counter).toHaveAttribute('data-state', 'warning');
    expect(live).toHaveTextContent('');

    fireEvent.change(textarea, { target: { value: 'a'.repeat(2001) } });
    expect(counter).toHaveTextContent('2001 / 2000');
    expect(counter).toHaveAttribute('data-state', 'error');
    expect(live).toHaveTextContent('Notes exceed the 2000 character limit.');

    // Further typing while still over limit should not re-trigger announcement
    fireEvent.change(textarea, { target: { value: 'a'.repeat(2005) } });
    expect(counter).toHaveTextContent('2005 / 2000');
    expect(live).toHaveTextContent('Notes exceed the 2000 character limit.');
  });
});
