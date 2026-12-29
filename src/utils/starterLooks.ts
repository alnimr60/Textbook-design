import { LayoutSettings, TextbookConfig } from '../types';
import { createDefaultConfig } from './chapterStorage';
import { DEFAULT_LAYOUT_SETTINGS } from './layoutRules';

export interface StarterLook {
  id: string;
  name: string;
  description: string;
  config: TextbookConfig;
}

type StarterLookOverrides = Partial<Omit<TextbookConfig, 'layout'>> & {
  layout?: Partial<LayoutSettings>;
};

function makeLook(
  id: string,
  name: string,
  description: string,
  overrides: StarterLookOverrides
): StarterLook {
  const base = createDefaultConfig();
  return {
    id,
    name,
    description,
    config: {
      ...base,
      ...overrides,
      layout: { ...DEFAULT_LAYOUT_SETTINGS, ...(overrides.layout || {}) }
    }
  };
}

/**
 * Built-in starter looks. Each one is a complete design, so applying it
 * changes the whole look at once. The user can change anything after that.
 */
export const STARTER_LOOKS: StarterLook[] = [
  makeLook('starter-classic-textbook', 'Classic Textbook', 'Oxford serif on a college textbook page', {
    theme: 'oxford-classic',
    pageFormat: 'Textbook',
    pageOrientation: 'portrait',
    columnLayout: 'single-column',
    fontFamily: 'garamond',
    fontSize: 'base',
    paperTone: 'warm-ivory',
    tableStyle: 'booktabs',
    citationStyle: 'superscript',
    enableDropCap: true,
    textAlignment: 'justify'
  }),
  makeLook('starter-modern-science', 'Modern Science', 'Clean sans headings, striped tables, white page', {
    theme: 'mit-stem',
    pageFormat: 'A4',
    pageOrientation: 'portrait',
    columnLayout: 'single-column',
    fontFamily: 'sans',
    fontSize: 'base',
    paperTone: 'pure-white',
    tableStyle: 'striped',
    citationStyle: 'bracket',
    enableDropCap: false,
    textAlignment: 'left'
  }),
  makeLook('starter-warm-humanities', 'Warm Humanities', 'Warm ivory paper and a literary serif', {
    theme: 'editorial-aesthetic',
    pageFormat: 'A4',
    pageOrientation: 'portrait',
    columnLayout: 'single-column',
    fontFamily: 'newsreader',
    fontSize: 'lg',
    paperTone: 'warm-ivory',
    tableStyle: 'booktabs',
    citationStyle: 'superscript',
    enableDropCap: true,
    textAlignment: 'justify'
  }),
  makeLook('starter-compact-two-column', 'Compact Two Columns', 'Small text in two columns for dense notes', {
    theme: 'nordic-minimal',
    pageFormat: 'Textbook',
    pageOrientation: 'portrait',
    columnLayout: 'two-column',
    fontFamily: 'serif4',
    fontSize: 'sm',
    paperTone: 'pure-white',
    tableStyle: 'minimal',
    citationStyle: 'bracket',
    enableDropCap: false,
    textAlignment: 'justify',
    layout: { pageFillPercent: 90 }
  }),
  makeLook('starter-clinical-handbook', 'Clinical Handbook', 'A5-style handbook with bracket citations', {
    theme: 'medical-clinical',
    pageFormat: 'TradePaperback',
    pageOrientation: 'portrait',
    columnLayout: 'single-column',
    fontFamily: 'baskerville',
    fontSize: 'base',
    paperTone: 'pure-white',
    tableStyle: 'minimal',
    citationStyle: 'bracket',
    enableDropCap: false,
    textAlignment: 'left'
  }),
  makeLook('starter-monograph-letter', 'Monograph Letter', 'US Letter monograph with quiet slate rules', {
    theme: 'monochrome-modern',
    pageFormat: 'Letter',
    pageOrientation: 'portrait',
    columnLayout: 'single-column',
    fontFamily: 'sans',
    fontSize: 'base',
    paperTone: 'cool-slate',
    tableStyle: 'booktabs',
    citationStyle: 'superscript',
    enableDropCap: true,
    textAlignment: 'justify'
  })
];
