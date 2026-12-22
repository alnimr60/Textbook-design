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

export type ColumnLayout = 'two-column' | 'single-column' | 'margin-layout';

export type ContentMode = 'adapted' | 'verbatim';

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
  | 'footnote';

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

export interface ParsedBlock {
  id: string;
  sourceId?: string;
  sourceItemOffset?: number;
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
}

export interface ChapterMetadata {
  chapterNumber: string;
  chapterTitle: string;
  chapterSubtitle: string;
  partName?: string;
  authorOrBookName?: string;
}

export type AdaptationCategory = 'answers' | 'cleanup' | 'headings' | 'structure';

export interface AdaptationItem {
  id: string;
  category: AdaptationCategory;
  actionLabel: string;
  before: string;
  after: string;
  contextRef?: string;
}

export interface AdaptationReport {
  totalCount: number;
  countsByCategory: Record<AdaptationCategory, number>;
  items: AdaptationItem[];
}

export interface TextbookConfig {
  theme: TextbookTheme;
  pageFormat: PageFormat;
  columnLayout: ColumnLayout;
  fontFamily: 'garamond' | 'baskerville' | 'newsreader' | 'crimson' | 'serif4' | 'sans' | 'didot' | 'grotesk' | 'monospace';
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
  contentMode?: ContentMode;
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
