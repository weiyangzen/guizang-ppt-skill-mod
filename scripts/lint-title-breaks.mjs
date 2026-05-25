#!/usr/bin/env node
import { readFileSync } from 'node:fs';

const file = process.argv[2];

if (!file) {
  console.error('Usage: node scripts/lint-title-breaks.mjs <index.html>');
  process.exit(2);
}

const html = readFileSync(file, 'utf8');
const withoutComments = html.replace(/<!--[\s\S]*?-->/g, '');
const warnings = [];

const headingClassRe = /\b(?:h-hero|h-xl|h-xl-zh|h-statement|display-zh|h1-zh|h-md|lead|h-sub|t-cat|t-meta)\b/;
const slideRe = /<section\b[^>]*class="[^"]*\bslide\b[^"]*"[^>]*>[\s\S]*?<\/section>/g;
const tagRe = /<(h[1-3]|p|div)\b([^>]*)>([\s\S]*?)<\/\1>/g;
const punctuation = /[，,：:；;、｜|/）)]/g;
const semanticMarkers = [
  '而是',
  '但是',
  '但',
  '却',
  '因为',
  '所以',
  '如果',
  '才能',
  '正在',
  '如何',
  '为什么',
  '关于',
  '从',
  '到',
];
const badLineStart = new Set(['的', '了', '着', '过', '个', '们', '和', '与', '及', '、', '，', '。', '：', '；']);
const badLineEnd = new Set(['一', '这', '那', '第', '和', '与', '及', '、', '，', '：', '；']);

const slides = [...withoutComments.matchAll(slideRe)].map((match, index) => ({
  index: index + 1,
  html: match[0],
}));

function stripTags(value) {
  return value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function cnLen(value) {
  const matches = value.match(/[\u4e00-\u9fff]/g);
  return matches ? matches.length : 0;
}

function visualLen(value) {
  const cjk = cnLen(value);
  if (cjk) return cjk;
  const words = value.trim().split(/\s+/).filter(Boolean);
  return words.length ? words.length : value.trim().length;
}

function bestBalancedBreak(text) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (cnLen(text) === 0 && words.length >= 4) {
    const middle = words.length / 2;
    let best = null;
    for (let i = 2; i < words.length - 1; i += 1) {
      const left = words.slice(0, i).join(' ');
      const right = words.slice(i).join(' ');
      const score = Math.abs(i - middle);
      if (!best || score < best.score) best = { left, right, score };
    }
    return best ? `${best.left} / ${best.right}` : null;
  }
  const chars = [...text.replace(/\s+/g, '')];
  if (chars.length < 10) return null;
  const middle = chars.length / 2;
  let best = null;
  for (let i = 4; i < chars.length - 4; i += 1) {
    const left = chars.slice(0, i).join('');
    const right = chars.slice(i).join('');
    const leftLast = chars[i - 1];
    const rightFirst = chars[i];
    const badBoundary =
      badLineEnd.has(leftLast) ||
      badLineStart.has(rightFirst) ||
      /[一二三四五六七八九十]$/.test(left) && /^个/.test(right);
    const score = Math.abs(i - middle) + (right.length < 5 ? 8 : 0) + (badBoundary ? 20 : 0);
    if (!best || score < best.score) best = { left, right, score };
  }
  return best ? `${best.left} / ${best.right}` : null;
}

function semanticBreaks(text) {
  const points = [];
  semanticMarkers.forEach((marker) => {
    let start = text.indexOf(marker);
    while (start !== -1) {
      const candidates = marker.length <= 2 ? [start, start + marker.length] : [start];
      candidates.forEach((index) => {
        const left = text.slice(0, index).trim();
        const right = text.slice(index).trim();
        if (cnLen(left) >= 4 && cnLen(right) >= 4) {
          points.push(`${left} / ${right}`);
        }
      });
      start = text.indexOf(marker, start + marker.length);
    }
  });
  return [...new Set(points)].slice(0, 3);
}

function punctuationBreaks(text) {
  const points = [];
  for (const match of text.matchAll(punctuation)) {
    const index = match.index + match[0].length;
    const left = text.slice(0, index).trim();
    const right = text.slice(index).trim();
    if (cnLen(left) >= 4 && cnLen(right) >= 4) {
      points.push(`${left} / ${right}`);
    }
  }
  return points.slice(0, 3);
}

function report(slideIndex, label, text, reason, suggestions = []) {
  warnings.push({
    slideIndex,
    label,
    text,
    reason,
    suggestions: [...new Set(suggestions)],
  });
}

slides.forEach((slide) => {
  const tags = [...slide.html.matchAll(tagRe)];
  tags.forEach((match) => {
    const tag = match[1];
    const attrs = match[2];
    const inner = match[3];
    const classAttr = attrs.match(/\bclass="([^"]*)"/)?.[1] ?? '';
    const isHeading = /^h[1-3]$/.test(tag) || headingClassRe.test(classAttr);
    if (!isHeading) return;

    const text = stripTags(inner);
    if (!text) return;

    const hasBr = /<br\s*\/?>/i.test(inner);
    const lines = inner
      .split(/<br\s*\/?>/i)
      .map(stripTags)
      .filter(Boolean);
    const length = visualLen(text);
    const isCjk = cnLen(text) > 0;
    const label = `${tag}${classAttr ? `.${classAttr.split(/\s+/).filter(Boolean).join('.')}` : ''}`;

    if (hasBr) {
      const lineLens = lines.map(visualLen);
      const shortest = Math.min(...lineLens);
      const longest = Math.max(...lineLens);
      const hasCjkLine = lines.some((line) => cnLen(line) > 0);
      const orphanThreshold = hasCjkLine ? 3 : 1;
      if (shortest <= orphanThreshold) {
        report(slide.index, label, text, 'manual <br> creates a very short orphan line', [
          ...semanticBreaks(text),
          ...punctuationBreaks(text),
          bestBalancedBreak(text),
        ].filter(Boolean));
      } else if (longest / Math.max(shortest, 1) > 2.2) {
        report(slide.index, label, text, 'manual <br> lines are visually unbalanced', [
          ...semanticBreaks(text),
          ...punctuationBreaks(text),
          bestBalancedBreak(text),
        ].filter(Boolean));
      }
    }

    if ((isCjk && length > 18 || !isCjk && length > 5) && /h-hero|h-xl|h-xl-zh|h-statement|display-zh|h1-zh/.test(classAttr)) {
      report(slide.index, label, text, `large title is long (${length} chars) and likely needs an intentional break`, [
        ...semanticBreaks(text),
        ...punctuationBreaks(text),
        bestBalancedBreak(text),
      ].filter(Boolean));
    } else if ((isCjk && length > 30 || !isCjk && length > 12) && /lead|h-sub|t-cat/.test(classAttr)) {
      report(slide.index, label, text, `subtitle/lead is long (${length} chars); check wrapping and breathing room`, [
        ...semanticBreaks(text),
        ...punctuationBreaks(text),
        bestBalancedBreak(text),
      ].filter(Boolean));
    }
  });
});

if (!slides.length) {
  console.error('Title break lint failed: no <section class="slide"> pages found.');
  process.exit(1);
}

if (warnings.length) {
  console.warn(`Title break lint warnings: ${warnings.length}`);
  for (const warning of warnings) {
    console.warn(`- Slide ${warning.slideIndex} ${warning.label}: ${warning.reason}`);
    console.warn(`  Text: ${warning.text}`);
    if (warning.suggestions.length) {
      console.warn(`  Candidate breaks: ${warning.suggestions.join(' | ')}`);
    }
  }
  process.exit(1);
}

console.log(`Title break lint passed: ${slides.length} slide(s).`);
