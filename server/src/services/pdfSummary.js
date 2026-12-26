import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was',
  'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'its', 'may', 'new',
  'now', 'old', 'see', 'two', 'way', 'who', 'boy', 'did', 'let', 'put', 'say', 'she',
  'too', 'use', 'with', 'that', 'this', 'from', 'have', 'they', 'been', 'will', 'each',
  'make', 'like', 'time', 'just', 'know', 'take', 'into', 'year', 'your', 'good', 'some',
  'could', 'them', 'other', 'than', 'then', 'also', 'more', 'very', 'when', 'what',
  'which', 'their', 'about', 'after', 'first', 'would', 'there', 'where', 'these', 'being',
  'using', 'based', 'between', 'through', 'should', 'under', 'while', 'within', 'document',
  'page', 'pages', 'file', 'pdf', 'abes',
]);

async function extractPdfText(buffer) {
  try {
    // Load the library directly to avoid pdf-parse's index.js debug check
    const pdfParse = require('pdf-parse/lib/pdf-parse.js');
    const data = await pdfParse(buffer, { max: 5 });
    return (data.text || '').replace(/\s+/g, ' ').trim();
  } catch {
    return '';
  }
}

function extractKeywordTags(text, filename = '') {
  const combined = `${filename.replace(/[._-]+/g, ' ')} ${text}`.toLowerCase();
  const tokens = combined.match(/[a-z][a-z0-9]{2,}/g) || [];
  const freq = new Map();
  for (const t of tokens) {
    if (STOP_WORDS.has(t)) continue;
    if (/^\d+$/.test(t)) continue;
    freq.set(t, (freq.get(t) || 0) + 1);
  }
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([word]) => word);
}

function buildExtractiveSummary(text) {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 20 && s.length <= 260);
  if (sentences.length > 0) {
    return sentences.slice(0, 2).join(' ').slice(0, 320);
  }
  return text.slice(0, 280).trim();
}

/**
 * Optional AI Bonus: generates automatic tags and a short summary for uploaded PDFs.
 * Uses free Hugging Face Inference API when HF_API_TOKEN is configured (card-free).
 * Gracefully falls back to deterministic local keyword/extractive analysis when unset.
 */
export async function analyzePdf({ buffer, filename, env }) {
  const rawText = await extractPdfText(buffer);
  if (!rawText || rawText.length < 15) {
    return {
      aiSummary: null,
      aiTags: extractKeywordTags('', filename),
      aiSource: 'filename-tags',
    };
  }

  const tags = extractKeywordTags(rawText, filename);

  if (env.hfApiToken) {
    try {
      const snippet = rawText.slice(0, 2000);
      const endpoint = `https://api-inference.huggingface.co/models/${env.hfSummaryModel}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.hfApiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          inputs: snippet,
          parameters: { max_length: 80, min_length: 20, do_sample: false },
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.ok) {
        const json = await res.json();
        const summaryText = Array.isArray(json) ? json[0]?.summary_text : json?.summary_text;
        if (summaryText && typeof summaryText === 'string') {
          return {
            aiSummary: summaryText.trim(),
            aiTags: tags,
            aiSource: 'huggingface',
          };
        }
      }
    } catch {
      // Non-fatal: fall through to local extractive summary so uploads never fail
    }
  }

  return {
    aiSummary: buildExtractiveSummary(rawText),
    aiTags: tags,
    aiSource: 'extractive',
  };
}
