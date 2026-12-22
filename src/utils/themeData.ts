import { TextbookTheme, ThemeDefinition, PageFormat } from '../types';

export const THEMES: Record<TextbookTheme, ThemeDefinition> = {
  'editorial-aesthetic': {
    id: 'editorial-aesthetic',
    name: 'Editorial Aesthetic',
    tagline: 'Warm ivory canvas with rich carbon ink, burnt terracotta rules, and literary typography',
    primaryColor: '#1a1a1a', // Rich Carbon Ink
    secondaryColor: '#9a3412', // Burnt Terracotta / Ochre
    accentColor: '#44403c', // Warm Charcoal
    bgColor: '#fcfcf9', // Warm Archival Ivory
    cardBgColor: '#f5f5f0', // Soft Linen Paper
    borderColor: '#d6d6ce', // Crisp Litho Rule
    fontHeader: "'Newsreader', 'Cormorant Garamond', Georgia, serif",
    fontBody: "'Newsreader', 'EB Garamond', Georgia, serif",
    badgeBg: '#efefe8',
    badgeText: '#1a1a1a',
    calloutStyles: {
      'note': { bg: '#f5f5ef', border: '#78716c', titleColor: '#1c1917', icon: 'Info' },
      'definition': { bg: '#fefce8', border: '#ca8a04', titleColor: '#713f12', icon: 'BookOpen' },
      'key-takeaway': { bg: '#f2f7f4', border: '#2d6a4f', titleColor: '#1b4332', icon: 'CheckCircle2' },
      'example': { bg: '#fbf7f0', border: '#c2410c', titleColor: '#7c2d12', icon: 'Lightbulb' },
      'case-study': { bg: '#f4f4f0', border: '#57534e', titleColor: '#292524', icon: 'FileText' },
      'warning': { bg: '#fdf2f0', border: '#dc2626', titleColor: '#991b1b', icon: 'AlertTriangle' },
      'theorem': { bg: '#f4f6f8', border: '#334155', titleColor: '#0f172a', icon: 'Compass' },
      'summary': { bg: '#f2f2eb', border: '#1a1a1a', titleColor: '#1a1a1a', icon: 'ListOrdered' },
      'so-what': { bg: '#fefce8', border: '#ea580c', titleColor: '#c2410c', icon: 'Sparkles' }
    }
  },
  'oxford-classic': {
    id: 'oxford-classic',
    name: 'Oxford Academic',
    tagline: 'Classic University Press styling with deep navy and antique ochre rules',
    primaryColor: '#1e3a8a', // Oxford Blue
    secondaryColor: '#b45309', // Amber Ochre
    accentColor: '#1e293b',
    bgColor: '#ffffff',
    cardBgColor: '#f8fafc',
    borderColor: '#cbd5e1',
    fontHeader: "'Cinzel', 'Cormorant Garamond', Georgia, serif",
    fontBody: "'EB Garamond', 'Cormorant Garamond', Georgia, serif",
    badgeBg: '#e0e7ff',
    badgeText: '#1e3a8a',
    calloutStyles: {
      'note': { bg: '#eff6ff', border: '#3b82f6', titleColor: '#1e40af', icon: 'Info' },
      'definition': { bg: '#fefce8', border: '#ca8a04', titleColor: '#854d0e', icon: 'BookOpen' },
      'key-takeaway': { bg: '#f0fdf4', border: '#22c55e', titleColor: '#166534', icon: 'CheckCircle2' },
      'example': { bg: '#faf5ff', border: '#a855f7', titleColor: '#6b21a8', icon: 'Lightbulb' },
      'case-study': { bg: '#f8fafc', border: '#64748b', titleColor: '#1e293b', icon: 'FileText' },
      'warning': { bg: '#fef2f2', border: '#ef4444', titleColor: '#991b1b', icon: 'AlertTriangle' },
      'theorem': { bg: '#f0fdfa', border: '#14b8a6', titleColor: '#115e59', icon: 'Compass' },
      'summary': { bg: '#f1f5f9', border: '#475569', titleColor: '#0f172a', icon: 'ListOrdered' }
    }
  },
  'cambridge-crimson': {
    id: 'cambridge-crimson',
    name: 'Cambridge Crimson',
    tagline: 'Distinguished humanities & social sciences monograph aesthetic',
    primaryColor: '#881337', // Deep Crimson
    secondaryColor: '#9a3412', // Rust
    accentColor: '#4c0519',
    bgColor: '#ffffff',
    cardBgColor: '#fff1f2',
    borderColor: '#fecdd3',
    fontHeader: "'Libre Baskerville', 'Crimson Pro', Georgia, serif",
    fontBody: "'Crimson Pro', 'Newsreader', Georgia, serif",
    badgeBg: '#ffe4e6',
    badgeText: '#881337',
    calloutStyles: {
      'note': { bg: '#fff1f2', border: '#f43f5e', titleColor: '#881337', icon: 'Info' },
      'definition': { bg: '#fef3c7', border: '#f59e0b', titleColor: '#92400e', icon: 'BookOpen' },
      'key-takeaway': { bg: '#ecfdf5', border: '#10b981', titleColor: '#065f46', icon: 'CheckCircle2' },
      'example': { bg: '#fff7ed', border: '#f97316', titleColor: '#9a3412', icon: 'Lightbulb' },
      'case-study': { bg: '#faf5ff', border: '#c084fc', titleColor: '#581c87', icon: 'FileText' },
      'warning': { bg: '#fef2f2', border: '#dc2626', titleColor: '#7f1d1d', icon: 'AlertTriangle' },
      'theorem': { bg: '#f0f9ff', border: '#0284c7', titleColor: '#0369a1', icon: 'Compass' },
      'summary': { bg: '#fff1f2', border: '#be123c', titleColor: '#4c0519', icon: 'ListOrdered' }
    }
  },
  'mit-stem': {
    id: 'mit-stem',
    name: 'MIT Technical Press',
    tagline: 'Clean, structured engineering & computer science textbook layout',
    primaryColor: '#0284c7', // Sky / Cobalt
    secondaryColor: '#0f172a', // Slate
    accentColor: '#2563eb',
    bgColor: '#ffffff',
    cardBgColor: '#f8fafc',
    borderColor: '#e2e8f0',
    fontHeader: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif",
    fontBody: "'Source Serif 4', 'Newsreader', Georgia, serif",
    badgeBg: '#e0f2fe',
    badgeText: '#0369a1',
    calloutStyles: {
      'note': { bg: '#f0f9ff', border: '#0284c7', titleColor: '#075985', icon: 'Info' },
      'definition': { bg: '#f8fafc', border: '#3b82f6', titleColor: '#1d4ed8', icon: 'BookOpen' },
      'key-takeaway': { bg: '#f0fdf4', border: '#16a34a', titleColor: '#166534', icon: 'CheckCircle2' },
      'example': { bg: '#fafaf9', border: '#78716c', titleColor: '#292524', icon: 'Lightbulb' },
      'case-study': { bg: '#f1f5f9', border: '#475569', titleColor: '#0f172a', icon: 'FileText' },
      'warning': { bg: '#fef2f2', border: '#ef4444', titleColor: '#991b1b', icon: 'AlertTriangle' },
      'theorem': { bg: '#eef2ff', border: '#6366f1', titleColor: '#3730a3', icon: 'Compass' },
      'summary': { bg: '#f8fafc', border: '#0284c7', titleColor: '#0c4a6e', icon: 'ListOrdered' }
    }
  },
  'springer-emerald': {
    id: 'springer-emerald',
    name: 'Springer Nature & Biology',
    tagline: 'Refined scientific editorial style with emerald hues and clear hierarchy',
    primaryColor: '#065f46', // Deep Emerald
    secondaryColor: '#047857', // Forest
    accentColor: '#064e3b',
    bgColor: '#ffffff',
    cardBgColor: '#f0fdf4',
    borderColor: '#bbf7d0',
    fontHeader: "'Newsreader', 'Cormorant Garamond', Georgia, serif",
    fontBody: "'Newsreader', 'EB Garamond', Georgia, serif",
    badgeBg: '#dcfce7',
    badgeText: '#166534',
    calloutStyles: {
      'note': { bg: '#f0fdf4', border: '#10b981', titleColor: '#065f46', icon: 'Info' },
      'definition': { bg: '#ecfdf5', border: '#059669', titleColor: '#064e3b', icon: 'BookOpen' },
      'key-takeaway': { bg: '#f0fdfa', border: '#14b8a6', titleColor: '#115e59', icon: 'CheckCircle2' },
      'example': { bg: '#fefce8', border: '#eab308', titleColor: '#713f12', icon: 'Lightbulb' },
      'case-study': { bg: '#f8fafc', border: '#64748b', titleColor: '#334155', icon: 'FileText' },
      'warning': { bg: '#fff1f2', border: '#f43f5e', titleColor: '#9f1239', icon: 'AlertTriangle' },
      'theorem': { bg: '#f0fdf4', border: '#047857', titleColor: '#064e3b', icon: 'Compass' },
      'summary': { bg: '#ecfdf5', border: '#065f46', titleColor: '#022c22', icon: 'ListOrdered' }
    }
  },
  'norton-editorial': {
    id: 'norton-editorial',
    name: 'Norton Literary Critical',
    tagline: 'Warm literary edition with amber accents, drop ornaments and rich serif body',
    primaryColor: '#451a03', // Warm Walnut
    secondaryColor: '#b45309', // Amber
    accentColor: '#78350f',
    bgColor: '#fffdfa',
    cardBgColor: '#fefce8',
    borderColor: '#fed7aa',
    fontHeader: "'Cormorant Garamond', 'Cinzel', Georgia, serif",
    fontBody: "'Cormorant Garamond', 'EB Garamond', Georgia, serif",
    badgeBg: '#fef3c7',
    badgeText: '#92400e',
    calloutStyles: {
      'note': { bg: '#fffbeb', border: '#f59e0b', titleColor: '#92400e', icon: 'Info' },
      'definition': { bg: '#fafaf9', border: '#a8a29e', titleColor: '#44403c', icon: 'BookOpen' },
      'key-takeaway': { bg: '#fefce8', border: '#ca8a04', titleColor: '#713f12', icon: 'CheckCircle2' },
      'example': { bg: '#fff7ed', border: '#fb923c', titleColor: '#9a3412', icon: 'Lightbulb' },
      'case-study': { bg: '#fafaf9', border: '#78716c', titleColor: '#292524', icon: 'FileText' },
      'warning': { bg: '#fef2f2', border: '#f87171', titleColor: '#991b1b', icon: 'AlertTriangle' },
      'theorem': { bg: '#fffbeb', border: '#d97706', titleColor: '#78350f', icon: 'Compass' },
      'summary': { bg: '#fef3c7', border: '#b45309', titleColor: '#451a03', icon: 'ListOrdered' }
    }
  },
  'monochrome-modern': {
    id: 'monochrome-modern',
    name: 'Monochrome Monograph',
    tagline: 'Minimalist high-contrast black & white publication with crisp geometric lines',
    primaryColor: '#09090b', // Zinc 950
    secondaryColor: '#52525b', // Zinc 600
    accentColor: '#18181b',
    bgColor: '#ffffff',
    cardBgColor: '#f4f4f5',
    borderColor: '#e4e4e7',
    fontHeader: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif",
    fontBody: "'Newsreader', 'Source Serif 4', Georgia, serif",
    badgeBg: '#e4e4e7',
    badgeText: '#18181b',
    calloutStyles: {
      'note': { bg: '#fafafa', border: '#18181b', titleColor: '#09090b', icon: 'Info' },
      'definition': { bg: '#f4f4f5', border: '#27272a', titleColor: '#09090b', icon: 'BookOpen' },
      'key-takeaway': { bg: '#f4f4f5', border: '#09090b', titleColor: '#09090b', icon: 'CheckCircle2' },
      'example': { bg: '#fafafa', border: '#71717a', titleColor: '#27272a', icon: 'Lightbulb' },
      'case-study': { bg: '#f4f4f5', border: '#52525b', titleColor: '#18181b', icon: 'FileText' },
      'warning': { bg: '#fafafa', border: '#09090b', titleColor: '#09090b', icon: 'AlertTriangle' },
      'theorem': { bg: '#f4f4f5', border: '#18181b', titleColor: '#09090b', icon: 'Compass' },
      'summary': { bg: '#f4f4f5', border: '#09090b', titleColor: '#09090b', icon: 'ListOrdered' }
    }
  },
  'vintage-field-guide': {
    id: 'vintage-field-guide',
    name: 'Vintage Field Guide',
    tagline: 'Earthy sepia tones, botanical greens, and classic typography for natural history',
    primaryColor: '#3f6212', // Olive Green
    secondaryColor: '#78350f', // Amber Brown
    accentColor: '#14532d',
    bgColor: '#fdf8f5', // Old Paper
    cardBgColor: '#f5efe6', // Aged Linen
    borderColor: '#d6c7b3',
    fontHeader: "'Playfair Display', Georgia, serif",
    fontBody: "'EB Garamond', Georgia, serif",
    badgeBg: '#e6d5c3',
    badgeText: '#3f6212',
    calloutStyles: {
      'note': { bg: '#f1ebd9', border: '#65a30d', titleColor: '#3f6212', icon: 'Info' },
      'definition': { bg: '#f5efe6', border: '#b45309', titleColor: '#78350f', icon: 'BookOpen' },
      'key-takeaway': { bg: '#eef2e6', border: '#4d7c0f', titleColor: '#14532d', icon: 'CheckCircle2' },
      'example': { bg: '#faeddf', border: '#d97706', titleColor: '#92400e', icon: 'Lightbulb' },
      'case-study': { bg: '#ece6da', border: '#78716c', titleColor: '#44403c', icon: 'FileText' },
      'warning': { bg: '#fce8e8', border: '#dc2626', titleColor: '#991b1b', icon: 'AlertTriangle' },
      'theorem': { bg: '#eef2e6', border: '#3f6212', titleColor: '#14532d', icon: 'Compass' },
      'summary': { bg: '#f5efe6', border: '#78350f', titleColor: '#451a03', icon: 'ListOrdered' }
    }
  },
  'brutalist-architect': {
    id: 'brutalist-architect',
    name: 'Brutalist Architect',
    tagline: 'Raw, stark, unapologetic. High contrast borders and modern grotesk typography.',
    primaryColor: '#000000',
    secondaryColor: '#f97316', // Neon Orange accent
    accentColor: '#000000',
    bgColor: '#ffffff',
    cardBgColor: '#f4f4f5',
    borderColor: '#000000', // Thick borders
    fontHeader: "'Space Grotesk', system-ui, sans-serif",
    fontBody: "'Space Grotesk', system-ui, sans-serif",
    badgeBg: '#000000',
    badgeText: '#ffffff',
    calloutStyles: {
      'note': { bg: '#f4f4f5', border: '#000000', titleColor: '#000000', icon: 'Info' },
      'definition': { bg: '#fff7ed', border: '#f97316', titleColor: '#c2410c', icon: 'BookOpen' },
      'key-takeaway': { bg: '#000000', border: '#000000', titleColor: '#ffffff', icon: 'CheckCircle2' },
      'example': { bg: '#f4f4f5', border: '#000000', titleColor: '#000000', icon: 'Lightbulb' },
      'case-study': { bg: '#ffffff', border: '#000000', titleColor: '#000000', icon: 'FileText' },
      'warning': { bg: '#fee2e2', border: '#dc2626', titleColor: '#991b1b', icon: 'AlertTriangle' },
      'theorem': { bg: '#f4f4f5', border: '#000000', titleColor: '#000000', icon: 'Compass' },
      'summary': { bg: '#000000', border: '#000000', titleColor: '#ffffff', icon: 'ListOrdered' }
    }
  },
  'avant-garde-fashion': {
    id: 'avant-garde-fashion',
    name: 'Avant-Garde Editorial',
    tagline: 'High-fashion minimalism. Vast white space, razor-thin didone serifs, ultimate elegance.',
    primaryColor: '#18181b',
    secondaryColor: '#a1a1aa',
    accentColor: '#000000',
    bgColor: '#ffffff',
    cardBgColor: '#ffffff',
    borderColor: '#e4e4e7', // Very thin
    fontHeader: "'Playfair Display', Georgia, serif",
    fontBody: "'EB Garamond', Georgia, serif",
    badgeBg: '#ffffff',
    badgeText: '#18181b',
    calloutStyles: {
      'note': { bg: '#ffffff', border: '#e4e4e7', titleColor: '#18181b', icon: 'Info' },
      'definition': { bg: '#ffffff', border: '#e4e4e7', titleColor: '#18181b', icon: 'BookOpen' },
      'key-takeaway': { bg: '#ffffff', border: '#18181b', titleColor: '#18181b', icon: 'CheckCircle2' },
      'example': { bg: '#ffffff', border: '#e4e4e7', titleColor: '#18181b', icon: 'Lightbulb' },
      'case-study': { bg: '#ffffff', border: '#e4e4e7', titleColor: '#18181b', icon: 'FileText' },
      'warning': { bg: '#ffffff', border: '#ef4444', titleColor: '#991b1b', icon: 'AlertTriangle' },
      'theorem': { bg: '#ffffff', border: '#e4e4e7', titleColor: '#18181b', icon: 'Compass' },
      'summary': { bg: '#ffffff', border: '#18181b', titleColor: '#18181b', icon: 'ListOrdered' }
    }
  },
  'retro-computational': {
    id: 'retro-computational',
    name: 'Retro Computational',
    tagline: 'Classic 80s computer manual aesthetic. Monospace fonts, structured arrays.',
    primaryColor: '#2563eb', // IBM Blue
    secondaryColor: '#4b5563',
    accentColor: '#1d4ed8',
    bgColor: '#fafafa',
    cardBgColor: '#f3f4f6',
    borderColor: '#9ca3af',
    fontHeader: "'Fira Code', 'Space Mono', monospace",
    fontBody: "'Fira Code', 'Space Mono', monospace",
    badgeBg: '#dbeafe',
    badgeText: '#1e3a8a',
    calloutStyles: {
      'note': { bg: '#f3f4f6', border: '#9ca3af', titleColor: '#374151', icon: 'Info' },
      'definition': { bg: '#eff6ff', border: '#3b82f6', titleColor: '#1d4ed8', icon: 'BookOpen' },
      'key-takeaway': { bg: '#e0f2fe', border: '#0284c7', titleColor: '#0369a1', icon: 'CheckCircle2' },
      'example': { bg: '#f3f4f6', border: '#9ca3af', titleColor: '#374151', icon: 'Lightbulb' },
      'case-study': { bg: '#f3f4f6', border: '#4b5563', titleColor: '#1f2937', icon: 'FileText' },
      'warning': { bg: '#fee2e2', border: '#ef4444', titleColor: '#b91c1c', icon: 'AlertTriangle' },
      'theorem': { bg: '#e0e7ff', border: '#6366f1', titleColor: '#4338ca', icon: 'Compass' },
      'summary': { bg: '#eff6ff', border: '#2563eb', titleColor: '#1e40af', icon: 'ListOrdered' }
    }
  },
  'nordic-minimal': {
    id: 'nordic-minimal',
    name: 'Nordic & Scandinavian',
    tagline: 'Quiet Danish minimalism. Cool slate rules, soft fog-blue badges, pure airy typography.',
    primaryColor: '#334155', // Slate 700
    secondaryColor: '#0284c7', // Sky Blue
    accentColor: '#1e293b',
    bgColor: '#fafaf9',
    cardBgColor: '#f1f5f9',
    borderColor: '#cbd5e1',
    fontHeader: "'Plus Jakarta Sans', system-ui, sans-serif",
    fontBody: "'Newsreader', Georgia, serif",
    badgeBg: '#e2e8f0',
    badgeText: '#334155',
    calloutStyles: {
      'note': { bg: '#f8fafc', border: '#94a3b8', titleColor: '#334155', icon: 'Info' },
      'definition': { bg: '#f1f5f9', border: '#64748b', titleColor: '#1e293b', icon: 'BookOpen' },
      'key-takeaway': { bg: '#f0fdf4', border: '#4ade80', titleColor: '#166534', icon: 'CheckCircle2' },
      'example': { bg: '#f8fafc', border: '#cbd5e1', titleColor: '#475569', icon: 'Lightbulb' },
      'case-study': { bg: '#f1f5f9', border: '#94a3b8', titleColor: '#1e293b', icon: 'FileText' },
      'warning': { bg: '#fff1f2', border: '#fb7185', titleColor: '#9f1239', icon: 'AlertTriangle' },
      'theorem': { bg: '#f0f9ff', border: '#38bdf8', titleColor: '#0369a1', icon: 'Compass' },
      'summary': { bg: '#f1f5f9', border: '#475569', titleColor: '#1e293b', icon: 'ListOrdered' }
    }
  },
  'medical-clinical': {
    id: 'medical-clinical',
    name: 'Lancet & Clinical Medicine',
    tagline: 'High-precision clinical journal layout. Crisp cobalt rule, cyan data cards, surgical legibility.',
    primaryColor: '#0369a1', // Clinical Cyan/Cobalt
    secondaryColor: '#0d9488', // Medical Teal
    accentColor: '#0c4a6e',
    bgColor: '#ffffff',
    cardBgColor: '#f0f9ff',
    borderColor: '#bae6fd',
    fontHeader: "'Plus Jakarta Sans', system-ui, sans-serif",
    fontBody: "'EB Garamond', Georgia, serif",
    badgeBg: '#e0f2fe',
    badgeText: '#0369a1',
    calloutStyles: {
      'note': { bg: '#f0f9ff', border: '#0284c7', titleColor: '#075985', icon: 'Info' },
      'definition': { bg: '#ecfeff', border: '#06b6d4', titleColor: '#0e7490', icon: 'BookOpen' },
      'key-takeaway': { bg: '#f0fdf4', border: '#16a34a', titleColor: '#166534', icon: 'CheckCircle2' },
      'example': { bg: '#f8fafc', border: '#38bdf8', titleColor: '#0369a1', icon: 'Lightbulb' },
      'case-study': { bg: '#f0fdfa', border: '#0d9488', titleColor: '#115e59', icon: 'FileText' },
      'warning': { bg: '#fef2f2', border: '#dc2626', titleColor: '#991b1b', icon: 'AlertTriangle' },
      'theorem': { bg: '#f0f9ff', border: '#0284c7', titleColor: '#075985', icon: 'Compass' },
      'summary': { bg: '#e0f2fe', border: '#0369a1', titleColor: '#0c4a6e', icon: 'ListOrdered' }
    }
  },
  'blackstone-legal': {
    id: 'blackstone-legal',
    name: 'Blackstone Legal Digest',
    tagline: 'Distinguished juridical treatise. Imperial charcoal, burnished gold rule, authoritative serif.',
    primaryColor: '#18181b', // Zinc 900
    secondaryColor: '#b45309', // Antique Gold / Bronze
    accentColor: '#78350f',
    bgColor: '#fffdfa',
    cardBgColor: '#fefce8',
    borderColor: '#e7e5e4',
    fontHeader: "'Cinzel', Georgia, serif",
    fontBody: "'Libre Baskerville', Georgia, serif",
    badgeBg: '#fef3c7',
    badgeText: '#92400e',
    calloutStyles: {
      'note': { bg: '#fafaf9', border: '#b45309', titleColor: '#78350f', icon: 'Info' },
      'definition': { bg: '#fffbeb', border: '#d97706', titleColor: '#92400e', icon: 'BookOpen' },
      'key-takeaway': { bg: '#f5f5f4', border: '#18181b', titleColor: '#18181b', icon: 'CheckCircle2' },
      'example': { bg: '#fafaf9', border: '#a8a29e', titleColor: '#44403c', icon: 'Lightbulb' },
      'case-study': { bg: '#fefce8', border: '#ca8a04', titleColor: '#713f12', icon: 'FileText' },
      'warning': { bg: '#fef2f2', border: '#b91c1c', titleColor: '#7f1d1d', icon: 'AlertTriangle' },
      'theorem': { bg: '#fffbeb', border: '#b45309', titleColor: '#78350f', icon: 'Compass' },
      'summary': { bg: '#f5f5f4', border: '#18181b', titleColor: '#18181b', icon: 'ListOrdered' }
    }
  },
  'wabi-sabi-zen': {
    id: 'wabi-sabi-zen',
    name: 'Wabi-Sabi Zen',
    tagline: 'Quiet Japanese editorial aesthetics. Charcoal sumi ink on natural rice paper with vermilion seal accents.',
    primaryColor: '#262626', // Sumi Charcoal
    secondaryColor: '#c2410c', // Vermilion Seal
    accentColor: '#78716c',
    bgColor: '#faf9f5', // Handcrafted Paper
    cardBgColor: '#f4f2ea',
    borderColor: '#e2ded5',
    fontHeader: "'Newsreader', 'Cormorant Garamond', Georgia, serif",
    fontBody: "'Cormorant Garamond', Georgia, serif",
    badgeBg: '#fee2e2',
    badgeText: '#991b1b',
    calloutStyles: {
      'note': { bg: '#f5f3ec', border: '#78716c', titleColor: '#262626', icon: 'Info' },
      'definition': { bg: '#faf6ee', border: '#c2410c', titleColor: '#9a3412', icon: 'BookOpen' },
      'key-takeaway': { bg: '#f5f4ed', border: '#262626', titleColor: '#262626', icon: 'CheckCircle2' },
      'example': { bg: '#faf9f5', border: '#a8a29e', titleColor: '#44403c', icon: 'Lightbulb' },
      'case-study': { bg: '#f4f2ea', border: '#78716c', titleColor: '#292524', icon: 'FileText' },
      'warning': { bg: '#fef2f2', border: '#dc2626', titleColor: '#991b1b', icon: 'AlertTriangle' },
      'theorem': { bg: '#f5f3ec', border: '#57534e', titleColor: '#292524', icon: 'Compass' },
      'summary': { bg: '#faf8f2', border: '#262626', titleColor: '#171717', icon: 'ListOrdered' }
    }
  },
  'quantum-monograph': {
    id: 'quantum-monograph',
    name: 'Quantum & Theoretical Physics',
    tagline: 'Contemporary scientific monograph with dark graphite borders, luminous indigo accents, and clean math notation.',
    primaryColor: '#4338ca', // Indigo 700
    secondaryColor: '#0ea5e9', // Luminous Cyan
    accentColor: '#1e1b4b',
    bgColor: '#ffffff',
    cardBgColor: '#eef2ff',
    borderColor: '#c7d2fe',
    fontHeader: "'Space Grotesk', system-ui, sans-serif",
    fontBody: "'Source Serif 4', Georgia, serif",
    badgeBg: '#e0e7ff',
    badgeText: '#3730a3',
    calloutStyles: {
      'note': { bg: '#eef2ff', border: '#6366f1', titleColor: '#3730a3', icon: 'Info' },
      'definition': { bg: '#f0f9ff', border: '#0284c7', titleColor: '#0369a1', icon: 'BookOpen' },
      'key-takeaway': { bg: '#eef2ff', border: '#4338ca', titleColor: '#312e81', icon: 'CheckCircle2' },
      'example': { bg: '#f8fafc', border: '#64748b', titleColor: '#1e293b', icon: 'Lightbulb' },
      'case-study': { bg: '#f1f5f9', border: '#475569', titleColor: '#0f172a', icon: 'FileText' },
      'warning': { bg: '#fff1f2', border: '#f43f5e', titleColor: '#9f1239', icon: 'AlertTriangle' },
      'theorem': { bg: '#e0e7ff', border: '#4338ca', titleColor: '#312e81', icon: 'Compass' },
      'summary': { bg: '#eef2ff', border: '#3730a3', titleColor: '#1e1b4b', icon: 'ListOrdered' }
    }
  }
};

export const PAGE_SPECS: Record<PageFormat, { name: string; widthMm: number; heightMm: number; aspectRatio: string; cssSize: string }> = {
  'A4': { name: 'A4 International (210 × 297 mm)', widthMm: 210, heightMm: 297, aspectRatio: '210/297', cssSize: 'A4' },
  'Letter': { name: 'US Letter (8.5 × 11 in)', widthMm: 215.9, heightMm: 279.4, aspectRatio: '8.5/11', cssSize: 'letter' },
  'Textbook': { name: 'College Textbook (7 × 10 in)', widthMm: 177.8, heightMm: 254, aspectRatio: '7/10', cssSize: '7in 10in' },
  'CrownQuarto': { name: 'Crown Quarto (189 × 246 mm)', widthMm: 189, heightMm: 246, aspectRatio: '189/246', cssSize: '189mm 246mm' },
  'TradePaperback': { name: 'Trade Paperback (6 × 9 in)', widthMm: 152.4, heightMm: 228.6, aspectRatio: '6/9', cssSize: '6in 9in' }
};

export const PAPER_TONES = [
  { id: 'pure-white', name: 'Pure White', bg: '#ffffff', description: 'Crisp, contemporary presentation' },
  { id: 'warm-ivory', name: 'Warm Ivory', bg: '#fcfcf9', description: 'Classic Oxford library paper' },
  { id: 'natural-cream', name: 'Natural Cream', bg: '#f7f5ed', description: 'Antiquarian literary tone' },
  { id: 'cool-slate', name: 'Cool Mist', bg: '#f8fafc', description: 'Modern technical publication' }
] as const;

export const TABLE_STYLES = [
  { id: 'booktabs', name: 'Academic Booktabs', description: 'LaTeX-style rules, no vertical lines' },
  { id: 'striped', name: 'Zebra Striped', description: 'Alternating rows for dense data' },
  { id: 'minimal', name: 'Minimalist Wire', description: 'Subtle hairline horizontal dividers' }
] as const;

export const FONT_PAIRS = [
  { id: 'garamond', name: 'EB Garamond & Cinzel', body: "'EB Garamond', Georgia, serif", header: "'Cinzel', Georgia, serif" },
  { id: 'baskerville', name: 'Libre Baskerville & Classic', body: "'Libre Baskerville', Georgia, serif", header: "'Libre Baskerville', Georgia, serif" },
  { id: 'newsreader', name: 'Newsreader (Oxford Editorial)', body: "'Newsreader', Georgia, serif", header: "'Newsreader', Georgia, serif" },
  { id: 'crimson', name: 'Crimson Pro (Scholarly)', body: "'Crimson Pro', Georgia, serif", header: "'Crimson Pro', Georgia, serif" },
  { id: 'serif4', name: 'Source Serif 4 & Sans', body: "'Source Serif 4', Georgia, serif", header: "'Plus Jakarta Sans', sans-serif" },
  { id: 'sans', name: 'Modern Sans (Plus Jakarta)', body: "'Plus Jakarta Sans', sans-serif", header: "'Plus Jakarta Sans', sans-serif" },
  { id: 'didot', name: 'Playfair Display (High Fashion)', body: "'EB Garamond', Georgia, serif", header: "'Playfair Display', Georgia, serif" },
  { id: 'grotesk', name: 'Space Grotesk (Brutalist)', body: "'Space Grotesk', sans-serif", header: "'Space Grotesk', sans-serif" },
  { id: 'monospace', name: 'Fira Code (Computational)', body: "'Fira Code', monospace", header: "'Fira Code', monospace" }
];
