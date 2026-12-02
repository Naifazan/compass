import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const mammoth = require('mammoth') as {
  extractRawText: (input: { buffer: Buffer }) => Promise<{ value: string }>;
  convertToHtml: (input: { buffer: Buffer }) => Promise<{ value: string }>;
};
const { PDFParse } = require('pdf-parse') as {
  PDFParse: new (opts: { data: Uint8Array | Buffer }) => {
    getText: () => Promise<{ text?: string } | string>;
    destroy: () => Promise<void>;
  };
};

export interface ExtractedDocumentResult {
  fileName: string;
  fileType: 'docx' | 'pdf';
  mimeType: string;
  extractedText: string;
  wordCount: number;
  charCount: number;
}

const MAX_BYTES = 20 * 1024 * 1024; // 20 MB

export function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function convertHtmlToStructuredText(html: string): string {
  if (!html) return '';
  let text = html;
  text = text.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n');
  text = text.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n');
  text = text.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n');
  text = text.replace(/<h[4-6][^>]*>([\s\S]*?)<\/h[4-6]>/gi, '\n#### $1\n');
  text = text.replace(/<tr[^>]*>([\s\S]*?)<\/tr>/gi, (_, rowHtml: string) => {
    const cells: string[] = [];
    const cellRegex = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
    let m: RegExpExecArray | null;
    while ((m = cellRegex.exec(rowHtml)) !== null) {
      const cleanedCell = decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
      if (cleanedCell) cells.push(cleanedCell);
    }
    return cells.length > 0 ? `\n| ${cells.join(' | ')} |\n` : '\n';
  });
  text = text.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n- $1\n');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/(p|div|section|article|table|ul|ol)>/gi, '\n');
  text = text.replace(/<[^>]+>/g, ' ');
  text = decodeHtmlEntities(text);
  return normalizeExtractedText(
    text
      .split('\n')
      .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
      .join('\n')
  );
}

export async function extractDocxBufferText(buffer: Buffer): Promise<string> {
  try {
    const htmlResult = await mammoth.convertToHtml({ buffer });
    const structured = convertHtmlToStructuredText(htmlResult.value || '');
    if (structured.length > 20) {
      return structured;
    }
  } catch {
    // Fallback to raw text extraction below
  }
  const result = await mammoth.extractRawText({ buffer });
  return normalizeExtractedText(result.value || '');
}

export async function extractPdfBufferText(buffer: Buffer): Promise<string> {
  const parser = new PDFParse({ data: buffer });
  try {
    const parsed = await parser.getText();
    const text = typeof parsed === 'string' ? parsed : parsed?.text || '';
    return normalizeExtractedText(text);
  } finally {
    await parser.destroy().catch(() => {});
  }
}

export async function extractDocxOrPdfText(
  fileName: string,
  base64Data: string
): Promise<ExtractedDocumentResult> {
  const cleanName = (fileName || '').trim();
  const lower = cleanName.toLowerCase();

  if (!lower.endsWith('.docx') && !lower.endsWith('.pdf')) {
    throw new Error('Only Word (.docx) and PDF (.pdf) files are supported.');
  }

  const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  if (!cleanBase64) {
    throw new Error('Uploaded file payload is empty.');
  }

  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0) {
    throw new Error('Uploaded file could not be decoded.');
  }
  if (buffer.length > MAX_BYTES) {
    throw new Error('File exceeds the 20 MB limit.');
  }

  let extractedText = '';
  let fileType: 'docx' | 'pdf';
  let mimeType: string;

  if (lower.endsWith('.docx')) {
    fileType = 'docx';
    mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    extractedText = await extractDocxBufferText(buffer);
  } else {
    fileType = 'pdf';
    mimeType = 'application/pdf';
    extractedText = await extractPdfBufferText(buffer);
  }

  const wordCount = extractedText ? extractedText.split(/\s+/).filter(Boolean).length : 0;
  const charCount = extractedText.length;

  return {
    fileName: cleanName,
    fileType,
    mimeType,
    extractedText,
    wordCount,
    charCount,
  };
}
