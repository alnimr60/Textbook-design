export type TextbookTheme =
  | 'editorial-aesthetic'
  | 'oxford-classic'
  | 'cambridge-crimson'
  | 'mit-stem'
  | 'springer-emerald'
  | 'norton-editorial'
  | 'monochrome-modern'
  | 'vintage-field-guide'
  | 'brutalist-architect'
  | 'avant-garde-fashion'
  | 'retro-computational'
  | 'nordic-minimal'
  | 'medical-clinical'
  | 'blackstone-legal'
  | 'wabi-sabi-zen'
  | 'quantum-monograph';

export type PageFormat = 'A4' | 'Letter' | 'Textbook' | 'CrownQuarto' | 'TradePaperback';

export type PaperTone = 'pure-white' | 'warm-ivory' | 'natural-cream' | 'cool-slate' | 'obsidian-night';
export type TableStyle = 'booktabs' | 'striped' | 'minimal';

export type DividerStyle = 'ornament' | 'stars' | 'dots' | 'rule' | 'blank';

export type ColumnLayout = 'two-column' | 'single-column' | 'margin-layout';

export type PageOrientation = 'portrait' | 'landscape';

export type FontPairId = 'garamond' | 'baskerville' | 'newsreader' | 'crimson' | 'serif4' | 'sans' | 'didot' | 'grotesk' | 'monospace';

export type CalloutType =
  | 'note'
  | 'definition'
  | 'key-takeaway'
  | 'example'
  | 'case-study'
  | 'warning'
  | 'theorem'
  | 'summary'
  | 'so-what';

export type BlockType =
  | 'chapter-header'
  | 'epigraph'
  | 'heading-1'
  | 'heading-2'
  | 'heading-3'
  | 'paragraph'
  | 'lead-paragraph'
  | 'callout'
  | 'quote'
  | 'pullquote'
  | 'stat-callout'
  | 'step-milestone'
  | 'formula-card'
  | 'equation'
  | 'table'
  | 'question-matching'
  | 'question-mcq'
  | 'question-open'
  | 'answer-key-entry'
  | 'list-unordered'
  | 'list-ordered'
  | 'hierarchy-tree'
  | 'flow-chart'
  | 'divider'
  | 'code'
  | 'footnote'
  | 'references'
  | 'toc'
  | 'title-page'
  | 'back-page'
  | 'image';

export interface TocEntry {
  /** Source block id of the heading. */
  blockId: string;
  label: string;
  level: 1 | 2 | 3;
}

export interface FlowChartNode {
  id: string;
  label: string;
  type?: 'root' | 'column' | 'decision' | 'step' | 'leaf';
  arrow?: '↓' | '↑' | 'none';
  children?: FlowChartNode[];
}

export interface FlowChartData {
  rootLabel: string;
  branches: FlowChartNode[];
}

export interface HierarchyTreeNode {
  id: string;
  label: string;
  depth: number;
  children: HierarchyTreeNode[];
}

export interface HierarchyTreeData {
  rootLabel: string;
  branches: HierarchyTreeNode[];
}

export interface TableData {
  headers: string[];
  rows: string[][];
  caption?: string;
  alignments?: ('left' | 'center' | 'right')[];
  columnWidths?: number[];
  isKeyValueMatrix?: boolean;
}

export interface MatchingItem {
  id: string; // e.g. "1", "2", "3" or "A", "B", "C"
  text: string;
}

export interface MatchingSolution {
  leftId: string;
  rightId: string;
}

export interface MatchingData {
  title?: string;
  instruction?: string;
  leftColumnTitle?: string;
  rightColumnTitle?: string;
  leftItems: MatchingItem[];
  rightItems: MatchingItem[];
  solutions: MatchingSolution[];
  explanation?: string;
}

export interface McqOption {
  letter: string;
  text: string;
  isCorrect?: boolean;
}

export interface NestedListItem {
  text: string;
  depth: number;
}

export type CitationStyle = 'superscript' | 'pill' | 'bracket' | 'hidden';

/** A block captured from rich paste/DOCX conversion: plain text for the editor, marked text for the parser. */
export interface PasteHint {
  plainText: string;
  formattedText: string;
  blockType?: BlockType;
  calloutType?: CalloutType;
  label?: string;
}

/** User corrections to a block's type, keyed by the block's stable text key. */
export type BlockTypeChoice =
  | 'paragraph'
  | 'heading-1'
  | 'heading-2'
  | 'heading-3'
  | 'quote'
  | 'equation'
  | `callout:${CalloutType}`
  /** A specific box style: a built-in CalloutType or `custom:<id>`. */
  | `box:${string}`;

/** Partial content changes keyed by the parser's stable block id (`blk-N`). */
export type BlockEditMap = Record<string, Partial<ParsedBlock>>;

export interface CalloutColorSet {
  bg?: string;
  border?: string;
  titleColor?: string;
}

/** User settings for one built-in callout type. */
export interface BuiltinBoxSetting {
  enabled?: boolean;
  title?: string;
  triggers?: string[];
  colors?: CalloutColorSet;
}

/** A user-created callout box: own title, triggers and colours, built on a built-in look. */
export interface CustomCalloutBox {
  id: string;
  title: string;
  triggers: string[];
  baseType: CalloutType;
  icon?: string;
  colors?: CalloutColorSet;
}

export interface BoxSettings {
  /** When true, any short `Label:` line that is not a reserved structure word becomes a Note-style box. */
  autoBoxLabels?: boolean;
  builtin?: Partial<Record<CalloutType, BuiltinBoxSetting>>;
  custom?: CustomCalloutBox[];
}

export type BlockOverrideMap = Record<string, BlockTypeChoice>;

export type AutoDetectionReason =
  | 'heading-numbered'
  | 'heading-known'
  | 'heading-caps'
  | 'heading-standalone'
  | 'pasted-format';

export interface StructureDetection {
  /** 1-based line number in the editor text. */
  line: number;
  text: string;
  blockType: BlockType;
  calloutType?: CalloutType;
  confidence: 'high' | 'medium';
  reason: AutoDetectionReason;
  label: string;
}

export interface ParsedBlock {
  id: string;
  /** Stable key tied to the block's text, used to attach user type overrides across reparses. */
  overrideKey?: string;
  /** True when a user explicitly chose this block's type. */
  userOverride?: boolean;
  sourceId?: string;
  sourceItemOffset?: number;
  /** Synthetic blocks created by "Add block" stay in the layout even while still empty. */
  keepEmpty?: boolean;
  measuredHeightOverride?: number;
  type: BlockType;
  rawText: string;
  title?: string;
  subtitle?: string;
  statValue?: string;
  statLabel?: string;
  stepNumber?: string;
  formulaNotation?: string;
  items?: string[];
  nestedListItems?: NestedListItem[];
  startIndex?: number;
  calloutType?: CalloutType;
  /** Built-in type id or `custom:<id>`; picks the resolved callout style. */
  calloutStyleId?: string;
  author?: string;
  source?: string;
  isFirstParagraph?: boolean;
  tableData?: TableData;
  matchingData?: MatchingData;
  treeData?: HierarchyTreeData;
  flowChartData?: FlowChartData;
  questionNumber?: string;
  questionText?: string;
  options?: McqOption[];
  correctAnswer?: string;
  explanation?: string;
  hintOrAnswer?: string;
  showSolutionByDefault?: boolean;
  /** Image block: source URL or data URL, alt text and caption. */
  imageSrc?: string;
  imageAlt?: string;
  imageCaption?: string;
  /** Start this block on a new page (shown as a new page in the preview and the PDF). */
  pageBreakBefore?: boolean;
  /** Keep this block on the same page as the start of the block that follows it. */
  keepWithNext?: boolean;
  /** Entries of a generated table-of-contents block. */
  tocEntries?: TocEntry[];
}

export interface ChapterMetadata {
  chapterNumber: string;
  chapterTitle: string;
  chapterSubtitle: string;
  partName?: string;
  authorOrBookName?: string;
}

export interface StyleColors {
  primary?: string;
  secondary?: string;
  accent?: string;
  pageBg?: string;
  cardBg?: string;
  border?: string;
  badgeBg?: string;
  badgeText?: string;
  calloutBg?: string;
  calloutBorder?: string;
  calloutTitle?: string;
}

export interface HeadingStyleOverride {
  fontFamily?: FontPairId;
  size?: number;
  color?: string;
  weight?: number;
  align?: 'left' | 'center' | 'right';
  uppercase?: boolean;
  letterSpacing?: number;
}

export interface RunningBarStyleOverride {
  fontSize?: number;
  color?: string;
  borderColor?: string;
  showPageNumber?: boolean;
  /** Fixed height of the running bar in design pixels. 0 or missing means auto height. */
  height?: number;
  /** Running header: replaces the automatic chapter label. Footer: unused. */
  text?: string;
  /** Footer: replaces the centre note ("Textbook Edition"). Header: unused. */
  note?: string;
}

export interface WatermarkStyle {
  enabled: boolean;
  text: string;
  color: string;
  opacity: number;
  size: number;
  angle: number;
  tiled: boolean;
}

export interface PageMarginMm {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface StyleOverrides {
  colors?: StyleColors;
  /** Per-callout-type overrides (higher priority than the all-box colours in `colors`). */
  callouts?: Partial<Record<CalloutType, CalloutColorSet>>;
  bodyFont?: FontPairId;
  headingFont?: FontPairId;
  bodyFontSize?: number;
  bodyLineHeight?: number;
  bodyTextColor?: string;
  chapterTitle?: HeadingStyleOverride;
  heading1?: HeadingStyleOverride;
  heading2?: HeadingStyleOverride;
  heading3?: HeadingStyleOverride;
  /** Physical page margins in millimetres. */
  pageMargin?: Partial<PageMarginMm>;
  header?: RunningBarStyleOverride;
  footer?: RunningBarStyleOverride;
  watermark?: Partial<WatermarkStyle>;
}

export interface SavedStylePreset {
  id: string;
  name: string;
  savedAt: number;
  config: Pick<
    TextbookConfig,
    | 'theme'
    | 'pageFormat'
    | 'pageOrientation'
    | 'columnLayout'
    | 'fontFamily'
    | 'fontSize'
    | 'paperTone'
    | 'tableStyle'
    | 'citationStyle'
    | 'enableDropCap'
    | 'enableRunningHeader'
    | 'enableRunningFooter'
    | 'enableSectionNumbers'
    | 'textAlignment'
    | 'showDecorators'
    | 'styleOverrides'
    | 'boxes'
  >;
}

export interface LayoutSettings {
  /** How much of the free page height gets text, in percent (60-100). */
  pageFillPercent: number;
  /** Keep a heading on the same page as the start of the block that follows it. */
  keepHeadingsWithNext: boolean;
  /** Let one long paragraph continue on the next page. */
  splitParagraphs: boolean;
  /** Let a long list continue on the next page. */
  splitLists: boolean;
  /** Let a large hierarchy tree continue on the next page. */
  splitTrees: boolean;
  /** Let a long box (callout or quote) continue on the next page. */
  splitBoxes: boolean;
  /** Let a long table continue on the next page, with the table header repeated. */
  splitTables: boolean;
  /** Let a long question continue on the next page. */
  splitQuestions: boolean;
  /** Let a long card (stat, step, formula) continue on the next page. */
  splitCards: boolean;
  /** Do not leave a single line of a split paragraph alone at a page edge. */
  avoidWidows?: boolean;
}

export interface TextbookConfig {
  theme: TextbookTheme;
  pageFormat: PageFormat;
  pageOrientation?: PageOrientation;
  columnLayout: ColumnLayout;
  fontFamily: FontPairId;
  fontSize: 'sm' | 'base' | 'lg';
  enableDropCap: boolean;
  enableRunningHeader: boolean;
  enableRunningFooter: boolean;
  enableSectionNumbers: boolean;
  textAlignment: 'justify' | 'left';
  showDecorators: boolean;
  accentColor?: string;
  paperTone?: PaperTone;
  tableStyle?: TableStyle;
  citationStyle?: CitationStyle;
  /** Add an automatic table of contents with page numbers at the start of the chapter. */
  showTableOfContents?: boolean;
  /** Hide the chapter label, title and subtitle on the first page (CV, letter, handout). */
  hideChapterHeading?: boolean;
  /** Add a title page (book or author name) before the chapter. */
  showTitlePage?: boolean;
  titlePageName?: string;
  /** Add a closing page (for example About the author) after the chapter. */
  backPageEnabled?: boolean;
  backPageTitle?: string;
  backPageText?: string;
  /** Mark used for divider (scene break) blocks. */
  dividerStyle?: DividerStyle;
  /** Mirror left and right margins on even pages, as in a bound book. */
  mirrorMargins?: boolean;
  /** Start each chapter on a right-hand (odd) page; a blank page fills the gap. */
  chapterStartsRecto?: boolean;
  /** Show Roman numerals on front matter pages (title page and table of contents). */
  frontMatterRoman?: boolean;
  /** Print-house export: add crop marks and a bleed area around the trim size. */
  printCropMarks?: boolean;
  /** Print-house export: bleed size in millimetres (0-10). */
  printBleedMm?: number;
  styleOverrides?: StyleOverrides;
  /** Callout box behaviour and per-box settings. */
  boxes?: BoxSettings;
  /** Page-break and page-fill rules. */
  layout?: LayoutSettings;
}

export interface ThemeDefinition {
  id: TextbookTheme;
  name: string;
  tagline: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  bgColor: string;
  cardBgColor: string;
  borderColor: string;
  fontHeader: string;
  fontBody: string;
  badgeBg: string;
  badgeText: string;
  calloutStyles: Partial<Record<CalloutType, { bg: string; border: string; titleColor: string; icon: string }>>;
}
