import React, { useEffect, useId, useRef, useState } from 'react';
import { MAX_BATCH_NOTES_LENGTH } from '../utils/batchNotes';

export interface NotesFieldProps {
  id?: string;
  label: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  maxLength?: number;
  textareaClassName?: string;
  textareaStyle?: React.CSSProperties;
  containerClassName?: string;
  ariaDescribedBy?: string;
  errorMessage?: React.ReactNode;
}

/**
 * Shared verifier notes textarea with a live trimmed-character counter (`N / 2000`),
 * semantic warning/error styling, and a polite live region that announces once
 * when crossing the character limit.
 */
export function NotesField({
  id,
  label,
  value,
  onChange,
  placeholder,
  disabled = false,
  maxLength = MAX_BATCH_NOTES_LENGTH,
  textareaClassName = '',
  textareaStyle,
  containerClassName = 'flex flex-col gap-2',
  ariaDescribedBy,
  errorMessage,
}: NotesFieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const counterId = `${fieldId}-counter`;
  const describedBy = ariaDescribedBy ? `${ariaDescribedBy} ${counterId}` : counterId;

  const trimmedLength = value.trim().length;
  const warningThreshold = Math.floor(maxLength * 0.9);
  const isOverLimit = trimmedLength > maxLength;
  const isWarning = !isOverLimit && trimmedLength >= warningThreshold;

  const wasOverLimitRef = useRef(isOverLimit);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    if (!wasOverLimitRef.current && isOverLimit) {
      setAnnouncement(`Notes exceed the ${maxLength} character limit.`);
    } else if (wasOverLimitRef.current && !isOverLimit) {
      setAnnouncement('');
    }
    wasOverLimitRef.current = isOverLimit;
  }, [isOverLimit, maxLength]);

  const counterColor = isOverLimit
    ? 'var(--danger-text)'
    : isWarning
      ? 'var(--warning-text)'
      : 'var(--muted)';

  const counterState = isOverLimit ? 'error' : isWarning ? 'warning' : 'normal';

  return (
    <div className={containerClassName}>
      <label htmlFor={fieldId}>{label}</label>
      <textarea
        id={fieldId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        placeholder={placeholder}
        aria-describedby={describedBy}
        aria-invalid={isOverLimit || undefined}
        className={textareaClassName}
        style={textareaStyle}
      />
      <div className="flex items-center justify-between gap-2">
        <div>{errorMessage}</div>
        <span
          id={counterId}
          data-testid="notes-char-counter"
          data-state={counterState}
          className="text-xs font-medium tabular-nums ml-auto"
          style={{ color: counterColor }}
        >
          {trimmedLength} / {maxLength}
        </span>
      </div>
      <span
        data-testid="notes-limit-live"
        role={announcement ? 'status' : undefined}
        aria-live="polite"
        className="sr-only"
      >
        {announcement}
      </span>
    </div>
  );
}
