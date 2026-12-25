import { ChapterMetadata } from '../types';
import { sanitizeInlineText } from './textSanitize';

export interface SmartTitleResult {
  title: string;
  subtitle: string;
  badge: string;
  author?: string;
  confidence: 'high' | 'medium' | 'low';
  method:
    | 'appositive'
    | 'thematic-overview'
    | 'semantic-verb'
    | 'bold-concept'
    | 'leading-definition'
    | 'structured-heading'
    | 'source-synthesis'
    | 'thematic-synthesis'
    | 'noun-chunk-fallback'
    | 'default';
}

// Academic minor words that remain lowercase in title case (unless first or last word)
const MINOR_WORDS = new Set([
  'a', 'an', 'the', 'and', 'but', 'or', 'for', 'nor', 'on', 'at', 'to', 'from',
  'by', 'of', 'in', 'with', 'as', 'via', 'into', 'over', 'upon', 'through', 'about', 'per'
]);

// Known scientific, medical, and technical acronyms that must preserve exact uppercase casing
const PRESERVED_ACRONYMS = new Set([
  'DNA', 'RNA', 'mRNA', 'tRNA', 'NMDA', 'AMPA', 'MCQ', 'MCQS', 'HIV', 'AIDS', 'ATP',
  'ADP', 'GABA', 'CNS', 'PNS', 'ECG', 'EKG', 'MRI', 'CT', 'PCR', 'CRISPR',
  'IBM', 'SWR', 'LTP', 'LTD', 'STDP', 'CA1', 'CA3', 'PKC', 'PKA', 'CAMKII', 'CaMKII',
  'CSF', 'GFR', 'HbA1c', 'IV', 'IM', 'ICU', 'NICU', 'PICU', 'WHO', 'CDC',
  'FDA', 'NIH', 'STEM', 'AI', 'ML', 'DL', 'NLP', 'SQL', 'HTML', 'CSS', 'PDF',
  'HFpEF', 'HFrEF', 'COPD', 'ARDS', 'DM', 'T1D', 'T2D', 'SLE', 'RA', 'MS',
  'BPH', 'LUTS', 'IPSS', 'CGA', 'ACS', 'AKI', 'CKD', 'CAD', 'HTN', 'DKA', 'HHS',
  'PE', 'DVT', 'UTI', 'GERD', 'IBD', 'IBS', 'LDL', 'HDL', 'VLDL', 'BP', 'HR',
  'PSA', 'TRUS', 'ARI', 'PDE', 'ADLs', 'IADLs', 'SGLT2', 'ACE', 'ARB', 'NSAID',
  'GI', 'PTH', 'TSH', 'CBC', 'BMP', 'CMP', 'AST', 'ALT', 'BNP', 'EF', 'MI',
  'TIA', 'CVA', 'TB', 'NG', 'TIMI', 'HEART', 'ASD', 'ADHD', 'TSC', 'ABA', 'HBOT',
  'NPO', 'CRT', 'NS', 'LR', 'RL', 'NaCl', 'KCl'
]);

// Words and phrases that indicate filler, meta-chatter, or non-title fragments to reject
const FILLER_TITLE_WORDS = new Set([
  'chapter', 'lecture', 'topic', 'module', 'unit', 'lesson', 'section', 'part',
  'overview', 'introduction', 'summary', 'review', 'notes', 'draft', 'document',
  'presentation', 'first set', 'second set', 'third set', 'questions', 'answers', 'mcqs',
  'essay questions', 'vignette', 'vignettes', 'four sources', 'source pdfs',
  'external knowledge', 'various aspects', 'fundamental concepts', 'primary ways',
  'several factors', 'multiple choice', 'practice questions', 'study guide',
  'clinical overview', 'comprehensive review', 'in-depth analysis', 'general principles',
  'all four sources', 'source files', 'only the content', 'first set of questions'
]);

// Generic outline section labels that are structural headers, never a whole chapter title
const GENERIC_SECTION_WORDS = new Set([
  'introduction', 'overview', 'background', 'definition', 'definitions', 'meaning',
  'concept', 'concepts', 'epidemiology', 'incidence', 'prevalence', 'etiology',
  'aetiology', 'causes', 'cause', 'risk factor', 'risk factors', 'predisposing factors',
  'pathophysiology', 'pathogenesis', 'pathology', 'mechanism', 'mechanisms',
  'classification', 'types', 'stages', 'staging', 'grading', 'clinical features',
  'clinical presentation', 'clinical manifestations', 'clinical significance',
  'clinical importance', 'importance', 'significance', 'signs and symptoms', 'signs',
  'symptoms', 'history', 'history taking', 'physical examination', 'examination',
  'diagnosis', 'diagnostic criteria', 'diagnostic workup', 'workup', 'investigations',
  'investigation', 'laboratory findings', 'labs', 'imaging', 'differential diagnosis',
  'differentials', 'evaluation', 'assessment', 'management', 'treatment', 'therapy',
  'pharmacotherapy', 'medical management', 'surgical management',
  'non-pharmacological management', 'initial management', 'emergency management',
  'complications', 'prognosis', 'follow up', 'follow-up', 'monitoring', 'prevention',
  'prophylaxis', 'screening', 'recommendations', 'recommendation', 'guidelines',
  'guideline', 'approach', 'algorithm', 'protocol', 'steps', 'step', 'procedure',
  'indications', 'contraindications', 'side effects', 'adverse effects',
  'interactions', 'summary', 'conclusion', 'conclusions', 'key points',
  'key takeaways', 'takeaways', 'references', 'notes', 'objectives',
  'learning objectives', 'discussion', 'results', 'methods', 'methodology',
  'rationale', 'basics', 'principles', 'general principles', 'core principles',
  'overview and epidemiology', 'periods', 'stages of', 'features', 'criteria',
  'clinical definition', 'clinical criteria', 'prognosis and outcomes', 'outcomes',
  'underlying causes', 'structural and systemic insults', 'immediate workup',
  'emergency resuscitation', 'monitoring and access', 'goal', 'goals',
  'administration', 'medication dosing', 'medication options', 'indication',
  'icu escalation', 'continuous infusions', 'refractory disposition',
  'first-line emergency therapy', 'second-line control therapy',
  'emergency treatment', 'emergency therapy', 'supportive care',
  'initial assessment', 'resuscitation', 'resuscitation bundle',
  'pharmacological management algorithm', 'management algorithm'
]);

const LEADING_NUMBERING_REGEX =
  /^(?:#{1,6}\s*)?(?:\*\*|__|\*)?\s*(?:(?:\d+\.\d+(?:\.\d+)*\.?|\d+\\?[.\):]|\(\d+\)|(?:I{1,3}|IV|V|VI{0,3}|IX|X)\\?[.\):]|\([a-zA-Z]\))\s+|\d+\s*[\-–—]\s+)/;

const LEADING_BULLET_REGEX = /^(?:#{1,6}\s*)?(?:[-*•▪▫◦▸►➤➢✓✔✦❦]|\+\s)\s+/;

const CHAPTER_BADGE_ONLY_REGEX =
  /^(?:#{1,6}\s*)?(?:\*\*|__|\*)?\s*(?:chapter|lecture|topic|module|unit|lesson|section|part|week|session|class|paper)\s*(?:(?:\d+|[IVXLCDM]+)(?:\s+of\s+\d+|\/\d+)?)?\s*(?:\*\*|__|\*)?$/i;

const CALLOUT_PREFIX_REGEX =
  /^(?:LEAD|DEFINITION|STAT|STEP|KEY TAKEAWAY|PULLQUOTE|QUOTE|NOTE|WARNING|TIP|EXAMPLE|CASE STUDY|HISTORICAL CONTEXT|FORMULA|SUMMARY|CONCLUSION|THE\s+"SO WHAT\?"\s+FACTOR|TABLE(?:\s+\d+(?:\.\d+)?)?|MCQ\s*\d*|MATCHING|QUESTION\s*\d*|ANSWER|EXPLANATION)\s*[:\-–—]?/i;

const ORG_INSTITUTION_WORDS = new Set([
  'association', 'organization', 'organisation', 'society', 'college', 'academy',
  'institute', 'institutes', 'foundation', 'committee', 'commission', 'council',
  'board', 'department', 'ministry', 'university', 'school', 'faculty', 'hospital',
  'center', 'centers', 'centre', 'centres', 'agency', 'authority', 'network',
  'federation', 'union', 'guild', 'working group', 'task force', 'guideline group'
]);

const ORG_ACRONYMS = new Set([
  'WHO', 'AHA', 'ACC', 'ESC', 'CDC', 'NIH', 'FDA', 'NICE', 'ADA', 'AUA', 'EAU',
  'USPSTF', 'KDIGO', 'GINA', 'GOLD', 'IDSA', 'AAP', 'ACOG', 'ACP', 'ATS', 'ERS',
  'BMA', 'AMA', 'NHS'
]);

const META_LABEL_WORDS = new Set([
  'author', 'lecturer', 'instructor', 'presenter', 'speaker', 'tutor', 'student',
  'name', 'date', 'course', 'department', 'faculty', 'university', 'college',
  'hospital', 'source', 'reference', 'prepared by', 'written by', 'compiled by',
  'notes by', 'summary by', 'edited by', 'authored by', 'clinical vignette',
  'vignette', 'case', 'patient', 'slide', 'page', 'semester', 'academic year'
]);

const ACADEMIC_DOMAIN_WORD_SET = new Set([
  'heart', 'failure', 'kidney', 'renal', 'liver', 'hepatic', 'lung', 'pulmonary',
  'brain', 'neural', 'memory', 'blood', 'pressure', 'glucose', 'insulin', 'diabetes',
  'mellitus', 'asthma', 'hernia', 'scrotal', 'swellings', 'growth', 'child',
  'pediatric', 'geriatric', 'acute', 'chronic', 'benign', 'malignant', 'cancer',
  'tumor', 'stroke', 'shock', 'sepsis', 'anemia', 'fever', 'pain', 'cough', 'edema',
  'ascites', 'cirrhosis', 'fracture', 'ulcer', 'policy', 'press', 'ink', 'money',
  'market', 'markets', 'law', 'laws', 'cell', 'cells', 'gene', 'genes', 'protein',
  'proteins', 'lipid', 'lipids', 'thyroid', 'prostate', 'prostatic', 'urinary',
  'tract', 'symptoms', 'syndrome', 'disease', 'disorder', 'assessment', 'management',
  'treatment', 'therapy', 'diagnosis', 'screening', 'prevention', 'overview',
  'study', 'guide', 'review', 'notes', 'fluid', 'acid', 'base', 'electrolyte',
  'electrolytes', 'valve', 'coronary', 'artery', 'vein', 'venous', 'nerve',
  'muscle', 'bone', 'skin', 'eye', 'ear', 'neck', 'chest', 'abdomen', 'abdominal',
  'pelvic', 'spinal', 'reproductive', 'endocrine', 'metabolic', 'immune',
  'autoimmune', 'infectious', 'viral', 'bacterial', 'fungal', 'parasitic',
  'anatomy', 'physiology', 'pathology', 'biology', 'chemistry', 'physics',
  'history', 'economics', 'genetics', 'neuroscience', 'surgery', 'medicine',
  'clinical', 'surgical', 'medical', 'vascular', 'gastric', 'intestinal', 'bowel',
  'colon', 'rectal', 'biliary', 'pancreatic', 'adrenal', 'pituitary', 'ovarian',
  'testicular', 'cervical', 'placental', 'fetal', 'neonatal', 'maternal',
  'breastfeeding', 'nutrition', 'diet', 'hypertension', 'hypotension', 'dyspnea',
  'pancreatitis', 'appendicitis', 'pneumonia', 'meningitis', 'hepatitis', 'lupus',
  'arthritis', 'epilepsy', 'dementia', 'delirium', 'depression', 'anxiety',
  'pregnancy', 'obstetrics', 'gynecology', 'urology', 'cardiology', 'nephrology',
  'neurology', 'gastroenterology', 'hematology', 'oncology', 'dermatology',
  'ophthalmology', 'orthopedics', 'pharmacology', 'microbiology', 'immunology'
]);

const ACADEMIC_SUFFIX_REGEX =
  /(?:itis|osis|emia|pathy|uria|plasia|megaly|sclerosis|stenosis|oma|ectomy|otomy|scopy|graphy|therapy|lysis|ology|iatry|tion|sion|ment|ness|ity|ism|ics|ance|ence|ing|tomy|plasty|cardia|phobia|kinesia|algia|penia|cytosis|trophy|genesis|rrhea|rrhage|stasis|plegia|paresis|pnea|glycemia|lipidemia|tension)$/i;

const ROUTE_OR_DOSING_ACRONYMS = new Set([
  'IV', 'IM', 'IN', 'IO', 'SC', 'SQ', 'ID', 'PO', 'PR', 'PV', 'SL', 'TD',
  'OD', 'BD', 'BID', 'TID', 'QID', 'PRN', 'STAT', 'PE', 'IU', 'MG', 'MCG',
  'KG', 'ML', 'DL', 'MMHG', 'BPM', 'MIN', 'HR', 'HRS', 'WK', 'YR', 'BUCCAL', 'RECTAL'
]);

const COMMON_FIRST_NAMES = new Set([
  'ahmed', 'mohamed', 'mohammed', 'muhammad', 'sami', 'salwa', 'nadia', 'ali',
  'omar', 'khaled', 'khalid', 'youssef', 'hassan', 'hussein', 'ibrahim', 'fatima',
  'aisha', 'sara', 'sarah', 'layla', 'mona', 'tariq', 'amr', 'karim', 'mostafa',
  'mustafa', 'mahmoud', 'amr', 'adel', 'ashraf', 'hesham', 'waleed', 'rania',
  'dina', 'heba', 'amira', 'yasmin', 'john', 'jane', 'david', 'michael', 'james',
  'robert', 'mary', 'emily', 'daniel', 'mark', 'paul', 'elizabeth', 'henry',
  'william', 'richard', 'charles', 'thomas', 'anna', 'lisa', 'jennifer', 'kevin',
  'brian', 'steven', 'andrew', 'peter', 'george', 'edward', 'frank', 'alex',
  'adam', 'noah', 'liam', 'emma', 'olivia', 'sophia', 'maria', 'laura', 'jessica'
]);

function isOrganizationOrInstitution(text: string): boolean {
  const s = (text || '').trim();
  if (!s) return false;
  const lower = s.toLowerCase();
  const parenMatch = s.match(/\(([A-Z0-9\-/]{2,10})\)/);
  if (parenMatch && ORG_ACRONYMS.has(parenMatch[1])) return true;
  if (ORG_ACRONYMS.has(s.toUpperCase())) return true;
  const words = lower.replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  for (const w of words) {
    if (ORG_INSTITUTION_WORDS.has(w)) return true;
  }
  for (const multi of ['working group', 'task force', 'guideline group']) {
    if (lower.includes(multi)) return true;
  }
  return false;
}

function isLikelyPersonName(text: string): boolean {
  const s = (text || '').replace(/[*_"'“”`]/g, '').trim();
  if (!s) return false;

  // Explicit honorifics or credentials
  if (/^(?:dr\.?|prof\.?|professor|mr\.?|mrs\.?|ms\.?|miss|sir|eng\.?|sheikh|ustadh)\s+[a-z]/i.test(s)) {
    return true;
  }
  if (/,\s*(?:MD|PhD|MBBS|MSc|FRCS|MRCP|RN|PA-C|PharmD|DO)\b/i.test(s)) {
    return true;
  }
  if (/^(?:by|authored\s+by|prepared\s+by|written\s+by|compiled\s+by|presented\s+by|notes\s+by|summary\s+by|edited\s+by|lecture\s+by)\s+/i.test(s)) {
    return true;
  }

  const words = s.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 4) return false;

  // Never treat as person name if phrase contains an academic/medical domain term, acronym, or suffix
  for (const rawW of words) {
    const cleanW = rawW.replace(/[^a-zA-Z\-]/g, '');
    const lowerW = cleanW.toLowerCase();
    if (!cleanW) continue;
    if (cleanW.length >= 2 && cleanW === cleanW.toUpperCase() && /^[A-Z]+$/.test(cleanW)) return false;
    if (ACADEMIC_DOMAIN_WORD_SET.has(lowerW)) return false;
    if (cleanW.length >= 5 && ACADEMIC_SUFFIX_REGEX.test(cleanW)) return false;
  }

  // Arabic/European compound name particles (El-, Al-, Abd, Ibn, Bin, Abu) without domain words
  if (/\b(?:el-|al-|abd|abdel|ibn|bin|abu)\b/i.test(s)) {
    return true;
  }

  // Known given first name as standalone 1-3 word capitalized name (e.g. "Sarah", "John Miller", "Sami Khalid")
  const allCapitalizedWords = words.every((w) => /^[A-Z][a-zA-Z\-'.]*$/.test(w));
  const firstClean = words[0].replace(/[^a-zA-Z]/g, '').toLowerCase();
  if (allCapitalizedWords && words.length <= 3 && COMMON_FIRST_NAMES.has(firstClean)) {
    return true;
  }

  return false;
}

export function isStandaloneAuthorOrMetaLine(line: string): boolean {
  let s = (line || '').trim();
  if (!s) return false;
  s = s.replace(/^#{1,6}\s*/, '').replace(/^\*\*+(.*?)\*\*+$/, '$1').replace(/^__+(.*?)__+$/, '$1').trim();
  if (!s) return false;
  const wordCount = s.split(/\s+/).length;

  if (
    /^(?:author|lecturer|instructor|presenter|speaker|tutor|student|name|prepared\s+by|written\s+by|compiled\s+by|notes\s+by|summary\s+by|edited\s+by|date|academic\s+year|semester|batch|group|department|faculty|university|college|hospital|course\s*code|slide|page|source|reference)\s*[:\-–—]/i.test(
      s
    )
  ) {
    return true;
  }

  if (wordCount <= 9) {
    if (
      /^(?:dr\.?|prof\.?|professor|mr\.?|mrs\.?|ms\.?|miss|sir|eng\.?|sheikh|ustadh|by|authored\s+by|prepared\s+by|written\s+by|compiled\s+by|presented\s+by|notes\s+by|summary\s+by|edited\s+by|uploaded\s+by|made\s+by|lecture\s+by)\b/i.test(
        s
      )
    ) {
      return true;
    }
    if (/,\s*(?:MD|PhD|MBBS|MSc|FRCS|MRCP|RN|PA-C|PharmD|DO)\b/i.test(s)) {
      return true;
    }
    if (isOrganizationOrInstitution(s) || isLikelyPersonName(s)) {
      return true;
    }
  }

  return false;
}

function looksLikeClinicalVignette(text: string): boolean {
  const s = (text || '').trim();
  if (!s) return false;
  return /\b\d{1,3}[-\s]?year[-\s]?old\b|\b(?:man|woman|boy|girl|male|female|infant|neonate|toddler|child|patient)\s+(?:presenting|who\s+presents|presents)\b/i.test(
    s
  );
}

export function hasLeadingNumbering(line: string): boolean {
  const t = (line || '').trim();
  if (!t) return false;
  return LEADING_NUMBERING_REGEX.test(t);
}

export function isNumberedOrBulletedLine(line: string): boolean {
  const t = (line || '').trim();
  if (!t) return false;
  return LEADING_NUMBERING_REGEX.test(t) || LEADING_BULLET_REGEX.test(t);
}

export function isChapterBadgeOnly(line: string): boolean {
  const t = (line || '').trim();
  if (!t) return false;
  return CHAPTER_BADGE_ONLY_REGEX.test(t);
}

export function stripLeadingNumbering(line: string): string {
  let s = (line || '').trim();
  if (!s) return '';
  s = s.replace(/^#{1,6}\s*/, '').trim();
  s = s.replace(/^\*\*+(.*?)\*\*+$/, '$1').trim();
  s = s.replace(/^__+(.*?)__+$/, '$1').trim();
  s = s.replace(
    /^(?:\*\*|__|\*)?\s*(?:(?:\d+\.\d+(?:\.\d+)*\.?|\d+\\?[.\):]|\(\d+\)|(?:I{1,3}|IV|V|VI{0,3}|IX|X)\\?[.\):]|\([a-zA-Z]\))\s+|\d+\s*[\-–—]\s+|(?:[-*•▪▫◦▸►➤➢✓✔✦❦]|\+\s)\s+)/,
    ''
  ).trim();
  s = s.replace(/^\*\*+(.*?)\*\*+$/, '$1').trim();
  s = s.replace(/^__+(.*?)__+$/, '$1').trim();
  return s;
}

export function isGenericSectionHeading(text: string): boolean {
  let s = (text || '')
    .toLowerCase()
    .replace(/^#{1,6}\s*/, '')
    .replace(/[*_`"'“”]/g, '')
    .replace(/^(?:the|a|an)\s+/i, '')
    .replace(/[:\-–—.\s]+$/, '')
    .trim();
  if (!s) return true;
  if (GENERIC_SECTION_WORDS.has(s) || FILLER_TITLE_WORDS.has(s)) return true;

  // Check compound generic phrases like "Definition and Etiology", "Signs & Symptoms", "Diagnosis / Management"
  const parts = s.split(/\s*(?:&|\band\b|,|\/|\+|\bvs\.?\b|\bversus\b)\s*/i).map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1 && parts.every((p) => GENERIC_SECTION_WORDS.has(p) || FILLER_TITLE_WORDS.has(p))) {
    return true;
  }

  return false;
}

/**
 * Normalizes text to Academic Title Case with acronym preservation and punctuation cleanup.
 */
export function toAcademicTitleCase(text: string): string {
  let s = (text || '').trim();
  if (!s) return '';

  // 1. Strip leading and trailing quotation marks, backticks, asterisks, brackets, and markdown symbols
  s = s.replace(/^["'“`]+/, '').replace(/["'”`]+$/, '').trim();
  s = s.replace(/^\*\*+(.*?)\*\*+$/, '$1').trim();
  s = s.replace(/^__+(.*?)__+$/, '$1').trim();
  s = s.replace(/^\*+(.*?)\*+$/, '$1').trim();
  s = s.replace(/^#+\s*/, '').trim();
  s = s.replace(/^\[([^[\]]+)\]$/, '$1').trim();
  s = s.replace(/^["'“`]+/, '').replace(/["'”`]+$/, '').trim();
  s = s.replace(/[:\-–—,\s]+$/, '').trim();
  s = s.replace(/^["'“`]+/, '').replace(/["'”`]+$/, '').trim();
  s = s.replace(/[:\-–—,\s]+$/, '').trim();

  // 2. Strip citation markers [1], [2], 【1†source】
  s = s.replace(/\[\^?\d+(?:[,\-–\s]+\d+)*\]/g, '').replace(/【\d+(?::\d+)?†source】/g, '').trim();

  // 3. Clean escaped markdown backslashes
  s = s.replace(/\\([*_[\]()#+\-.!])/g, '$1').trim();
  s = sanitizeInlineText(s);

  // 4. Strip redundant "Chapter Overview:" / "Topic Overview:" prefix if present inside text
  s = s.replace(/^(?:chapter|lecture|topic|unit|module)\s*(?:overview|summary|introduction|review)?\s*[:\-–—]\s*/i, '').trim();

  if (!s) return '';

  const words = s.split(/\s+/);
  // Detect ALL-CAPS titles (e.g., "THE NEURAL ARCHITECTURE OF MEMORY") so non-acronyms convert cleanly to Title Case
  const isAllCapsInput = words.length > 1 && s === s.toUpperCase() && /[A-Z]{2,}/.test(s);

  return words
    .map((w, i) => {
      // Check for parenthesized acronym e.g. (IBM), (LTP), (BPH), (CGA)
      const parenMatch = w.match(/^\(([A-Za-z0-9\-/]+)\)$/);
      if (parenMatch) {
        const inner = parenMatch[1];
        if (PRESERVED_ACRONYMS.has(inner.toUpperCase()) || (!isAllCapsInput && inner === inner.toUpperCase() && /^[A-Z0-9\-/]+$/.test(inner))) {
          return `(${inner.toUpperCase()})`;
        }
      }

      // Check if word is a preserved acronym
      const cleanAlpha = w.replace(/[^a-zA-Z0-9]/g, '');
      const exactPreserved = Array.from(PRESERVED_ACRONYMS).find(
        (acr) => acr.toLowerCase() === cleanAlpha.toLowerCase()
      );
      if (exactPreserved && (cleanAlpha === cleanAlpha.toUpperCase() || exactPreserved === cleanAlpha)) {
        return w.replace(cleanAlpha, exactPreserved);
      }
      if (
        !isAllCapsInput &&
        cleanAlpha.length > 1 &&
        cleanAlpha === cleanAlpha.toUpperCase() &&
        /^[A-Z0-9]+$/.test(cleanAlpha)
      ) {
        return w;
      }

      const lower = cleanAlpha.toLowerCase();
      const prevWord = i > 0 ? words[i - 1] : '';
      const startsAfterMarkerOrClause =
        (i === 1 && /^(?:\d+(?:\.\d+)*\.?|\d+\)|[A-Z]\.|[IVXLCDM]+\.|\([a-zA-Z0-9]+\))$/i.test(prevWord)) ||
        /[:\-–—]$/.test(prevWord);
      // Minor words remain lowercase unless first, last, or immediately after a leading section marker / colon
      if (i > 0 && i < words.length - 1 && !startsAfterMarkerOrClause && MINOR_WORDS.has(lower)) {
        return w.toLowerCase();
      }

      // Handle hyphenated words (e.g. Non-Mendelian, Long-Term, LDL-C, 5-ARI, PDE-5)
      if (w.includes('-')) {
        return w
          .split('-')
          .map((sub, subIdx) => {
            const subClean = sub.replace(/[^a-zA-Z0-9]/g, '');
            const subLower = subClean.toLowerCase();
            if (subIdx > 0 && MINOR_WORDS.has(subLower)) return sub.toLowerCase();
            if (PRESERVED_ACRONYMS.has(subClean.toUpperCase())) return sub.toUpperCase();
            if (!isAllCapsInput && subClean && subClean === subClean.toUpperCase() && /^[A-Z0-9]+$/.test(subClean)) {
              return sub;
            }
            return sub.charAt(0).toUpperCase() + sub.slice(1).toLowerCase();
          })
          .join('-');
      }

      // Preserve leading punctuation like opening quote or parenthesis
      const leadingPunct = w.match(/^([^a-zA-Z0-9]*)(.*)$/);
      if (leadingPunct && leadingPunct[1]) {
        const rest = leadingPunct[2];
        if (!rest) return w;
        return leadingPunct[1] + rest.charAt(0).toUpperCase() + rest.slice(1).toLowerCase();
      }

      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(' ');
}

/**
 * Checks if a line is conversational AI preamble, meta-instructions, or file logs.
 */
export function isConversationalOrMetaLine(line: string): boolean {
  const t = (line || '').trim();
  if (!t) return false;

  // Conversational openers & assistant offers (e.g. "💡 I can create a set of interactive study flashcards...")
  if (
    /^(?:[💡📌✨📝🤖👉🎯]\s*)?(?:i\s+(?:have|will|am|can|must|hope|suggest|would)|here\s+(?:is|are)|sure[!,.]?|certainly[!,.]?|below\s+(?:is|are)|based\s+on|as\s+requested|as\s+an\s+ai|please\s+(?:find|note)|let\s+(?:me|us)|using\s+only|no\s+external|the\s+following\s+(?:is|are|questions)|would\s+you\s+like\s+me\s+to|if\s+you(?:'d|\s+would)?\s+like,?\s+i\s+can|note:|disclaimer:)\b/i.test(
      t
    )
  ) {
    return true;
  }

  // Meta logs & question announcements
  if (
    /(?:source\s+(?:pdfs?|files?|documents?)|analyzed\s+(?:all|the)\s+(?:\w+\s+)?(?:source|provided)?\s*pdfs?|first\s+set\s+of\s+questions|questions\s+with\s+answers|no\s+external\s+knowledge\s+or\s+other\s+files|will\s+now\s+create\s+(?:mcqs|questions))/i.test(
      t
    )
  ) {
    return true;
  }

  // Chat study-mode progress status lines (e.g. "Part 8 completed", "Progress: 9/10 parts completed.")
  if (
    /^(?:\*\*|__)?(?:(?:Part|Section|Module|Lesson|Chapter)\s+\d+(?:\s*(?:of|\/)\s*\d+)?\s+completed\.?|(?:Progress\s*[:\-–]\s*)?\d+\s*\/\s*\d+\s+parts?\s+completed\.?)(?:\*\*|__)?$/i.test(
      t.replace(/\*\*/g, '').replace(/__/g, '').trim()
    )
  ) {
    return true;
  }

  // Raw file names e.g. "W01.D01.S01 Growth parameters assessment.pdf"
  if (/^(?:[a-z0-9._\-–\s'"]+\.(?:pdf|docx?|pptx?|xlsx?|txt|md|csv))$/i.test(t)) {
    return true;
  }

  return false;
}

/**
 * Cleans raw source file names into human-readable topics.
 */
export function cleanSourceFilename(filename: string): string {
  let s = (filename || '').trim();
  s = s.replace(/\.(?:pdf|docx?|pptx?|xlsx?|txt|md|csv)$/i, '').trim();
  s = s.replace(/^(?:W\d+[\.\-_ ]?D\d+[\.\-_ ]?S\d+|L\d+|S\d+|Doc\s*\d+|File\s*\d+)[\.\-_ ]*/i, '').trim();
  s = s.replace(/^['"“`]+/, '').replace(/['"”`]+$/, '').trim();
  // Fix common spelling irregularities
  s = s.replace(/\bDevelopemental\b/gi, 'Developmental');
  s = s.replace(/\bInheritence\b/gi, 'Inheritance');
  s = s.replace(/\bPedatrics\b/gi, 'Pediatrics');
  return toAcademicTitleCase(s);
}

/**
 * Evaluates whether an extracted string is a genuine academic title rather than filler text,
 * a numbered line item, a chapter badge, or a generic section header.
 */
function isValidAcademicTitle(title: string): boolean {
  if (!title) return false;
  const trimmed = title.trim();
  if (trimmed.length < 3 || trimmed.length > 110) return false;
  if (hasLeadingNumbering(trimmed) || LEADING_BULLET_REGEX.test(trimmed)) return false;
  if (isChapterBadgeOnly(trimmed)) return false;
  if (isGenericSectionHeading(trimmed)) return false;
  if (/^(?:stage|phase|step|tier|grade|criterion|criteria)\s+(?:\d+|[IVXLCDM]+|[A-Z])(?:\s*[:\-–—]|\s|$)/i.test(trimmed)) return false;
  if (isOrganizationOrInstitution(trimmed) || isLikelyPersonName(trimmed)) return false;

  const lower = trimmed.toLowerCase();
  if (FILLER_TITLE_WORDS.has(lower) || META_LABEL_WORDS.has(lower)) return false;
  if (isConversationalOrMetaLine(trimmed) || isStandaloneAuthorOrMetaLine(trimmed)) return false;
  if (
    lower.startsWith('here is') ||
    lower.startsWith('i have') ||
    lower.startsWith('below is') ||
    lower.startsWith('i will') ||
    lower.startsWith('according to')
  ) {
    return false;
  }
  // Reject if it's purely punctuation or numbers
  if (!/[a-zA-Z]/.test(trimmed)) return false;
  return true;
}

/**
 * Helper to strip outer quotes and bold markers from captured regex strings
 */
function cleanCapturedTitle(raw: string): string {
  if (!raw) return '';
  let s = raw.trim();
  s = s.replace(/^["'“`]+/, '').replace(/["'”`]+$/, '').trim();
  s = s.replace(/^\*\*+(.*?)\*\*+$/, '$1').trim();
  s = s.replace(/^__+(.*?)__+$/, '$1').trim();
  s = s.replace(/^["'“`]+/, '').replace(/["'”`]+$/, '').trim();
  s = s.replace(/[:\-–—,\s]+$/, '').trim();
  return toAcademicTitleCase(s);
}

function isBoxOrTreeLine(line: string): boolean {
  const t = (line || '').trim();
  return (
    /[├└│╭╰┌┐┘┬┴┼▼▲▶◀]/.test(t) ||
    /^```/.test(t) ||
    /^(?:\+[=\-:]{2,})+\+$/.test(t) ||
    /^\|.*\|$/.test(t)
  );
}

function isStructuralSubtitleLine(line: string): boolean {
  const t = (line || '').trim();
  if (!t || t.length < 3 || t.length > 110) return false;
  if (isConversationalOrMetaLine(t) || isChapterBadgeOnly(t) || isNumberedOrBulletedLine(t)) return false;
  if (/^(?:Part|Section|Module|Lesson|Chapter)\s+\d+(?:\s*(?:of|\/)\s*\d+)?\s+completed\.?$/i.test(t)) return false;
  if (/^(?:Progress|Next)\s*[:\-–]/i.test(t)) return false;
  if (t.startsWith('>') || t.startsWith('#') || isBoxOrTreeLine(t)) return false;
  if (CALLOUT_PREFIX_REGEX.test(t) && /^[A-Z\s"]+:\s*/.test(t)) return false;
  if (t.endsWith('.') || /[.!?]\s+[A-Z]/.test(t)) return false;
  return t.split(/\s+/).length <= 14;
}

// ============================================================================
// Thematic Topic Synthesizer (for numbered outlines, guidelines, & untitled texts)
// ============================================================================

const CONCEPT_STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'of', 'in', 'on', 'at', 'to', 'for',
  'from', 'by', 'with', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'should', 'could',
  'can', 'may', 'might', 'must', 'all', 'any', 'both', 'each', 'every', 'few',
  'more', 'most', 'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own',
  'same', 'so', 'than', 'too', 'very', 'that', 'this', 'these', 'those', 'they',
  'them', 'their', 'it', 'its', 'there', 'here', 'when', 'where', 'which', 'who',
  'whom', 'while', 'during', 'before', 'after', 'above', 'below', 'between',
  'into', 'through', 'under', 'over', 'upon', 'per', 'via', 'within', 'without',
  'against', 'among', 'including', 'especially', 'particularly', 'usually',
  'often', 'commonly', 'typically', 'generally', 'first', 'second', 'third',
  'adult', 'adults', 'patient', 'patients', 'individual', 'individuals', 'person',
  'people', 'men', 'women', 'child', 'children', 'clinical', 'medical', 'daily',
  'years', 'year', 'months', 'month', 'weeks', 'week', 'days', 'day', 'hours',
  'hour', 'minutes', 'servings', 'serving', 'level', 'levels', 'rate', 'rates',
  'factor', 'factors', 'criteria', 'value', 'values', 'normal', 'high', 'low',
  'elevated', 'increased', 'decreased', 'reduced', 'severe', 'mild', 'moderate',
  'acute', 'chronic', 'primary', 'secondary', 'initial', 'early', 'late',
  'recommend', 'recommended', 'screen', 'measure', 'assess', 'evaluate', 'check',
  'perform', 'obtain', 'draw', 'initiate', 'consider', 'avoid', 'limit', 'maintain',
  'prevent', 'reduce', 'improve', 'present', 'presents', 'causing', 'causes',
  'defined', 'refers', 'characterized', 'associated', 'using', 'used', 'based'
]);

const LEADING_TRIM_WORDS = new Set([
  'the', 'a', 'an', 'all', 'for', 'of', 'in', 'to', 'with', 'on', 'and', 'or',
  'including', 'such', 'screen', 'screening', 'measure', 'measuring', 'evaluate',
  'evaluating', 'assess', 'assessing', 'check', 'checking', 'obtain', 'perform',
  'initiate', 'consider', 'recommend', 'recommended', 'prevent', 'preventing',
  'treat', 'treating', 'manage', 'managing', 'patients', 'adults', 'children',
  'risk-stratify', 'stratify', 'diagnose', 'identify', 'recognize', 'stabilize',
  'monitor', 'determine', 'confirm', 'exclude', 'order', 'administer', 'start',
  'give', 'suspect', 'suspecting', 'prescribe', 'recommend'
]);

interface TopicCandidate {
  key: string;
  label: string;
  score: number;
  lineIndices: Set<number>;
  lineWeights: Map<number, number>;
}

function normalizeConceptKey(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function cleanConceptCandidate(raw: string): string {
  let s = sanitizeInlineText((raw || '').trim());
  s = s.replace(/^[\[\("'`*_\s]+/, '').replace(/[\]"'`*_.,;:\-\s]+$/, '').trim();
  // Remove trailing reference tags
  s = s.replace(/\[\^?\d+(?:[,\-–\s]+\d+)*\]/g, '').trim();

  // Strip leading generic section + preposition (e.g. "Definition of Parkinson's disease" -> "Parkinson's disease")
  s = s.replace(
    /^(?:definition|overview|introduction|epidemiology|etiology|aetiology|causes|pathophysiology|pathogenesis|diagnosis|evaluation|assessment|management|treatment|therapy|complications|prognosis|screening|prevention|classification|approach|review|principles|guidelines?)(?:\s+(?:and|&)\s+[a-z\-]+)?\s+(?:of|in|for|to)\s+(?:the\s+)?/i,
    ''
  ).trim();

  // Strip leading junk/action verbs if leftover
  const parts = s.split(/\s+/);
  while (parts.length > 1) {
    const firstKey = parts[0].toLowerCase().replace(/[^a-z\-]/g, '').replace(/^-+|-+$/g, '');
    if (!LEADING_TRIM_WORDS.has(firstKey)) break;
    parts.shift();
  }
  s = parts.join(' ').trim();

  // Strip dangling trailing prepositions
  s = s.replace(/\s+(?:of|in|for|with|and|or|to|on|by|from|at|as|vs\.?)$/i, '').trim();
  return s;
}

function isBadConceptPhrase(phrase: string): boolean {
  const s = (phrase || '').trim();
  if (!s || s.length < 3 || s.length > 62) return true;
  if (!/[a-zA-Z]{2,}/.test(s)) return true;
  if (hasLeadingNumbering(s) || isChapterBadgeOnly(s) || isGenericSectionHeading(s)) return true;
  if (isConversationalOrMetaLine(s) || isStandaloneAuthorOrMetaLine(s)) return true;
  if (isOrganizationOrInstitution(s) || isLikelyPersonName(s)) return true;
  if (META_LABEL_WORDS.has(s.toLowerCase())) return true;

  // Reject drug administration route parenthesized tags like "Diazepam (IV)" or "Valproic Acid (IV, PR)"
  const routeParen = s.match(/\(([^)]+)\)\s*$/);
  if (routeParen) {
    const tokens = routeParen[1].split(/[\s,/]+/).map((t) => t.trim().toUpperCase()).filter(Boolean);
    if (tokens.length > 0 && tokens.every((t) => ROUTE_OR_DOSING_ACRONYMS.has(t))) {
      return true;
    }
  }

  // Reject stage/phase/step headings like "Stage 1", "Stage 3: Refractory..."
  if (/^(?:stage|phase|step|tier|grade|class|type)\s+[0-9IVX]+\b/i.test(s)) {
    return true;
  }

  // Reject pure unit / threshold strings like "18 years", "126 mg/dL", "5 servings daily"
  if (/^\d+(?:\.\d+)?\s*(?:mg|mmol|ml|l|kg|g|cm|mm|mmhg|years?|months?|weeks?|days?|hours?|minutes?|servings?|%)/i.test(s)) {
    return true;
  }

  const words = s.toLowerCase().replace(/[^a-z0-9\s\-]/g, '').split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 6) return true;
  if (words.every((w) => CONCEPT_STOPWORDS.has(w) || GENERIC_SECTION_WORDS.has(w) || META_LABEL_WORDS.has(w))) return true;

  return false;
}

function extractFlowchartThemeTitle(lines: string[]): string | null {
  const joined = lines.slice(0, 20).join('\n');
  if (!/[┌┐└┘│─┬┴┼├┤▼▲]/.test(joined)) return null;

  // Look for the top-most meaningful node label
  for (let i = 0; i < Math.min(lines.length, 10); i++) {
    const raw = lines[i].trim();
    if (!raw) continue;
    // Strip box drawing chars and brackets
    const cleaned = raw
      .replace(/[┌┐└┘│─┬┴┼├┤═║╔╗╚╝╠╣╦╩╬▼▲↓↑▽△▶◀]/g, ' ')
      .replace(/^\s*\[([^\]]+)\]\s*$/, '$1')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleaned || cleaned.length < 3) continue;

    // Split on wide spacing if multiple labels happened to sit on a flattened line
    const firstChunk = cleaned.split(/\s{2,}/)[0].trim();
    if (!firstChunk || isGenericSectionHeading(firstChunk)) continue;

    // Handle "Man with LUTS" / "Patient with Chest Pain" -> extract clinical focus
    const patientWithMatch = firstChunk.match(/^(?:man|woman|patient|adult|child|elderly)\s+with\s+(.+)$/i);
    if (patientWithMatch) {
      const condition = cleanConceptCandidate(patientWithMatch[1]);
      if (condition && !isBadConceptPhrase(condition)) {
        const formatted = toAcademicTitleCase(condition);
        return /\b(?:assessment|management|evaluation|algorithm)\b/i.test(formatted)
          ? formatted
          : `${formatted} Clinical Evaluation`;
      }
    }

    const formatted = toAcademicTitleCase(firstChunk);
    if (isValidAcademicTitle(formatted) && formatted.split(/\s+/).length <= 7) {
      return formatted;
    }
  }
  return null;
}

function synthesizeThematicTitle(
  lines: string[],
  normalizedText: string,
  isQuestionDoc: boolean
): SmartTitleResult | null {
  // 1. Check if text is primarily a flowchart / decision tree
  const nonEmptyTop = lines.filter((l) => l.trim().length > 0).slice(0, 8);
  const boxLinesCount = nonEmptyTop.filter((l) => /[┌┐└┘│─┬┴┼├┤▼▲]/.test(l)).length;
  if (boxLinesCount >= 2 || (nonEmptyTop.length > 0 && /[┌┐└┘│─┬┴┼├┤]/.test(nonEmptyTop[0]) && nonEmptyTop[0].length > 30)) {
    const flowTitle = extractFlowchartThemeTitle(nonEmptyTop);
    if (flowTitle && isValidAcademicTitle(flowTitle)) {
      return {
        title: flowTitle,
        subtitle: '',
        badge: 'CLINICAL ALGORITHM',
        confidence: 'medium',
        method: 'thematic-synthesis'
      };
    }
  }

  const candidates = new Map<string, TopicCandidate>();

  const addCandidate = (rawPhrase: string, weight: number, lineIdx: number) => {
    const cleaned = cleanConceptCandidate(rawPhrase);
    if (isBadConceptPhrase(cleaned)) return;
    const key = normalizeConceptKey(cleaned);
    if (!key || key.length < 3) return;

    const existing = candidates.get(key);
    const formattedLabel = toAcademicTitleCase(cleaned);
    if (!isValidAcademicTitle(formattedLabel)) return;

    if (existing) {
      const prevLineWeight = existing.lineWeights.get(lineIdx) || 0;
      if (weight > prevLineWeight) {
        existing.lineWeights.set(lineIdx, weight);
      }
      existing.lineIndices.add(lineIdx);
      // Prefer version that includes an acronym like "Benign Prostatic Hyperplasia (BPH)"
      if (/\([A-Z0-9\-/]{2,}\)/.test(formattedLabel) && !/\([A-Z0-9\-/]{2,}\)/.test(existing.label)) {
        existing.label = formattedLabel;
      }
    } else {
      candidates.set(key, {
        key,
        label: formattedLabel,
        score: weight,
        lineIndices: new Set([lineIdx]),
        lineWeights: new Map([[lineIdx, weight]])
      });
    }
  };

  // Scan up to first 65 non-meta lines (stopping before assessment dumps)
  const scanLimit = Math.min(lines.length, 65);
  const themeCounts: Record<'Screening' | 'Management' | 'Diagnosis' | 'Prevention', number> = {
    Screening: 0,
    Management: 0,
    Diagnosis: 0,
    Prevention: 0
  };

  for (let i = 0; i < scanLimit; i++) {
    const raw = lines[i].trim();
    if (!raw || isConversationalOrMetaLine(raw) || isBoxOrTreeLine(raw)) continue;
    if (raw.startsWith('>') || raw.startsWith('—') || raw.startsWith('--')) continue;
    if (/^(?:MCQ\s*\d*|MATCHING|QUESTION\s*\d+)\b/i.test(raw)) break;
    if (isChapterBadgeOnly(raw) || isStandaloneAuthorOrMetaLine(raw)) continue;

    // Strip numbering, markdown hashes, citations, and inline backslashes
    const stripped = sanitizeInlineText(
      stripLeadingNumbering(raw)
        .replace(/\[\^?\d+(?:[,\-–\s]+\d+)*\]/g, '')
        .replace(/【\d+(?::\d+)?†source】/g, '')
    );
    if (!stripped) continue;

    let plainText = stripped.replace(/\*\*|__|\*|`/g, '').trim();
    // Sanitize out vignette patient openers, inline honorifics, and parenthesized timing windows
    plainText = plainText
      .replace(
        /^(?:Mr\.?|Mrs\.?|Ms\.?|Miss)?\s*[A-Z][a-zA-Z\-]+(?:\s+[A-Z][a-zA-Z\-]+)?\s+is\s+a\s+\d{1,3}[-\s]?year[-\s]?old\s+(?:man|woman|boy|girl|male|female|infant|child|patient)\b[^,]*?(?:presenting\s+with|who\s+presents\s+with|with)?\s*/i,
        ''
      )
      .replace(
        /\b(?:Dr\.?|Prof\.?|Professor|Mr\.?|Mrs\.?|Ms\.?|Miss)\s+[A-Z][a-zA-Z\-]+(?:\s+(?:El-|Al-)?[A-Z][a-zA-Z\-]+){0,3}/g,
        ''
      )
      .replace(/\b[A-Z][a-zA-Z\-]+'s\s+(?!disease|syndrome|sign|triad|rule|law|criteria|score|test|phenomenon|fracture|hernia|tumor|reflex)\b/gi, '')
      .replace(/\(\s*\d+\s*[\-–—]\s*\d+\s*(?:minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?)\s*\)/gi, '')
      .trim();
    if (!plainText) continue;

    // Detect medication dosing bullets (e.g. "Lorazepam (IV, IN): 0.1 mg/kg..." or "Norepinephrine (IV): Titrate...")
    const isDosingBulletLine =
      /\b\d+(?:\.\d+)?(?:[\-–]\d+(?:\.\d+)?)?\s*(?:mg|mcg|µg|g|ml|units?|iu|pe)\s*(?:\/\s*(?:kg|dose|min|hr|h|day|m2)|per\s+(?:kg|dose)|every\s+\d+)/i.test(
        plainText
      ) ||
      /^[A-Za-z][A-Za-z0-9\-\s]{1,35}\(\s*(?:IV|IM|IN|IO|SC|SQ|ID|PO|PR|PV|SL|TD|Rectal|Buccal)(?:[\s,/]*(?:IV|IM|IN|IO|SC|SQ|ID|PO|PR|PV|SL|TD|Rectal|Buccal))*\s*\)\s*:/i.test(
        plainText
      );

    // Strip generic colon label prefixes (e.g. "Clinical Definition: ...", "Stage 3: ...") for definition matching
    const colonPrefixStrip = plainText.match(/^([A-Za-z][A-Za-z0-9\-\s&/]{1,42}):\s+(.+)$/);
    const bodyAfterColon =
      colonPrefixStrip &&
      (isGenericSectionHeading(colonPrefixStrip[1]) ||
        /^(?:stage|phase|step|tier|grade)\s+\d+/i.test(colonPrefixStrip[1]))
        ? colonPrefixStrip[2].trim()
        : plainText;

    const earlyLineBonus = i < 12 ? 5 : 0;

    // Track overarching clinical/academic theme signals
    if (/\b(?:screen(?:ing)?|measure|check|fasting|test\s+all)\b/i.test(plainText)) themeCounts.Screening++;
    if (/\b(?:manage(?:ment)?|treat(?:ment)?|therapy|initiate|prescribe|first-line|inhibitor|blocker)\b/i.test(plainText)) themeCounts.Management++;
    if (/\b(?:diagnos(?:is|tic)|workup|investigat(?:ion|ions)|evaluat(?:e|ion)|criteria|score)\b/i.test(plainText)) themeCounts.Diagnosis++;
    if (/\b(?:prevent(?:ion)?|prophylaxis|lifestyle\s+modifications?|reduce\s+risk)\b/i.test(plainText)) themeCounts.Prevention++;

    // Extractor 0: Stage / Phase heading RHS subject (e.g. "Stage 3: Refractory Status Epilepticus")
    if (/^#{1,6}\s*/.test(raw) && colonPrefixStrip && /^(?:stage|phase|step)\s+\d+/i.test(colonPrefixStrip[1])) {
      const stageTopic = colonPrefixStrip[2].replace(/^(?:refractory|acute|chronic|severe|mild|moderate|initial|late)\s+/i, '').trim();
      addCandidate(colonPrefixStrip[2], 7, i);
      if (stageTopic && stageTopic !== colonPrefixStrip[2]) {
        addCandidate(stageTopic, 7, i);
      }
    }

    // Extractor 1: Prepositional topic after generic section/action noun
    const prepRe =
      /\b(?:definition|overview|introduction|epidemiology|etiology|aetiology|causes|pathophysiology|pathogenesis|diagnosis|differential\s+diagnosis|evaluation|assessment|management|treatment|therapy|complications|prognosis|screening|prevention|classification|approach|review|principles|guidelines?|mechanisms?)(?:\s+(?:and|&)\s+[a-z\-]+)?\s+(?:of|in|for|to)\s+(?:the\s+)?([A-Za-z][A-Za-z0-9\-'’\s\(\)/]{2,55}?)(?=[.,;:!?]|$|\s+(?:and|or|with|by|during|using|via|in\s+adults|in\s+children|in\s+patients)\b)/gi;
    let prepMatch: RegExpExecArray | null;
    while ((prepMatch = prepRe.exec(plainText)) !== null) {
      addCandidate(prepMatch[1], 10 + earlyLineBonus, i);
    }

    // Extractor 2: Definition / Explanatory / Guideline Subject (checks both full line and body after generic colon labels like "Clinical Definition:")
    const defMatch = bodyAfterColon.match(
      /^([A-Z][A-Za-z0-9\-'’\s\(\)/]{2,55}?)\s+(?:is\s+defined\s+(?:as|by)|refers\s+to|represents|affects|causes|leads\s+to|results\s+in|is\s+(?:recommended|indicated|preferred|first-line|characterized\s+by|diagnosed\s+by|treated\s+with|managed\s+with)|is\s+(?:a|an|the)\s+(?:[a-zA-Z\-,]+\s+){0,5}(?:disorder|disease|syndrome|condition|process|reaction|hypersensitivity|emergency|enlargement|inflammation|infection|impairment|state|mechanism|assessment|evaluation|tool|score|method|test|form|type|group|phenomenon|complication|pathology|entity))\b/
    );
    if (defMatch) {
      addCandidate(defMatch[1], 12 + earlyLineBonus, i);
    }

    // Passive recommendation subject after introductory clause (e.g. "According to WHO, exclusive breastfeeding is recommended...")
    const clauseSubjMatch = plainText.match(
      /,\s+([a-zA-Z][a-zA-Z0-9\-\s]{2,45}?)\s+(?:is|are)\s+(?:recommended|indicated|preferred|first-line|characterized\s+by|caused\s+by|associated\s+with)\b/i
    );
    if (clauseSubjMatch) {
      addCandidate(clauseSubjMatch[1], 10, i);
    }

    // Skip acronym/colon/bold/noun-chunk extraction on individual drug-dosing sub-bullets
    if (isDosingBulletLine) continue;

    // Extractor 3: Explicit Acronym Expansion: "Full Name (ACRONYM)"
    const acrRe = /\b([A-Z][a-zA-Z\-]+(?:\s+[A-Za-z\-]+){1,4})\s+\(([A-Z][A-Za-z0-9\-/]{1,10})\)/g;
    let acrMatch: RegExpExecArray | null;
    while ((acrMatch = acrRe.exec(plainText)) !== null) {
      const fullPhrase = `${acrMatch[1]} (${acrMatch[2]})`;
      const acr = acrMatch[2];
      if (isOrganizationOrInstitution(fullPhrase) || ROUTE_OR_DOSING_ACRONYMS.has(acr.toUpperCase())) continue;
      const escapedAcr = acr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const acrHits = (normalizedText.match(new RegExp(`\\b${escapedAcr}\\b`, 'g')) || []).length;
      addCandidate(fullPhrase, 8 + Math.min(acrHits, 5) * 2, i);
    }

    // Extractor 4: Colon-prefixed concept e.g. "1. Lipoma of the Cord: This is..."
    const colonMatch = plainText.match(/^([A-Za-z][A-Za-z0-9\-\s\(\)/]{2,45}):\s+\S/);
    if (colonMatch && !CALLOUT_PREFIX_REGEX.test(plainText)) {
      addCandidate(colonMatch[1], 7, i);
    }

    // Extractor 5: Bold concept spans `**...**`
    const boldRe = /\*\*([^*_\n]{3,50})\*\*/g;
    let boldMatch: RegExpExecArray | null;
    while ((boldMatch = boldRe.exec(stripped)) !== null) {
      const bText = boldMatch[1].trim();
      if (bText.split(/\s+/).length <= 5 && !/[.!?]$/.test(bText)) {
        addCandidate(bText, 5, i);
      }
    }

    // Extractor 6: High-signal multi-word domain noun phrases & recurring 2-3 word concepts
    // Captures phrases after "for", "of", "diagnose", "assess", "risk", etc., plus capitalized multi-word terms
    const domainAfterPrepRe =
      /\b(?:for|diagnose|evaluate|manage|treat|risk\s+of|history\s+of|symptoms\s+of)\s+([a-zA-Z][a-zA-Z0-9\-]*(?:\s+[a-zA-Z][a-zA-Z0-9\-]*){0,2})(?=[.,;:!?()]|$|\s+(?:and|or|in|with|using|at|by|who|that)\b)/gi;
    let domMatch: RegExpExecArray | null;
    while ((domMatch = domainAfterPrepRe.exec(plainText)) !== null) {
      addCandidate(domMatch[1], 5, i);
    }

    // Also capture standalone medical/academic multi-word terms or suffixed terms (-itis, -osis, -emia, -pathy, etc.)
    const suffixedRe =
      /\b(?:(?:acute|chronic|benign|malignant|primary|secondary|gestational|diabetic|coronary|cardiovascular|metabolic|fasting|lipid|prostatic|urinary|geriatric|renal|hepatic|pulmonary)\s+)?[a-zA-Z]{4,}(?:itis|osis|emia|pathy|uria|plasia|megaly|sclerosis|stenosis|oma|ectomy|tension|glycemia|lipidemia|diabetes|profile|syndrome|disease|disorder|failure|assessment|hyperplasia)\b(?:\s+(?:mellitus|risk|profile|syndrome|disease|disorder|failure|symptoms|fracture))?/gi;
    let sufMatch: RegExpExecArray | null;
    while ((sufMatch = suffixedRe.exec(plainText)) !== null) {
      addCandidate(sufMatch[0], 4, i);
    }

    // Generic recurring 2-4 word capitalized noun phrases (e.g. "Lower Urinary Tract Symptoms", "5-ARI Pharmacotherapy")
    const capPhraseRe = /\b((?:\d+-)?[A-Z][a-zA-Z0-9\-]*(?:\s+(?:of|in|for)?\s*(?:\d+-)?[A-Z][a-zA-Z0-9\-]*){1,3})\b/g;
    let capMatch: RegExpExecArray | null;
    while ((capMatch = capPhraseRe.exec(plainText)) !== null) {
      addCandidate(capMatch[1], 4, i);
    }

    // Generic recurring 2-word content noun bigrams across lines
    const tokens = plainText
      .replace(/[()[\]{}"'“”.,;:!?/]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
    for (let t = 0; t < tokens.length - 1; t++) {
      const w1 = tokens[t];
      const w2 = tokens[t + 1];
      const l1 = w1.toLowerCase();
      const l2 = w2.toLowerCase();
      if (
        w1.length >= 3 &&
        w2.length >= 3 &&
        /^[a-zA-Z\-]+$/.test(w1) &&
        /^[a-zA-Z\-]+$/.test(w2) &&
        !CONCEPT_STOPWORDS.has(l1) &&
        !CONCEPT_STOPWORDS.has(l2) &&
        !GENERIC_SECTION_WORDS.has(l1) &&
        !GENERIC_SECTION_WORDS.has(l2)
      ) {
        addCandidate(`${w1} ${w2}`, 2, i);
      }
    }
  }

  if (candidates.size === 0) return null;

  // Recalculate base score from per-line best weights so one bullet cannot compound across 5 extractors,
  // then count distinct line mentions across the chapter body for discovered concepts.
  const scannedPlainLines = lines
    .slice(0, scanLimit)
    .map((l) => sanitizeInlineText(stripLeadingNumbering(l.trim())).replace(/\*\*|__|\*|`/g, '').trim())
    .filter(Boolean);

  for (const cand of candidates.values()) {
    let base = 0;
    for (const w of cand.lineWeights.values()) {
      base += w;
    }
    const isShortAcronym = /^[A-Z0-9\-]{2,7}$/.test(cand.label);
    const escaped = cand.key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const mentionRegex = isShortAcronym
      ? new RegExp(`\\b${cand.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)
      : new RegExp(`\\b${escaped}\\b`, 'i');
    let extraMentionLines = 0;
    for (let li = 0; li < scannedPlainLines.length; li++) {
      if (mentionRegex.test(scannedPlainLines[li])) {
        if (!cand.lineIndices.has(li)) {
          extraMentionLines++;
          cand.lineIndices.add(li);
        }
      }
    }
    cand.score = base + (cand.lineIndices.size >= 2 ? cand.lineIndices.size * 3 : 0) + Math.min(extraMentionLines, 8);
  }

  // Context-confirmed acronym expansion when only the acronym appears as chapter subject
  for (const cand of candidates.values()) {
    if (cand.label === 'ASD' && /\b(?:neurodevelopmental|dsm-5|cars-2|social\s+interaction|repetitive|echolalia|aba)\b/i.test(normalizedText)) {
      cand.label = 'Autism Spectrum Disorder (ASD)';
      cand.key = 'autism spectrum disorder';
    } else if (cand.label === 'ASD' && /\b(?:atrial|septal|ostium|murmur|shunt)\b/i.test(normalizedText)) {
      cand.label = 'Atrial Septal Defect (ASD)';
      cand.key = 'atrial septal defect';
    } else if (cand.label === 'ADHD' && /\b(?:hyperactivity|inattention|impulsivity|neurodevelopmental|stimulant|methylphenidate)\b/i.test(normalizedText)) {
      cand.label = 'Attention-Deficit/Hyperactivity Disorder (ADHD)';
      cand.key = 'attention deficit hyperactivity disorder';
    }
  }

  // Merge substring overlaps (e.g. "Pancreatitis" -> "Acute Pancreatitis", "Prostatic Hyperplasia" -> "Benign Prostatic Hyperplasia (BPH)")
  const list = Array.from(candidates.values()).sort((a, b) => b.score - a.score || b.key.length - a.key.length);
  const merged: TopicCandidate[] = [];

  for (const item of list) {
    const existingParent = merged.find(
      (m) =>
        m.key === item.key ||
        (m.key.length >= item.key.length && (` ${m.key} `).includes(` ${item.key} `)) ||
        (item.key.length > m.key.length && (` ${item.key} `).includes(` ${m.key} `))
    );
    if (existingParent) {
      let newLinesCount = 0;
      item.lineIndices.forEach((idx) => {
        if (!existingParent.lineIndices.has(idx)) {
          existingParent.lineIndices.add(idx);
          newLinesCount++;
        }
      });
      if (newLinesCount > 0) {
        const lineFraction = newLinesCount / Math.max(1, item.lineIndices.size);
        existingParent.score += Math.round(item.score * 0.55 * lineFraction);
      }
      // Upgrade to longer specific label if item is strictly more descriptive and multi-line or high-scoring
      if (
        item.key.length > existingParent.key.length &&
        ((` ${item.key} `).includes(` ${existingParent.key} `) && item.score >= existingParent.score * 0.45)
      ) {
        existingParent.label = item.label;
        existingParent.key = item.key;
      } else if (
        /\([A-Z0-9\-/]{2,}\)/.test(item.label) &&
        !/\([A-Z0-9\-/]{2,}\)/.test(existingParent.label) &&
        item.lineIndices.size >= 2
      ) {
        existingParent.label = item.label;
      }
    } else {
      merged.push({
        ...item,
        lineIndices: new Set(item.lineIndices),
        lineWeights: new Map(item.lineWeights)
      });
    }
  }

  merged.sort((a, b) => b.score - a.score || b.lineIndices.size - a.lineIndices.size);
  const top = merged[0];
  if (!top) return null;

  const second = merged[1];
  const third = merged[2];

  // Determine dominant overarching theme if helpful
  const bestThemeEntry = (Object.entries(themeCounts) as Array<[keyof typeof themeCounts, number]>)
    .sort((a, b) => b[1] - a[1])[0];
  const dominantTheme = bestThemeEntry && bestThemeEntry[1] >= 2 ? bestThemeEntry[0] : null;

  // Case 1: Single clearly dominant topic
  if (!second || top.score >= second.score * 1.45 || top.score >= 16) {
    let finalTitle = top.label;
    if (isQuestionDoc && !/\b(?:review|assessment|questions)\b/i.test(finalTitle)) {
      finalTitle = `${finalTitle} Assessment & Review`;
    } else if (
      dominantTheme === 'Screening' &&
      merged.filter((m) => m.score >= 6).length >= 2 &&
      second &&
      second.score >= top.score * 0.55
    ) {
      // Multi-condition screening list where top wasn't overwhelming -> combine top 2-3 + Screening
      const multi = [top.label, second.label];
      if (third && third.score >= top.score * 0.5) multi.push(third.label);
      const combined = multi.length === 2
        ? `${multi[0]} & ${multi[1]} Screening`
        : `${multi[0]}, ${multi[1]} & ${multi[2]} Screening`;
      if (combined.length <= 68 && isValidAcademicTitle(combined)) {
        finalTitle = combined;
      }
    }

    if (isValidAcademicTitle(finalTitle)) {
      return {
        title: finalTitle,
        subtitle: '',
        badge: isQuestionDoc ? 'REVIEW ASSESSMENT' : 'CHAPTER 1',
        confidence: 'medium',
        method: 'thematic-synthesis'
      };
    }
  }

  // Case 2: Multiple co-equal topics (e.g., preventive screening guideline across hypertension, diabetes, lipids)
  const topTopics = merged.slice(0, 3).filter((m) => m.score >= Math.max(4, top.score * 0.45));
  if (topTopics.length >= 2) {
    let combined =
      topTopics.length === 2
        ? `${topTopics[0].label} & ${topTopics[1].label}`
        : `${topTopics[0].label}, ${topTopics[1].label} & ${topTopics[2].label}`;

    if (dominantTheme && !new RegExp(`\\b${dominantTheme}\\b`, 'i').test(combined)) {
      const withTheme = `${combined} ${dominantTheme}`;
      if (withTheme.length <= 68) {
        combined = withTheme;
      }
    }

    if (combined.length > 72 && topTopics.length === 3) {
      combined = dominantTheme
        ? `${topTopics[0].label} & ${topTopics[1].label} ${dominantTheme}`
        : `${topTopics[0].label} & ${topTopics[1].label}`;
    }

    if (isValidAcademicTitle(combined)) {
      return {
        title: combined,
        subtitle: '',
        badge: isQuestionDoc ? 'REVIEW ASSESSMENT' : 'CHAPTER 1',
        confidence: 'medium',
        method: 'thematic-synthesis'
      };
    }
  }

  if (isValidAcademicTitle(top.label)) {
    return {
      title: top.label,
      subtitle: '',
      badge: isQuestionDoc ? 'REVIEW ASSESSMENT' : 'CHAPTER 1',
      confidence: 'medium',
      method: 'thematic-synthesis'
    };
  }

  return null;
}

/**
 * Natural Language Smart Title Extractor
 * Identifies the most relevant academic title from the opening structure and document content,
 * ignoring introductory preamble, file logs, conversational filler, and numbered list lines.
 */
export function extractSmartTitle(
  rawText: string,
  existingMetadata?: Partial<ChapterMetadata>
): SmartTitleResult {
  const normalized = (rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) {
    return {
      title: 'Untitled Chapter',
      subtitle: '',
      badge: 'CHAPTER 1',
      confidence: 'low',
      method: 'default'
    };
  }

  const lines = normalized.split('\n');

  // 1. Scan for source PDF lists (e.g. "W01.D01.S01 Growth parameters assessment.pdf")
  const sourceTopics: string[] = [];
  for (let i = 0; i < Math.min(lines.length, 30); i++) {
    const l = lines[i].trim();
    if (/\.(?:pdf|docx?|pptx?|xlsx?|txt|md|csv)$/i.test(l)) {
      const cleaned = cleanSourceFilename(l);
      if (cleaned && cleaned.length >= 2 && !sourceTopics.includes(cleaned)) {
        sourceTopics.push(cleaned);
      }
    }
  }

  const isQuestionDoc =
    normalized.includes('MCQ') ||
    normalized.includes('Multiple Choice') ||
    normalized.includes('QUESTION 1') ||
    normalized.includes('Question 1') ||
    normalized.includes('MATCHING:') ||
    normalized.includes('vignette') ||
    normalized.includes('vignettes') ||
    normalized.includes('essay questions');

  // Detect whether the document opens directly with a numbered or bulleted line
  let firstMeaningfulLine = '';
  for (let i = 0; i < Math.min(lines.length, 20); i++) {
    const t = lines[i].trim();
    if (!t || isConversationalOrMetaLine(t) || isStandaloneAuthorOrMetaLine(t) || /^```/.test(t) || /^#{1,6}\s*$/.test(t)) continue;
    firstMeaningfulLine = t;
    break;
  }
  const startsWithNumberedContent = isNumberedOrBulletedLine(firstMeaningfulLine);

  // 2. Explicit Chapter / Lecture Header at the top (both single-line `CHAPTER 7: Title` and two-line `CHAPTER 7\nTITLE`)
  for (let i = 0; i < Math.min(lines.length, 10); i++) {
    const l = lines[i].trim();
    if (!l || isConversationalOrMetaLine(l) || isStandaloneAuthorOrMetaLine(l)) continue;
    if (isNumberedOrBulletedLine(l) || isBoxOrTreeLine(l)) break;

    // 2a. Two-line badge followed by title (e.g. "CHAPTER 7" then "THE NEURAL ARCHITECTURE OF MEMORY")
    if (isChapterBadgeOnly(l)) {
      const badgeText = l.replace(/^#+\s*/, '').replace(/[*_]/g, '').trim().toUpperCase();
      let j = i + 1;
      while (j < lines.length && (!lines[j].trim() || isConversationalOrMetaLine(lines[j]) || isStandaloneAuthorOrMetaLine(lines[j]))) {
        j++;
      }
      if (j < lines.length) {
        const titleLine = lines[j].trim();
        if (
          !isNumberedOrBulletedLine(titleLine) &&
          !isBoxOrTreeLine(titleLine) &&
          !titleLine.startsWith('>') &&
          !CALLOUT_PREFIX_REGEX.test(titleLine)
        ) {
          const candidateTitle = cleanCapturedTitle(titleLine);
          if (isValidAcademicTitle(candidateTitle)) {
            let subtitle = existingMetadata?.chapterSubtitle || '';
            let k = j + 1;
            while (k < lines.length && (!lines[k].trim() || isConversationalOrMetaLine(lines[k]))) {
              k++;
            }
            if (!subtitle && k < lines.length && isStructuralSubtitleLine(lines[k])) {
              subtitle = toAcademicTitleCase(lines[k].trim());
            }
            return {
              title: candidateTitle,
              subtitle,
              badge: badgeText,
              confidence: 'high',
              method: 'structured-heading'
            };
          }
        }
      }
      break;
    }

    // 2b. Single-line explicit prefix with title (e.g. "CHAPTER 4: Acute Pancreatitis", "Part 4 of 10 — Shock: ...", "Part 9/10 — Resuscitation...", "TOPIC: Diabetes Mellitus")
    const prefixTitleMatch = l.match(
      /^(?:#+\s*)?(?:\*\*|__|\*)?\s*(CHAPTER|LECTURE|TOPIC|LESSON|MODULE|UNIT|WEEK|SESSION|CLASS|PAPER|GUIDE|SUBJECT|COURSE|TITLE|PART|SECTION)(?:\s+(\d+(?:\.\d+)*|[IVXLCDM]+|[A-Z])(?:\s+of\s+\d+|\/\d+)?)?\s*[:\-–|—]\s*(.+?)(?:\*\*|__|\*)?$/i
    );
    if (prefixTitleMatch && prefixTitleMatch[3]) {
      const ofPartMatch = l.match(/\b(?:PART|SECTION|CHAPTER|LECTURE)\s+(?:\d+(?:\.\d+)*|[IVXLCDM]+|[A-Z])(\s+of\s+\d+|\/\d+)/i);
      const badgeLabel = `${prefixTitleMatch[1].toUpperCase()}${prefixTitleMatch[2] ? ` ${prefixTitleMatch[2].toUpperCase()}` : ''}${ofPartMatch ? ofPartMatch[1].toUpperCase() : ''}`.trim();
      const candidate = cleanCapturedTitle(prefixTitleMatch[3]);
      if (isValidAcademicTitle(candidate)) {
        return {
          title: candidate,
          subtitle: existingMetadata?.chapterSubtitle || '',
          badge: badgeLabel,
          confidence: 'high',
          method: 'structured-heading'
        };
      }
    }

    // Stop checking explicit top-badge after first real non-meta line
    break;
  }

  // 3. Explicit UNNUMBERED Markdown Structural Headings at top (e.g. "### **Chapter Overview: Growth Assessment Parameters**")
  // Only applies BEFORE any numbered/bulleted outline item starts, so nested sub-headings (e.g. "#### Stage 1: ...") never hijack numbered outlines.
  if (!startsWithNumberedContent) {
    for (let i = 0; i < Math.min(lines.length, 12); i++) {
      const l = lines[i].trim();
      if (!l || isConversationalOrMetaLine(l) || isStandaloneAuthorOrMetaLine(l)) continue;
      if (isNumberedOrBulletedLine(l)) break;
      const hMatch = l.match(/^(#{1,3})\s+(.*?)$/);
      if (hMatch) {
        if (hasLeadingNumbering(l) || hasLeadingNumbering(hMatch[2])) break;
        const headingText = cleanCapturedTitle(hMatch[2]);
        if (isValidAcademicTitle(headingText)) {
          return {
            title: headingText,
            subtitle: existingMetadata?.chapterSubtitle || '',
            badge: hMatch[1].length === 1 ? 'CHAPTER 1' : 'TOPIC',
            confidence: 'high',
            method: 'structured-heading'
          };
        }
      }
    }
  }

  // 4. Find the first 3 non-meta, non-box, non-author, UNNUMBERED prose paragraphs
  const contentParagraphs: string[] = [];
  for (let i = 0; i < Math.min(lines.length, 35); i++) {
    const l = lines[i].trim();
    if (!l || isConversationalOrMetaLine(l) || isStandaloneAuthorOrMetaLine(l)) continue;
    if (isBoxOrTreeLine(l) || /^#{1,6}\s*/.test(l) || l.startsWith('>') || l.startsWith('—')) continue;
    if (isNumberedOrBulletedLine(l) || isChapterBadgeOnly(l)) continue;
    contentParagraphs.push(l);
    if (contentParagraphs.length >= 3) break;
  }

  const firstParagraph = contentParagraphs[0] || '';

  // 5. Pattern A: Explicit Appositive or Quoted/Named Topic
  for (const para of contentParagraphs) {
    const appositiveMatch = para.match(
      /^(?:in\s+)?this\s+(chapter|lecture|topic|module|unit|lesson|section|review|guide|paper|document|presentation|monograph|course|article)\s*(?:[,\-–—:\(]\s*(?:titled|entitled|named)?\s*|\s+(?:titled|entitled|named)\s+)(?:\*\*|__)?["'“`]?([^"'”`\n]+?)["'”`]?(?:\*\*|__)?\s*[,:\)\-–—\s]+(?:covers?|focuses|examines|explores|details|discusses|presents|is\s+about|deals\s+with|describes|summarizes|provides|outlines|reviews|spans|we\s+will)/i
    );
    if (appositiveMatch) {
      const kind = appositiveMatch[1].toUpperCase();
      const candidate = cleanCapturedTitle(appositiveMatch[2]);
      if (isValidAcademicTitle(candidate)) {
        return {
          title: candidate,
          subtitle: existingMetadata?.chapterSubtitle || '',
          badge: kind.startsWith('CHAP') ? 'CHAPTER 1' : kind.startsWith('LECT') ? 'LECTURE' : 'TOPIC',
          confidence: 'high',
          method: 'appositive'
        };
      }
    }
  }

  // 6. Pattern B: Subject Preposition & Author Byline
  for (const para of contentParagraphs) {
    const prepositionAuthorMatch = para.match(
      /^(?:in\s+)?this\s+(chapter|lecture|topic|module|unit|lesson|section|review|guide|paper|document|presentation|monograph|course|article)\s+(?:on|about|regarding|covers?|focuses\s+on|discusses?|explores?|introduces?|examines?|details?)\s+(?:\*\*|__)?["'“`]?([^"'”`\n,]+?)["'”`]?(?:\*\*|__)?(?:\s+(?:by|from|authored\s+by|presented\s+by|instructor:?)\s+([^,.\n]+?))?(?:(?=[,.\n])|\s+(?:covers?|focuses|examines|explores|details|discusses|presents|which|and)\b)/i
    );
    if (prepositionAuthorMatch) {
      const kind = prepositionAuthorMatch[1].toUpperCase();
      const candidate = cleanCapturedTitle(prepositionAuthorMatch[2]);
      const rawAuthor = prepositionAuthorMatch[3] ? prepositionAuthorMatch[3].trim() : undefined;
      const author = rawAuthor ? toAcademicTitleCase(rawAuthor) : undefined;
      if (isValidAcademicTitle(candidate)) {
        return {
          title: candidate,
          subtitle: author || existingMetadata?.chapterSubtitle || '',
          author,
          badge: kind.startsWith('CHAP') ? 'CHAPTER 1' : kind.startsWith('LECT') ? 'LECTURE' : 'TOPIC',
          confidence: 'high',
          method: 'semantic-verb'
        };
      }
    }
  }

  // 7. Pattern C: Thematic Overview with prepositional scope
  for (const para of contentParagraphs) {
    const thematicMatch = para.match(
      /^(?:in\s+)?this\s+(chapter|lecture|topic|module|unit|lesson|section|review|guide|paper|document|monograph|article)\s+(?:provides|offers|presents|gives|serves\s+as|is|outlines|delivers|contains)?\s*(?:a|an)?\s*(?:[a-z\-]+\s+){0,3}(?:overview|introduction|review|summary|analysis|examination|study|discussion|synthesis|breakdown|guide|primer|foundation|fundamentals|principles|management|assessment|evaluation)\s+(?:of|on|to|into|regarding|for)\s+(?:\*\*|__)?["'“`]?([^"'”`\n,]+?)["'”`]?(?:\*\*|__)?(?:\s+(?:by|from|authored\s+by|presented\s+by|instructor:?)\s+([^,.\n]+?))?(?:[,:\s]+(?:covering|spanning|focusing|examining|exploring|detailing|discussing|presenting|which|and|,|\.))/i
    );
    if (thematicMatch) {
      const kind = thematicMatch[1].toUpperCase();
      const candidate = cleanCapturedTitle(thematicMatch[2]);
      const rawAuthor = thematicMatch[3] ? thematicMatch[3].trim() : undefined;
      const author = rawAuthor ? toAcademicTitleCase(rawAuthor) : undefined;
      if (isValidAcademicTitle(candidate)) {
        return {
          title: candidate,
          subtitle: author || existingMetadata?.chapterSubtitle || '',
          author,
          badge: kind.startsWith('CHAP') ? 'CHAPTER 1' : kind.startsWith('LECT') ? 'LECTURE' : 'TOPIC',
          confidence: 'high',
          method: 'thematic-overview'
        };
      }
    }
  }

  // 8. Pattern D: Emphasized/Bold Concept in the Opening Sentence
  for (const para of contentParagraphs) {
    const boldMatch = para.match(
      /^(?:in\s+)?(?:this|the)\s+(chapter|lecture|module|unit|topic|lesson|section|paper|document|monograph|review)\b[^.\n]{2,140}?\*\*(["'“`]?([^*_\n]+?)["'”`]?)\*\*/i
    );
    if (boldMatch) {
      const kind = boldMatch[1].toUpperCase();
      const candidate = cleanCapturedTitle(boldMatch[2]);
      if (isValidAcademicTitle(candidate)) {
        return {
          title: candidate,
          subtitle: existingMetadata?.chapterSubtitle || '',
          badge: kind.startsWith('CHAP') ? 'CHAPTER 1' : kind.startsWith('LECT') ? 'LECTURE' : 'TOPIC',
          confidence: 'high',
          method: 'bold-concept'
        };
      }
    }
  }

  // 9. Pattern F: Source PDF Multi-Document Synthesis
  if (sourceTopics.length > 0) {
    let synthesized = '';
    if (sourceTopics.length === 1) {
      synthesized = isQuestionDoc ? `${sourceTopics[0]} Assessment & Review` : sourceTopics[0];
    } else if (sourceTopics.length === 2) {
      synthesized = `${sourceTopics[0]} & ${sourceTopics[1]}`;
    } else if (sourceTopics.length === 3) {
      synthesized = `${sourceTopics[0]}, ${sourceTopics[1]} & ${sourceTopics[2]}`;
    } else {
      synthesized = `${sourceTopics[0]}, ${sourceTopics[1]} & Genetics Review`;
    }

    if (isValidAcademicTitle(synthesized)) {
      return {
        title: synthesized,
        subtitle: isQuestionDoc ? 'Comprehensive Question Bank & Clinical Vignettes' : '',
        badge: isQuestionDoc ? 'REVIEW QUESTIONS' : 'CHAPTER 1',
        confidence: 'high',
        method: 'source-synthesis'
      };
    }
  }

  // 10. Pattern G: Leading Definition Sentence Analysis (rejects clinical vignettes and person/org names)
  if (!startsWithNumberedContent && firstParagraph && !looksLikeClinicalVignette(firstParagraph)) {
    const defMatch = firstParagraph.match(
      /^([A-Z][a-zA-Z0-9\-\s\(\)]+?)\s+(?:is|are|refers\s+to|encompasses|represents|describes|is\s+defined\s+as)\s+(?:a|an|the|structural|numerical|fundamental|biological|clinical|quantitative|qualitative)\s+(?!(?:\d|man\b|woman\b|boy\b|girl\b|male\b|female\b|patient\b|person\b|student\b|doctor\b))/i
    );
    if (defMatch) {
      const candidate = cleanCapturedTitle(defMatch[1]);
      if (isValidAcademicTitle(candidate) && candidate.split(/\s+/).length <= 6) {
        return {
          title: candidate,
          subtitle: existingMetadata?.chapterSubtitle || '',
          badge: 'TOPIC',
          confidence: 'high',
          method: 'leading-definition'
        };
      }
    }
  }

  // 11. Pattern T: Thematic Topic Synthesis across the whole document
  const thematic = synthesizeThematicTitle(lines, normalized, isQuestionDoc);
  if (thematic) {
    return {
      ...thematic,
      subtitle: thematic.subtitle || existingMetadata?.chapterSubtitle || ''
    };
  }

  // 12. Pattern H: Unnumbered First Sentence Fallback (strictly skipped for numbered lists, person names, and orgs)
  if (!startsWithNumberedContent && firstParagraph && !looksLikeClinicalVignette(firstParagraph)) {
    const firstSentence = firstParagraph.split(/[.!?]/)[0].trim();
    const cleanedFirst = cleanCapturedTitle(firstSentence);
    if (cleanedFirst && cleanedFirst.length <= 60 && isValidAcademicTitle(cleanedFirst)) {
      return {
        title: cleanedFirst,
        subtitle: existingMetadata?.chapterSubtitle || '',
        badge: 'TOPIC',
        confidence: 'medium',
        method: 'noun-chunk-fallback'
      };
    }
  }

  // 13. Final Academic Default
  return {
    title: isQuestionDoc ? 'Comprehensive Review Assessment' : 'Academic Lecture Notes',
    subtitle: existingMetadata?.chapterSubtitle || '',
    badge: isQuestionDoc ? 'REVIEW ASSESSMENT' : 'CHAPTER 1',
    confidence: 'low',
    method: 'default'
  };
}
