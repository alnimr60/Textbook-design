import type { CSSProperties } from 'react';
import {
  BoxSettings,
  CalloutType,
  FontPairId,
  HeadingStyleOverride,
  PageMarginMm,
  RunningBarStyleOverride,
  StyleOverrides,
  TextbookConfig,
  ThemeDefinition,
  WatermarkStyle
} from '../types';
import { FONT_PAIRS, PAPER_TONES, THEMES } from './themeData';
import { getPageDimensionsPx } from './pageSizes';

const MM_TO_PX = 96 / 25.4;

export const CALLOUT_TYPES: CalloutType[] = [
  'note',
  'definition',
  'key-takeaway',
  'example',
  'case-study',
  'warning',
  'theorem',
  'summary',
  'so-what'
];

export interface ResolvedCalloutStyle {
  bg: string;
  border: string;
  titleColor: string;
  icon: string;
}

export const DEFAULT_CALLOUT_ICONS: Record<CalloutType, string> = {
  note: 'Info',
  definition: 'BookOpen',
  'key-takeaway': 'CheckCircle2',
  example: 'Lightbulb',
  'case-study': 'FileText',
  warning: 'AlertTriangle',
  theorem: 'Compass',
  summary: 'ListOrdered',
  'so-what': 'Sparkles'
};

export const DEFAULT_PAGE_MARGIN_MM: PageMarginMm = {
  top: 12.7,
  right: 14.8,
  bottom: 12.7,
  left: 14.8
};

export const DEFAULT_WATERMARK: WatermarkStyle = {
  enabled: false,
  text: 'DRAFT',
  color: '#6b7280',
  opacity: 0.1,
  size: 76,
  angle: -30,
  tiled: false
};

const FALLBACK_HEADING_FONT = "'Newsreader', Georgia, serif";
const FALLBACK_BODY_FONT = "'Newsreader', Georgia, serif";
// Non-Latin scripts the theme fonts do not cover. The preview uses these web fonts
// before the system fallback; the PDF export has its own TrueType copies.
const SCRIPT_FALLBACK_FONTS = "'Noto Sans Devanagari', 'Noto Sans SC', 'Noto Emoji', 'Segoe UI Emoji', 'Apple Color Emoji', sans-serif";

export const DEFAULT_BODY_TEXT_COLOR = '#262626';

const BODY_SIZE_BY_PRESET: Record<TextbookConfig['fontSize'], number> = {
  sm: 12.5,
  base: 14,
  lg: 15.5
};

const BODY_LINE_HEIGHT_BY_PRESET: Record<TextbookConfig['fontSize'], number> = {
  sm: 1.6,
  base: 1.65,
  lg: 1.75
};

const TITLE_SIZE_BY_PRESET: Record<TextbookConfig['fontSize'], number> = {
  sm: 26,
  base: 30,
  lg: 34
};

const H1_SIZE_BY_PRESET: Record<TextbookConfig['fontSize'], number> = {
  sm: 20,
  base: 22,
  lg: 24
};

const H2_SIZE_BY_PRESET: Record<TextbookConfig['fontSize'], number> = {
  sm: 15,
  base: 17,
  lg: 19
};

const H3_SIZE_BY_PRESET: Record<TextbookConfig['fontSize'], number> = {
  sm: 11.5,
  base: 13,
  lg: 15
};

export interface ResolvedHeadingStyle {
  fontFamily: string;
  size: number;
  color: string;
  weight: number;
  align: 'left' | 'center' | 'right';
  uppercase: boolean;
  letterSpacing: number;
}

export interface ResolvedRunningBar {
  fontSize: number;
  color: string;
  borderColor: string;
  showPageNumber: boolean;
  /** Fixed bar height in design pixels. 0 means auto height. */
  height: number;
  /** Running header: custom label replacing the automatic chapter label. */
  text: string;
  /** Running footer: custom centre note replacing "Textbook Edition". */
  note: string;
}

export interface ResolvedDocumentStyle {
  theme: ThemeDefinition;
  headingFont: string;
  bodyFont: string;
  bodyFontSize: number;
  bodyLineHeight: number;
  bodyTextColor: string;
  pageBg: string;
  dimensions: { width: number; height: number };
  marginsPx: { top: number; right: number; bottom: number; left: number };
  chapterTitle: ResolvedHeadingStyle;
  heading1: ResolvedHeadingStyle;
  heading2: ResolvedHeadingStyle;
  heading3: ResolvedHeadingStyle;
  header: ResolvedRunningBar;
  footer: ResolvedRunningBar;
  watermark: WatermarkStyle;
  /** Styles keyed by built-in callout type and by `custom:<id>` for user boxes. */
  calloutStyles: Record<string, ResolvedCalloutStyle>;
}

export function getFontPair(id: FontPairId | undefined) {
  return FONT_PAIRS.find((pair) => pair.id === id) || FONT_PAIRS[0];
}

export function getFontPairId(id: FontPairId | undefined): FontPairId {
  return FONT_PAIRS.some((pair) => pair.id === id) ? (id as FontPairId) : 'garamond';
}

function resolveHeading(
  base: ResolvedHeadingStyle,
  override: HeadingStyleOverride | undefined,
  headingPairId: FontPairId | undefined,
  resolvedHeadingFont: string
): ResolvedHeadingStyle {
  if (!override) return base;
  const pair = override.fontFamily ? getFontPair(override.fontFamily) : null;
  return {
    fontFamily: pair ? pair.header : headingPairId ? resolvedHeadingFont : base.fontFamily,
    size: override.size ?? base.size,
    color: override.color ?? base.color,
    weight: override.weight ?? base.weight,
    align: override.align ?? base.align,
    uppercase: override.uppercase ?? base.uppercase,
    letterSpacing: override.letterSpacing ?? base.letterSpacing
  };
}

function resolveRunningBar(
  override: RunningBarStyleOverride | undefined,
  theme: ThemeDefinition
): ResolvedRunningBar {
  return {
    fontSize: override?.fontSize ?? 10.5,
    color: override?.color || '#737373',
    borderColor: override?.borderColor || theme.borderColor,
    showPageNumber: override?.showPageNumber ?? true,
    height:
      typeof override?.height === 'number' && Number.isFinite(override.height)
        ? Math.min(160, Math.max(0, Math.round(override.height)))
        : 0,
    text: override?.text?.trim() || '',
    note: override?.note?.trim() || ''
  };
}

/**
 * Converts a theme preset + the user's design choices into concrete values.
 * This is the single source of truth for preview, pagination and export.
 */
export function resolveDocumentStyle(config: TextbookConfig): ResolvedDocumentStyle {
  const overrides: StyleOverrides = config.styleOverrides || {};
  const baseTheme = THEMES[config.theme] || THEMES['oxford-classic'];

  const basePair = getFontPair(config.fontFamily);
  const bodyPair = overrides.bodyFont ? getFontPair(overrides.bodyFont) : basePair;
  const headingPair = overrides.headingFont ? getFontPair(overrides.headingFont) : basePair;
  const bodyFont = `${bodyPair.body || FALLBACK_BODY_FONT}, ${SCRIPT_FALLBACK_FONTS}`;
  const headingFont = `${headingPair.header || FALLBACK_HEADING_FONT}, ${SCRIPT_FALLBACK_FONTS}`;

  const c = overrides.colors || {};

  const toneBg = config.paperTone
    ? PAPER_TONES.find((tone) => tone.id === config.paperTone)?.bg
    : undefined;
  const pageBg = c.pageBg || toneBg || baseTheme.bgColor;

  // Start from each theme's per-type palette, then apply all-box and per-box colours.
  const resolvedCallouts: Record<string, ResolvedCalloutStyle> = {};
  const builtinCalloutColors = overrides.callouts || {};
  for (const type of CALLOUT_TYPES) {
    const baseCallout = baseTheme.calloutStyles?.[type];
    const fallbackCallout = baseTheme.calloutStyles?.['note'];
    const source = baseCallout || fallbackCallout || {
      bg: baseTheme.cardBgColor,
      border: baseTheme.primaryColor,
      titleColor: baseTheme.primaryColor,
      icon: DEFAULT_CALLOUT_ICONS[type]
    };
    const boxColor = builtinCalloutColors[type] || {};
    const boxSettingColor = config.boxes?.builtin?.[type]?.colors || {};
    resolvedCallouts[type] = {
      bg: boxSettingColor.bg || boxColor.bg || c.calloutBg || source.bg,
      border: boxSettingColor.border || boxColor.border || c.calloutBorder || source.border,
      titleColor: boxSettingColor.titleColor || boxColor.titleColor || c.calloutTitle || source.titleColor,
      icon: source.icon || DEFAULT_CALLOUT_ICONS[type]
    };
  }

  // Custom boxes inherit the resolved look of their base type, then their own colours.
  for (const custom of config.boxes?.custom || []) {
    if (!custom || !custom.id) continue;
    const base = resolvedCallouts[custom.baseType] || resolvedCallouts.note;
    const colors = custom.colors || {};
    resolvedCallouts[`custom:${custom.id}`] = {
      bg: colors.bg || base.bg,
      border: colors.border || base.border,
      titleColor: colors.titleColor || base.titleColor,
      icon: custom.icon || base.icon
    };
  }

  const calloutStyles: ThemeDefinition['calloutStyles'] = {};
  for (const type of CALLOUT_TYPES) {
    calloutStyles[type] = resolvedCallouts[type];
  }

  const theme: ThemeDefinition = {
    ...baseTheme,
    primaryColor: c.primary || baseTheme.primaryColor,
    secondaryColor: c.secondary || baseTheme.secondaryColor,
    accentColor: c.accent || baseTheme.accentColor,
    bgColor: pageBg,
    cardBgColor: c.cardBg || baseTheme.cardBgColor,
    borderColor: c.border || baseTheme.borderColor,
    badgeBg: c.badgeBg || baseTheme.badgeBg,
    badgeText: c.badgeText || baseTheme.badgeText,
    calloutStyles
  };

  // Per-type callouts can be addressed by custom id as well as built-in type.
  const allCalloutStyles: Record<string, ResolvedCalloutStyle> = resolvedCallouts;

  const bodyFontSize = overrides.bodyFontSize ?? BODY_SIZE_BY_PRESET[config.fontSize] ?? 14;
  const bodyLineHeight =
    overrides.bodyLineHeight ?? BODY_LINE_HEIGHT_BY_PRESET[config.fontSize] ?? 1.65;
  const bodyTextColor = overrides.bodyTextColor || DEFAULT_BODY_TEXT_COLOR;

  const chapterTitle = resolveHeading(
    {
      fontFamily: headingFont,
      size: TITLE_SIZE_BY_PRESET[config.fontSize] ?? 30,
      color: theme.primaryColor,
      weight: 700,
      align: 'center',
      uppercase: false,
      letterSpacing: -0.025
    },
    overrides.chapterTitle,
    overrides.headingFont,
    headingFont
  );

  const heading1 = resolveHeading(
    {
      fontFamily: headingFont,
      size: H1_SIZE_BY_PRESET[config.fontSize] ?? 22,
      color: theme.primaryColor,
      weight: 700,
      align: 'left',
      uppercase: false,
      letterSpacing: -0.015
    },
    overrides.heading1,
    overrides.headingFont,
    headingFont
  );

  const heading2 = resolveHeading(
    {
      fontFamily: headingFont,
      size: H2_SIZE_BY_PRESET[config.fontSize] ?? 17,
      color: theme.primaryColor,
      weight: 700,
      align: 'left',
      uppercase: false,
      letterSpacing: -0.01
    },
    overrides.heading2,
    overrides.headingFont,
    headingFont
  );

  const heading3 = resolveHeading(
    {
      fontFamily: headingFont,
      size: H3_SIZE_BY_PRESET[config.fontSize] ?? 13,
      color: theme.secondaryColor,
      weight: 700,
      align: 'left',
      uppercase: true,
      letterSpacing: 0.05
    },
    overrides.heading3,
    overrides.headingFont,
    headingFont
  );

  const marginsPx = resolvePageMarginsPx(config);

  const wm = overrides.watermark || {};
  const opacity = Number.isFinite(wm.opacity)
    ? Math.min(0.65, Math.max(0.02, wm.opacity as number))
    : DEFAULT_WATERMARK.opacity;
  const size = Number.isFinite(wm.size)
    ? Math.min(220, Math.max(18, wm.size as number))
    : DEFAULT_WATERMARK.size;
  const angle = Number.isFinite(wm.angle)
    ? Math.min(90, Math.max(-90, wm.angle as number))
    : DEFAULT_WATERMARK.angle;
  const watermark: WatermarkStyle = {
    enabled: Boolean(wm.enabled),
    text: (wm.text ?? DEFAULT_WATERMARK.text).trim() || DEFAULT_WATERMARK.text,
    color: wm.color || DEFAULT_WATERMARK.color,
    opacity,
    size,
    angle,
    tiled: wm.tiled ?? DEFAULT_WATERMARK.tiled
  };

  return {
    theme,
    headingFont,
    bodyFont,
    bodyFontSize,
    bodyLineHeight,
    bodyTextColor,
    pageBg,
    dimensions: getPageDimensionsPx(config.pageFormat, config.pageOrientation),
    marginsPx,
    chapterTitle,
    heading1,
    heading2,
    heading3,
    header: resolveRunningBar(overrides.header, theme),
    footer: resolveRunningBar(overrides.footer, theme),
    watermark,
    calloutStyles: allCalloutStyles
  };
}

/** Margins in design pixels for a given config. */
export function resolvePageMarginsPx(config: TextbookConfig): {
  top: number;
  right: number;
  bottom: number;
  left: number;
} {
  const marginMm: PageMarginMm = {
    ...DEFAULT_PAGE_MARGIN_MM,
    ...(config.styleOverrides?.pageMargin || {})
  };
  return {
    top: Math.round(marginMm.top * MM_TO_PX),
    right: Math.round(marginMm.right * MM_TO_PX),
    bottom: Math.round(marginMm.bottom * MM_TO_PX),
    left: Math.round(marginMm.left * MM_TO_PX)
  };
}

export function headingToCss(style: ResolvedHeadingStyle): CSSProperties {
  return {
    fontFamily: style.fontFamily,
    fontSize: `${style.size}px`,
    color: style.color,
    fontWeight: style.weight,
    textAlign: style.align,
    textTransform: style.uppercase ? 'uppercase' : 'none',
    letterSpacing: `${style.letterSpacing}em`,
    lineHeight: 1.18
  };
}

/** Stable signature of all style overrides, used to invalidate layout measurements. */
export function styleOverrideSignature(config: TextbookConfig): string {
  return JSON.stringify([config.styleOverrides || {}, config.boxes || {}]);
}
