import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NotesField } from '../NotesField';
import { MAX_BATCH_NOTES_LENGTH } from '../../utils/batchNotes';

function Harness({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <NotesField
      label="Verification Notes"
      value={value}
      onChange={setValue}
      placeholder="Write notes"
    />
  );
}

function getCounter(textarea: HTMLElement): HTMLElement {
  const describedBy = textarea.getAttribute('aria-describedby');
  expect(describedBy).toBeTruthy();
  const counter = document.getElementById(describedBy as string);
  expect(counter).not.toBeNull();
  return counter as HTMLElement;
}

describe('NotesField', () => {
  it('renders a live counter under the textarea linked via aria-describedby', () => {
    const onChange = vi.fn();
    render(<NotesField label="Verification Notes" value="" onChange={onChange} />);

    const textarea = screen.getByLabelText('Verification Notes');
    expect(getCounter(textarea)).toHaveTextContent(`0 / ${MAX_BATCH_NOTES_LENGTH}`);
  });

  it('counts the trimmed length consistently with submit validation', () => {
    render(<Harness initial="   hello world   " />);

    const textarea = screen.getByLabelText('Verification Notes');
    expect(getCounter(textarea)).toHaveTextContent(`11 / ${MAX_BATCH_NOTES_LENGTH}`);
  });

  it('switches to the warning state at 90% of the limit', () => {
    render(<Harness initial={'a'.repeat(1800)} />);

    const counter = getCounter(screen.getByLabelText('Verification Notes'));
    expect(counter).toHaveTextContent(`1800 / ${MAX_BATCH_NOTES_LENGTH}`);
    expect(counter).toHaveAttribute('data-state', 'warning');
    expect(counter.getAttribute('style')).toContain('var(--warning');
  });

  it('switches to the error state when over the limit', () => {
    render(<Harness initial={'a'.repeat(2001)} />);

    const textarea = screen.getByLabelText('Verification Notes');
    const counter = getCounter(textarea);
    expect(counter).toHaveTextContent(`2001 / ${MAX_BATCH_NOTES_LENGTH}`);
    expect(counter).toHaveAttribute('data-state', 'error');
    expect(counter.getAttribute('style')).toContain('var(--danger');
    expect(textarea).toHaveAttribute('aria-invalid', 'true');
  });

  it('announces crossing the limit once through a polite live region', () => {
    const { container } = render(<Harness />);
    const textarea = screen.getByLabelText('Verification Notes');
    const liveRegion = container.querySelector('[aria-live="polite"]') as HTMLElement;
    const message = `Notes must be ${MAX_BATCH_NOTES_LENGTH} characters or fewer.`;

    expect(liveRegion).toBeInTheDocument();
    expect(liveRegion).toHaveTextContent('');

    fireEvent.change(textarea, { target: { value: 'a'.repeat(2000) } });
    expect(liveRegion).toHaveTextContent('');

    fireEvent.change(textarea, { target: { value: 'a'.repeat(2001) } });
    expect(liveRegion).toHaveTextContent(message);

    fireEvent.change(textarea, { target: { value: 'a'.repeat(2002) } });
    expect(screen.getAllByText(message)).toHaveLength(1);
  });
});
