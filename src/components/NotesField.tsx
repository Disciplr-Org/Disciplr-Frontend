import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useT } from '../i18n/LocaleContext';
import { Text } from './Text';
import { MAX_BATCH_NOTES_LENGTH } from '../utils/batchNotes';

export interface NotesFieldProps {
  /** Current notes value. */
  value: string;
  /** Called with the next textarea value. */
  onChange: (value: string) => void;
  /** Label rendered above the textarea (already translated by the caller). */
  label: ReactNode;
  /** Optional id for the textarea; generated when omitted. */
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  /** Character limit; defaults to MAX_BATCH_NOTES_LENGTH. */
  maxLength?: number;
  /** Extra element ids to append to the textarea's aria-describedby. */
  describedBy?: string;
  wrapperClassName?: string;
  labelClassName?: string;
  textareaClassName?: string;
  textareaStyle?: CSSProperties;
  /** Optional helper/validation message rendered under the counter. */
  helperText?: ReactNode;
}

type CounterState = 'normal' | 'warning' | 'error';

const WARNING_RATIO = 0.9;

/**
 * Shared verification-notes textarea with a live character counter.
 *
 * The counter reflects the trimmed length (matching the submit-time
 * validation) and switches to warning/error semantic tokens near and over the
 * limit. Crossing above the limit announces once through a polite live region
 * rather than on every keystroke.
 */
export function NotesField({
  value,
  onChange,
  label,
  id,
  placeholder,
  disabled = false,
  maxLength = MAX_BATCH_NOTES_LENGTH,
  describedBy,
  wrapperClassName = 'flex flex-col gap-2',
  labelClassName,
  textareaClassName,
  textareaStyle,
  helperText,
}: NotesFieldProps) {
  const t = useT();
  const generatedId = useId();
  const textareaId = id ?? `notes-field-${generatedId}`;
  const counterId = `${textareaId}-counter`;
  const liveRegionId = `${textareaId}-live`;

  const trimmedLength = value.trim().length;
  const isOverLimit = trimmedLength > maxLength;
  const warningThreshold = Math.ceil(maxLength * WARNING_RATIO);
  const isWarning = !isOverLimit && trimmedLength >= warningThreshold;

  const state: CounterState = isOverLimit ? 'error' : isWarning ? 'warning' : 'normal';

  const wasOverLimitRef = useRef(isOverLimit);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    if (isOverLimit && !wasOverLimitRef.current) {
      setAnnouncement(t('verifier.notesLimit', { count: maxLength }));
    } else if (!isOverLimit && wasOverLimitRef.current) {
      setAnnouncement('');
    }
    wasOverLimitRef.current = isOverLimit;
  }, [isOverLimit, maxLength, t]);

  const counterColor =
    state === 'error'
      ? 'var(--danger-text)'
      : state === 'warning'
        ? 'var(--warning-text)'
        : 'var(--muted)';

  const ariaDescribedBy = describedBy ? `${counterId} ${describedBy}` : counterId;

  return (
    <div className={wrapperClassName}>
      <label htmlFor={textareaId} className={labelClassName}>
        {label}
      </label>
      <textarea
        id={textareaId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        aria-invalid={isOverLimit || undefined}
        aria-describedby={ariaDescribedBy}
        className={textareaClassName}
        style={textareaStyle}
      />
      <div className="flex justify-end">
        <span
          id={counterId}
          data-testid="notes-counter"
          data-state={state}
          className={
            state === 'error'
              ? 'text-xs font-semibold text-[var(--danger-text)]'
              : state === 'warning'
                ? 'text-xs font-semibold text-[var(--warning-text)]'
                : 'text-xs text-[var(--muted)]'
          }
          style={{
            color: counterColor,
            fontWeight: state === 'normal' ? 400 : 600,
          }}
        >
          {trimmedLength} / {maxLength}
        </span>
      </div>
      <span
        id={liveRegionId}
        role={announcement ? 'status' : undefined}
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {announcement}
      </span>
      {helperText ? (
        typeof helperText === 'string' ? (
          <Text role="caption" as="span" className="text-[var(--danger-text)]">
            {helperText}
          </Text>
        ) : (
          helperText
        )
      ) : null}
    </div>
  );
}
