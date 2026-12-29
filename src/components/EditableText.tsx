import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toggleEmphasis } from '../utils/findReplace';

/**
 * Wraps the selected words inside a contentEditable field with bold (`**`) or
 * italic (`*`) markers, or removes the markers when present. Returns true on change.
 */
export function applyEmphasisToEditable(el: HTMLElement | null, kind: 'bold' | 'italic'): boolean {
  if (!el || typeof window === 'undefined' || !window.getSelection) return false;
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return false;
  const range = selection.getRangeAt(0);
  if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) return false;
  const before = range.cloneRange();
  before.selectNodeContents(el);
  before.setEnd(range.startContainer, range.startOffset);
  const start = before.toString().length;
  const length = range.toString().length;
  if (length === 0) return false;
  const text = el.innerText || '';
  const next = toggleEmphasis(text, start, start + length, kind);
  if (next.text === text) return false;
  el.innerText = next.text;
  el.dispatchEvent(new InputEvent('input', { bubbles: true }));
  try {
    el.focus();
    const caret = document.createRange();
    caret.selectNodeContents(el);
    caret.collapse(false);
    selection.removeAllRanges();
    selection.addRange(caret);
  } catch {
    // caret placement is optional
  }
  return true;
}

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
  /** Show the small Bold / Italic toolbar while the field has focus. */
  formatToolbar?: boolean;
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
  ariaLabel,
  formatToolbar = false
}) => {
  const ref = useRef<HTMLElement | null>(null);
  const latestRef = useRef(value);
  const originalRef = useRef(value);
  const doneRef = useRef(false);
  const callbacksRef = useRef({ onChange, onDone, closeOnBlur });
  callbacksRef.current = { onChange, onDone, closeOnBlur };
  const [toolbarAt, setToolbarAt] = useState<{ top: number; left: number } | null>(null);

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
    setToolbarAt(null);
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

  const showToolbar = () => {
    if (!formatToolbar || typeof window === 'undefined') return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const top = Math.max(6, r.top - 36);
    const left = Math.max(6, Math.min(window.innerWidth - 84, r.right - 76));
    setToolbarAt({ top, left });
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const mod = event.ctrlKey || event.metaKey;
    if (formatToolbar && mod && !event.altKey && (event.key.toLowerCase() === 'b' || event.key.toLowerCase() === 'i')) {
      event.preventDefault();
      applyEmphasisToEditable(ref.current, event.key.toLowerCase() === 'b' ? 'bold' : 'italic');
      return;
    }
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
    <>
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
        onFocus={showToolbar}
        onKeyUp={showToolbar}
        onClick={showToolbar}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
      />
      {formatToolbar &&
        toolbarAt &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed z-[90] flex items-center gap-0.5 rounded-lg border border-neutral-200 bg-white px-1 py-0.5 shadow-lg no-print"
            style={{ top: toolbarAt.top, left: toolbarAt.left }}
            data-format-toolbar
            onMouseDown={(e) => e.preventDefault()}
          >
            <button
              type="button"
              title="Bold (Ctrl+B)"
              aria-label="Bold"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyEmphasisToEditable(ref.current, 'bold')}
              className="w-7 h-7 inline-flex items-center justify-center rounded-md text-xs font-black text-neutral-700 hover:bg-neutral-100 cursor-pointer"
            >
              B
            </button>
            <button
              type="button"
              title="Italic (Ctrl+I)"
              aria-label="Italic"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyEmphasisToEditable(ref.current, 'italic')}
              className="w-7 h-7 inline-flex items-center justify-center rounded-md text-xs font-semibold italic text-neutral-700 hover:bg-neutral-100 cursor-pointer"
            >
              I
            </button>
          </div>,
          document.body
        )}
    </>
  );
};
