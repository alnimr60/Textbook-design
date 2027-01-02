import React, { useEffect, useMemo, useRef, useState, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Info,
  BookOpen,
  CheckCircle2,
  Lightbulb,
  FileText,
  AlertTriangle,
  Compass,
  ListOrdered,
  Quote,
  Sparkles,
  TrendingUp,
  Calculator,
  HelpCircle,
  Check,
  Pencil,
  ChevronRight,
  Palette,
  Bookmark,
  Table as TableIcon,
  ArrowRight,
  GitBranch,
  GripVertical,
  ArrowUp,
  ArrowDown
} from 'lucide-react';
import {
  BlockTypeChoice,
  ChapterMetadata,
  ParsedBlock,
  TextbookConfig,
  CalloutType,
  CitationStyle,
  HierarchyTreeNode,
  FlowChartNode
} from '../types';
import { THEMES, FONT_PAIRS, PAGE_SPECS, PAPER_TONES } from '../utils/themeData';
import { paginateBlocks, MeasuredLayoutMetrics } from '../utils/paginator';
import { sanitizeInlineText } from '../utils/textSanitize';
import {
  resolveDocumentStyle,
  headingToCss,
  styleOverrideSignature,
  type ResolvedDocumentStyle,
  type ResolvedHeadingStyle
} from '../utils/styleTokens';
import { getPageDimensionsPx, getPagePrintGeometry } from '../utils/pageSizes';
import { loadFontsForElement, sheetFontVariables } from '../utils/fonts';
import {
  loadQuickSetState,
  QUICK_SET_SCOPE_LABELS,
  summarizeQuickSet,
  type QuickSet
} from '../utils/quickSets';
import { BlockInlineEditor } from './BlockInlineEditor';
import { MathExpression } from './MathExpression';
import { EditableText } from './EditableText';
import { extractReferenceSection, splitReferenceLinks } from '../utils/references';
import { collectTocEntries, withTocBlock } from '../utils/toc';
import { isStandalonePageBlock, resolveDividerLook, withFrontMatter } from '../utils/frontMatter';

export type EditableMetaField = 'chapterTitle' | 'chapterNumber' | 'chapterSubtitle';

/** Preview-only editing hooks. Staging/export renders never receive this object. */
export interface RendererEditingHooks {
  selectedBlockId: string | null;
  editingBlockId: string | null;
  /** Un-paginated blocks (before page splitting); edits apply to these full blocks. */
  sourceBlocks: ParsedBlock[];
  onSelectBlock: (id: string | null) => void;
  onStartEditBlock: (id: string) => void;
  onCommitBlock: (id: string, patch: Partial<ParsedBlock>) => void;
  onEndEditBlock: () => void;
  editingMeta: EditableMetaField | null;
  onStartEditMeta: (field: EditableMetaField) => void;
  onCommitMeta: (patch: Partial<ChapterMetadata>) => void;
  onEndEditMeta: () => void;
  /** Opens the Design panel at the tab for this block (Style action). */
  onOpenStyle?: (id: string) => void;
  /** Moves one block before or after another block (drag and drop). */
  onMoveBlock?: (id: string, targetId: string, position: 'before' | 'after') => void;
  /** Moves one block one place up or down (block menu). */
  onMoveBlockStep?: (id: string, direction: 'up' | 'down') => void;
  /** Smart apply a saved quick set (undoable). */
  onApplyQuickSet?: (set: QuickSet) => void;
}

export interface BoxMenuOption {
  id: string;
  label: string;
  group?: string;
}

export interface TextbookRendererProps {
  metadata: ChapterMetadata;
  blocks: ParsedBlock[];
  config: TextbookConfig;
  mode?: 'sheets' | 'fluid-mobile';
  /** When provided, each block gets a small "Type" control to reclassify it (preview only). */
  onBlockTypeChoice?: (overrideKey: string, choice: BlockTypeChoice) => void;
  /** Box choices shown in the on-page type menu (built-ins + user boxes). */
  boxMenu?: BoxMenuOption[];
  /** In-place editing hooks (preview only; omitted for staging/export). */
  editing?: RendererEditingHooks;
  /** Reports how many pages the renderer currently paginates into (preview and staging alike). */
  onPageCountChange?: (count: number) => void;
  /** Preview only: mount just these 1-based page numbers; spacers keep scroll height intact. */
  visibleRange?: { start: number; end: number } | null;
  /** Preview: add a blank page before this chapter (book start on a right-hand page). */
  blankRectoPage?: boolean;
}

const TEXT_MENU_CHOICES: Array<{ id: BlockTypeChoice; label: string; group: 'Text' }> = [
  { id: 'paragraph', label: 'Paragraph', group: 'Text' },
  { id: 'heading-1', label: 'Heading 1', group: 'Text' },
  { id: 'heading-2', label: 'Heading 2', group: 'Text' },
  { id: 'heading-3', label: 'Heading 3', group: 'Text' },
  { id: 'quote', label: 'Quote', group: 'Text' },
  { id: 'equation', label: 'Equation', group: 'Text' }
];

const FALLBACK_BOX_MENU: BoxMenuOption[] = [
  { id: 'box:note', label: 'Note' },
  { id: 'box:definition', label: 'Definition' },
  { id: 'box:key-takeaway', label: 'Key takeaway' },
  { id: 'box:example', label: 'Example' },
  { id: 'box:case-study', label: 'Case study' },
  { id: 'box:warning', label: 'Warning' },
  { id: 'box:theorem', label: 'Theorem' },
  { id: 'box:summary', label: 'Summary' },
  { id: 'box:so-what', label: 'So what?' }
];

/** Small Word-like right-click menu for one block. Preview only. */
const BlockContextMenu: React.FC<{
  x: number;
  y: number;
  block: ParsedBlock;
  boxMenu: BoxMenuOption[];
  onEditText: () => void;
  onChangeType: (choice: BlockTypeChoice) => void;
  onStyle: () => void;
  /** Move actions (block menu). Shown only when the page can move blocks. */
  showMove: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  /** Style is a phone-only shortcut for now (desktop panel is always visible). */
  showStyle: boolean;
  quickSets: QuickSet[];
  activeQuickSetId: string | null;
  onApplyQuickSet: (set: QuickSet) => void;
  onClose: () => void;
}> = ({ x, y, block, boxMenu, onEditText, onChangeType, onStyle, showMove, canMoveUp, canMoveDown, onMoveUp, onMoveDown, showStyle, quickSets, activeQuickSetId, onApplyQuickSet, onClose }) => {
  const [submenuOpen, setSubmenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  /** Small delay lets the pointer cross the gap between the menu and the submenu. */
  const submenuCloseTimer = useRef<number | null>(null);
  const cancelSubmenuClose = () => {
    if (submenuCloseTimer.current !== null) {
      window.clearTimeout(submenuCloseTimer.current);
      submenuCloseTimer.current = null;
    }
  };
  const openSubmenu = () => {
    cancelSubmenuClose();
    setSubmenuOpen(true);
  };
  const closeSubmenuSoon = () => {
    cancelSubmenuClose();
    submenuCloseTimer.current = window.setTimeout(() => {
      submenuCloseTimer.current = null;
      setSubmenuOpen(false);
    }, 220);
  };

  useEffect(() => cancelSubmenuClose, []);

  useEffect(() => {
    const onPointerDown = (event: Event) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const onPinch = () => onClose();
    window.addEventListener('pixelhint:pinch-cancel', onPinch);
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onClose, true);
    window.addEventListener('resize', onClose);
    return () => {
      window.removeEventListener('pixelhint:pinch-cancel', onPinch);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onClose, true);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);

  const isSmallScreen = window.innerWidth < 640;
  const menuWidth = isSmallScreen ? 248 : 220;
  const submenuWidth = isSmallScreen ? 248 : 232;
  const submenuMaxHeight = Math.min(360, window.innerHeight - 16);
  const menuHeight = 220 + (quickSets.length > 0 ? 34 + quickSets.length * 44 : 0);
  const left = Math.max(8, Math.min(x, window.innerWidth - menuWidth - 8));
  const top = Math.max(8, Math.min(y, window.innerHeight - menuHeight - 8));
  const submenuTop = Math.max(8, Math.min(top, window.innerHeight - submenuMaxHeight - 8));
  const preferredSubmenuRight = left + menuWidth + 4;
  const preferredSubmenuLeft = left - submenuWidth - 4;
  const submenuLeft =
    preferredSubmenuRight + submenuWidth <= window.innerWidth - 8
      ? preferredSubmenuRight
      : preferredSubmenuLeft >= 8
      ? preferredSubmenuLeft
      : Math.max(8, Math.min(left, window.innerWidth - submenuWidth - 8));

  const boxes = boxMenu.length > 0 ? boxMenu : FALLBACK_BOX_MENU;
  const options: Array<{ id: BlockTypeChoice; label: string; group: 'Text' | 'Boxes' | 'Custom boxes' }> = [
    ...TEXT_MENU_CHOICES,
    ...boxes.map((opt) => ({
      id: opt.id as BlockTypeChoice,
      label: opt.label,
      group: (opt.group === 'Custom boxes' ? 'Custom boxes' : 'Boxes') as 'Custom boxes' | 'Boxes'
    }))
  ];
  const activeChoice =
    block.type === 'callout'
      ? `box:${block.calloutStyleId || block.calloutType || 'note'}`
      : block.type === 'lead-paragraph'
      ? 'paragraph'
      : block.type;

  const itemClass = 'w-full text-left px-3 py-2.5 sm:py-1.5 min-h-[44px] sm:min-h-0 flex items-center gap-2.5 hover:bg-neutral-100 active:bg-neutral-100 cursor-pointer text-[13px] sm:text-xs text-neutral-800 touch-manipulation';

  // Portal to the page body: the page is scaled inside the workspace, which would
  // scale this fixed menu and clip its submenu. On the body it sits at the pointer.
  return createPortal(
    <div
      ref={rootRef}
      data-block-context-menu
      role="menu"
      aria-label="Block menu"
      className="fixed z-[80] w-[248px] sm:w-[220px] max-h-[calc(100dvh-16px)] overflow-y-auto overscroll-contain rounded-xl border border-neutral-200 bg-white shadow-xl py-1.5 text-[13px] sm:text-xs text-neutral-800 no-print touch-manipulation"
      style={{ left, top }}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => e.stopPropagation()}
    >
      <button type="button" role="menuitem" data-menu-action="edit" className={itemClass} onClick={onEditText}>
        <Pencil className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
        <span>Edit text</span>
      </button>

      {showMove && (
        <>
          <button
            type="button"
            role="menuitem"
            data-menu-action="move-up"
            disabled={!canMoveUp}
            className={`${itemClass} disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent`}
            onClick={onMoveUp}
          >
            <ArrowUp className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
            <span>Move up</span>
          </button>
          <button
            type="button"
            role="menuitem"
            data-menu-action="move-down"
            disabled={!canMoveDown}
            className={`${itemClass} disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent`}
            onClick={onMoveDown}
          >
            <ArrowDown className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
            <span>Move down</span>
          </button>
          <div className="my-1 border-t border-neutral-100" />
        </>
      )}

      <div
        className="relative"
        onMouseEnter={openSubmenu}
        onMouseLeave={closeSubmenuSoon}
      >
        <button
          type="button"
          role="menuitem"
          data-menu-action="type"
          aria-haspopup="menu"
          aria-expanded={submenuOpen}
          className={`${itemClass} justify-between`}
          onClick={openSubmenu}
        >
          <span className="flex items-center gap-2.5">
            <SlidersHorizontalIcon />
            <span>Change type</span>
          </span>
          <ChevronRight className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-neutral-400 shrink-0" />
        </button>

        {submenuOpen && (
          <div
            role="menu"
            aria-label="Change type"
            data-type-submenu
            onMouseEnter={openSubmenu}
            onMouseLeave={closeSubmenuSoon}
            className="fixed w-[248px] sm:w-[232px] max-h-[min(360px,60vh)] overflow-y-auto overscroll-contain rounded-xl border border-neutral-200 bg-white shadow-xl py-1 z-[81] touch-manipulation"
            style={{ left: submenuLeft, top: submenuTop }}
          >
            {(['Text', 'Boxes', 'Custom boxes'] as const).map((group) => {
              const groupItems = options.filter((opt) => opt.group === group);
              if (groupItems.length === 0) return null;
              return (
                <div key={group}>
                  <div className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                    {group}
                  </div>
                  {groupItems.map((opt) => {
                    const active = activeChoice === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        data-type-choice={opt.id}
                        className={`w-full text-left px-3 py-2.5 sm:py-1.5 min-h-[44px] sm:min-h-0 flex items-center justify-between gap-2 hover:bg-neutral-100 active:bg-neutral-100 cursor-pointer text-[13px] sm:text-xs touch-manipulation ${
                          active ? 'font-bold text-neutral-950 bg-sky-50' : 'font-medium text-neutral-700'
                        }`}
                        onClick={() => onChangeType(opt.id)}
                      >
                        <span className="truncate">{opt.label}</span>
                        {active && <Check className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-sky-700 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {quickSets.length > 0 && (
        <>
          <div className="my-1 border-t border-neutral-100" />
          <div className="px-3 pt-1 pb-1 text-[9px] font-bold uppercase tracking-wider text-neutral-400">
            My quick sets
          </div>
          {quickSets.map((set) => {
            const active = set.id === activeQuickSetId;
            return (
              <button
                key={set.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                data-quick-set-menu={set.name}
                title={`${summarizeQuickSet(set)} · ${
                  set.scope === 'all'
                    ? 'Apply the whole look'
                    : `Apply ${QUICK_SET_SCOPE_LABELS[set.scope]} only`
                }`}
                className={`${itemClass} ${active ? 'bg-sky-50 font-bold text-neutral-950' : ''}`}
                onClick={() => {
                  onApplyQuickSet(set);
                  onClose();
                }}
              >
                <Bookmark className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                <span className="truncate flex-1">{set.name}</span>
                {active && <Check className="w-3.5 h-3.5 text-sky-700 shrink-0" />}
              </button>
            );
          })}
        </>
      )}

      {showStyle && (
        <>
          <div className="my-1 border-t border-neutral-100" />
          <button type="button" role="menuitem" data-menu-action="style" className={itemClass} onClick={onStyle}>
            <Palette className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
            <span>Style</span>
          </button>
        </>
      )}
    </div>,
    document.body
  );
};

/** Small sliders glyph for the menu row (reuses the shared lucide icon set). */
function SlidersHorizontalIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-neutral-500 shrink-0" aria-hidden="true">
      <line x1="4" x2="4" y1="21" y2="14" />
      <line x1="4" x2="4" y1="10" y2="3" />
      <line x1="12" x2="12" y1="21" y2="12" />
      <line x1="12" x2="12" y1="8" y2="3" />
      <line x1="20" x2="20" y1="21" y2="16" />
      <line x1="20" x2="20" y1="12" y2="3" />
      <line x1="2" x2="6" y1="14" y2="14" />
      <line x1="10" x2="14" y1="8" y2="8" />
      <line x1="18" x2="22" y1="16" y2="16" />
    </svg>
  );
}

const EditableBlockShell: React.FC<{
  pageBlock: ParsedBlock;
  sourceBlock?: ParsedBlock;
  editing: RendererEditingHooks;
  config: TextbookConfig;
  docStyle: ResolvedDocumentStyle;
  onOpenContextMenu?: (blockId: string, x: number, y: number) => void;
  /** Shared drag state: the id of the block being dragged, if any. */
  dragRef?: React.MutableRefObject<string | null>;
  children: React.ReactNode;
}> = ({ pageBlock, sourceBlock, editing, config, docStyle, onOpenContextMenu, dragRef, children }) => {
  const sourceId = pageBlock.sourceId || pageBlock.id;
  const selected = editing.selectedBlockId === sourceId;
  const isEditing = editing.editingBlockId === sourceId && Boolean(sourceBlock);
  const isFirstPiece =
    pageBlock.id === sourceId ||
    pageBlock.sourceItemOffset === 0 ||
    pageBlock.id === `${sourceId}-a`;

  // Phone long press opens the block menu (there is no right-click on a phone).
  const longPressTimer = useRef<number | null>(null);
  const longPressStart = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);
  const [dropHint, setDropHint] = useState<'before' | 'after' | null>(null);
  const canDrag = Boolean(editing.onMoveBlock);
  const dropPositionAt = (clientY: number, el: HTMLElement): 'before' | 'after' => {
    const rect = el.getBoundingClientRect();
    return clientY < rect.top + rect.height / 2 ? 'before' : 'after';
  };
  const clearLongPress = () => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    longPressStart.current = null;
  };
  useEffect(() => clearLongPress, []);
  useEffect(() => {
    const onPinch = () => {
      clearLongPress();
      suppressClickRef.current = true;
    };
    window.addEventListener('pixelhint:pinch-cancel', onPinch);
    return () => window.removeEventListener('pixelhint:pinch-cancel', onPinch);
  }, []);

  if (isEditing && !isFirstPiece) return null;

  const editingNow = isEditing && Boolean(sourceBlock);

  return (
    <div
      className={`group/edit relative rounded-sm ${
        selected ? 'ring-1 ring-sky-500/70' : editingNow ? '' : 'hover:ring-1 hover:ring-sky-300/70'
      } ${
        dropHint === 'before'
          ? 'shadow-[0_-2px_0_0_#0284c7]'
          : dropHint === 'after'
            ? 'shadow-[0_2px_0_0_#0284c7]'
            : ''
      }`}
      data-block-id={sourceId}
      data-block-type={pageBlock.type}
      data-editing={editingNow ? 'true' : undefined}
      data-drop-hint={dropHint || undefined}
      onDragOver={(e) => {
        const dragged = dragRef?.current;
        if (!canDrag || !dragged || dragged === sourceId) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        const pos = dropPositionAt(e.clientY, e.currentTarget);
        if (dropHint !== pos) setDropHint(pos);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropHint(null);
      }}
      onDrop={(e) => {
        const dragged = dragRef?.current || (e.dataTransfer?.getData('text/plain') ?? '');
        setDropHint(null);
        if (!canDrag || !dragged || dragged === sourceId) return;
        e.preventDefault();
        const pos = dropPositionAt(e.clientY, e.currentTarget);
        if (dragRef) dragRef.current = null;
        editing.onMoveBlock?.(dragged, sourceId, pos);
      }}
      onTouchStart={(e) => {
        if (editingNow || !onOpenContextMenu) return;
        const touch = e.touches[0];
        if (!touch) return;
        clearLongPress();
        suppressClickRef.current = false;
        longPressStart.current = { x: touch.clientX, y: touch.clientY };
        longPressTimer.current = window.setTimeout(() => {
          longPressTimer.current = null;
          const start = longPressStart.current;
          if (!start) return;
          suppressClickRef.current = true;
          try {
            navigator.vibrate?.(10);
          } catch {
            // vibration is optional
          }
          editing.onSelectBlock(sourceId);
          onOpenContextMenu(sourceId, start.x, start.y);
        }, 550);
      }}
      onTouchMove={(e) => {
        const touch = e.touches[0];
        const start = longPressStart.current;
        if (!touch || !start) return;
        if (Math.abs(touch.clientX - start.x) > 10 || Math.abs(touch.clientY - start.y) > 10) {
          clearLongPress();
        }
      }}
      onTouchEnd={clearLongPress}
      onTouchCancel={clearLongPress}
      onClick={(e) => {
        e.stopPropagation();
        editing.onSelectBlock(sourceId);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        editing.onSelectBlock(sourceId);
        onOpenContextMenu?.(sourceId, e.clientX, e.clientY);
      }}
    >
      {canDrag && isFirstPiece && !editingNow && (
        <div
          contentEditable={false}
          draggable
          role="button"
          tabIndex={-1}
          data-testid="block-drag-handle"
          data-drag-block={sourceId}
          title="Drag to move this block"
          aria-label="Drag to move this block. Right-click the block for Move up and Move down."
          className="no-print absolute -left-6 top-0.5 z-10 inline-flex h-6 w-5 items-center justify-center rounded text-neutral-400 hover:text-neutral-800 hover:bg-neutral-100 cursor-grab active:cursor-grabbing opacity-0 group-hover/edit:opacity-100 focus:opacity-100 max-lg:opacity-70"
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onDragStart={(e) => {
            e.stopPropagation();
            if (dragRef) dragRef.current = sourceId;
            if (e.dataTransfer) {
              e.dataTransfer.effectAllowed = 'move';
              try {
                e.dataTransfer.setData('text/plain', sourceId);
              } catch {
                // Some browsers block setData during drag start; dragRef still carries the id.
              }
            }
            editing.onSelectBlock(sourceId);
          }}
          onDragEnd={() => {
            if (dragRef) dragRef.current = null;
          }}
        >
          <GripVertical className="w-3.5 h-3.5" />
        </div>
      )}

      {editingNow && sourceBlock ? (
        <div className="cursor-text">
          <BlockInlineEditor
            block={sourceBlock}
            config={config}
            docStyle={docStyle}
            onCommit={(patch) => editing.onCommitBlock(sourceId, patch)}
            onCancel={editing.onEndEditBlock}
          />
        </div>
      ) : (
        <div
          className="cursor-text"
          onClick={(e) => {
            if (suppressClickRef.current) {
              suppressClickRef.current = false;
              return;
            }
            const target = e.target as HTMLElement | null;
            if (target && target.closest('button, a, input, textarea, select, [role="button"]')) return;
            e.stopPropagation();
            editing.onSelectBlock(sourceId);
            editing.onStartEditBlock(sourceId);
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
};

export const PAGE_DIMENSIONS: Record<string, { width: number; height: number }> = {
  'A4': getPageDimensionsPx('A4'),
  'Letter': getPageDimensionsPx('Letter'),
  'Textbook': getPageDimensionsPx('Textbook'),
  'CrownQuarto': getPageDimensionsPx('CrownQuarto'),
  'TradePaperback': getPageDimensionsPx('TradePaperback')
};

const WATERMARK_TILE_COUNT = 12;

function WatermarkLayer({
  style,
  headingFont
}: {
  style: ResolvedDocumentStyle;
  headingFont: string;
}) {
  const wm = style.watermark;
  if (!wm.enabled || !wm.text) return null;

  const textStyle: React.CSSProperties = {
    color: wm.color,
    opacity: wm.opacity,
    fontFamily: headingFont,
    fontWeight: 800,
    lineHeight: 1,
    whiteSpace: 'nowrap',
    letterSpacing: '0.06em'
  };

  const dataAttrs = {
    'data-watermark': 'true',
    'data-watermark-text': wm.text,
    'data-watermark-color': wm.color,
    'data-watermark-opacity': String(wm.opacity),
    'data-watermark-size': String(wm.size),
    'data-watermark-angle': String(wm.angle),
    'data-watermark-tiled': wm.tiled ? '1' : '0'
  };

  if (wm.tiled) {
    const tileSize = Math.max(20, Math.round(wm.size * 0.55));
    return (
      <div
        {...dataAttrs}
        aria-hidden="true"
        className="absolute inset-0 overflow-hidden pointer-events-none select-none"
        style={{ zIndex: 0 }}
      >
        <div
          className="absolute inset-[-35%] flex flex-wrap items-center justify-center content-center gap-x-16 gap-y-10"
          style={{ transform: `rotate(${wm.angle}deg)` }}
        >
          {Array.from({ length: WATERMARK_TILE_COUNT }).map((_, i) => (
            <span key={i} style={{ ...textStyle, fontSize: `${tileSize}px` }}>
              {wm.text}
            </span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      {...dataAttrs}
      aria-hidden="true"
      className="absolute inset-0 overflow-hidden pointer-events-none select-none flex items-center justify-center"
      style={{ zIndex: 0 }}
    >
      <span
        style={{
          ...textStyle,
          fontSize: `${wm.size}px`,
          transform: `rotate(${wm.angle}deg)`
        }}
      >
        {wm.text}
      </span>
    </div>
  );
}

const CALLOUT_ICONS: Record<CalloutType, React.FC<{ className?: string; style?: React.CSSProperties }>> = {
  'note': Info,
  'definition': BookOpen,
  'key-takeaway': CheckCircle2,
  'example': Lightbulb,
  'case-study': FileText,
  'warning': AlertTriangle,
  'theorem': Compass,
  'summary': ListOrdered,
  'so-what': Sparkles
};

const CALLOUT_ICON_BY_NAME: Record<string, React.FC<{ className?: string; style?: React.CSSProperties }>> = {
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

/**
 * Layout height in unscaled CSS pixels. `offsetHeight` ignores ancestor CSS transforms,
 * so the preview's fit-to-screen scale cannot shrink measured block heights. Preview and
 * export (which renders unscaled in staging) therefore paginate identically.
 */
function measureLayoutHeight(el: Element): number {
  const htmlEl = el as HTMLElement;
  const layoutHeight = typeof htmlEl.offsetHeight === 'number' ? htmlEl.offsetHeight : 0;
  return layoutHeight > 0 ? layoutHeight : el.getBoundingClientRect().height;
}

function areMetricsEqual(a: MeasuredLayoutMetrics, b: MeasuredLayoutMetrics): boolean {
  if (a.headerHeight !== b.headerHeight || a.innerPageHeight !== b.innerPageHeight) {
    return false;
  }
  const aKeys = Object.keys(a.blockHeights);
  const bKeys = Object.keys(b.blockHeights);
  if (aKeys.length !== bKeys.length) return false;
  for (const k of aKeys) {
    if (a.blockHeights[k] !== b.blockHeights[k]) return false;
  }
  const aList = a.listItemHeights || {};
  const bList = b.listItemHeights || {};
  const aListKeys = Object.keys(aList);
  const bListKeys = Object.keys(bList);
  if (aListKeys.length !== bListKeys.length) return false;
  for (const k of aListKeys) {
    const arrA = aList[k] || [];
    const arrB = bList[k] || [];
    if (arrA.length !== arrB.length) return false;
    for (let i = 0; i < arrA.length; i++) {
      if (arrA[i] !== arrB[i]) return false;
    }
  }
  return true;
}

export const TextbookRenderer: React.FC<TextbookRendererProps> = ({
  metadata,
  blocks,
  config,
  mode = 'sheets',
  onBlockTypeChoice,
  boxMenu,
  editing,
  onPageCountChange,
  visibleRange = null,
  blankRectoPage = false
}) => {
  const docStyle = useMemo(() => resolveDocumentStyle(config), [config]);
  const theme = docStyle.theme;
  const headingFont = docStyle.headingFont;
  const bodyFont = docStyle.bodyFont;
  const dimensions = docStyle.dimensions;
  const paperBg = docStyle.pageBg;
  const margins = docStyle.marginsPx;

  // Separate quotes/epigraph at top from main body if present
  const firstBlock = blocks[0];
  const isTopEpigraph = firstBlock && firstBlock.type === 'quote';
  // A references section becomes one `references` block so citations can link to its entries.
  // An optional table of contents is added as one `toc` block at the top of the body.
  const bodyBlocks = useMemo(() => {
    const rawBodyBlocks = isTopEpigraph ? blocks.slice(1) : blocks;
    const withRefs = extractReferenceSection(rawBodyBlocks).blocks;
    const tocEntries = collectTocEntries(withRefs);
    const withToc = withTocBlock(withRefs, tocEntries, Boolean(config.showTableOfContents));
    return withFrontMatter(withToc, metadata, config);
  }, [blocks, isTopEpigraph, config, metadata]);

  const fontSizeClass = 'tb-body-type';

  const printGeometry = getPagePrintGeometry(config.pageFormat, config.pageOrientation || 'portrait');
  const cssVars = {
    ...sheetFontVariables(docStyle),
    '--tb-body-size': `${docStyle.bodyFontSize}px`,
    '--tb-body-leading': String(docStyle.bodyLineHeight),
    '--tb-body-color': docStyle.bodyTextColor,
    '--theme-primary': theme.primaryColor,
    '--tb-print-scale': String(printGeometry.scale)
  } as React.CSSProperties;

  const measureRef = useRef<HTMLDivElement | null>(null);
  const [measuredState, setMeasuredState] = useState<{ key: string; metrics: MeasuredLayoutMetrics } | null>(null);

  const measureKey = useMemo(() => {
    // Full content signature (not just lengths): a same-length edit must re-measure.
    const blockSig = bodyBlocks
      .map((b) =>
        JSON.stringify([
          b.id,
          b.type,
          b.rawText,
          b.title,
          b.author,
          b.items,
          b.nestedListItems,
          b.startIndex,
          b.tableData,
          b.questionText,
          b.questionNumber,
          b.options,
          b.correctAnswer,
          b.explanation,
          b.hintOrAnswer,
          b.showSolutionByDefault,
          b.calloutType,
          b.calloutStyleId,
          b.statValue,
          b.statLabel,
          b.matchingData,
          b.treeData,
          b.flowChartData,
          b.subtitle,
          b.formulaNotation,
          b.stepNumber,
          b.imageSrc,
          b.imageAlt,
          b.imageCaption,
          b.tocEntries
        ])
      )
      .join('|');
    return [
      config.pageFormat,
      config.pageOrientation || 'portrait',
      config.columnLayout,
      config.fontFamily,
      config.fontSize,
      config.textAlignment,
      config.enableDropCap ? '1' : '0',
      config.enableRunningHeader ? '1' : '0',
      config.enableRunningFooter ? '1' : '0',
      config.showDecorators ? '1' : '0',
      config.tableStyle || 'booktabs',
      config.citationStyle || 'superscript',
      config.showTableOfContents ? '1' : '0',
      config.showTitlePage ? '1' : '0',
      config.titlePageName || '',
      config.backPageEnabled ? '1' : '0',
      config.backPageTitle || '',
      config.backPageText || '',
      config.dividerStyle || 'ornament',
      config.mirrorMargins ? '1' : '0',
      config.hideChapterHeading ? '1' : '0',
      config.layout?.avoidWidows === false ? '0' : '1',
      styleOverrideSignature(config),
      metadata.chapterNumber,
      metadata.chapterTitle,
      metadata.chapterSubtitle || '',
      isTopEpigraph ? firstBlock?.rawText || '' : '',
      blockSig
    ].join('::');
  }, [bodyBlocks, config, metadata.chapterNumber, metadata.chapterTitle, metadata.chapterSubtitle, isTopEpigraph, firstBlock?.rawText]);

  useLayoutEffect(() => {
    if (mode !== 'sheets') return;
    let cancelled = false;

    const runMeasurement = () => {
      if (cancelled) return;
      const root = measureRef.current;
      if (!root) return;

      const runningHeaderEl = root.querySelector('[data-measure-running-header]');
      const runningFooterEl = root.querySelector('[data-measure-running-footer]');
      const chapterHeaderEl = config.hideChapterHeading
        ? null
        : root.querySelector('[data-measure-chapter-header]');

      const runningHeaderH = runningHeaderEl
        ? measureLayoutHeight(runningHeaderEl) + 16 // mb-4
        : 0;
      const runningFooterH = runningFooterEl
        ? measureLayoutHeight(runningFooterEl)
        : 0;
      const innerPageHeight = Math.max(
        300,
        dimensions.height - margins.top - margins.bottom - runningHeaderH - runningFooterH
      );

      const headerHeight = config.hideChapterHeading
        ? 0
        : chapterHeaderEl
        ? measureLayoutHeight(chapterHeaderEl) + 16 // mb-4
        : undefined;

      const blockHeights: Record<string, number> = {};
      const listItemHeights: Record<string, number[]> = {};

      const blockEls = root.querySelectorAll('[data-measure-block]');
      blockEls.forEach((el) => {
        const blockId = el.getAttribute('data-measure-block');
        if (!blockId) return;
        const rectH = Math.ceil(measureLayoutHeight(el));
        if (rectH > 0) {
          blockHeights[blockId] = rectH;
        }
        const itemEls = Array.from(el.querySelectorAll('[data-measure-list-item]')) as Element[];
        if (itemEls.length > 0) {
          listItemHeights[blockId] = itemEls.map((itemEl) =>
            Math.ceil(measureLayoutHeight(itemEl) + 4) // space-y-1 gap
          );
        }
      });

      const nextMetrics: MeasuredLayoutMetrics = {
        headerHeight,
        innerPageHeight,
        blockHeights,
        listItemHeights
      };

      setMeasuredState((prev) => {
        if (prev && prev.key === measureKey && areMetricsEqual(prev.metrics, nextMetrics)) {
          return prev;
        }
        return { key: measureKey, metrics: nextMetrics };
      });
    };

    runMeasurement();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && measureRef.current) {
      resizeObserver = new ResizeObserver(() => {
        if (!cancelled) {
          runMeasurement();
        }
      });
      resizeObserver.observe(measureRef.current);
    }

    const handleFontDone = () => {
      if (!cancelled) {
        runMeasurement();
      }
    };

    if (typeof document !== 'undefined' && document.fonts) {
      if (document.fonts.ready) {
        document.fonts.ready.then(handleFontDone, handleFontDone);
      }
      document.fonts.addEventListener?.('loadingdone', handleFontDone);
      // Only the fonts and characters present in this document are requested.
      loadFontsForElement(measureRef.current).then(handleFontDone, handleFontDone);
    }

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      if (typeof document !== 'undefined' && document.fonts) {
        document.fonts.removeEventListener?.('loadingdone', handleFontDone);
      }
    };
  }, [mode, measureKey, dimensions.height]);

  const activeMetrics = measuredState?.key === measureKey ? measuredState.metrics : undefined;

  // Paginate blocks into clean pages using measured DOM heights when ready
  const pages = useMemo(() => {
    return paginateBlocks(
      bodyBlocks,
      config,
      Boolean(metadata.chapterSubtitle),
      Boolean(isTopEpigraph),
      activeMetrics,
      1,
      blankRectoPage
    );
  }, [bodyBlocks, config, metadata.chapterSubtitle, isTopEpigraph, activeMetrics, blankRectoPage]);

  const totalPages = pages.length;
  // Long chapters render only the pages near the viewport; empty spacers keep
  // scrolling, page numbers and pagination identical to the full document.
  const virtualizing = Boolean(visibleRange && totalPages > 1);
  const rangeStart = virtualizing && visibleRange ? Math.max(1, visibleRange.start) : 1;
  const rangeEnd = virtualizing && visibleRange ? Math.min(totalPages, visibleRange.end) : totalPages;
  const renderedPages = virtualizing
    ? pages.filter((p) => p.pageNumber >= rangeStart && p.pageNumber <= rangeEnd)
    : pages;
  // Screen layout uses gap-8 (32px) between page sheets; print:gap-0 removes it.
  const pagePitch = dimensions.height + 32;
  const topSpacerPx =
    virtualizing && rangeStart > 1 ? Math.max(0, (rangeStart - 1) * pagePitch - 32) : 0;
  const bottomSpacerPx =
    virtualizing && rangeEnd < totalPages ? Math.max(0, (totalPages - rangeEnd) * pagePitch - 32) : 0;
  // A blank page before the chapter does not count in "Page X of Y".
  const lastContentPage = pages.filter((p) => !p.isBlank).slice(-1)[0];
  const totalDisplayPages = lastContentPage?.pageNumber || totalPages;

  // Page number of each heading, used by the table-of-contents block.
  const tocPageMap = useMemo(() => {
    const headingIds = new Set(collectTocEntries(bodyBlocks).map((entry) => entry.blockId));
    const map: Record<string, number> = {};
    if (headingIds.size === 0) return map;
    for (const page of pages) {
      for (const block of page.blocks) {
        const sourceId = block.sourceId || block.id;
        if (headingIds.has(sourceId) && map[sourceId] === undefined) {
          map[sourceId] = page.pageNumber;
        }
      }
    }
    return map;
  }, [pages, bodyBlocks]);

  // The chapter opener (badge, title, subtitle) shows on the first chapter page.
  // A title page or closing page before it does not take the opener.
  const openerPageNumber = useMemo(() => {
    const opener = pages.find((page) => !page.isBlank && !page.blocks.some((b) => isStandalonePageBlock(b)));
    return opener ? opener.pageNumber : 1;
  }, [pages]);

  useEffect(() => {
    onPageCountChange?.(totalPages);
  }, [totalPages, onPageCountChange]);

  // Source blocks for editing: page copies (`-a`, `-b`, `-1`, `-2`) resolve to their full block.
  const sourceById = useMemo(() => {
    const map = new Map<string, ParsedBlock>();
    for (const b of editing?.sourceBlocks || blocks) map.set(b.id, b);
    return map;
  }, [editing?.sourceBlocks, blocks]);

  const [contextMenu, setContextMenu] = useState<{ blockId: string; x: number; y: number } | null>(null);
  /** The block being dragged with its handle, shared by all block shells. */
  const draggingBlockIdRef = useRef<string | null>(null);
  // Read the viewport directly so the menu matches the current layout even after a resize.
  const isDesktopViewport = window.matchMedia('(min-width: 1024px)').matches;
  // Loaded per render so a set saved in the Design panel is listed at once.
  const menuQuickSetState = loadQuickSetState();

  // The right-click menu belongs to the preview only; closing the editor or changing docs closes it.
  useEffect(() => {
    if (!editing) setContextMenu(null);
  }, [editing]);

  const closeContextMenu = () => setContextMenu(null);

  const contextMenuBlock = contextMenu
    ? sourceById.get(contextMenu.blockId) || blocks.find((b) => b.id === contextMenu.blockId) || null
    : null;

  const moveList = editing?.sourceBlocks || blocks;
  const menuBlockIndex = contextMenuBlock
    ? moveList.findIndex((b) => b.id === contextMenuBlock.id)
    : -1;

  const handleMenuEditText = () => {
    if (!contextMenu || !editing) return;
    const id = contextMenu.blockId;
    setContextMenu(null);
    editing.onSelectBlock(id);
    editing.onStartEditBlock(id);
  };

  const handleMenuChangeType = (choice: BlockTypeChoice) => {
    if (!contextMenuBlock || !editing) return;
    const active = document.activeElement as HTMLElement | null;
    if (active && typeof active.blur === 'function') active.blur();
    const overrideKey = contextMenuBlock.overrideKey;
    if (overrideKey) onBlockTypeChoice?.(overrideKey, choice);
    setContextMenu(null);
  };

  const handleMenuStyle = () => {
    if (!contextMenu || !editing) return;
    const id = contextMenu.blockId;
    setContextMenu(null);
    editing.onSelectBlock(id);
    editing.onOpenStyle?.(id);
  };

  const handleMenuMove = (direction: 'up' | 'down') => {
    if (!contextMenu || !editing) return;
    const id = contextMenu.blockId;
    setContextMenu(null);
    editing.onSelectBlock(id);
    editing.onMoveBlockStep?.(id, direction);
  };

  const renderEpigraphBody = (): React.ReactNode => {
    if (!firstBlock) return null;
    const body = (
      <div
        className="mt-3 mx-auto max-w-xl p-3 rounded-lg text-left border-l-4 italic text-xs"
        style={{
          backgroundColor: theme.cardBgColor,
          borderColor: theme.secondaryColor
        }}
      >
        <div className="flex items-start gap-2">
          <Quote className="w-3.5 h-3.5 shrink-0 text-neutral-400 mt-0.5" />
          <div>
            <p className="text-neutral-700 leading-relaxed">
              {firstBlock.rawText}
            </p>
            {firstBlock.author && (
              <p
                className="text-[10px] font-sans font-semibold text-right mt-1 not-italic tracking-wider uppercase"
                style={{ color: theme.primaryColor }}
              >
                — {firstBlock.author}
              </p>
            )}
          </div>
        </div>
      </div>
    );
    if (!editing) return body;
    const sourceBlock = sourceById.get(firstBlock.sourceId || firstBlock.id) || firstBlock;
    return (
      <EditableBlockShell
        pageBlock={firstBlock}
        sourceBlock={sourceBlock}
        editing={editing}
        config={config}
        docStyle={docStyle}
        onOpenContextMenu={(blockId, x, y) => setContextMenu({ blockId, x, y })}
        dragRef={draggingBlockIdRef}
      >
        {body}
      </EditableBlockShell>
    );
  };

  /** Preview block renderer: editable shell when editing is on, plain otherwise. */
  const renderPageBlock = (block: ParsedBlock, idx: number): React.ReactNode => {
    // Title page and closing page are generated from the design settings, not edited in place.
    if (!editing || isStandalonePageBlock(block)) return renderPreviewBlock(block, idx);
    const sourceId = block.sourceId || block.id;
    const sourceBlock = sourceById.get(sourceId);
    return (
      <EditableBlockShell
        pageBlock={block}
        sourceBlock={sourceBlock}
        editing={editing}
        config={config}
        docStyle={docStyle}
        onOpenContextMenu={(blockId, x, y) => setContextMenu({ blockId, x, y })}
        dragRef={draggingBlockIdRef}
      >
        {renderBlock(block, config, docStyle, idx)}
      </EditableBlockShell>
    );
  };

  // Plain block rendering; staging/export renders stay pixel-identical to the preview.
  const renderPreviewBlock = (block: ParsedBlock, idx: number, isFluid = false): React.ReactNode => {
    // The wrapper is layout-free (display: contents) and marks each block for PDF structure tags.
    return (
      <div
        data-block-id={block.sourceId || block.id}
        data-block-type={block.type}
        style={{ display: 'contents' }}
      >
        {renderBlock(block, config, docStyle, idx, isFluid, true, tocPageMap)}
      </div>
    );
  };

  // Fluid Mobile Stream Mode
  if (mode === 'fluid-mobile') {
    return (
      <div
        className="w-full max-w-xl mx-auto rounded-xl p-4 sm:p-6 shadow-sm border border-neutral-200/80 text-neutral-900"
        style={{
          ...cssVars,
          backgroundColor: paperBg,
          fontFamily: bodyFont
        }}
      >
        <header
          className="mb-6 text-center relative border-b pb-5"
          style={{ borderColor: theme.borderColor }}
        >
          <div className="flex items-center justify-center gap-2 mb-2">
            <span
              className="text-[11px] font-bold tracking-[0.2em] uppercase px-2.5 py-0.5 rounded"
              style={{
                color: theme.primaryColor,
                backgroundColor: theme.badgeBg,
                fontFamily: headingFont
              }}
            >
              {metadata.chapterNumber}
            </span>
          </div>

          <h1
            className="text-xl sm:text-2xl font-bold tracking-tight mb-1.5 leading-tight"
            style={{ ...headingToCss(docStyle.chapterTitle), textAlign: 'center' }}
          >
            {metadata.chapterTitle}
          </h1>

          {metadata.chapterSubtitle && (
            <p
              className="text-xs italic text-neutral-600 max-w-md mx-auto font-serif"
              style={{ color: theme.secondaryColor }}
            >
              {metadata.chapterSubtitle}
            </p>
          )}

          {isTopEpigraph && (
            <div
              className="mt-3.5 mx-auto max-w-md p-3 rounded-lg text-left border-l-4 italic text-xs"
              style={{
                backgroundColor: theme.cardBgColor,
                borderColor: theme.secondaryColor
              }}
            >
              <p className="text-neutral-700 leading-relaxed">
                {firstBlock.rawText}
              </p>
              {firstBlock.author && (
                <p
                  className="text-[10px] font-sans font-semibold text-right mt-1 not-italic tracking-wider uppercase"
                  style={{ color: theme.primaryColor }}
                >
                  — {firstBlock.author}
                </p>
              )}
            </div>
          )}
        </header>

        <div className={`w-full space-y-3 tb-body-color ${config.textAlignment === 'justify' ? 'text-justify' : 'text-left'} ${fontSizeClass}`}>
          {bodyBlocks.map((block, idx) => (
            <React.Fragment key={block.id || idx}>
              {renderPreviewBlock(block, idx, true)}
            </React.Fragment>
          ))}
        </div>
      </div>
    );
  }

  const innerSheetWidth = dimensions.width - margins.left - margins.right;
  const twoColMeasureWidth = Math.floor((innerSheetWidth - 28) / 2);
  const pagePadding = `${margins.top}px ${margins.right}px ${margins.bottom}px ${margins.left}px`;

  return (
    <div
      className="flex flex-col items-center gap-8 w-full print:gap-0 print:m-0 print:p-0 print:block"
      data-total-pages={totalPages}
      data-rendered-pages={renderedPages.map((p) => p.pageNumber).join(',')}
    >
      {/* Off-screen DOM Measurement Mirror for Exact Line & Block Heights (Never Printed or PDF-Exported) */}
      <div
        ref={measureRef}
        aria-hidden="true"
        className="textbook-measure-sheet no-print print:hidden fixed top-0 left-[-99999px] pointer-events-none opacity-0 select-none flex flex-col"
        style={{
          ...cssVars,
          width: `${dimensions.width}px`,
          boxSizing: 'border-box',
          padding: pagePadding,
          fontFamily: bodyFont,
          WebkitTextSizeAdjust: 'none',
          textSizeAdjust: 'none'
        }}
      >
        {config.enableRunningHeader && (
          <div
            data-measure-running-header
            className="flex items-center justify-between gap-4 border-b pb-2 pt-0.5 mb-4 uppercase tracking-widest font-sans shrink-0"
            style={{
              fontSize: `${docStyle.header.fontSize}px`,
              color: docStyle.header.color,
              borderColor: docStyle.header.borderColor,
              minHeight: docStyle.header.height > 0 ? `${docStyle.header.height}px` : undefined
            }}
          >
            <span className="font-semibold leading-normal">
              {docStyle.header.text || metadata.chapterNumber}
            </span>
            {docStyle.header.showPageNumber && (
              <span className="font-mono font-bold shrink-0 leading-normal">
                Page 1 of {totalPages}
              </span>
            )}
          </div>
        )}

        <header
          data-measure-chapter-header
          className="mb-4 text-center relative border-b pb-4 shrink-0"
          style={{ borderColor: theme.borderColor }}
        >
          {metadata.chapterNumber.trim() && (
            <div className="flex items-center justify-center gap-3 mb-2">
              {config.showDecorators && (
                <div className="h-[1px] w-14" style={{ backgroundColor: theme.secondaryColor }} />
              )}
              <span
                className="text-xs font-bold tracking-[0.25em] uppercase px-3 py-1 rounded"
                style={{
                  color: theme.badgeText || theme.primaryColor,
                  backgroundColor: theme.badgeBg,
                  fontFamily: headingFont
                }}
              >
                {metadata.chapterNumber}
              </span>
              {config.showDecorators && (
                <div className="h-[1px] w-14" style={{ backgroundColor: theme.secondaryColor }} />
              )}
            </div>
          )}

          <h1
            className="font-bold mb-2"
            style={headingToCss(docStyle.chapterTitle)}
          >
            {metadata.chapterTitle}
          </h1>

          {metadata.chapterSubtitle && (
            <p
              className="text-sm italic text-neutral-600 max-w-2xl mx-auto font-serif"
              style={{ color: theme.secondaryColor }}
            >
              {metadata.chapterSubtitle}
            </p>
          )}

          {isTopEpigraph && (
            <div
              className="mt-3 mx-auto max-w-xl p-3 rounded-lg text-left border-l-4 italic text-xs"
              style={{
                backgroundColor: theme.cardBgColor,
                borderColor: theme.secondaryColor
              }}
            >
              <div className="flex items-start gap-2">
                <Quote className="w-3.5 h-3.5 shrink-0 text-neutral-400 mt-0.5" />
                <div>
                  <p className="text-neutral-700 leading-relaxed">
                    {firstBlock.rawText}
                  </p>
                  {firstBlock.author && (
                    <p
                      className="text-[10px] font-sans font-semibold text-right mt-1 not-italic tracking-wider uppercase"
                      style={{ color: theme.primaryColor }}
                    >
                      — {firstBlock.author}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </header>

        <div
          className={`${
            config.columnLayout === 'two-column'
              ? ''
              : config.columnLayout === 'margin-layout'
              ? 'max-w-2xl mx-auto w-full pl-4 border-l-2 border-neutral-100'
              : 'max-w-2xl mx-auto w-full'
          } ${config.textAlignment === 'justify' ? 'text-justify' : 'text-left'} ${fontSizeClass}`}
          style={config.columnLayout === 'two-column' ? { width: `${twoColMeasureWidth}px` } : undefined}
        >
          {bodyBlocks.map((block, idx) => (
            <div key={block.id || idx} data-measure-block={block.id} className="flow-root">
              {renderBlock(block, config, docStyle, idx, false, false, tocPageMap)}
            </div>
          ))}
        </div>

        {config.enableRunningFooter && (
          <div
            data-measure-running-footer
            className="mt-auto pt-2 pb-0.5 border-t flex items-center justify-between gap-4 leading-normal font-sans shrink-0"
            style={{
              fontSize: `${docStyle.footer.fontSize}px`,
              color: docStyle.footer.color,
              borderColor: docStyle.footer.borderColor,
              minHeight: docStyle.footer.height > 0 ? `${docStyle.footer.height}px` : undefined
            }}
          >
            <span className="leading-normal">
              {(metadata.chapterTitle || '').length > 52
                ? `${metadata.chapterTitle.slice(0, 50).trim()}…`
                : metadata.chapterTitle}
            </span>
            <div className="flex items-center gap-1.5 shrink-0 leading-normal">
              <span aria-hidden="true" className="font-bold leading-none" style={{ color: theme.primaryColor }}>
                •
              </span>
              <span className="font-semibold leading-normal">
                {docStyle.footer.note || 'Textbook Edition'}
              </span>
            </div>
            {docStyle.footer.showPageNumber && (
              <span className="font-mono font-bold shrink-0 leading-normal">1</span>
            )}
          </div>
        )}
      </div>

      {pages.map((page) => {
        const isStandalonePage = page.blocks.some((b) => isStandalonePageBlock(b));
        const isFirstPage = !isStandalonePage && page.pageNumber === openerPageNumber;
        // Facing pages: on even (left-hand) pages the side margins and running bars swap sides.
        const flipSides = Boolean(config.mirrorMargins) && page.pageNumber % 2 === 0;
        const pageSheetPadding = flipSides
          ? `${margins.top}px ${margins.left}px ${margins.bottom}px ${margins.right}px`
          : pagePadding;
        const showOverflowWarning = Boolean(editing && !isStandalonePage && (page.overflowPx || 0) > 1);
        const pageLabel = page.pageLabel ?? String(page.pageNumber);

        // A blank page fills the gap so the next chapter starts on a right-hand page.
        if (page.isBlank) {
          return (
            <div key={`blank-${page.pageNumber}`} data-sheet-wrapper className="w-full flex flex-col items-center gap-2 print:block print:gap-0">
              <div
                className="textbook-page-sheet bg-white rounded-sm shadow-xl shadow-black/10 border border-[#D4D4CC] print:shadow-none! print:border-none!"
                data-blank-page
                data-page-number={page.pageNumber}
                aria-label="Blank page"
                style={{
                  ...cssVars,
                  ...({ '--tb-page-bg': paperBg } as React.CSSProperties),
                  width: `${dimensions.width}px`,
                  minHeight: `${dimensions.height}px`,
                  height: `${dimensions.height}px`,
                  maxHeight: `${dimensions.height}px`,
                  boxSizing: 'border-box',
                  padding: pageSheetPadding,
                  backgroundColor: paperBg
                }}
              >
                <div
                  aria-hidden="true"
                  className="no-print h-full flex items-center justify-center text-center text-[11px] tracking-wide text-neutral-400"
                >
                  Blank page · the chapter starts on a right-hand page
                </div>
              </div>
            </div>
          );
        }

        return (
          <div key={page.pageNumber} data-sheet-wrapper className="w-full flex flex-col items-center gap-2 print:block print:gap-0">
          {showOverflowWarning && (
            <div
              role="status"
              data-page-overflow-warning={page.pageNumber}
              className="no-print w-full max-w-xl rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] font-sans text-amber-900 shadow-xs"
            >
              <strong>Page {page.pageNumber} is full.</strong> Content at the bottom can be cut off. Make the block smaller, or turn on a split rule in the Page tab.
            </div>
          )}
          <div
            className="textbook-page-sheet bg-white rounded-sm shadow-xl shadow-black/10 border border-[#D4D4CC] relative flex flex-col justify-between print:shadow-none! print:border-none!"
            style={{
              ...cssVars,
              ...({ '--tb-page-bg': paperBg, '--tb-page-padding': pageSheetPadding } as React.CSSProperties),
              width: `${dimensions.width}px`,
              minHeight: `${dimensions.height}px`,
              height: `${dimensions.height}px`,
              maxHeight: `${dimensions.height}px`,
              boxSizing: 'border-box',
              padding: pageSheetPadding,
              backgroundColor: paperBg,
              color: docStyle.bodyTextColor,
              fontFamily: bodyFont,
              overflow: 'hidden',
              position: 'relative',
              WebkitTextSizeAdjust: 'none',
              textSizeAdjust: 'none'
            }}
          >
            <WatermarkLayer style={docStyle} headingFont={headingFont} />

            {/* Top Running Header */}
            {config.enableRunningHeader && !isStandalonePage && (() => {
              const autoLabel = isFirstPage
                ? metadata.chapterNumber
                : `${metadata.chapterNumber} • ${metadata.chapterTitle}`;
              const headerLabel = docStyle.header.text || autoLabel;
              const safeHeaderLabel =
                headerLabel.length > 62 ? `${headerLabel.slice(0, 60).trim()}…` : headerLabel;
              return (
                <div
                  className={`relative flex items-center justify-between gap-4 border-b pb-2 pt-0.5 mb-4 leading-normal uppercase tracking-widest font-sans shrink-0 ${flipSides ? 'flex-row-reverse' : ''}`}
                  style={{
                    fontSize: `${docStyle.header.fontSize}px`,
                    color: docStyle.header.color,
                    borderColor: docStyle.header.borderColor,
                    minHeight: docStyle.header.height > 0 ? `${docStyle.header.height}px` : undefined
                  }}
                >
                  <span className="font-semibold leading-normal">
                    {safeHeaderLabel}
                  </span>
                  {docStyle.header.showPageNumber && (
                    <span className="font-mono font-bold shrink-0 leading-normal">
                      Page {pageLabel} of {totalDisplayPages}
                    </span>
                  )}
                </div>
              );
            })()}

            {/* Page Content Stream */}
            <div
              className={`relative flex-1 flex flex-col min-h-0 ${
                editing ? 'overflow-visible' : 'overflow-hidden'
              }`}
            >
              {/* Chapter Opener (Only on First Page) */}
              {isFirstPage && !config.hideChapterHeading && (() => {
                const metaEditing = editing?.editingMeta || null;
                const badgeStyle: React.CSSProperties = {
                  color: theme.badgeText || theme.primaryColor,
                  backgroundColor: theme.badgeBg,
                  fontFamily: headingFont
                };
                const metaClick = (field: EditableMetaField) =>
                  editing
                    ? (e: React.MouseEvent) => {
                        e.stopPropagation();
                        editing.onStartEditMeta(field);
                      }
                    : undefined;
                return (
                  <header
                    className="mb-4 text-center relative border-b pb-4 shrink-0"
                    style={{ borderColor: theme.borderColor }}
                  >
                    {/* Chapter Badge */}
                    {(metadata.chapterNumber.trim() || (editing && metaEditing === 'chapterNumber')) && (
                    <div className="flex items-center justify-center gap-3 mb-2">
                      {config.showDecorators && (
                        <div className="h-[1px] w-14" style={{ backgroundColor: theme.secondaryColor }} />
                      )}
                      {editing && metaEditing === 'chapterNumber' ? (
                        <span
                          className="relative inline-block text-xs font-bold tracking-[0.25em] uppercase px-3 py-1 rounded"
                          style={badgeStyle}
                          data-meta-editing="true"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <EditableText
                            value={metadata.chapterNumber}
                            onChange={(v) => editing.onCommitMeta({ chapterNumber: v })}
                            onDone={editing.onEndEditMeta}
                            singleLine
                            placeholder="CHAPTER"
                            ariaLabel="Edit chapter label"
                            className="min-w-[72px] text-center"
                            style={badgeStyle}
                          />
                        </span>
                      ) : (
                        <span
                          className={`text-xs font-bold tracking-[0.25em] uppercase px-3 py-1 rounded ${
                            editing ? 'cursor-text hover:ring-1 hover:ring-sky-300' : ''
                          }`}
                          style={badgeStyle}
                          onClick={metaClick('chapterNumber')}
                          title={editing ? 'Edit chapter label' : undefined}
                        >
                          {metadata.chapterNumber}
                        </span>
                      )}
                      {config.showDecorators && (
                        <div className="h-[1px] w-14" style={{ backgroundColor: theme.secondaryColor }} />
                      )}
                    </div>
                    )}

                    {/* Chapter Main Title */}
                    {editing && metaEditing === 'chapterTitle' ? (
                      <div className="relative" data-meta-editing="true" onClick={(e) => e.stopPropagation()}>
                        <EditableText
                          as="h1"
                          value={metadata.chapterTitle}
                          onChange={(v) => editing.onCommitMeta({ chapterTitle: v })}
                          onDone={editing.onEndEditMeta}
                          singleLine
                          placeholder="Chapter title"
                          ariaLabel="Edit chapter title"
                          className="font-bold mb-2 w-full"
                          style={headingToCss(docStyle.chapterTitle)}
                        />
                      </div>
                    ) : (
                      <h1
                        className={`font-bold mb-2 ${
                          editing ? 'cursor-text hover:ring-1 hover:ring-sky-300 rounded' : ''
                        }`}
                        style={headingToCss(docStyle.chapterTitle)}
                        onClick={metaClick('chapterTitle')}
                        title={editing ? 'Edit chapter title' : undefined}
                      >
                        {metadata.chapterTitle}
                      </h1>
                    )}

                    {/* Subtitle */}
                    {editing && metaEditing === 'chapterSubtitle' ? (
                      <div className="relative max-w-2xl mx-auto" data-meta-editing="true" onClick={(e) => e.stopPropagation()}>
                        <EditableText
                          as="p"
                          value={metadata.chapterSubtitle || ''}
                          onChange={(v) => editing.onCommitMeta({ chapterSubtitle: v })}
                          onDone={editing.onEndEditMeta}
                          singleLine
                          placeholder="Add a subtitle"
                          ariaLabel="Edit chapter subtitle"
                          className="text-sm italic text-neutral-600 w-full"
                          style={{ color: theme.secondaryColor }}
                        />
                      </div>
                    ) : metadata.chapterSubtitle ? (
                      <p
                        className={`text-sm italic text-neutral-600 max-w-2xl mx-auto font-serif ${
                          editing ? 'cursor-text hover:ring-1 hover:ring-sky-300 rounded' : ''
                        }`}
                        style={{ color: theme.secondaryColor }}
                        onClick={metaClick('chapterSubtitle')}
                        title={editing ? 'Edit subtitle' : undefined}
                      >
                        {metadata.chapterSubtitle}
                      </p>
                    ) : editing ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          editing.onStartEditMeta('chapterSubtitle');
                        }}
                        className="no-print print:hidden text-[11px] font-sans text-neutral-400 hover:text-neutral-700 underline decoration-dotted cursor-pointer"
                      >
                        + Add subtitle
                      </button>
                    ) : null}

                    {/* Top Epigraph / Quote */}
                    {isTopEpigraph && renderEpigraphBody()}
                  </header>
                );
              })()}

              {/* Main Content Flow for this page */}
              <div
                className={`w-full flex-1 ${
                  editing ? 'overflow-visible' : 'overflow-hidden'
                } ${
                  config.columnLayout === 'two-column'
                    ? isStandalonePage
                      ? 'max-w-2xl mx-auto'
                      : 'columns-2 gap-7'
                    : config.columnLayout === 'margin-layout'
                    ? isStandalonePage
                      ? 'max-w-2xl mx-auto'
                      : 'max-w-2xl mx-auto pl-4 border-l-2 border-neutral-100'
                    : 'max-w-2xl mx-auto'
                } ${config.textAlignment === 'justify' ? 'text-justify' : 'text-left'} ${fontSizeClass}`}
              >
                {page.blocks.map((block, idx) => {
                  const globalIdx = isFirstPage ? idx : idx + 10;
                  return (
                    <React.Fragment key={block.id || idx}>
                      {renderPageBlock(block, globalIdx)}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            {/* Bottom Running Footer */}
            {config.enableRunningFooter && !isStandalonePage && (() => {
              const titleText = metadata.chapterTitle || '';
              const safeFooterTitle =
                titleText.length > 52 ? `${titleText.slice(0, 50).trim()}…` : titleText;
              return (
                <div
                  className={`relative mt-auto pt-2 pb-0.5 border-t flex items-center justify-between gap-4 leading-normal font-sans shrink-0 ${flipSides ? 'flex-row-reverse' : ''}`}
                  style={{
                    fontSize: `${docStyle.footer.fontSize}px`,
                    color: docStyle.footer.color,
                    borderColor: docStyle.footer.borderColor,
                    minHeight: docStyle.footer.height > 0 ? `${docStyle.footer.height}px` : undefined
                  }}
                >
                  <span className="leading-normal">{safeFooterTitle}</span>
                  <div className="flex items-center gap-1.5 shrink-0 leading-normal">
                    <span aria-hidden="true" className="font-bold leading-none" style={{ color: theme.primaryColor }}>
                      •
                    </span>
                    <span className="font-semibold leading-normal">
                      {docStyle.footer.note || 'Textbook Edition'}
                    </span>
                  </div>
                  {docStyle.footer.showPageNumber && (
                    <span className="font-mono font-bold shrink-0 leading-normal">{page.pageLabel ?? page.pageNumber}</span>
                  )}
                </div>
              );
            })()}
          </div>
          </div>
        );
      })}

      {editing && contextMenu && contextMenuBlock && (
        <BlockContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          block={contextMenuBlock}
          boxMenu={boxMenu || []}
          onEditText={handleMenuEditText}
          onChangeType={handleMenuChangeType}
          onStyle={handleMenuStyle}
          showMove={Boolean(editing.onMoveBlockStep)}
          canMoveUp={menuBlockIndex > 0}
          canMoveDown={menuBlockIndex >= 0 && menuBlockIndex < moveList.length - 1}
          onMoveUp={() => handleMenuMove('up')}
          onMoveDown={() => handleMenuMove('down')}
          showStyle={!isDesktopViewport}
          quickSets={menuQuickSetState.sets}
          activeQuickSetId={menuQuickSetState.activeId}
          onApplyQuickSet={(set) => editing?.onApplyQuickSet?.(set)}
          onClose={closeContextMenu}
        />
      )}
    </div>
  );
};

/** Figure picture with a clear note when the image data is not available. */
const BlockImage: React.FC<{ src: string; alt: string; borderColor: string }> = ({
  src,
  alt,
  borderColor
}) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed) {
    return (
      <div
        data-image-missing
        className="mx-auto my-3 max-w-sm rounded border border-dashed px-4 py-6 text-center text-[11px] text-neutral-500 font-sans"
        style={{ borderColor }}
      >
        This image could not load{alt ? `: ${alt}` : ''}. Open the backup file that has this image.
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      className="inline-block max-w-full h-auto rounded-sm border"
      style={{ borderColor }}
    />
  );
};

function renderDropCapRichText(
  text: string,
  theme: typeof THEMES['oxford-classic'],
  headingFont: string,
  citationStyle: CitationStyle | string = 'superscript'
): React.ReactNode {
  const trimmed = (text || '').trimStart();
  const plainMatch = trimmed.match(/^([A-Za-z])([\s\S]*)$/);
  const boldMatch = !plainMatch ? trimmed.match(/^\*\*([A-Za-z])([\s\S]*)$/) : null;

  let firstChar: string | null = null;
  let restText = trimmed;

  if (plainMatch) {
    firstChar = plainMatch[1];
    restText = plainMatch[2];
  } else if (boldMatch) {
    firstChar = boldMatch[1];
    restText = `**${boldMatch[2]}`;
  }

  if (!firstChar) {
    return renderRichText(text, theme, citationStyle);
  }

  return (
    <>
      <span
        data-drop-cap="true"
        className="float-left font-bold leading-[0.82] mr-[0.12em] mt-[0.06em] select-text"
        style={{
          fontSize: '3.1em',
          color: theme.primaryColor,
          fontFamily: headingFont
        }}
      >
        {firstChar}
      </span>
      {renderRichText(restText, theme, citationStyle)}
    </>
  );
}

function renderRichText(
  text: string,
  theme: typeof THEMES['oxford-classic'],
  citationStyle: CitationStyle | string = 'superscript'
): React.ReactNode {
  if (!text) return null;

  // Sanitize inline LaTeX units, math symbols, unescaped backslashes and source tags
  const cleanInput = sanitizeInlineText(text);

  // Splits text by tokens: markdown links [label](url), inline math $...$, **bold**, *italic*, `code`, ==mark==, citations [1] or [1, 2] or 【1†source】
  const tokens = cleanInput.split(/(\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)|\$[^$\n]{1,200}\$|\*\*.*?\*\*|\*.*?\*|`.*?`|==.*?==|\[\^?\d+(?:[,\-–\s]+\d+)*\]|【\d+(?::\d+)?†source】|\[citation needed\])/g);

  return tokens.flatMap((part, i) => {
    if (!part) return [];

    // Inline math: $x^2 + y^2 = r^2$
    const inlineMath = part.match(/^\$([^$\n]+)\$$/);
    if (inlineMath && /[A-Za-z0-9\\^_{}]/.test(inlineMath[1]) && !/^\s|\s$/.test(inlineMath[1])) {
      return [<MathExpression key={i} source={inlineMath[1]} className="mx-0.5 align-baseline" />];
    }

    // Markdown link [label](https://...)
    const mdLinkMatch = part.match(/^\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)$/);
    if (mdLinkMatch) {
      return (
        <a
          key={i}
          href={mdLinkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-dotted underline-offset-2 font-medium hover:opacity-80 transition-opacity"
          style={{ color: theme.primaryColor }}
          title={mdLinkMatch[2]}
        >
          {mdLinkMatch[1]}
        </a>
      );
    }

    // Citations [1], [2], [1-3], [^1], 【1†source】, [citation needed]
    const citeMatch = part.match(/^\[\^?(\d+(?:[,\-–\s]+\d+)*)\]$/) || part.match(/^【(\d+(?::\d+)?)†source】$/) || (part === '[citation needed]' ? ['', 'ref'] : null);
    if (citeMatch) {
      if (citationStyle === 'hidden') {
        return null;
      }
      const citeNum = citeMatch[1];
      // The first number of [2,3] or [1-3] is the link target in the references list.
      const firstNumber = citeNum.match(/\d+/)?.[0];
      const href = firstNumber ? `#ref-${firstNumber}` : null;
      const withLink = (node: React.ReactNode, title: string) =>
        href ? (
          <a
            key={i}
            href={href}
            title={title}
            className="no-underline cursor-pointer"
            style={{ color: 'inherit' }}
          >
            {node}
          </a>
        ) : (
          <React.Fragment key={i}>{node}</React.Fragment>
        );
      if (citationStyle === 'pill') {
        return withLink(
          <span
            className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded text-[9px] font-mono font-bold uppercase tracking-wider select-none align-baseline border shadow-2xs"
            style={{
              backgroundColor: theme.badgeBg,
              color: theme.primaryColor,
              borderColor: `${theme.borderColor}80`
            }}
          >
            {citeNum}
          </span>,
          `Citation [${citeNum}]`
        );
      }
      if (citationStyle === 'bracket') {
        return withLink(
          <span
            className="font-mono text-[0.88em] font-semibold px-0.5 mx-0.5 select-none opacity-80"
            style={{ color: theme.primaryColor }}
          >
            [{citeNum}]
          </span>,
          `Citation [${citeNum}]`
        );
      }
      // Default: Elegant Scholarly Superscript
      return withLink(
        <sup
          className="inline-block text-[0.72em] font-sans font-bold leading-none px-0.5 mx-0.5 rounded select-none cursor-default align-super transition-colors hover:opacity-100 opacity-90"
          style={{
            color: theme.primaryColor,
            backgroundColor: `${theme.badgeBg}`
          }}
        >
          [{citeNum}]
        </sup>,
        `Citation reference [${citeNum}]`
      );
    }

    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={i} className="font-bold text-neutral-950">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
      return (
        <em key={i} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={i}
          className="px-1 py-0.5 rounded text-[0.88em] font-mono border"
          style={{
            backgroundColor: `${theme.cardBgColor}ee`,
            borderColor: `${theme.borderColor}80`,
            color: theme.primaryColor
          }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('==') && part.endsWith('==') && part.length >= 4) {
      return (
        <mark
          key={i}
          className="px-1 py-0.5 rounded font-medium"
          style={{
            backgroundColor: `${theme.badgeBg}`,
            color: theme.badgeText || theme.primaryColor
          }}
        >
          {part.slice(2, -2)}
        </mark>
      );
    }
    return part;
  });
}

/** Reference entry text with clickable web links. */
function renderReferenceText(
  text: string,
  theme: typeof THEMES['oxford-classic']
): React.ReactNode {
  return splitReferenceLinks(text).map((part, i) =>
    part.type === 'link' ? (
      <a
        key={i}
        href={part.value}
        target="_blank"
        rel="noopener noreferrer"
        className="underline decoration-dotted underline-offset-2 break-words hover:opacity-80"
        style={{ color: theme.primaryColor }}
      >
        {part.value}
      </a>
    ) : (
      <React.Fragment key={i}>{part.value}</React.Fragment>
    )
  );
}

const McqQuestionCard: React.FC<{
  block: ParsedBlock;
  theme: typeof THEMES['oxford-classic'];
  headingFont: string;
  citationStyle?: CitationStyle;
  isMobileFluid?: boolean;
}> = ({ block, theme, headingFont, citationStyle = 'superscript', isMobileFluid = false }) => {
  const options = block.options || [];
  const hasAnswer = Boolean(block.correctAnswer || block.explanation || options.some((o) => o.isCorrect));

  return (
    <div
      className="my-3.5 p-3.5 rounded-sm border shadow-xs text-xs [break-inside:avoid] transition-all"
      style={{
        backgroundColor: theme.cardBgColor,
        borderColor: `${theme.borderColor}b0`
      }}
    >
      {/* Header bar */}
      <div
        className="flex items-center justify-between pb-2 mb-2.5 border-b"
        style={{ borderColor: `${theme.borderColor}60` }}
      >
        <div className="flex items-center gap-2">
          <span
            className="px-2 py-0.5 rounded text-[10.5px] font-mono font-bold uppercase tracking-wider"
            style={{
              backgroundColor: theme.badgeBg,
              color: theme.primaryColor
            }}
          >
            {block.questionNumber || 'MCQ'}
          </span>
          <span
            className="text-[10px] uppercase tracking-wider font-bold font-sans"
            style={{ color: theme.secondaryColor }}
          >
            Review Assessment
          </span>
        </div>

        {hasAnswer && (
          <span
            className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded"
            style={{ backgroundColor: `${theme.primaryColor}15`, color: theme.primaryColor }}
          >
            Answer key
          </span>
        )}
      </div>

      {/* Question Stem */}
      <div
        className={`font-medium ${isMobileFluid ? 'text-[12.5px] sm:text-[13px]' : 'text-[13px]'} leading-relaxed mb-3 text-neutral-900`}
        style={{ fontFamily: headingFont }}
      >
        {renderRichText(block.questionText || block.rawText, theme, citationStyle)}
      </div>

      {/* Options List */}
      <div className="space-y-1.5 font-sans">
        {options.map((opt) => {
          const isCorrect = Boolean(
            opt.isCorrect ||
              (block.correctAnswer && block.correctAnswer.toUpperCase() === opt.letter.toUpperCase())
          );

          const optionStyle: React.CSSProperties = isCorrect
            ? {
                backgroundColor: '#ecfdf5',
                borderColor: '#10b981',
                color: '#064e3b'
              }
            : {
                backgroundColor: `${theme.bgColor}`,
                borderColor: `${theme.borderColor}80`,
                color: '#262626'
              };
          const badgeStyle: React.CSSProperties = isCorrect
            ? {
                backgroundColor: '#10b981',
                color: '#ffffff'
              }
            : {
                backgroundColor: `${theme.borderColor}50`,
                color: theme.primaryColor
              };

          return (
            <div
              key={opt.letter}
              className="flex items-start gap-2.5 p-2 rounded-sm border"
              style={optionStyle}
            >
              <div
                className="w-5 h-5 rounded-full flex items-center justify-center font-mono font-bold text-[10.5px] shrink-0 mt-0.5"
                style={badgeStyle}
              >
                {opt.letter}
              </div>
              <div className={`flex-1 ${isMobileFluid ? 'text-[11.5px] sm:text-[12px]' : 'text-[12px]'} leading-relaxed pt-0.5`}>
                {renderRichText(opt.text, theme, citationStyle)}
              </div>
              {isCorrect && (
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded shrink-0 flex items-center gap-1">
                  <Check className="w-3 h-3" /> Correct
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Answer & Explanation Box: always part of the page, so preview and PDF carry the same words */}
      {hasAnswer && (
        <div
          className="mt-3 p-2.5 rounded-sm border text-[11px] leading-relaxed block"
          style={{
            backgroundColor: `${theme.badgeBg}80`,
            borderColor: `${theme.borderColor}`
          }}
        >
          <div className="flex items-center gap-1.5 font-bold font-sans uppercase tracking-wider text-[9.5px] mb-1 text-emerald-800">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>
              Official Answer: Option{' '}
              {block.correctAnswer || options.find((o) => o.isCorrect)?.letter || 'Key'}
            </span>
          </div>
          {block.explanation && (
            <div className="text-neutral-700 font-serif italic">
              {renderRichText(block.explanation, theme, citationStyle)}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const OpenQuestionCard: React.FC<{
  block: ParsedBlock;
  theme: typeof THEMES['oxford-classic'];
  headingFont: string;
  citationStyle?: CitationStyle;
}> = ({ block, theme, headingFont, citationStyle = 'superscript' }) => {
  return (
    <div
      className="my-3.5 p-3 rounded-sm border shadow-xs text-xs [break-inside:avoid]"
      style={{
        backgroundColor: theme.cardBgColor,
        borderColor: `${theme.borderColor}a0`
      }}
    >
      <div
        className="flex items-center gap-1.5 pb-1.5 mb-2 border-b"
        style={{ borderColor: `${theme.borderColor}60` }}
      >
        <HelpCircle className="w-3.5 h-3.5 shrink-0" style={{ color: theme.primaryColor }} />
        <span
          className="text-[11px] font-bold uppercase tracking-wider font-sans"
          style={{ color: theme.primaryColor }}
        >
          {block.questionNumber || 'Review Problem'}
        </span>
        <span className="text-[9.5px] text-neutral-400 uppercase tracking-wider font-mono ml-auto">
          Analytical Inquiry
        </span>
      </div>

      <div
        className="font-medium text-[12.5px] leading-relaxed text-neutral-900 mb-2 font-serif"
        style={{ fontFamily: headingFont }}
      >
        {renderRichText(block.questionText || block.rawText, theme, citationStyle)}
      </div>

      {block.hintOrAnswer && (
        <div
          className="mt-2 p-2 rounded border text-[11px] text-neutral-700 font-serif italic bg-white/60"
          style={{ borderColor: `${theme.borderColor}80` }}
        >
          <span className="font-sans font-bold text-[9.5px] uppercase tracking-wider not-italic block mb-0.5 text-neutral-500">
            Guiding Rationale & Solution Points
          </span>
          {renderRichText(block.hintOrAnswer, theme, citationStyle)}
        </div>
      )}
    </div>
  );
};

const AnswerKeyEntryCard: React.FC<{
  block: ParsedBlock;
  theme: typeof THEMES['oxford-classic'];
  citationStyle?: CitationStyle;
  isMobileFluid?: boolean;
}> = ({ block, theme, citationStyle = 'superscript', isMobileFluid = false }) => {
  return (
    <div
      className="my-2 p-2.5 rounded-sm border text-xs [break-inside:avoid]"
      style={{
        backgroundColor: theme.cardBgColor,
        borderColor: `${theme.borderColor}90`
      }}
    >
      <div className="flex items-center flex-wrap gap-2 mb-1">
        <span
          className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider shrink-0"
          style={{
            backgroundColor: theme.badgeBg,
            color: theme.primaryColor
          }}
        >
          {block.questionNumber || 'Question'}
        </span>
        <div className={`font-sans font-semibold ${isMobileFluid ? 'text-[11px] sm:text-[11.5px]' : 'text-[11.5px]'} text-emerald-800 flex items-center gap-1.5`}>
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>Correct Answer: {renderRichText(block.rawText, theme, citationStyle)}</span>
        </div>
      </div>
      {block.explanation && (
        <div className={`text-neutral-700 font-serif ${isMobileFluid ? 'text-[11px] sm:text-[11.5px]' : 'text-[11.5px]'} leading-relaxed pl-0.5`}>
          <span className="font-sans font-semibold text-neutral-600 not-italic mr-1">Explanation:</span>
          {renderRichText(block.explanation, theme, citationStyle)}
        </div>
      )}
    </div>
  );
};

const TextbookTableCard: React.FC<{
  block: ParsedBlock;
  theme: typeof THEMES['oxford-classic'];
  headingFont: string;
  tableStyle?: 'booktabs' | 'striped' | 'minimal';
  citationStyle?: CitationStyle;
  isMobileFluid?: boolean;
}> = ({ block, theme, headingFont, tableStyle = 'booktabs', citationStyle = 'superscript', isMobileFluid = false }) => {
  const tableData = block.tableData;
  if (!tableData) return null;

  const caption = tableData.caption || block.title;
  const headers = tableData.headers || [];
  const rows = tableData.rows || [];
  const alignments = tableData.alignments || [];

  const isBooktabs = tableStyle === 'booktabs';
  const isStriped = tableStyle === 'striped';
  const isKeyValueMatrix = Boolean(tableData.isKeyValueMatrix);
  const colCount = Math.max(headers.length, rows[0]?.length || 0, 1);
  const colWidths =
    tableData.columnWidths && tableData.columnWidths.length === colCount
      ? tableData.columnWidths
      : Array.from({ length: colCount }, () => 100 / colCount);

  return (
    <div
      className={`my-4 [break-inside:avoid] text-xs w-full`}
      style={{
        columnSpan: colCount >= 3 ? 'all' : undefined,
        WebkitColumnSpan: colCount >= 3 ? 'all' : undefined
      }}
    >
      {/* Table Caption Header */}
      {caption && (
        <div className="flex items-center justify-between gap-2 mb-1.5 px-0.5">
          <div className="flex items-center gap-1.5">
            <span
              className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider"
              style={{
                backgroundColor: theme.badgeBg,
                color: theme.primaryColor
              }}
            >
              Table
            </span>
            <span
              className="text-[12px] font-bold tracking-tight font-serif"
              style={{ fontFamily: headingFont, color: theme.primaryColor }}
            >
              {caption.replace(/^Table\s*[\d\.]*[:\-–]?\s*/i, '')}
            </span>
          </div>
        </div>
      )}

      {/* Table Canvas with configurable book typography rules - NO scrollbars, clean text wrapping */}
      <div
        className={`w-full overflow-visible ${
          isBooktabs ? 'border-none' : 'rounded-sm border shadow-xs'
        }`}
        style={{
          borderColor: isBooktabs ? 'transparent' : `${theme.borderColor}b0`,
          backgroundColor: isBooktabs ? 'transparent' : '#ffffff'
        }}
      >
        <table
          className="w-full text-left border-collapse table-fixed"
          style={
            isBooktabs
              ? {
                  borderTop: `2px solid ${theme.primaryColor}`,
                  borderBottom: `2px solid ${theme.primaryColor}`
                }
              : undefined
          }
        >
          {headers.length > 0 && (
            <thead>
              <tr
                style={{
                  backgroundColor: isBooktabs ? 'transparent' : `${theme.cardBgColor}`,
                  borderBottom: `1.5px solid ${isBooktabs ? theme.primaryColor : theme.borderColor}`
                }}
              >
                {headers.map((h, hIdx) => {
                  const align = alignments[hIdx] || 'left';
                  return (
                    <th
                      key={hIdx}
                      className={`px-2 py-1.5 ${isMobileFluid ? 'text-[10px] sm:text-[10.5px]' : 'text-[10.5px]'} font-bold uppercase tracking-wider break-words hyphens-auto [overflow-wrap:anywhere] ${
                        align === 'center'
                          ? 'text-center'
                          : align === 'right'
                          ? 'text-right'
                          : 'text-left'
                      }`}
                      style={{
                        width: `${colWidths[hIdx]}%`,
                        color: theme.primaryColor,
                        borderRight:
                          !isBooktabs && hIdx < headers.length - 1
                            ? `1px solid ${theme.borderColor}40`
                            : 'none'
                      }}
                    >
                      {renderRichText(h, theme, citationStyle)}
                    </th>
                  );
                })}
              </tr>
            </thead>
          )}
          <tbody>
            {rows.map((row, rIdx) => {
              const isEven = rIdx % 2 === 0;
              const rowBg = isStriped
                ? isEven
                  ? '#ffffff'
                  : `${theme.badgeBg}35`
                : isBooktabs
                ? 'transparent'
                : isEven
                ? '#ffffff'
                : `${theme.badgeBg}20`;

              return (
                <tr
                  key={rIdx}
                  className="transition-colors hover:bg-neutral-50/50"
                  style={{
                    backgroundColor: rowBg,
                    borderBottom:
                      rIdx < rows.length - 1
                        ? `1px solid ${theme.borderColor}40`
                        : isBooktabs
                        ? 'none'
                        : `1.5px solid ${theme.borderColor}90`
                  }}
                >
                  {row.map((cell, cIdx) => {
                    const align = alignments[cIdx] || 'left';
                    const isKeyCell = isKeyValueMatrix && cIdx === 0;
                    return (
                      <td
                        key={cIdx}
                        className={`px-2.5 py-2 ${isMobileFluid ? 'text-[10.5px] sm:text-[11px]' : 'text-[11px]'} leading-relaxed font-serif break-words hyphens-auto [overflow-wrap:anywhere] ${
                          isKeyCell ? 'font-semibold text-neutral-900' : 'text-neutral-800'
                        } ${
                          align === 'center'
                            ? 'text-center'
                            : align === 'right'
                            ? 'text-right'
                            : 'text-left'
                        }`}
                        style={{
                          width: `${colWidths[cIdx]}%`,
                          color: isKeyCell ? theme.primaryColor : undefined,
                          borderRight:
                            !isBooktabs && cIdx < row.length - 1
                              ? `1px solid ${theme.borderColor}30`
                              : 'none'
                        }}
                      >
                        {renderRichText(cell, theme, citationStyle)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const MatchingQuestionCard: React.FC<{
  block: ParsedBlock;
  theme: typeof THEMES['oxford-classic'];
  headingFont: string;
  citationStyle?: CitationStyle;
  isMobileFluid?: boolean;
}> = ({ block, theme, headingFont, citationStyle = 'superscript', isMobileFluid = false }) => {
  const matchingData = block.matchingData;
  if (!matchingData) return null;

  const {
    instruction,
    leftColumnTitle,
    rightColumnTitle,
    leftItems,
    rightItems,
    solutions,
    explanation
  } = matchingData;

  const hasSolution = solutions.length > 0 || Boolean(explanation);

  return (
    <div
      className={`my-4 ${isMobileFluid ? 'p-3.5 sm:p-4' : 'p-4'} rounded-sm border shadow-xs text-xs [break-inside:avoid] transition-all`}
      style={{
        backgroundColor: theme.cardBgColor,
        borderColor: `${theme.borderColor}b0`
      }}
    >
      {/* Header bar */}
      <div
        className="flex items-center justify-between pb-2 mb-2.5 border-b"
        style={{ borderColor: `${theme.borderColor}60` }}
      >
        <div className="flex items-center gap-2">
          <span
            className="px-2 py-0.5 rounded text-[10.5px] font-mono font-bold uppercase tracking-wider"
            style={{
              backgroundColor: theme.badgeBg,
              color: theme.primaryColor
            }}
          >
            {block.questionNumber || 'MATCHING'}
          </span>
          <span
            className="text-[10px] uppercase tracking-wider font-bold font-sans"
            style={{ color: theme.secondaryColor }}
          >
            Relational Association
          </span>
        </div>

        {hasSolution && (
          <span
            className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded"
            style={{ backgroundColor: `${theme.primaryColor}15`, color: theme.primaryColor }}
          >
            Answer key
          </span>
        )}
      </div>

      {/* Instruction */}
      {instruction && (
        <div
          className={`font-medium ${isMobileFluid ? 'text-[12px] sm:text-[12.5px]' : 'text-[12.5px]'} leading-relaxed text-neutral-900 mb-3 font-serif`}
          style={{ fontFamily: headingFont }}
        >
          {renderRichText(instruction, theme, citationStyle)}
        </div>
      )}

      {/* Two Column Matching Layout (static page content) */}
      <div className={`grid ${isMobileFluid ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-2'} gap-3 mb-3`}>
        {/* Left Column (Items / Premises) */}
        <div className="space-y-2">
          <div
            className="text-[10.5px] font-bold uppercase tracking-wider pb-1 border-b text-neutral-600 font-sans"
            style={{ borderColor: `${theme.borderColor}60` }}
          >
            {leftColumnTitle || 'Column A'}
          </div>
          <div className="space-y-1.5">
            {leftItems.map((item) => {
              const sol = solutions.find((s) => s.leftId === item.id);
              return (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-2 p-2 rounded-sm border"
                  style={{
                    backgroundColor: '#ffffff',
                    borderColor: `${theme.borderColor}70`
                  }}
                >
                  <div className="flex items-start gap-2 flex-1">
                    <span
                      className="w-5 h-5 rounded-full flex items-center justify-center font-mono font-bold text-[10.5px] shrink-0 mt-0.5"
                      style={{
                        backgroundColor: `${theme.borderColor}50`,
                        color: theme.primaryColor
                      }}
                    >
                      {item.id}
                    </span>
                    <span className={`${isMobileFluid ? 'text-[11.5px] sm:text-[12px]' : 'text-[12px]'} leading-snug font-serif text-neutral-800 pt-0.5`}>
                      {renderRichText(item.text, theme, citationStyle)}
                    </span>
                  </div>

                  {sol && (
                    <div className="shrink-0 flex items-center gap-1 font-mono font-bold text-[10px] px-1.5 py-0.5 rounded bg-neutral-200 text-neutral-800">
                      <span>➔</span>
                      <span>{sol.rightId}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column (Definitions / Responses) */}
        <div className="space-y-2">
          <div
            className="text-[10.5px] font-bold uppercase tracking-wider pb-1 border-b text-neutral-600 font-sans"
            style={{ borderColor: `${theme.borderColor}60` }}
          >
            {rightColumnTitle || 'Column B'}
          </div>
          <div className="space-y-1.5">
            {rightItems.map((item) => {
              const linkedLeftIds = solutions
                .filter((s) => s.rightId === item.id)
                .map((s) => s.leftId);
              return (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-2 p-2 rounded-sm border"
                  style={{
                    backgroundColor: '#ffffff',
                    borderColor:
                      linkedLeftIds.length > 0
                        ? `${theme.primaryColor}80`
                        : `${theme.borderColor}70`
                  }}
                >
                  <div className="flex items-start gap-2 flex-1">
                    <span
                      className="w-5 h-5 rounded-full flex items-center justify-center font-mono font-bold text-[10.5px] shrink-0 mt-0.5"
                      style={{
                        backgroundColor:
                          linkedLeftIds.length > 0 ? theme.primaryColor : `${theme.borderColor}50`,
                        color: linkedLeftIds.length > 0 ? '#ffffff' : theme.primaryColor
                      }}
                    >
                      {item.id}
                    </span>
                    <span className={`${isMobileFluid ? 'text-[11.5px] sm:text-[12px]' : 'text-[12px]'} leading-snug font-serif text-neutral-800 pt-0.5`}>
                      {renderRichText(item.text, theme, citationStyle)}
                    </span>
                  </div>

                  {linkedLeftIds.length > 0 && (
                    <div className="shrink-0 flex items-center gap-1 font-mono font-bold text-[10px] px-1.5 py-0.5 rounded bg-neutral-200 text-neutral-800">
                      <span>from</span>
                      <span>{linkedLeftIds.join(', ')}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Solution Key & Pedagogical Analysis: always part of the page so preview and PDF carry the same words */}
      {hasSolution && (
        <div
          className="mt-3 p-2.5 rounded border text-[11px] leading-relaxed bg-white/80"
          style={{ borderColor: `${theme.borderColor}80` }}
        >
          <div className="font-sans font-bold text-[10px] uppercase tracking-wider text-neutral-700 mb-1 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>Master Association Key</span>
          </div>

          {solutions.length > 0 && (
            <div className="flex flex-wrap gap-2 my-1.5 font-mono text-[11px]">
              {solutions.map((sol, sIdx) => {
                return (
                  <div
                    key={sIdx}
                    className="px-2 py-0.5 rounded bg-neutral-100 border border-neutral-300 text-neutral-800 font-bold flex items-center gap-1"
                  >
                    <span className="text-neutral-900">{sol.leftId}</span>
                    <ArrowRight className="w-2.5 h-2.5 text-neutral-500" />
                    <span style={{ color: theme.primaryColor }}>{sol.rightId}</span>
                  </div>
                );
              })}
            </div>
          )}

          {explanation && (
            <div className="mt-2 text-[11px] text-neutral-600 font-serif italic border-t pt-1.5 border-neutral-200">
              <span className="font-sans font-bold text-[9.5px] uppercase tracking-wider not-italic block mb-0.5 text-neutral-500">
                Pedagogical Analysis
              </span>
              {renderRichText(explanation, theme, citationStyle)}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const HierarchyTreeCard: React.FC<{
  block: ParsedBlock;
  theme: typeof THEMES['oxford-classic'];
  headingFont: string;
  fontSizeClass: string;
  citationStyle?: CitationStyle;
  isMobileFluid?: boolean;
}> = ({ block, theme, headingFont, fontSizeClass, citationStyle, isMobileFluid = false }) => {
  const treeData = block.treeData;
  const rootLabel = treeData?.rootLabel || block.title || 'Conceptual Hierarchy';
  const branches = treeData?.branches || [];

  const renderTreeNode = (node: HierarchyTreeNode, isLast: boolean, level: number): React.ReactNode => {
    const hasChildren = Boolean(node.children && node.children.length > 0);
    const allPureLeaves =
      hasChildren && node.children.every((c) => !c.children || c.children.length === 0);
    const avgLeafLen = hasChildren
      ? node.children.reduce((sum, c) => sum + (c.label || '').length, 0) / node.children.length
      : 0;
    const useCompactGrid = allPureLeaves && node.children.length >= 4 && avgLeafLen <= 28;

    return (
      <div key={node.id} className="relative pl-5 py-1">
        {/* Continuous vertical spine line */}
        <div
          className="absolute left-0 top-0 w-[2px]"
          style={{
            height: isLast ? '15px' : '100%',
            backgroundColor: level === 1 ? `${theme.primaryColor}55` : `${theme.secondaryColor}45`
          }}
        />
        {/* Horizontal elbow connector */}
        <div
          className="absolute left-0 top-0 w-4 h-[15px] rounded-bl-[4px]"
          style={{
            borderLeft: `2px solid ${level === 1 ? `${theme.primaryColor}55` : `${theme.secondaryColor}45`}`,
            borderBottom: `2px solid ${level === 1 ? `${theme.primaryColor}55` : `${theme.secondaryColor}45`}`
          }}
        />

        {/* Node Header / Label */}
        <div className="flex items-start gap-2">
          {level === 1 ? (
            <span
              className="w-2 h-2 rounded-full shrink-0 mt-[6px]"
              style={{ backgroundColor: theme.primaryColor }}
            />
          ) : hasChildren ? (
            <span
              className="w-1.5 h-1.5 rotate-45 shrink-0 mt-[7px]"
              style={{ backgroundColor: theme.secondaryColor }}
            />
          ) : (
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0 mt-[7px] opacity-70"
              style={{ backgroundColor: theme.secondaryColor }}
            />
          )}

          <div className="flex-1 min-w-0">
            <div
              className={`leading-snug ${
                level === 1
                  ? 'font-bold text-neutral-900'
                  : hasChildren
                  ? 'font-semibold tb-body-color'
                  : 'text-neutral-800'
              }`}
              style={{
                fontFamily: level === 1 || hasChildren ? headingFont : undefined,
                color: level === 1 ? theme.primaryColor : undefined
              }}
            >
              {renderRichText(node.label, theme, citationStyle)}
            </div>

            {/* Render Children */}
            {hasChildren && (
              <div className="mt-1 ml-1">
                {useCompactGrid ? (
                  <div
                    className={`relative pl-4 pt-1 pb-0.5 grid ${isMobileFluid ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2'} gap-x-3 gap-y-1 border-l-2`}
                    style={{ borderColor: `${theme.secondaryColor}40` }}
                  >
                    {node.children.map((leaf) => (
                      <div
                        key={leaf.id}
                        className="flex items-center gap-1.5 py-0.5 px-2 rounded-xs border text-[0.92em]"
                        style={{
                          backgroundColor: `${theme.bgColor}`,
                          borderColor: `${theme.borderColor}70`
                        }}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: theme.primaryColor }}
                        />
                        <span className="text-neutral-800 leading-tight">
                          {renderRichText(leaf.label, theme, citationStyle)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div>
                    {node.children.map((child, idx) =>
                      renderTreeNode(child, idx === node.children.length - 1, level + 1)
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className={`my-3.5 rounded-md border shadow-2xs overflow-hidden [break-inside:avoid] ${fontSizeClass}`}
      style={{
        backgroundColor: theme.cardBgColor,
        borderColor: theme.borderColor
      }}
    >
      {/* Root Node Header Banner */}
      <div
        className="px-3.5 py-2 border-b flex items-center justify-between gap-2"
        style={{
          backgroundColor: theme.badgeBg,
          borderColor: `${theme.borderColor}90`
        }}
      >
        <div className="flex items-center gap-2">
          <div
            className="w-5 h-5 rounded-xs flex items-center justify-center shrink-0"
            style={{
              backgroundColor: theme.primaryColor,
              color: '#ffffff'
            }}
          >
            <GitBranch className="w-3 h-3" />
          </div>
          <span
            className="font-bold tracking-wide uppercase text-[1.02em]"
            style={{
              fontFamily: headingFont,
              color: theme.primaryColor
            }}
          >
            {renderRichText(rootLabel, theme, citationStyle)}
          </span>
        </div>
        <span className="text-[9.5px] font-sans font-bold uppercase tracking-widest text-neutral-500 shrink-0">
          Concept Hierarchy
        </span>
      </div>

      {/* Tree Spine Body */}
      <div className={isMobileFluid ? 'p-3 sm:px-4 sm:py-3' : 'px-4 py-3'}>
        <div className="ml-1.5">
          {branches.map((branch, idx) =>
            renderTreeNode(branch, idx === branches.length - 1, 1)
          )}
        </div>
      </div>
    </div>
  );
};

const FlowChartCard: React.FC<{
  block: ParsedBlock;
  theme: typeof THEMES['oxford-classic'];
  headingFont: string;
  fontSizeClass: string;
  citationStyle?: CitationStyle;
  isMobileFluid?: boolean;
}> = ({ block, theme, headingFont, fontSizeClass, citationStyle, isMobileFluid = false }) => {
  const rootLabel = block.flowChartData?.rootLabel || block.title || 'Decision Flowchart';
  const columns = block.flowChartData?.branches || [];
  const colCount = Math.max(1, columns.length);

  const hasNestedColumnFork = (node: FlowChartNode): boolean => {
    if (!node.children || node.children.length === 0) return false;
    return node.children.some(
      (child) =>
        (child.type === 'decision' &&
          child.arrow !== '↓' &&
          child.arrow !== '↑' &&
          Boolean(child.children?.some((grand) => grand.type === 'column'))) ||
        hasNestedColumnFork(child)
    );
  };

  const isRecursiveAlgorithm = columns.some((c) => hasNestedColumnFork(c));

  const getColumnFlexWeight = (col: FlowChartNode): number => {
    if (!col.children || col.children.length === 0) return 1;
    const forkChild = col.children.find(
      (c) =>
        c.type === 'decision' &&
        c.arrow !== '↓' &&
        c.arrow !== '↑' &&
        Boolean(c.children?.some((g) => g.type === 'column'))
    );
    if (!forkChild || !forkChild.children || forkChild.children.length === 0) {
      return 1;
    }
    const subWeightSum = forkChild.children.reduce((sum, subCol) => sum + getColumnFlexWeight(subCol), 0);
    return Math.max(1.55, subWeightSum * 0.86);
  };

  const renderStepLabelLines = (label: string, compact = false) => {
    const lines = (label || '').split('\n').map((l) => l.trim()).filter(Boolean);
    return lines.map((line, lIdx) => {
      const isParenNote = line.startsWith('(');
      const isConditionLead = !isParenNote && line.endsWith(':') && line.length <= 68 && lines.length > 1;
      if (isConditionLead) {
        return (
          <div
            key={lIdx}
            className="text-[10px] font-sans font-bold uppercase tracking-wider mb-0.5"
            style={{ color: theme.primaryColor }}
          >
            {renderRichText(line, theme, citationStyle)}
          </div>
        );
      }
      if (isParenNote) {
        return (
          <div
            key={lIdx}
            className={`${compact ? 'text-[10.5px]' : 'text-[11px]'} leading-snug text-neutral-600 font-serif mt-0.5`}
          >
            {renderRichText(line, theme, citationStyle)}
          </div>
        );
      }
      return (
        <div
          key={lIdx}
          className={`${compact ? 'text-[11px]' : 'text-[12px]'} font-semibold leading-snug text-neutral-900 font-serif`}
        >
          {renderRichText(line, theme, citationStyle)}
        </div>
      );
    });
  };

  const renderDownConnector = (heightClass = 'h-3') => (
    <div className="flex flex-col items-center shrink-0">
      <div className={`w-[2px] ${heightClass}`} style={{ backgroundColor: `${theme.primaryColor}55` }} />
      <div
        className="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-t-[5px]"
        style={{ borderTopColor: `${theme.primaryColor}88` }}
      />
    </div>
  );

  const renderBranchHeaderBadge = (
    col: FlowChartNode,
    siblingCount: number,
    isLeafColumnCard: boolean,
    depth: number
  ) => {
    const rawHeader = (col.label || '').trim();
    const lowerHeader = rawHeader.toLowerCase();
    const colHeaderLines = rawHeader.split('\n').map((l) => l.trim()).filter(Boolean);

    const isNegativePill = /^(?:no|false|absent|abnormal|negative)$/i.test(lowerHeader);
    const isPositivePill = /^(?:yes|true|present|normal|positive)$/i.test(lowerHeader);
    const isQuestionHeader = rawHeader.endsWith('?') && colHeaderLines.length === 1;

    if (isNegativePill || isPositivePill) {
      return (
        <div
          className={`inline-flex items-center justify-center px-3 py-0.5 rounded-full border text-[10.5px] font-sans font-bold uppercase tracking-wider shadow-4xs ${
            isNegativePill
              ? 'bg-rose-50 text-rose-700 border-rose-300'
              : 'bg-emerald-50 text-emerald-700 border-emerald-300'
          }`}
        >
          {renderRichText(rawHeader, theme, citationStyle)}
        </div>
      );
    }

    if (isQuestionHeader) {
      return (
        <div
          className="w-full py-1.5 px-2.5 rounded-full border text-center leading-snug shadow-4xs break-words"
          style={{
            backgroundColor: theme.cardBgColor,
            borderColor: `${theme.secondaryColor}85`,
            color: theme.primaryColor,
            fontFamily: headingFont
          }}
        >
          <span className={`${depth >= 1 ? 'text-[11px]' : 'text-[11.5px]'} font-semibold italic`}>
            {renderRichText(rawHeader, theme, citationStyle)}
          </span>
        </div>
      );
    }

    return (
      <div
        className={`w-full ${depth >= 1 ? 'py-1.5 px-2' : 'py-2 px-2.5'} rounded border text-center leading-snug shadow-3xs break-words ${
          isLeafColumnCard ? 'flex-1 flex flex-col justify-center' : ''
        }`}
        style={{
          backgroundColor: isLeafColumnCard ? theme.bgColor : `${theme.primaryColor}10`,
          borderColor: `${theme.primaryColor}45`,
          borderTop: isLeafColumnCard ? `3px solid ${theme.primaryColor}` : undefined,
          color: theme.primaryColor,
          fontFamily: headingFont
        }}
      >
        {colHeaderLines.map((line, lIdx) => {
          const isSubNote = line.startsWith('(') || (lIdx > 0 && isLeafColumnCard);
          return (
            <div
              key={lIdx}
              className={
                isSubNote
                  ? 'text-[10.5px] font-serif font-medium text-neutral-600 mt-1'
                  : `${siblingCount >= 4 || depth >= 1 ? 'text-[11px]' : 'text-[12px]'} font-bold`
              }
              style={isSubNote ? undefined : { color: theme.primaryColor }}
            >
              {renderRichText(line, theme, citationStyle)}
            </div>
          );
        })}
      </div>
    );
  };

  const renderColumnChildren = (col: FlowChartNode, isSingleRootMirror: boolean, depth: number) => {
    const children = col.children || [];
    if (children.length === 0) return null;

    const questionNode = children.find(
      (c) => c.type === 'decision' && c.children?.some((g) => g.arrow === '↓' || g.arrow === '↑')
    );
    const legacyArrowNodes = questionNode
      ? questionNode.children || []
      : children.filter((b) => b.type === 'decision' && (b.arrow === '↓' || b.arrow === '↑'));

    const isLegacyDualFork =
      Boolean(questionNode) ||
      legacyArrowNodes.some((b) => b.type === 'decision' && (b.arrow === '↓' || b.arrow === '↑'));

    if (isLegacyDualFork) {
      return (
        <>
          {questionNode && (
            <>
              {renderDownConnector('h-3')}
              <div
                className="py-1 px-3.5 rounded-full border text-xs font-semibold italic text-neutral-800 shadow-4xs"
                style={{
                  backgroundColor: theme.cardBgColor,
                  borderColor: theme.secondaryColor
                }}
              >
                {renderRichText(questionNode.label, theme, citationStyle)}
              </div>
            </>
          )}

          {legacyArrowNodes.length > 0 && (
            <div className="w-full mt-2 flex flex-col items-center">
              <div className="w-[2px] h-2.5" style={{ backgroundColor: `${theme.secondaryColor}45` }} />
              <div className="w-[82%] flex items-center relative">
                <div
                  className="absolute left-[9%] right-[9%] h-[2px] top-0"
                  style={{ backgroundColor: `${theme.secondaryColor}45` }}
                />
                <div className="w-1/2 flex flex-col items-center">
                  <div className="w-[2px] h-2.5" style={{ backgroundColor: `${theme.secondaryColor}45` }} />
                </div>
                <div className="w-1/2 flex flex-col items-center">
                  <div className="w-[2px] h-2.5" style={{ backgroundColor: `${theme.secondaryColor}45` }} />
                </div>
              </div>

              <div className="w-full flex justify-between gap-2.5">
                {legacyArrowNodes.map((branch) => {
                  const isLow = branch.arrow === '↓' || branch.label === '↓';
                  const leafItems = branch.children || [];

                  return (
                    <div key={branch.id} className="w-[48%] flex flex-col items-center">
                      <div
                        className="w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10px] text-white shadow-3xs"
                        style={{
                          backgroundColor: isLow ? '#0284c7' : '#059669'
                        }}
                      >
                        {isLow ? '↓' : '↑'}
                      </div>

                      <div className="w-full mt-2 flex flex-col items-center">
                        <div className="w-[2px] h-2" style={{ backgroundColor: `${theme.secondaryColor}35` }} />
                        <div
                          className="w-full p-2 rounded-xs border text-left flex flex-col gap-1 shadow-4xs"
                          style={{
                            backgroundColor: theme.bgColor,
                            borderColor: `${theme.borderColor}90`
                          }}
                        >
                          {leafItems.map((leaf) => (
                            <div key={leaf.id} className="flex items-start gap-1.5 leading-snug">
                              <span
                                className="w-1 h-1 rounded-full shrink-0 mt-[6px]"
                                style={{
                                  backgroundColor: isLow ? '#0284c7' : '#059669'
                                }}
                              />
                              <span className="text-[11.5px] tb-body-color font-serif">
                                {renderRichText(leaf.label, theme, citationStyle)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      );
    }

    // Sequential steps and/or recursive nested decision fork
    return (
      <div className="w-full flex flex-col items-center">
        {children.map((childNode, sIdx) => {
          const isNestedFork =
            childNode.type === 'decision' &&
            Boolean(childNode.children?.some((grand) => grand.type === 'column'));

          if (isNestedFork) {
            const subCols = childNode.children || [];
            const hasDecisionQuestion = Boolean(childNode.label && childNode.label !== 'fork');

            return (
              <React.Fragment key={childNode.id}>
                {hasDecisionQuestion ? (
                  <>
                    {renderDownConnector('h-2.5')}
                    <div
                      className="py-1 px-3 rounded-full border text-[11px] font-semibold italic text-neutral-900 shadow-4xs max-w-full text-center"
                      style={{
                        backgroundColor: theme.cardBgColor,
                        borderColor: theme.secondaryColor
                      }}
                    >
                      {renderRichText(childNode.label, theme, citationStyle)}
                    </div>
                  </>
                ) : null}

                {/* Vertical stem leading into nested horizontal T-bar */}
                <div
                  className={`w-[2px] ${hasDecisionQuestion ? 'h-2.5' : 'h-3'} ${isMobileFluid ? 'hidden sm:block' : ''}`}
                  style={{ backgroundColor: `${theme.primaryColor}60` }}
                />

                {renderForkColumns(subCols, depth + 1)}
              </React.Fragment>
            );
          }

          const isLeafNode = isRecursiveAlgorithm && childNode.type === 'leaf';

          return (
            <React.Fragment key={childNode.id}>
              {(!isSingleRootMirror || sIdx > 0) && renderDownConnector(depth >= 1 ? 'h-2.5' : 'h-3')}
              <div
                className={`w-full rounded-sm border shadow-3xs ${
                  isRecursiveAlgorithm ? 'px-2.5 py-2 text-center' : 'px-3 py-2.5 text-left'
                }`}
                style={{
                  backgroundColor: isLeafNode ? `${theme.primaryColor}08` : theme.bgColor,
                  borderColor: isLeafNode ? `${theme.primaryColor}45` : `${theme.borderColor}b0`,
                  borderTop: isLeafNode ? `2.5px solid ${theme.primaryColor}` : undefined,
                  borderLeft: !isLeafNode ? `3px solid ${sIdx > 0 ? theme.secondaryColor : theme.primaryColor}` : undefined
                }}
              >
                {renderStepLabelLines(childNode.label, depth >= 1 || isRecursiveAlgorithm)}
              </div>
            </React.Fragment>
          );
        })}
      </div>
    );
  };

  const renderForkColumns = (cols: FlowChartNode[], depth: number): React.ReactNode => {
    const count = cols.length;
    const allPureLeafCards = depth === 0 && count >= 2 && cols.every((c) => (c.children?.length || 0) === 0);

    // Pure equal-height leaf box grid (e.g. CGA 4 domains)
    if (allPureLeafCards) {
      const gridColsClass = isMobileFluid
        ? count === 2
          ? 'grid-cols-1 sm:grid-cols-2'
          : count === 3
          ? 'grid-cols-1 md:grid-cols-3'
          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
        : count === 2
        ? 'grid-cols-2'
        : count === 3
        ? 'grid-cols-3'
        : 'grid-cols-4';

      return (
        <div className={`w-full grid ${gridColsClass} ${isMobileFluid ? 'gap-3 sm:gap-4 mt-3 sm:mt-0' : 'gap-4 mt-0'}`}>
          {cols.map((col) => (
            <div key={col.id} className="flex flex-col items-center text-center min-w-0 h-full">
              <div className={isMobileFluid ? 'hidden sm:block' : ''}>{renderDownConnector('h-3')}</div>
              {renderBranchHeaderBadge(col, count, true, depth)}
            </div>
          ))}
        </div>
      );
    }

    // Single column linear flowchart
    if (count === 1) {
      const col = cols[0];
      const isSingleRootMirror = depth === 0 && col.label === rootLabel;
      return (
        <div className="w-full max-w-md mx-auto flex flex-col items-center text-center min-w-0">
          {!isSingleRootMirror && renderBranchHeaderBadge(col, 1, (col.children?.length || 0) === 0, depth)}
          {renderColumnChildren(col, isSingleRootMirror, depth)}
        </div>
      );
    }

    // Multi-branch flex layout with exact per-column centered T-bar half-connectors
    return (
      <div
        className={`w-full ${
          isMobileFluid
            ? 'flex flex-col gap-3 sm:gap-0 sm:flex-row sm:items-start sm:-mx-1.5 sm:w-[calc(100%+0.75rem)]'
            : 'flex flex-row items-start -mx-1.5 w-[calc(100%+0.75rem)]'
        }`}
      >
        {cols.map((col, cIdx) => {
          const weight = isRecursiveAlgorithm ? getColumnFlexWeight(col) : 1;
          const isLeafColumnCard = (col.children?.length || 0) === 0;

          return (
            <div
              key={col.id}
              className="flex flex-col items-center text-center min-w-0"
              style={isMobileFluid ? { flex: `${weight} 1 0%` } : { flex: `${weight} 1 0%` }}
            >
              {/* Pixel-exact T-bar segment matching this flex column's exact center */}
              <div className={`w-full relative flex flex-col items-center ${isMobileFluid ? 'hidden sm:flex' : 'flex'}`}>
                {cIdx > 0 && (
                  <div
                    className="absolute top-0 left-0 w-1/2 h-[2px]"
                    style={{ backgroundColor: `${theme.primaryColor}60` }}
                  />
                )}
                {cIdx < count - 1 && (
                  <div
                    className="absolute top-0 right-0 w-1/2 h-[2px]"
                    style={{ backgroundColor: `${theme.primaryColor}60` }}
                  />
                )}
                {renderDownConnector(depth >= 1 ? 'h-2.5' : 'h-3')}
              </div>

              {/* Column Body (padded equally on both sides so inner 50% aligns with outer T-bar 50%) */}
              <div
                className={`w-full ${
                  isMobileFluid ? 'px-0 sm:px-1.5 pl-2.5 sm:pl-1.5 border-l-2 sm:border-l-0' : 'px-1.5'
                } flex flex-col items-center`}
                style={isMobileFluid ? { borderColor: `${theme.primaryColor}35` } : undefined}
              >
                {renderBranchHeaderBadge(col, count, isLeafColumnCard, depth)}
                {renderColumnChildren(col, false, depth)}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const isPureLeafGrid = colCount >= 2 && columns.every((c) => (c.children?.length || 0) === 0);
  const forkInsetPct = colCount >= 2 ? 100 / (2 * colCount) : 0;

  return (
    <div
      className={`my-3.5 rounded-md border shadow-2xs overflow-hidden [break-inside:avoid] ${fontSizeClass}`}
      style={{
        backgroundColor: theme.cardBgColor,
        borderColor: theme.borderColor,
        columnSpan: colCount >= 2 ? 'all' : undefined,
        WebkitColumnSpan: colCount >= 2 ? 'all' : undefined
      }}
    >
      {/* Flowchart Root Header Banner */}
      <div
        className="px-3.5 py-2 border-b flex items-center justify-between gap-2"
        style={{
          backgroundColor: theme.badgeBg,
          borderColor: `${theme.borderColor}90`
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div
            className="w-5 h-5 rounded-xs flex items-center justify-center shrink-0"
            style={{
              backgroundColor: theme.primaryColor,
              color: '#ffffff'
            }}
          >
            <GitBranch className="w-3 h-3 rotate-90" />
          </div>
          <span
            className="font-bold tracking-wide uppercase text-[1.02em] truncate"
            style={{
              fontFamily: headingFont,
              color: theme.primaryColor
            }}
          >
            {renderRichText(rootLabel, theme, citationStyle)}
          </span>
        </div>
        <span className="text-[9.5px] font-sans font-bold uppercase tracking-widest text-neutral-500 shrink-0">
          Clinical Algorithm
        </span>
      </div>

      {/* Diagram Body */}
      <div className={isRecursiveAlgorithm ? 'p-3.5' : 'p-4'}>
        {/* Root Node & Vertical Drop Stem */}
        {colCount >= 2 && (
          <div className="flex flex-col items-center">
            <div
              className="px-4 py-1.5 rounded-md border text-center font-bold text-[12.5px] shadow-3xs"
              style={{
                backgroundColor: theme.primaryColor,
                borderColor: theme.primaryColor,
                color: '#ffffff',
                fontFamily: headingFont
              }}
            >
              {renderRichText(rootLabel, theme, citationStyle)}
            </div>
            <div
              className={`w-[2px] h-3 ${isMobileFluid ? 'hidden sm:block' : ''}`}
              style={{ backgroundColor: `${theme.primaryColor}60` }}
            />
            {isPureLeafGrid && (
              <div className={`w-full relative ${isMobileFluid ? 'hidden sm:block' : ''}`}>
                <div
                  className="absolute top-0 h-[2px]"
                  style={{
                    left: `${forkInsetPct}%`,
                    right: `${forkInsetPct}%`,
                    backgroundColor: `${theme.primaryColor}60`
                  }}
                />
              </div>
            )}
          </div>
        )}

        {/* Recursive Branch Tree */}
        {renderForkColumns(columns, 0)}
      </div>
    </div>
  );
};

function renderBlock(
  block: ParsedBlock,
  config: TextbookConfig,
  docStyle: ResolvedDocumentStyle,
  index: number,
  isMobileFluid = false,
  /** False inside the hidden measure mirror, so its copies never take the #ref-N or #h-N anchor. */
  useAnchorIds = true,
  /** Page number of each heading block id, for the table-of-contents block. */
  tocPages?: Record<string, number>
) {
  const theme = docStyle.theme;
  const headingFont = docStyle.headingFont;
  const fontSizeClass = 'tb-body-type';

  switch (block.type) {
    case 'hierarchy-tree': {
      return (
        <HierarchyTreeCard
          key={block.id}
          block={block}
          theme={theme}
          headingFont={headingFont}
          fontSizeClass={fontSizeClass}
          citationStyle={config.citationStyle}
          isMobileFluid={isMobileFluid}
        />
      );
    }

    case 'flow-chart': {
      return (
        <FlowChartCard
          key={block.id}
          block={block}
          theme={theme}
          headingFont={headingFont}
          fontSizeClass={fontSizeClass}
          citationStyle={config.citationStyle}
          isMobileFluid={isMobileFluid}
        />
      );
    }

    case 'table': {
      return (
        <TextbookTableCard
          key={block.id}
          block={block}
          theme={theme}
          headingFont={headingFont}
          tableStyle={config.tableStyle || 'booktabs'}
          citationStyle={config.citationStyle}
          isMobileFluid={isMobileFluid}
        />
      );
    }

    case 'question-matching': {
      return (
        <MatchingQuestionCard
          key={block.id}
          block={block}
          theme={theme}
          headingFont={headingFont}
          citationStyle={config.citationStyle}
          isMobileFluid={isMobileFluid}
        />
      );
    }

    case 'heading-1':
    case 'heading-2': {
      const headingToken: ResolvedHeadingStyle =
        block.type === 'heading-1' ? docStyle.heading1 : docStyle.heading2;
      const hStyle = headingToCss(headingToken);
      return (
        <div
          id={useAnchorIds ? `h-${block.sourceId || block.id}` : undefined}
          className="my-4 avoid-break-after avoid-break-inside [break-inside:avoid]"
          data-block-type={block.type}
        >
          <div
            className={`flex items-center gap-2 mb-1 ${config.hideChapterHeading ? '' : 'pl-2.5 border-l-4'}`}
            style={config.hideChapterHeading ? undefined : { borderColor: theme.primaryColor }}
          >
            <h2
              className="font-bold"
              style={hStyle}
            >
              {renderRichText(block.rawText, theme, config.citationStyle)}
            </h2>
          </div>
        </div>
      );
    }

    case 'heading-3': {
      return (
        <h3
          id={useAnchorIds ? `h-${block.sourceId || block.id}` : undefined}
          className="font-bold mt-3 mb-1 avoid-break-after [break-inside:avoid]"
          style={headingToCss(docStyle.heading3)}
          data-block-type={block.type}
        >
          {renderRichText(block.rawText, theme, config.citationStyle)}
        </h3>
      );
    }

    case 'lead-paragraph': {
      const applyDropCap = config.enableDropCap;
      return (
        <div
          className={`my-3.5 p-3.5 rounded-sm border-l-4 shadow-xs ${fontSizeClass} [break-inside:avoid]`}
          style={{
            backgroundColor: `${theme.cardBgColor}80`,
            borderLeftColor: theme.primaryColor,
            borderTop: `1px solid ${theme.borderColor}40`,
            borderRight: `1px solid ${theme.borderColor}40`,
            borderBottom: `1px solid ${theme.borderColor}40`
          }}
        >
          <div className="flex items-center gap-1.5 mb-1.5">
            <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: theme.primaryColor }} />
            <span
              className="text-[10px] font-bold uppercase tracking-[0.2em] font-sans"
              style={{ color: theme.primaryColor }}
            >
              Chapter Overview & Core Thesis
            </span>
          </div>
          <p className="tb-body-color font-medium italic flow-root">
            {applyDropCap
              ? renderDropCapRichText(block.rawText, theme, headingFont, config.citationStyle)
              : renderRichText(block.rawText, theme, config.citationStyle)}
          </p>
        </div>
      );
    }

    case 'stat-callout': {
      return (
        <div
          className={`my-3.5 p-3.5 rounded-sm border flex items-center gap-3.5 shadow-xs ${fontSizeClass} [break-inside:avoid]`}
          style={{
            backgroundColor: theme.cardBgColor,
            borderColor: theme.borderColor
          }}
        >
          <div
            className={`${isMobileFluid ? 'text-2xl sm:text-3xl' : 'text-3xl'} font-extrabold tracking-tight shrink-0 px-3 py-1.5 rounded`}
            style={{
              color: theme.primaryColor,
              backgroundColor: theme.badgeBg,
              fontFamily: headingFont
            }}
          >
            {block.statValue || 'STAT'}
          </div>
          <div
            className="flex-1 border-l pl-3 leading-relaxed tb-body-color"
            style={{ borderColor: `${theme.borderColor}80` }}
          >
            <div className="flex items-center gap-1 text-[9.5px] uppercase tracking-wider font-bold mb-0.5 text-neutral-500 font-sans">
              <TrendingUp className="w-3 h-3 text-neutral-400" />
              <span>Key Metric & Data Finding</span>
            </div>
            <div>{renderRichText(block.statLabel || block.rawText, theme, config.citationStyle)}</div>
          </div>
        </div>
      );
    }

    case 'pullquote': {
      const quoteSize =
        config.fontSize === 'lg'
          ? isMobileFluid ? 'text-lg sm:text-xl' : 'text-xl'
          : config.fontSize === 'sm'
          ? isMobileFluid ? 'text-xs sm:text-sm' : 'text-sm'
          : isMobileFluid ? 'text-sm sm:text-[15px]' : 'text-[15px]';
      return (
        <div
          className="my-4 py-3 px-4 rounded-sm border-y text-center [break-inside:avoid] relative"
          style={{
            backgroundColor: `${theme.cardBgColor}60`,
            borderColor: theme.secondaryColor
          }}
        >
          <div className="text-2xl leading-none text-neutral-300 font-serif select-none mb-1">“</div>
          <p
            className={`${quoteSize} italic font-serif leading-relaxed text-neutral-900 max-w-lg mx-auto`}
            style={{ color: theme.primaryColor, fontFamily: headingFont }}
          >
            {block.rawText}
          </p>
          {block.author && (
            <p
              className="text-[10px] font-sans font-bold uppercase tracking-widest mt-2"
              style={{ color: theme.secondaryColor }}
            >
              — {block.author}
            </p>
          )}
        </div>
      );
    }

    case 'step-milestone': {
      return (
        <div
          className={`my-3 p-3 rounded-sm border flex items-start gap-3 shadow-xs ${fontSizeClass} [break-inside:avoid]`}
          style={{
            backgroundColor: theme.cardBgColor,
            borderColor: `${theme.borderColor}80`
          }}
        >
          <div
            className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs font-mono shrink-0 mt-0.5 shadow-xs"
            style={{
              backgroundColor: theme.primaryColor,
              color: '#ffffff'
            }}
          >
            {block.stepNumber || '•'}
          </div>
          <div className="flex-1">
            <h4
              className="text-xs font-bold uppercase tracking-wider mb-1 font-sans"
              style={{ color: theme.primaryColor }}
            >
              {block.title || `Phase ${block.stepNumber || ''}`}
            </h4>
            <div className="leading-relaxed tb-body-color">
              {renderRichText(block.rawText, theme, config.citationStyle)}
            </div>
          </div>
        </div>
      );
    }

    case 'equation': {
      const source = block.formulaNotation || block.rawText || '';
      return (
        <div
          data-block-type="equation"
          className={`my-3 px-3 py-2.5 rounded-sm border text-center ${isMobileFluid ? 'text-base' : 'text-[17px]'} [break-inside:avoid]`}
          style={{
            backgroundColor: `${theme.cardBgColor}80`,
            borderColor: `${theme.borderColor}70`,
            color: theme.primaryColor
          }}
        >
          <MathExpression source={source} borderColor={theme.primaryColor} />
        </div>
      );
    }

    case 'formula-card': {
      if (block.subtitle === 'compact') {
        return (
          <div
            className={`my-2.5 py-2 px-3.5 rounded-sm border text-center ${
              isMobileFluid ? 'text-sm sm:text-[15px]' : 'text-[15px]'
            } font-mono font-semibold tracking-wide overflow-x-auto print:overflow-visible break-words [break-inside:avoid]`}
            style={{
              backgroundColor: `${theme.cardBgColor}90`,
              borderColor: `${theme.borderColor}80`,
              color: theme.primaryColor
            }}
          >
            {block.formulaNotation || block.rawText}
          </div>
        );
      }

      return (
        <div
          className={`my-3.5 p-3 rounded-sm border ${fontSizeClass} [break-inside:avoid]`}
          style={{
            backgroundColor: theme.cardBgColor,
            borderColor: theme.borderColor
          }}
        >
          <div
            className="flex items-center justify-between pb-1.5 mb-2 border-b"
            style={{ borderColor: `${theme.borderColor}60` }}
          >
            <div className="flex items-center gap-1.5">
              <Calculator className="w-3.5 h-3.5 shrink-0" style={{ color: theme.primaryColor }} />
              <span
                className="text-[11px] font-bold uppercase tracking-wider font-sans"
                style={{ color: theme.primaryColor }}
              >
                {block.title || 'Key Formula'}
              </span>
            </div>
            <span className="text-[9px] font-mono text-neutral-400 uppercase tracking-wider">
              {block.subtitle || 'Formula'}
            </span>
          </div>
          <div
            className={`py-2 px-3 rounded text-center ${isMobileFluid ? 'text-sm sm:text-base' : 'text-base'} font-mono font-semibold tracking-wide my-1.5 border overflow-x-auto print:overflow-visible break-words`}
            style={{
              backgroundColor: `${theme.bgColor}`,
              borderColor: `${theme.borderColor}90`,
              color: theme.primaryColor
            }}
          >
            {block.formulaNotation || block.rawText}
          </div>
          {block.rawText && block.rawText !== block.formulaNotation && (
            <div className="mt-2 italic leading-relaxed text-neutral-600">
              {renderRichText(block.rawText, theme, config.citationStyle)}
            </div>
          )}
        </div>
      );
    }

    case 'question-mcq': {
      return (
        <McqQuestionCard
          key={block.id}
          block={block}
          theme={theme}
          headingFont={headingFont}
          citationStyle={config.citationStyle}
          isMobileFluid={isMobileFluid}
        />
      );
    }

    case 'question-open': {
      return (
        <OpenQuestionCard
          key={block.id}
          block={block}
          theme={theme}
          headingFont={headingFont}
          citationStyle={config.citationStyle}
        />
      );
    }

    case 'answer-key-entry': {
      return (
        <AnswerKeyEntryCard
          key={block.id}
          block={block}
          theme={theme}
          citationStyle={config.citationStyle}
          isMobileFluid={isMobileFluid}
        />
      );
    }

    case 'code': {
      return (
        <pre
          data-block-type="code"
          className="my-3 p-3 rounded-sm border overflow-x-auto print:overflow-visible text-[0.82em] leading-relaxed whitespace-pre-wrap break-words [break-inside:avoid]"
          style={{
            backgroundColor: theme.cardBgColor,
            borderColor: theme.borderColor,
            color: theme.primaryColor,
            fontFamily: '"Fira Code", "Space Mono", Consolas, monospace'
          }}
        >
          <code>{block.rawText}</code>
        </pre>
      );
    }

    case 'paragraph': {
      const applyDropCap = config.enableDropCap && block.isFirstParagraph && index === 0;
      const alignClass = config.textAlignment === 'justify' ? 'text-justify [text-justify:inter-word]' : 'text-left';
      return (
        <p className={`mb-3 tb-body-color tracking-normal flow-root ${fontSizeClass} ${alignClass}`}>
          {applyDropCap
            ? renderDropCapRichText(block.rawText, theme, headingFont, config.citationStyle)
            : renderRichText(block.rawText, theme, config.citationStyle)}
        </p>
      );
    }

    case 'callout': {
      const calloutType = block.calloutType || 'note';
      const styleKey = block.calloutStyleId || calloutType;
      const style =
        docStyle.calloutStyles[styleKey] ||
        docStyle.calloutStyles[calloutType] ||
        docStyle.calloutStyles['note'];
      const IconComponent =
        (style?.icon && CALLOUT_ICON_BY_NAME[style.icon]) ||
        CALLOUT_ICONS[calloutType] ||
        Info;
      const isSoWhat = calloutType === 'so-what';
      const calloutBg = style?.bg || theme.cardBgColor;
      const calloutBorder = style?.border || theme.primaryColor;
      const calloutTitle = style?.titleColor || theme.primaryColor;

      return (
        <aside
          className={`my-3.5 p-3.5 rounded-sm border-l-4 shadow-3xs ${fontSizeClass} [break-inside:avoid]`}
          style={{
            backgroundColor: calloutBg,
            borderLeftColor: calloutBorder,
            borderTop: `1px solid ${theme.borderColor}30`,
            borderRight: `1px solid ${theme.borderColor}30`,
            borderBottom: `1px solid ${theme.borderColor}30`
          }}
        >
          {/* Header with Title & Icon */}
          <div className="flex items-center gap-1.5 mb-1.5">
            <IconComponent
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: calloutTitle }}
            />
            <span
              className="text-[11px] font-extrabold uppercase tracking-wider font-sans"
              style={{ color: calloutTitle }}
            >
              {block.title || calloutType.replace(/-/g, ' ')}
            </span>
          </div>

          {/* Verbatim Callout Content with rich formatting */}
          {/(?:^|\n)(?:\\?[-*•◦]\s+|\d+\\?[\.\)]\s+)/.test(block.rawText) ? (
            <div className={`space-y-1.5 leading-relaxed tb-body-color ${isSoWhat ? 'font-serif italic font-medium' : 'font-serif'}`}>
              {block.rawText.split(/\n{2,}/).map((para, pIdx) => {
                const lines = para.split('\n').filter((l) => l.trim().length > 0);
                return (
                  <div key={pIdx} className="space-y-1">
                    {lines.map((lineText, lIdx) => {
                      const trimmedLine = lineText.trim();
                      if (/^\\?[-*•◦]\s+/.test(trimmedLine)) {
                        return (
                          <div key={lIdx} className="flex items-start gap-2 leading-relaxed pl-0.5">
                            <span
                              className="shrink-0 mt-0.5 select-none font-sans font-bold text-[0.95em]"
                              style={{ color: calloutTitle }}
                            >
                              •
                            </span>
                            <div className="flex-1">
                              {renderRichText(trimmedLine.replace(/^\\?[-*•◦]\s+/, ''), theme, config.citationStyle)}
                            </div>
                          </div>
                        );
                      }
                      const ordMatch = trimmedLine.match(/^(\d+\\?[\.\)])\s+(.*)$/);
                      if (ordMatch) {
                        return (
                          <div key={lIdx} className="flex items-start gap-2 leading-relaxed pl-0.5">
                            <span
                              className="shrink-0 mt-0.5 select-none font-sans font-semibold text-[0.9em]"
                              style={{ color: calloutTitle }}
                            >
                              {ordMatch[1].replace(/\\/g, '')}
                            </span>
                            <div className="flex-1">
                              {renderRichText(ordMatch[2], theme, config.citationStyle)}
                            </div>
                          </div>
                        );
                      }
                      return (
                        <div key={lIdx}>
                          {renderRichText(trimmedLine, theme, config.citationStyle)}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className={`leading-relaxed tb-body-color whitespace-pre-line ${isSoWhat ? 'font-serif italic font-medium' : 'font-serif'}`}>
              {renderRichText(block.rawText, theme, config.citationStyle)}
            </div>
          )}
        </aside>
      );
    }

    case 'quote': {
      return (
        <blockquote
          className={`my-3 p-2.5 pl-3.5 border-l-3 italic rounded-r-md ${fontSizeClass} [break-inside:avoid]`}
          style={{
            backgroundColor: theme.cardBgColor,
            borderColor: theme.secondaryColor
          }}
        >
          <p className="tb-body-color leading-relaxed">
            "{renderRichText(block.rawText, theme, config.citationStyle)}"
          </p>
          {block.author && (
            <footer
              className="text-[10px] font-sans font-medium text-right mt-1 not-italic tracking-wide uppercase"
              style={{ color: theme.primaryColor }}
            >
              — {block.author}
            </footer>
          )}
        </blockquote>
      );
    }

    case 'list-unordered': {
      const items = block.nestedListItems || (block.items || block.rawText.split('\n').filter(Boolean)).map((t) => ({ text: t, depth: 0 }));
      return (
        <div className={`my-2.5 space-y-1 tb-body-color ${fontSizeClass}`}>
          {items.map((item, i) => {
            const depth = item.depth || 0;
            return (
              <div
                key={i}
                data-measure-list-item={i}
                className={`flex items-start gap-2 leading-relaxed [break-inside:avoid] ${
                  depth === 1
                    ? `${isMobileFluid ? 'ml-4 sm:ml-5' : 'ml-5'} text-[0.94em] text-neutral-700`
                    : depth >= 2
                    ? `${isMobileFluid ? 'ml-7 sm:ml-9' : 'ml-9'} text-[0.88em] text-neutral-700`
                    : 'pl-0.5'
                }`}
              >
                <span
                  className={`shrink-0 mt-0.5 select-none font-sans font-bold ${
                    depth === 1 ? 'text-[0.82em] text-neutral-600' : depth >= 2 ? 'text-[0.72em] text-neutral-600' : 'text-[0.95em]'
                  }`}
                  style={{ color: depth === 0 ? theme.primaryColor : undefined }}
                >
                  {depth === 0 ? '•' : depth === 1 ? '•' : '▪'}
                </span>
                <div className="flex-1 font-serif">
                  {renderRichText(item.text, theme, config.citationStyle)}
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    case 'list-ordered': {
      const items = block.nestedListItems || (block.items || block.rawText.split('\n').filter(Boolean)).map((t) => ({ text: t, depth: 0 }));
      let primaryCounter = (block.startIndex !== undefined ? block.startIndex : 1) - 1;
      return (
        <div className={`my-2.5 space-y-1 tb-body-color font-serif ${fontSizeClass}`}>
          {items.map((item, i) => {
            const depth = item.depth || 0;
            if (depth === 0) primaryCounter++;
            return (
              <div
                key={i}
                data-measure-list-item={i}
                className={`flex items-start gap-2 leading-relaxed [break-inside:avoid] ${
                  depth === 1
                    ? `${isMobileFluid ? 'ml-4 sm:ml-5' : 'ml-5'} text-[0.94em] text-neutral-700`
                    : depth >= 2
                    ? `${isMobileFluid ? 'ml-7 sm:ml-9' : 'ml-9'} text-[0.88em] text-neutral-700`
                    : 'pl-0.5'
                }`}
              >
                <span
                  className={`shrink-0 font-sans font-bold select-none pt-0.5 tabular-nums ${
                    depth === 1 ? 'text-[0.82em] text-neutral-600' : depth >= 2 ? 'text-[0.72em] text-neutral-600' : 'text-[0.88em]'
                  }`}
                  style={{ color: depth === 0 ? theme.primaryColor : undefined }}
                >
                  {depth === 0 ? `${primaryCounter}.` : depth === 1 ? '•' : '▪'}
                </span>
                <div className="flex-1">
                  {renderRichText(item.text, theme, config.citationStyle)}
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    case 'toc': {
      const entries = block.tocEntries || [];
      if (entries.length === 0) return null;
      return (
        <nav
          className={fontSizeClass}
          data-block-type="toc"
          aria-label={block.title || 'Table of contents'}
        >
          {block.title && (
            <div
              className="flex items-center gap-2 my-4 pl-2.5 border-l-4 [break-inside:avoid]"
              style={{ borderColor: theme.primaryColor }}
            >
              <h2 className="font-bold" style={headingToCss(docStyle.heading2)}>
                {block.title}
              </h2>
            </div>
          )}
          <div className="my-2.5 space-y-1 tb-body-color font-serif">
            {entries.map((entry, i) => {
              const pageNo = tocPages?.[entry.blockId];
              return (
                <div
                  key={`${entry.blockId}-${i}`}
                  data-measure-list-item={i}
                  className="flex items-baseline gap-2 leading-relaxed [break-inside:avoid] pl-0.5"
                  style={{ paddingLeft: `${(Math.max(1, entry.level) - 1) * 14}px` }}
                >
                  <a
                    href={`#h-${entry.blockId}`}
                    className="flex-1 flex items-baseline gap-1.5 no-underline hover:opacity-80 cursor-pointer"
                    style={{ color: docStyle.bodyTextColor }}
                  >
                    <span className={entry.level === 1 ? 'font-bold' : 'font-medium'}>
                      {entry.label}
                    </span>
                    <span
                      aria-hidden="true"
                      className="flex-1 border-b border-dotted min-w-[12px]"
                      style={{ borderColor: theme.borderColor }}
                    />
                  </a>
                  <span
                    className="shrink-0 font-sans font-semibold tabular-nums text-[0.82em]"
                    style={{ color: theme.primaryColor }}
                  >
                    {pageNo !== undefined ? pageNo : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </nav>
      );
    }

    case 'references': {
      const items = block.items || [];
      const usedIds = new Set<string>();
      return (
        <section
          className={fontSizeClass}
          data-block-type="references"
          aria-label={block.title || 'References'}
        >
          {block.title && (
            <div
              className="flex items-center gap-2 my-4 pl-2.5 border-l-4 [break-inside:avoid]"
              style={{ borderColor: theme.primaryColor }}
            >
              <h2 className="font-bold" style={headingToCss(docStyle.heading2)}>
                {block.title}
              </h2>
            </div>
          )}
          <div className={`my-2.5 space-y-1 tb-body-color font-serif ${fontSizeClass}`}>
            {items.map((item, i) => {
              const match = item.match(/^\[([^\]]+)\]\s*([\s\S]*)$/);
              const label = match ? match[1] : String(i + 1);
              const body = match ? match[2] : item;
              const anchorId = `ref-${label}`;
              const idAttr = !useAnchorIds || usedIds.has(anchorId) ? undefined : anchorId;
              if (idAttr) usedIds.add(anchorId);
              return (
                <div
                  key={i}
                  id={idAttr}
                  data-measure-list-item={i}
                  className="flex items-start gap-2 leading-relaxed [break-inside:avoid] pl-0.5"
                >
                  <span
                    className="shrink-0 font-sans font-bold select-none pt-0.5 tabular-nums text-[0.82em]"
                    style={{ color: theme.primaryColor }}
                  >
                    [{label}]
                  </span>
                  <div className="flex-1">{renderReferenceText(body, theme)}</div>
                </div>
              );
            })}
          </div>
        </section>
      );
    }

    case 'title-page': {
      const innerHeight = isMobileFluid
        ? undefined
        : Math.max(200, docStyle.dimensions.height - docStyle.marginsPx.top - docStyle.marginsPx.bottom);
      const nameLine = (block.author || '').trim();
      return (
        <section
          className="flex flex-col items-center justify-center text-center"
          data-block-type="title-page"
          aria-label="Title page"
          style={{
            minHeight: innerHeight,
            paddingTop: isMobileFluid ? 24 : 0,
            paddingBottom: isMobileFluid ? 24 : 0
          }}
        >
          {config.showDecorators && (
            <div className="h-[1px] w-16 mb-6" style={{ backgroundColor: theme.secondaryColor }} />
          )}
          {block.source && (
            <span
              className="text-[11px] font-bold tracking-[0.25em] uppercase mb-5"
              style={{ color: theme.primaryColor, fontFamily: headingFont }}
            >
              {block.source}
            </span>
          )}
          <h1 className="font-bold mb-3 px-4" style={{ ...headingToCss(docStyle.chapterTitle), textAlign: 'center' }}>
            {block.title}
          </h1>
          {block.subtitle && (
            <p
              className="text-base italic text-neutral-600 max-w-xl mx-auto font-serif px-4"
              style={{ color: theme.secondaryColor }}
            >
              {block.subtitle}
            </p>
          )}
          {nameLine && (
            <>
              {config.showDecorators && (
                <div className="h-[1px] w-16 mt-8 mb-5" style={{ backgroundColor: theme.secondaryColor }} />
              )}
              <p
                className="font-sans text-sm font-semibold tracking-[0.18em] uppercase"
                style={{ color: theme.primaryColor }}
              >
                {nameLine}
              </p>
            </>
          )}
        </section>
      );
    }

    case 'back-page': {
      const innerHeight = isMobileFluid
        ? undefined
        : Math.max(200, docStyle.dimensions.height - docStyle.marginsPx.top - docStyle.marginsPx.bottom);
      const paragraphs = (block.rawText || '')
        .split(/\n{2,}/)
        .map((part) => part.trim())
        .filter(Boolean);
      return (
        <section
          className={`flex flex-col ${fontSizeClass}`}
          data-block-type="back-page"
          aria-label={block.title || 'Back page'}
          style={{
            minHeight: innerHeight,
            paddingTop: isMobileFluid ? 24 : 0,
            paddingBottom: isMobileFluid ? 24 : 0
          }}
        >
          <div className="w-full max-w-xl mx-auto my-auto text-center">
            {config.showDecorators && (
              <div className="h-[1px] w-16 mx-auto mb-5" style={{ backgroundColor: theme.secondaryColor }} />
            )}
            {block.title && (
              <h2 className="font-bold mb-4" style={{ ...headingToCss(docStyle.heading1), textAlign: 'center' }}>
                {block.title}
              </h2>
            )}
            <div className="text-left space-y-3 tb-body-color font-serif leading-relaxed">
              {paragraphs.map((part, i) => (
                <p key={i}>{renderRichText(part, theme, config.citationStyle)}</p>
              ))}
            </div>
          </div>
        </section>
      );
    }

    case 'divider': {
      const look = resolveDividerLook(config.dividerStyle);
      if (!look.mark && !look.showRules) {
        return <div className="h-6 [break-inside:avoid]" data-block-type="divider" aria-hidden="true" />;
      }
      return (
        <div
          className="my-3.5 flex items-center justify-center gap-3 text-neutral-400 [break-inside:avoid]"
          data-block-type="divider"
          aria-hidden="true"
        >
          {look.showRules && <div className="h-[1px] w-12 bg-neutral-300" />}
          {look.mark && (
            <span
              className={`font-serif font-bold ${
                look.markCount > 1 ? 'text-[12px] tracking-[0.35em]' : 'text-[11px] tracking-widest'
              }`}
            >
              {Array.from({ length: look.markCount }).map((_, i) => (
                <span key={i}>{look.mark}</span>
              ))}
            </span>
          )}
          {look.showRules && <div className="h-[1px] w-12 bg-neutral-300" />}
        </div>
      );
    }

    case 'footnote': {
      return (
        <div className="my-2 pt-1 text-[10px] text-neutral-500 font-sans border-t border-neutral-200 [break-inside:avoid]">
          {renderRichText(block.rawText, theme, config.citationStyle)}
        </div>
      );
    }

    case 'image': {
      if (!block.imageSrc) return null;
      const caption = block.imageCaption || block.imageAlt;
      return (
        <figure className="my-4 [break-inside:avoid] text-center" data-block-type="image">
          {/* The same <img> element is shown in the preview and copied to the PDF. */}
          <BlockImage
            src={block.imageSrc}
            alt={block.imageAlt || ''}
            borderColor={theme.borderColor}
          />
          {caption && (
            <figcaption className="mt-1.5 text-[11px] italic text-neutral-600 font-sans leading-snug">
              {caption}
            </figcaption>
          )}
        </figure>
      );
    }

    default:
      return <p className="mb-3 text-neutral-800">{renderRichText(block.rawText, theme, config.citationStyle)}</p>;
  }
}
