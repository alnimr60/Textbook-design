import { LayoutSettings, TextbookConfig } from '../types';

export type DocumentTemplateConfig = Partial<Omit<TextbookConfig, 'layout'>> & {
  layout?: Partial<LayoutSettings>;
};

export interface DocumentTemplate {
  id: string;
  name: string;
  /** Short line shown under the name in the menus. */
  tagline: string;
  /** Longer note shown on the empty page. */
  description: string;
  /** Document heading on the first page and the PDF file name. */
  title: string;
  /** Subtitle line under the heading on the first page. */
  subtitle: string;
  text: string;
  config: DocumentTemplateConfig;
}

/**
 * Ready-made documents for common jobs. Each one fills the page with a sample
 * you can edit and sets a matching look. The user can change anything after.
 */
export const DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  {
    id: 'cv',
    name: 'CV / Résumé',
    tagline: 'One-page CV with clear sections',
    description: 'A clean single-page CV with profile, experience, education and skills.',
    title: 'Your Name',
    subtitle: 'Job title · City, Country',
    text: `you@example.com · +00 000 000 000 · linkedin.com/in/yourname.

## Profile
Write two or three lines about your experience, your strengths, and the role you want. Start with your job title and years of experience.

## Experience
### Job title — Company name
*Month Year – Present · City*
- Led a project and say what result it gave.
- Improved a process, a product, or a number that matters.
- Worked with a team or a customer to solve a problem.

### Previous job title — Company name
*Month Year – Month Year · City*
- Describe your main duty and a clear result.
- List a skill you used and the outcome.

## Education
### Degree, subject — School or university
*Year – Year · City*
- Add a project, a class, or an award if it helps.

## Skills
- **Technical:** Add tools, software, and methods you know well.
- **Languages:** Add each language and your level.`,
    config: {
      theme: 'monochrome-modern',
      pageFormat: 'A4',
      columnLayout: 'single-column',
      fontFamily: 'sans',
      fontSize: 'sm',
      paperTone: 'pure-white',
      tableStyle: 'minimal',
      citationStyle: 'hidden',
      enableDropCap: false,
      enableRunningHeader: false,
      enableRunningFooter: false,
      enableSectionNumbers: false,
      textAlignment: 'left',
      showDecorators: false,
      hideChapterHeading: false,
      styleOverrides: {
        colors: {
          primary: '#0f172a',
          secondary: '#0f766e',
          accent: '#0f766e',
          border: '#cbd5e1',
          badgeBg: '#e2e8f0',
          badgeText: '#0f172a'
        },
        bodyLineHeight: 1.5,
        pageMargin: { top: 14, right: 16, bottom: 14, left: 16 },
        chapterTitle: { size: 26, color: '#0f172a', align: 'center', letterSpacing: -0.02 },
        heading2: { size: 12.5, color: '#0f766e', uppercase: true, letterSpacing: 0.08 },
        heading3: { size: 12.5, color: '#0f172a', uppercase: false, letterSpacing: 0 }
      },
      layout: { pageFillPercent: 92 }
    }
  },
  {
    id: 'cover-letter',
    name: 'Cover Letter',
    tagline: 'Letter with sender, date and sign-off',
    description: 'A one-page cover letter with a clear structure and wide margins.',
    title: 'Your Name',
    subtitle: '',
    text: `123 Your Street · Your City · you@example.com · +00 000 000 000.

Month Day, Year

**Hiring Manager**
Company name
Company address

Dear Hiring Manager,

Write your opening paragraph here. Say which role you want and why you are a good fit. Name one clear result from your experience.

Use the second paragraph for your best example. Describe the problem, what you did, and what changed. Keep it to three or four lines.

Use the last paragraph to show interest in this company. Say what you can add to the team, and thank the reader for their time.

Sincerely,
Your Name`,
    config: {
      theme: 'editorial-aesthetic',
      pageFormat: 'A4',
      columnLayout: 'single-column',
      fontFamily: 'newsreader',
      fontSize: 'base',
      paperTone: 'pure-white',
      tableStyle: 'minimal',
      citationStyle: 'hidden',
      enableDropCap: false,
      enableRunningHeader: false,
      enableRunningFooter: false,
      enableSectionNumbers: false,
      textAlignment: 'left',
      showDecorators: false,
      hideChapterHeading: false,
      styleOverrides: {
        colors: {
          primary: '#1c1917',
          secondary: '#57534e',
          accent: '#9a3412',
          border: '#d6d3d1'
        },
        bodyLineHeight: 1.65,
        pageMargin: { top: 25, right: 25, bottom: 25, left: 25 },
        chapterTitle: { size: 24, color: '#1c1917', align: 'left', letterSpacing: -0.01 }
      },
      layout: { pageFillPercent: 86 }
    }
  },
  {
    id: 'syllabus',
    name: 'Course Syllabus',
    tagline: 'Outcomes, grading table and weekly plan',
    description: 'A course outline with learning outcomes, assessment weights and a week-by-week plan.',
    title: 'Course Syllabus',
    subtitle: 'Course code and title · Semester Year',
    text: `Instructor name · Office: Room 000 · you@example.com.
Office hours: Day and time · Room.

## Course description
Write two or three lines about what the course covers and who it is for.

## Learning outcomes
By the end of the course, students can:
- Outcome one.
- Outcome two.
- Outcome three.

## Assessment
| Task | Weight | Due |
| :--- | :--- | :--- |
| Assignments | 30% | Weeks 2–10 |
| Midterm exam | 25% | Week 7 |
| Final project | 35% | Week 14 |
| Participation | 10% | Every week |

## Weekly plan
### Week 1 — Topic
- Reading: Add a chapter or article.
- In class: Add the main activity.

### Week 2 — Topic
- Reading: Add a chapter or article.
- In class: Add the main activity.

## Course policies
- **Late work:** Add your rule here.
- **Attendance:** Add your rule here.
- **Contact:** Add how students should reach you.`,
    config: {
      theme: 'mit-stem',
      pageFormat: 'A4',
      columnLayout: 'single-column',
      fontFamily: 'sans',
      fontSize: 'sm',
      paperTone: 'pure-white',
      tableStyle: 'booktabs',
      citationStyle: 'hidden',
      enableDropCap: false,
      enableRunningHeader: false,
      enableRunningFooter: true,
      enableSectionNumbers: false,
      textAlignment: 'left',
      showDecorators: false,
      hideChapterHeading: false,
      styleOverrides: {
        colors: {
          primary: '#0f172a',
          secondary: '#0369a1',
          accent: '#0284c7',
          border: '#cbd5e1'
        },
        bodyLineHeight: 1.55,
        pageMargin: { top: 18, right: 18, bottom: 18, left: 18 },
        chapterTitle: { size: 24, color: '#0f172a', align: 'left', letterSpacing: -0.02 },
        heading2: { size: 15, color: '#0369a1', uppercase: false, letterSpacing: -0.01 },
        heading3: { size: 12.5, color: '#0f172a', uppercase: false, letterSpacing: 0 },
        footer: { note: 'Course syllabus' }
      },
      layout: { pageFillPercent: 90 }
    }
  },
  {
    id: 'lab-report',
    name: 'Lab Report',
    tagline: 'Aim, methods, results table and discussion',
    description: 'A science lab report with abstract, methods, results table, discussion and references.',
    title: 'Lab Report: Experiment Title',
    subtitle: 'Author name · Course or lab group',
    text: `Month Day, Year · Lab partner name.

## Abstract
Write a short summary of the aim, the method, the main result, and the conclusion in three or four lines.

## Introduction
Write the question or aim of the experiment. Give the background a reader needs to understand why it matters.

## Methods
1. List the first step of the method.
2. List the next step.
3. Add the measurements you took and the tools you used.

## Results
| Measurement | Trial 1 | Trial 2 | Mean |
| :--- | :--- | :--- | :--- |
| Add a measurement | 0.0 | 0.0 | 0.0 |
| Add a measurement | 0.00 | 0.00 | 0.00 |

Write one or two lines that point to the most important result.

## Discussion
Explain what the results mean. Compare them with your prediction, and say what could cause an error.

## Conclusion
State the answer to the aim in one or two lines.

## References
1. Author, A. (Year). Title of the source. Journal or Publisher.
2. Author, B. (Year). Title of the source. Journal or Publisher.`,
    config: {
      theme: 'springer-emerald',
      pageFormat: 'A4',
      columnLayout: 'single-column',
      fontFamily: 'serif4',
      fontSize: 'base',
      paperTone: 'pure-white',
      tableStyle: 'booktabs',
      citationStyle: 'bracket',
      enableDropCap: false,
      enableRunningHeader: false,
      enableRunningFooter: true,
      enableSectionNumbers: false,
      textAlignment: 'left',
      showDecorators: false,
      hideChapterHeading: false,
      styleOverrides: {
        colors: {
          primary: '#065f46',
          secondary: '#047857',
          accent: '#065f46',
          border: '#bbf7d0'
        },
        pageMargin: { top: 20, right: 20, bottom: 20, left: 20 },
        chapterTitle: { size: 23, color: '#065f46', align: 'left', letterSpacing: -0.015 },
        heading2: { size: 15, color: '#065f46', uppercase: false, letterSpacing: -0.01 },
        footer: { note: 'Lab report' }
      },
      layout: { pageFillPercent: 88 }
    }
  },
  {
    id: 'proposal',
    name: 'Project Proposal',
    tagline: 'Goals, scope, timeline and budget',
    description: 'A short project brief with goals, scope, a timeline table, budget and risks.',
    title: 'Project Proposal',
    subtitle: 'Project name · Prepared by Your Name',
    text: `Month Day, Year.

## Summary
Describe the project in two or three lines: the problem, your idea, and the result you expect.

## Goals
- Goal one, with a clear measure of success.
- Goal two.
- Goal three.

## Scope
### In scope
- Add the work you will do.
- Add the main deliverable.

### Out of scope
- Add the work you will not do.

## Timeline
| Phase | Main tasks | When |
| :--- | :--- | :--- |
| Plan | Add the research and the plan | Week 1 |
| Build | Add the main work | Weeks 2–4 |
| Review | Test, review, and hand over | Week 5 |

## Budget
| Item | Cost | Note |
| :--- | :--- | :--- |
| Add an item | 0 | Add a note |
| Add an item | 0 | Add a note |

## Risks
- **Risk:** Add a risk and how you will reduce it.`,
    config: {
      theme: 'nordic-minimal',
      pageFormat: 'A4',
      columnLayout: 'single-column',
      fontFamily: 'sans',
      fontSize: 'base',
      paperTone: 'pure-white',
      tableStyle: 'striped',
      citationStyle: 'hidden',
      enableDropCap: false,
      enableRunningHeader: false,
      enableRunningFooter: true,
      enableSectionNumbers: false,
      textAlignment: 'left',
      showDecorators: false,
      hideChapterHeading: false,
      styleOverrides: {
        colors: {
          primary: '#0f172a',
          secondary: '#0f766e',
          accent: '#0f766e',
          border: '#cbd5e1'
        },
        bodyLineHeight: 1.55,
        pageMargin: { top: 18, right: 18, bottom: 18, left: 18 },
        chapterTitle: { size: 23, color: '#0f172a', align: 'left', letterSpacing: -0.02 },
        heading2: { size: 15, color: '#0f766e', uppercase: false, letterSpacing: -0.01 },
        heading3: { size: 13, color: '#0f172a', uppercase: false, letterSpacing: 0 },
        footer: { note: 'Project proposal' }
      },
      layout: { pageFillPercent: 90 }
    }
  }
];
