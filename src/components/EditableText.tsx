import React, { useLayoutEffect, useRef } from 'react';

export interface EditableTextProps {
  /** Initial text. Edited in place with contentEditable; committed on blur. */
  value: string;
  onChange: (next: string) => void;
  onDone?: () => void;
  /** Default true: blurring the field ends the whole block edit. Set false inside multi-field editors. */
  closeOnBlur?: boolean;
  as?: React.ElementType;
  className?: string;
  style?: React.CSSProperties;
  singleLine?: boolean;
  placeholder?: string;
  ariaLabel?: string;
}

/**
 * In-place text editor. Renders an empty contentEditable node and writes the
 * initial text imperatively, so React re-renders never fight the caret. The
 * value is read once on blur (or Enter for single-line fields) and committed.
 */
export const EditableText: React.FC<EditableTextProps> = ({
  value,
  onChange,
  onDone,
  closeOnBlur = true,
  as: Tag = 'div',
  className = '',
  style,
  singleLine = false,
  placeholder,
  ariaLabel
}) => {
  const ref = useRef<HTMLElement | null>(null);
  const latestRef = useRef(value);
  const originalRef = useRef(value);
  const doneRef = useRef(false);
  const callbacksRef = useRef({ onChange, onDone, closeOnBlur });
  callbacksRef.current = { onChange, onDone, closeOnBlur };

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.innerText !== value) el.innerText = value;
    latestRef.current = value;
    originalRef.current = value;
    doneRef.current = false;

    try {
      el.focus({ preventScroll: true });
    } catch {
      el.focus();
    }

    if (typeof window !== 'undefined' && window.getSelection) {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
    // Mount-only: the editor owns its DOM content from here on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clean = (raw: string): string => {
    const normalized = (raw || '').replace(/\u00a0/g, ' ').replace(/\r/g, '');
    if (singleLine) return normalized.replace(/\s*\n\s*/g, ' ').trim();
    return normalized.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').replace(/^\n+/, '').trimEnd();
  };

  const finish = (commit: boolean) => {
    if (doneRef.current) return;
    doneRef.current = true;
    const cleaned = clean(latestRef.current);
    if (commit && cleaned !== originalRef.current) {
      callbacksRef.current.onChange(cleaned);
    }
    callbacksRef.current.onDone?.();
  };

  const handleInput = (event: React.FormEvent<HTMLElement>) => {
    latestRef.current = (event.currentTarget as HTMLElement).innerText || '';
  };

  const handleBlur = () => {
    if (doneRef.current) return;
    const cleaned = clean(latestRef.current);
    if (cleaned !== originalRef.current) {
      originalRef.current = cleaned;
      callbacksRef.current.onChange(cleaned);
    }
    if (callbacksRef.current.closeOnBlur) {
      doneRef.current = true;
      callbacksRef.current.onDone?.();
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (callbacksRef.current.closeOnBlur) {
        finish(false);
      } else {
        const el = event.currentTarget as HTMLElement;
        el.innerText = originalRef.current;
        latestRef.current = originalRef.current;
      }
      return;
    }
    if (event.key === 'Enter' && singleLine) {
      event.preventDefault();
      (event.currentTarget as HTMLElement).blur();
      return;
    }
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      (event.currentTarget as HTMLElement).blur();
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLElement>) => {
    // Paste as plain text inside a block so formatting never sneaks into the page.
    const text = event.clipboardData?.getData('text/plain');
    if (typeof text !== 'string') return;
    event.preventDefault();
    document.execCommand(
      'insertText',
      false,
      singleLine ? text.replace(/\s+/g, ' ') : text.replace(/\r\n/g, '\n')
    );
  };

  return (
    <Tag
      ref={ref as React.Ref<HTMLElement>}
      className={`tb-inline-editor outline-none ${singleLine ? 'whitespace-pre' : 'whitespace-pre-wrap'} ${className}`}
      style={style}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-label={ariaLabel || placeholder || 'Edit text'}
      aria-multiline={!singleLine}
      data-placeholder={placeholder || ''}
      spellCheck
      onInput={handleInput}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
    />
  );
};
