import React, { useRef, useState } from 'react';
import {
  Info,
  BookOpen,
  CheckCircle2,
  Lightbulb,
  FileText,
  AlertTriangle,
  Compass,
  ListOrdered,
  Sparkles,
  Quote,
  Calculator,
  HelpCircle,
  TrendingUp,
  Check,
  X,
  Plus,
  Trash2
} from 'lucide-react';
import { CalloutType, ParsedBlock, TextbookConfig } from '../types';
import {
  DEFAULT_CALLOUT_ICONS,
  ResolvedDocumentStyle,
  headingToCss
} from '../utils/styleTokens';
import { EditableText } from './EditableText';
import { toEditablePlain } from '../utils/plainText';

export { toEditablePlain } from '../utils/plainText';

export interface BlockInlineEditorProps {
  /** The full, un-paginated source block being edited. */
  block: ParsedBlock;
  config: TextbookConfig;
  docStyle: ResolvedDocumentStyle;
  /** Commit a content patch for this block; the parent closes the editor. */
  onCommit: (patch: Partial<ParsedBlock>) => void;
  /** Close without changing anything. */
  onCancel: () => void;
}

type IconType = React.ComponentType<{ className?: string; style?: React.CSSProperties }>;

const ICON_BY_NAME: Record<string, IconType> = {
  Info,
  BookOpen,
  CheckCircle2,
  Lightbulb,
  FileText,
  AlertTriangle,
  Compass,
  ListOrdered,
  Sparkles,
  Quote,
  Calculator,
  HelpCircle,
  TrendingUp
};

function useDraft<T>(initial: T) {
  const [state, setState] = useState<T>(initial);
  const ref = useRef<T>(initial);
  const update = (next: T) => {
    ref.current = next;
    setState(next);
  };
  return [state, update, ref] as const;
}

export const EditorBar: React.FC<{
  onDone: () => void;
  onCancel: () => void;
  /** True for multi-field editors that commit from local state on Done. */
  manualDone?: boolean;
}> = ({ onDone, onCancel, manualDone }) => (
  <div
    className="no-print print:hidden absolute top-0 left-0 z-40 flex items-center gap-1"
    onMouseDown={(e) => e.stopPropagation()}
    onClick={(e) => e.stopPropagation()}
  >
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onCancel}
      className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold bg-white text-neutral-600 border border-neutral-300 shadow-sm hover:text-neutral-950 hover:border-neutral-500 cursor-pointer select-none"
    >
      <X className="w-3 h-3" />
      Cancel
    </button>
    <button
      type="button"
      onMouseDown={manualDone ? (e) => e.preventDefault() : undefined}
      onClick={() => {
        if (manualDone) {
          onDone();
        } else {
          const active = document.activeElement as HTMLElement | null;
          active?.blur();
          onDone();
        }
      }}
      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-neutral-900 text-white border border-neutral-900 shadow-sm hover:bg-neutral-800 cursor-pointer select-none"
    >
      <Check className="w-3 h-3" />
      Done
    </button>
  </div>
);

interface FieldEditorProps {
  value: string;
  onCommitText: (next: string) => void;
  onClose: () => void;
  className?: string;
  style?: React.CSSProperties;
  as?: React.ElementType;
  singleLine?: boolean;
  placeholder?: string;
  ariaLabel?: string;
}

/** Full-width text field with the editor bar; commits on blur. */
const TextFieldEditor: React.FC<FieldEditorProps> = ({
  value,
  onCommitText,
  onClose,
  className,
  style,
  as,
  singleLine,
  placeholder,
  ariaLabel
}) => (
  <>
    <EditorBar onDone={onClose} onCancel={onClose} />
    <EditableText
      value={value}
      onChange={onCommitText}
      onDone={onClose}
      as={as}
      className={className}
      style={style}
      singleLine={singleLine}
      placeholder={placeholder}
      ariaLabel={ariaLabel}
    />
  </>
);

/** Root wrapper for multi-field editors: commits when focus leaves the whole editor. */
const MultiFieldRoot: React.FC<{
  onCommitAll: () => void;
  onCancel: () => void;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({ onCommitAll, onCancel, className = '', style, children }) => {
  const committedRef = useRef(false);
  const fire = () => {
    if (committedRef.current) return;
    committedRef.current = true;
    onCommitAll();
  };
  return (
    <div
      className={`relative pt-6 ${className}`}
      style={style}
      onClick={(e) => e.stopPropagation()}
      onBlur={(e) => {
        const next = e.relatedTarget as Node | null;
        if (!next || !e.currentTarget.contains(next)) fire();
      }}
    >
      <EditorBar onDone={fire} onCancel={onCancel} manualDone />
      {children}
    </div>
  );
};

const boxFieldClass =
  'w-full rounded-sm border border-neutral-300/80 bg-white/80 px-2 py-1 text-inherit outline-none focus:border-neutral-600';

/* ------------------------------------------------------------------ */
/* Block editors                                                       */
/* ------------------------------------------------------------------ */

const SimpleTextBlockEditor: React.FC<{
  block: ParsedBlock;
  config: TextbookConfig;
  docStyle: ResolvedDocumentStyle;
  onCommit: (patch: Partial<ParsedBlock>) => void;
  onCancel: () => void;
}> = ({ block, config, docStyle, onCommit, onCancel }) => {
  const fontSizeClass = 'tb-body-type';
  const initial = toEditablePlain(block.rawText || '');
  const commitText = (rawText: string) => onCommit({ rawText });

  switch (block.type) {
    case 'heading-1':
    case 'heading-2': {
      const token = block.type === 'heading-1' ? docStyle.heading1 : docStyle.heading2;
      return (
        <div className="relative my-4 pt-6">
          <div
            className="flex items-center gap-2 mb-1 pl-2.5 border-l-4"
            style={{ borderColor: docStyle.theme.primaryColor }}
          >
            <TextFieldEditor
              value={initial}
              onCommitText={commitText}
              onClose={onCancel}
              as="h2"
              className="font-bold flex-1"
              style={headingToCss(token)}
              singleLine
              ariaLabel="Edit heading"
            />
          </div>
        </div>
      );
    }
    case 'heading-3':
      return (
        <div className="relative my-3 pt-6">
          <TextFieldEditor
            value={initial}
            onCommitText={commitText}
            onClose={onCancel}
            as="h3"
            className="font-bold"
            style={headingToCss(docStyle.heading3)}
            singleLine
            ariaLabel="Edit subheading"
          />
        </div>
      );
    case 'quote':
      return (
        <div
          className="relative my-3 p-2.5 pt-7 pl-3.5 border-l-[3px] italic rounded-r-md tb-body-type"
          style={{
            backgroundColor: docStyle.theme.cardBgColor,
            borderColor: docStyle.theme.secondaryColor
          }}
        >
          <div className="flex gap-1">
            <span className="tb-body-color">“</span>
            <TextFieldEditor
              value={initial}
              onCommitText={commitText}
              onClose={onCancel}
              as="p"
              className="tb-body-color leading-relaxed flex-1"
              ariaLabel="Edit quote"
            />
            <span className="tb-body-color">”</span>
          </div>
        </div>
      );
    case 'pullquote':
      return (
        <div
          className="relative my-4 pb-3 px-4 pt-7 rounded-sm border-y text-center tb-body-type"
          style={{
            backgroundColor: `${docStyle.theme.cardBgColor}60`,
            borderColor: docStyle.theme.secondaryColor
          }}
        >
          <TextFieldEditor
            value={initial}
            onCommitText={commitText}
            onClose={onCancel}
            as="p"
            className="italic leading-relaxed max-w-lg mx-auto"
            style={{ color: docStyle.theme.primaryColor, fontFamily: docStyle.headingFont }}
            ariaLabel="Edit pull quote"
          />
        </div>
      );
    case 'lead-paragraph':
      return (
        <div
          className="relative my-3.5 p-3.5 pt-8 rounded-sm border-l-4 shadow-xs tb-body-type"
          style={{
            backgroundColor: `${docStyle.theme.cardBgColor}80`,
            borderLeftColor: docStyle.theme.primaryColor,
            border: `1px solid ${docStyle.theme.borderColor}40`,
            borderLeftWidth: '4px'
          }}
        >
          <div
            className="text-[10px] font-bold uppercase tracking-[0.2em] font-sans mb-1.5"
            style={{ color: docStyle.theme.primaryColor }}
          >
            Chapter Overview &amp; Core Thesis
          </div>
          <TextFieldEditor
            value={initial}
            onCommitText={commitText}
            onClose={onCancel}
            as="p"
            className="tb-body-color font-medium italic"
            ariaLabel="Edit overview paragraph"
          />
        </div>
      );
    case 'paragraph':
    default:
      return (
        <div className="relative pt-6">
          <TextFieldEditor
            value={initial}
            onCommitText={commitText}
            onClose={onCancel}
            as="p"
            className={`mb-3 mt-1 tb-body-color tracking-normal tb-body-type ${
              config.textAlignment === 'justify' ? 'text-justify' : 'text-left'
            }`}
            placeholder="Type here…"
            ariaLabel="Edit paragraph"
          />
        </div>
      );
  }
};

const CalloutBlockEditor: React.FC<{
  block: ParsedBlock;
  config: TextbookConfig;
  docStyle: ResolvedDocumentStyle;
  onCommit: (patch: Partial<ParsedBlock>) => void;
  onCancel: () => void;
}> = ({ block, docStyle, onCommit, onCancel }) => {
  const calloutType = block.calloutType || 'note';
  const styleKey = block.calloutStyleId || calloutType;
  const style =
    docStyle.calloutStyles[styleKey] ||
    docStyle.calloutStyles[calloutType] ||
    docStyle.calloutStyles.note;
  const iconName = style?.icon || DEFAULT_CALLOUT_ICONS[calloutType] || 'Info';
  const IconComponent = ICON_BY_NAME[iconName] || ICON_BY_NAME.Info;
  const bg = style?.bg || docStyle.theme.cardBgColor;
  const border = style?.border || docStyle.theme.primaryColor;
  const titleColor = style?.titleColor || docStyle.theme.primaryColor;

  const [title, setTitle] = useDraft(toEditablePlain(block.title || calloutType.replace(/-/g, ' ')));
  const [body, setBody] = useDraft(toEditablePlain(block.rawText || ''));

  const commitAll = () => {
    const nextTitle = titleRef.current.trim();
    onCommit({
      title: nextTitle || block.title || calloutType.replace(/-/g, ' '),
      rawText: bodyRef.current
    });
  };
  const titleRef = useRef(title);
  titleRef.current = title;
  const bodyRef = useRef(body);
  bodyRef.current = body;

  return (
    <MultiFieldRoot
      onCommitAll={commitAll}
      onCancel={onCancel}
      className="my-3.5 p-3.5 rounded-sm border-l-4 shadow-3xs [break-inside:avoid]"
      style={{
        backgroundColor: bg,
        borderLeftColor: border,
        borderTop: `1px solid ${docStyle.theme.borderColor}30`,
        borderRight: `1px solid ${docStyle.theme.borderColor}30`,
        borderBottom: `1px solid ${docStyle.theme.borderColor}30`
      }}
    >
      <div className="flex items-center gap-1.5 mb-1.5">
        <IconComponent className="w-3.5 h-3.5 shrink-0" style={{ color: titleColor }} />
        <EditableText
          value={title}
          onChange={setTitle}
          closeOnBlur={false}
          as="span"
          singleLine
          placeholder="Box title"
          ariaLabel="Edit box title"
          className="text-[11px] font-extrabold uppercase tracking-wider font-sans flex-1"
          style={{ color: titleColor }}
        />
      </div>
      <EditableText
        value={body}
        onChange={setBody}
        closeOnBlur={false}
        as="div"
        placeholder="Box text…"
        ariaLabel="Edit box text"
        className="leading-relaxed tb-body-color font-serif tb-body-type"
      />
    </MultiFieldRoot>
  );
};

const ListBlockEditor: React.FC<{
  block: ParsedBlock;
  docStyle: ResolvedDocumentStyle;
  onCommit: (patch: Partial<ParsedBlock>) => void;
  onCancel: () => void;
}> = ({ block, docStyle, onCommit, onCancel }) => {
  const sourceItems = block.nestedListItems?.length
    ? block.nestedListItems
    : (block.items || block.rawText.split('\n').filter(Boolean)).map((text) => ({ text, depth: 0 }));
  const initial = sourceItems
    .map((item) => `${'  '.repeat(Math.min(item.depth || 0, 4))}${toEditablePlain(item.text)}`)
    .join('\n');
  const [text, setText, textRef] = useDraft(initial);

  const commitAll = () => {
    const items = textRef.current
      .split('\n')
      .map((line) => {
        const match = line.match(/^(\s*)(.*)$/) || ['', '', line];
        const spaces = match[1].replace(/\t/g, '  ').length;
        return { text: match[2].trim(), depth: Math.min(4, Math.floor(spaces / 2)) };
      })
      .filter((item) => item.text.length > 0);
    onCommit({
      items: items.map((item) => item.text),
      nestedListItems: items,
      rawText: items.map((item) => item.text).join('\n')
    });
  };

  const ordered = block.type === 'list-ordered';

  return (
    <MultiFieldRoot
      onCommitAll={commitAll}
      onCancel={onCancel}
      className="my-2.5 pl-1 tb-body-type"
      style={{ color: docStyle.bodyTextColor }}
    >
      <div className="text-[10px] font-sans text-neutral-500 mb-1">
        {ordered ? 'Numbered list' : 'Bulleted list'} · one item per line · indent with two spaces for sub-points
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={Math.max(2, text.split('\n').length)}
        className="w-full bg-white/70 border border-neutral-300/80 rounded-sm px-2 py-1 outline-none focus:border-neutral-600 resize-y leading-relaxed font-serif tb-body-type"
        aria-label="Edit list items"
        spellCheck
        autoFocus
      />
    </MultiFieldRoot>
  );
};

const TableBlockEditor: React.FC<{
  block: ParsedBlock;
  docStyle: ResolvedDocumentStyle;
  onCommit: (patch: Partial<ParsedBlock>) => void;
  onCancel: () => void;
}> = ({ block, docStyle, onCommit, onCancel }) => {
  const table = block.tableData || { headers: [], rows: [] };
  const [state, setState] = useDraft({
    headers: table.headers.map((h) => toEditablePlain(h)),
    rows: table.rows.map((row) => row.map((cell) => toEditablePlain(cell))),
    caption: table.caption ? toEditablePlain(table.caption) : ''
  });
  const { headers, rows, caption } = state;

  const setHeader = (c: number, value: string) => {
    const next = headers.slice();
    next[c] = value;
    setState({ ...state, headers: next });
  };
  const setCell = (r: number, c: number, value: string) => {
    const nextRows = rows.map((row) => row.slice());
    if (!nextRows[r]) nextRows[r] = [];
    nextRows[r][c] = value;
    setState({ ...state, rows: nextRows });
  };
  const addRow = () => setState({ ...state, rows: [...rows, headers.map(() => '')] });
  const removeRow = (r: number) => setState({ ...state, rows: rows.filter((_, i) => i !== r) });

  const commitAll = () => {
    onCommit({
      tableData: {
        ...table,
        headers,
        rows,
        caption: caption.trim() ? caption.trim() : undefined
      }
    });
  };

  return (
    <MultiFieldRoot
      onCommitAll={commitAll}
      onCancel={onCancel}
      className="my-3.5 tb-body-type"
      style={{ color: docStyle.bodyTextColor }}
    >
      <div className="overflow-x-auto border border-neutral-200 rounded-sm bg-white/85">
        <table className="w-full border-collapse text-sm" style={{ fontFamily: docStyle.bodyFont }}>
          <thead>
            <tr>
              {headers.map((h, c) => (
                <th key={c} className="border border-neutral-200 p-0 align-top">
                  <input
                    value={h}
                    onChange={(e) => setHeader(c, e.target.value)}
                    className="w-full min-w-[90px] px-2 py-1.5 font-bold outline-none focus:bg-amber-50/70 bg-transparent"
                    style={{ color: docStyle.theme.primaryColor, fontFamily: docStyle.headingFont }}
                    aria-label={`Column ${c + 1} heading`}
                    spellCheck
                    autoFocus={c === 0}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                {headers.map((_, c) => (
                  <td key={c} className="border border-neutral-200 p-0 align-top">
                    <div className="flex items-start">
                      <input
                        value={row[c] ?? ''}
                        onChange={(e) => setCell(r, c, e.target.value)}
                        className="w-full min-w-[90px] px-2 py-1.5 outline-none focus:bg-amber-50/70 bg-transparent"
                        aria-label={`Row ${r + 1} column ${c + 1}`}
                        spellCheck
                      />
                      {c === headers.length - 1 && rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeRow(r)}
                          title="Remove this row"
                          className="no-print shrink-0 p-1.5 text-neutral-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex items-center gap-2 no-print">
        <button
          type="button"
          onClick={addRow}
          onMouseDown={(e) => e.preventDefault()}
          className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-neutral-300 bg-white hover:bg-neutral-50 cursor-pointer"
        >
          <Plus className="w-3 h-3" /> Add row
        </button>
        <input
          value={caption}
          onChange={(e) => setState({ ...state, caption: e.target.value })}
          placeholder="Table caption (optional)"
          className="flex-1 text-[11px] px-2 py-1 rounded-md border border-neutral-300 bg-white/85 outline-none focus:border-neutral-600"
          aria-label="Table caption"
        />
      </div>
    </MultiFieldRoot>
  );
};

const McqBlockEditor: React.FC<{
  block: ParsedBlock;
  docStyle: ResolvedDocumentStyle;
  onCommit: (patch: Partial<ParsedBlock>) => void;
  onCancel: () => void;
}> = ({ block, docStyle, onCommit, onCancel }) => {
  const options = (block.options || []).map((o) => ({ ...o, text: toEditablePlain(o.text) }));
  const [state, setState, stateRef] = useDraft({
    question: toEditablePlain(block.questionText || block.rawText || ''),
    options,
    explanation: toEditablePlain(block.explanation || '')
  });

  const commitAll = () => {
    const draft = stateRef.current;
    onCommit({
      questionText: draft.question,
      options: draft.options.map((o) => ({ ...o, text: o.text })),
      explanation: draft.explanation
    });
  };

  const setOptionText = (idx: number, text: string) => {
    const next = state.options.map((o, i) => (i === idx ? { ...o, text } : o));
    setState({ ...state, options: next });
  };

  return (
    <MultiFieldRoot
      onCommitAll={commitAll}
      onCancel={onCancel}
      className="my-3.5 p-3.5 rounded-sm border shadow-xs text-xs"
      style={{
        backgroundColor: docStyle.theme.cardBgColor,
        borderColor: `${docStyle.theme.borderColor}b0`
      }}
    >
      <div
        className="flex items-center gap-2 pb-2 mb-2.5 border-b"
        style={{ borderColor: `${docStyle.theme.borderColor}60` }}
      >
        <span
          className="px-2 py-0.5 rounded text-[10.5px] font-mono font-bold uppercase tracking-wider"
          style={{ backgroundColor: docStyle.theme.badgeBg, color: docStyle.theme.primaryColor }}
        >
          {block.questionNumber || 'MCQ'}
        </span>
        <span
          className="text-[10px] uppercase tracking-wider font-bold font-sans"
          style={{ color: docStyle.theme.secondaryColor }}
        >
          Edit question
        </span>
      </div>
      <textarea
        value={state.question}
        onChange={(e) => setState({ ...state, question: e.target.value })}
        rows={Math.max(2, Math.ceil(state.question.length / 70))}
        className="w-full font-medium text-[13px] leading-relaxed mb-3 text-neutral-900 bg-white/80 border border-neutral-300/80 rounded-sm px-2 py-1.5 outline-none focus:border-neutral-600 resize-y"
        style={{ fontFamily: docStyle.headingFont }}
        aria-label="Edit question text"
        spellCheck
        autoFocus
      />
      <div className="space-y-1.5 font-sans">
        {state.options.map((opt, idx) => (
          <div
            key={`${opt.letter}-${idx}`}
            className="flex items-center gap-2 p-1.5 rounded-sm border"
            style={{
              backgroundColor: docStyle.theme.bgColor,
              borderColor: `${docStyle.theme.borderColor}80`
            }}
          >
            <span
              className="w-5 h-5 rounded-full flex items-center justify-center font-mono font-bold text-[10.5px] shrink-0"
              style={{ backgroundColor: `${docStyle.theme.borderColor}50`, color: docStyle.theme.primaryColor }}
            >
              {opt.letter}
            </span>
            <input
              value={opt.text}
              onChange={(e) => setOptionText(idx, e.target.value)}
              className="flex-1 text-[12px] leading-relaxed bg-transparent outline-none border-b border-transparent focus:border-neutral-400 px-1 py-0.5"
              aria-label={`Option ${opt.letter}`}
              spellCheck
            />
          </div>
        ))}
      </div>
      <div className="mt-3">
        <div className="text-[10px] font-sans font-bold uppercase tracking-wider text-neutral-500 mb-1">
          Explanation (optional)
        </div>
        <textarea
          value={state.explanation}
          onChange={(e) => setState({ ...state, explanation: e.target.value })}
          rows={2}
          placeholder="Explain the answer…"
          className="w-full text-[11px] leading-relaxed bg-white/80 border border-neutral-300/80 rounded-sm px-2 py-1.5 outline-none focus:border-neutral-600 resize-y"
          aria-label="Edit explanation"
          spellCheck
        />
      </div>
    </MultiFieldRoot>
  );
};

const StatBlockEditor: React.FC<{
  block: ParsedBlock;
  docStyle: ResolvedDocumentStyle;
  onCommit: (patch: Partial<ParsedBlock>) => void;
  onCancel: () => void;
}> = ({ block, docStyle, onCommit, onCancel }) => {
  const [state, setState, stateRef] = useDraft({
    statValue: toEditablePlain(block.statValue || ''),
    statLabel: toEditablePlain(block.statLabel || block.rawText || '')
  });
  const commitAll = () => {
    onCommit({ statValue: stateRef.current.statValue, statLabel: stateRef.current.statLabel });
  };
  return (
    <MultiFieldRoot
      onCommitAll={commitAll}
      onCancel={onCancel}
      className="my-3.5 p-3.5 rounded-sm border flex items-center gap-3.5 shadow-xs tb-body-type"
      style={{ backgroundColor: docStyle.theme.cardBgColor, borderColor: docStyle.theme.borderColor }}
    >
      <input
        value={state.statValue}
        onChange={(e) => setState({ ...state, statValue: e.target.value })}
        className="w-24 text-2xl font-extrabold tracking-tight shrink-0 px-2 py-1.5 rounded outline-none border border-transparent focus:border-neutral-400"
        style={{
          color: docStyle.theme.primaryColor,
          backgroundColor: docStyle.theme.badgeBg,
          fontFamily: docStyle.headingFont
        }}
        aria-label="Edit statistic value"
        autoFocus
      />
      <textarea
        value={state.statLabel}
        onChange={(e) => setState({ ...state, statLabel: e.target.value })}
        rows={2}
        className="flex-1 leading-relaxed tb-body-color bg-white/80 border border-neutral-300/80 rounded-sm px-2 py-1 outline-none focus:border-neutral-600 resize-y"
        aria-label="Edit statistic text"
      />
    </MultiFieldRoot>
  );
};

export const BlockInlineEditor: React.FC<BlockInlineEditorProps> = (props) => {
  const { block, config, docStyle, onCommit, onCancel } = props;

  switch (block.type) {
    case 'heading-1':
    case 'heading-2':
    case 'heading-3':
    case 'quote':
    case 'pullquote':
    case 'lead-paragraph':
    case 'paragraph':
      return (
        <SimpleTextBlockEditor
          block={block}
          config={config}
          docStyle={docStyle}
          onCommit={onCommit}
          onCancel={onCancel}
        />
      );
    case 'callout':
      return <CalloutBlockEditor block={block} config={config} docStyle={docStyle} onCommit={onCommit} onCancel={onCancel} />;
    case 'list-unordered':
    case 'list-ordered':
      return <ListBlockEditor block={block} docStyle={docStyle} onCommit={onCommit} onCancel={onCancel} />;
    case 'table':
      if (block.tableData) {
        return <TableBlockEditor block={block} docStyle={docStyle} onCommit={onCommit} onCancel={onCancel} />;
      }
      break;
    case 'question-mcq':
      if ((block.options || []).length > 0) {
        return <McqBlockEditor block={block} docStyle={docStyle} onCommit={onCommit} onCancel={onCancel} />;
      }
      break;
    case 'stat-callout':
      return <StatBlockEditor block={block} docStyle={docStyle} onCommit={onCommit} onCancel={onCancel} />;
    default:
      break;
  }

  // Generic fallback: edit the block's own words inside a styled card.
  return (
    <div
      className="relative my-2.5 p-2 pl-2.5 pt-7 rounded-sm border border-dashed border-neutral-300/80 tb-body-type"
      style={{ backgroundColor: `${docStyle.theme.cardBgColor}55` }}
    >
      <EditorBar
        onDone={() => (document.activeElement as HTMLElement | null)?.blur()}
        onCancel={onCancel}
      />
      <EditableText
        value={toEditablePlain(block.rawText || '')}
        onChange={(rawText) => onCommit({ rawText })}
        onDone={onCancel}
        className="tb-body-color leading-relaxed"
        placeholder="Type here…"
        ariaLabel="Edit block text"
      />
    </div>
  );
};
