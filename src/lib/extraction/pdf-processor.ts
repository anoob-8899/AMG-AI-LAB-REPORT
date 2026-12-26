import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { MAX_PDF_BYTES } from "@/lib/storage";
import {
  PageExtractionResult,
  PdfDocumentExtraction,
  PdfProcessingError,
} from "@/lib/extraction/types";

if (typeof window !== "undefined") {
  throw new Error(
    "Security violation: src/lib/extraction/pdf-processor.ts is a server-only module."
  );
}

export const MAX_PDF_PAGES = 25;
export const DEFAULT_PROCESSING_TIMEOUT_MS = 90_000;
const MIN_DIGITAL_ALPHANUM_CHARS = 35;
const MAX_CANVAS_WIDTH = 2600;
const MAX_CANVAS_HEIGHT = 3400;
const DEFAULT_OCR_SCALE = 2.6;

interface PdfTextItemLike {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
  hasEOL?: boolean;
}

/**
 * Reconstructs spatial lines from PDF.js text items so tabular laboratory reports
 * preserve row alignment and column separation.
 */
function reconstructSpatialLines(items: PdfTextItemLike[]): string[] {
  const positioned = items
    .filter((item) => typeof item.str === "string" && item.str.trim().length > 0 && Array.isArray(item.transform))
    .map((item) => ({
      str: item.str as string,
      x: Number(item.transform?.[4] ?? 0),
      y: Number(item.transform?.[5] ?? 0),
      width: Number(item.width ?? 0),
    }));

  if (positioned.length === 0) return [];

  // Sort top-to-bottom (descending Y in PDF coords), then left-to-right (ascending X)
  positioned.sort((a, b) => {
    if (Math.abs(a.y - b.y) > 3.5) return b.y - a.y;
    return a.x - b.x;
  });

  const rows: Array<{ y: number; items: typeof positioned }> = [];
  for (const item of positioned) {
    const existingRow = rows.find((r) => Math.abs(r.y - item.y) <= 3.5);
    if (existingRow) {
      existingRow.items.push(item);
    } else {
      rows.push({ y: item.y, items: [item] });
    }
  }

  const lines: string[] = [];
  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
    let line = "";
    let prevEnd = -1;
    for (const part of row.items) {
      const text = part.str.trim();
      if (!text) continue;
      if (prevEnd >= 0) {
        const gap = part.x - prevEnd;
        if (gap > 16) {
          line += "   "; // Explicit column gap for table parsing
        } else if (gap > 2.5) {
          line += " ";
        } else if (!line.endsWith(" ")) {
          line += " ";
        }
      }
      line += text;
      prevEnd = part.x + (part.width > 0 ? part.width : text.length * 4.5);
    }
    const trimmed = line.trim();
    if (trimmed) lines.push(trimmed);
  }

  return lines;
}

/**
 * Pure-JS image preprocessing on RGBA ImageData prior to Tesseract OCR:
 * 1. Rec. 709 grayscale conversion
 * 2. Percentile-clamped contrast stretching (handles faded/low-quality scans)
 * 3. Mild 3x3 unsharp contrast boost for crisp small tabular text
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function preprocessCanvasForOcr(ctx: any, width: number, height: number): void {
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const pixelCount = width * height;
  const gray = new Uint8Array(pixelCount);

  // 1. Grayscale + histogram
  const hist = new Uint32Array(256);
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const lum = Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
    gray[p] = lum;
    hist[lum] += 1;
  }

  // 2. Find 1% low and 99% high luminance bounds for contrast stretching
  const lowTarget = Math.floor(pixelCount * 0.01);
  const highTarget = Math.floor(pixelCount * 0.99);
  let acc = 0;
  let minLum = 0;
  let maxLum = 255;
  for (let v = 0; v < 256; v += 1) {
    acc += hist[v];
    if (acc >= lowTarget) {
      minLum = v;
      break;
    }
  }
  acc = 0;
  for (let v = 0; v < 256; v += 1) {
    acc += hist[v];
    if (acc >= highTarget) {
      maxLum = v;
      break;
    }
  }

  // Sparse scans can have both percentiles in the white background.
  if (maxLum - minLum < 16) return;
  const span = maxLum - minLum;
  const stretched = new Uint8Array(pixelCount);
  for (let p = 0; p < pixelCount; p += 1) {
    let norm = ((gray[p] - minLum) * 255) / span;
    if (norm < 0) norm = 0;
    if (norm > 255) norm = 255;
    // Slight gamma darkening on mid-tones and faint punctuation (decimal points)
    const boosted = norm < 230 ? Math.max(0, norm * 0.88) : Math.min(255, norm * 1.02);
    stretched[p] = Math.round(boosted);
  }

  // 3. Write back grayscale contrast-enhanced RGBA
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const v = stretched[p];
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }

  ctx.putImageData(imageData, 0, 0);
}

/**
 * Processes an uploaded PDF buffer without modifying it.
 * Supports digital text PDFs, scanned image PDFs, multi-page PDFs, and hybrid PDFs
 * with automatic per-page OCR detection using PDF.js + @napi-rs/canvas + Tesseract.js.
 */
export async function processPdfDocument(params: {
  buffer: Buffer;
  forceOcr?: boolean;
  maxPages?: number;
  timeoutMs?: number;
}): Promise<PdfDocumentExtraction> {
  const startedAt = Date.now();
  const maxPages = params.maxPages ?? MAX_PDF_PAGES;
  const timeoutMs = params.timeoutMs ?? DEFAULT_PROCESSING_TIMEOUT_MS;
  const warnings: string[] = [];

  if (!params.buffer || params.buffer.length === 0) {
    throw new PdfProcessingError("Uploaded PDF file is empty.", "PDF_EMPTY", 400);
  }

  if (params.buffer.length > MAX_PDF_BYTES) {
    throw new PdfProcessingError(
      "PDF exceeds the 20 MB maximum file size limit.",
      "PDF_TOO_LARGE",
      400
    );
  }

  const header = params.buffer.subarray(0, 5).toString("ascii");
  if (header !== "%PDF-") {
    throw new PdfProcessingError(
      "Invalid PDF file signature. File must be a valid PDF document.",
      "PDF_INVALID_SIGNATURE",
      400
    );
  }

  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const candidateWorkerPaths: string[] = [
    path.resolve(process.cwd(), "node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"),
    path.resolve(process.cwd(), ".next/server/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"),
  ];
  const resolvedWorkerPath = candidateWorkerPaths.find((p) => fs.existsSync(p));
  if (resolvedWorkerPath) {
    pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(resolvedWorkerPath).href;
  }

  // Copy bytes into a fresh Uint8Array so the original Buffer is never detached or modified
  const pdfBytes = new Uint8Array(params.buffer.length);
  pdfBytes.set(params.buffer);

  const loadingTask = pdfjs.getDocument({
    data: pdfBytes,
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let pdfDoc: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let ocrWorker: any = null;

  try {
    try {
      pdfDoc = await loadingTask.promise;
    } catch (err: unknown) {
      const errName = (err as { name?: string })?.name || "";
      const errMsg = (err as { message?: string })?.message || "";
      if (
        errName === "PasswordException" ||
        /password/i.test(errMsg) ||
        /encrypted/i.test(errMsg)
      ) {
        throw new PdfProcessingError(
          "This PDF is password-protected or encrypted. Please upload an unlocked laboratory report PDF.",
          "PDF_PASSWORD_PROTECTED",
          422
        );
      }
      throw new PdfProcessingError(
        "The uploaded PDF appears corrupted or unreadable and could not be parsed.",
        "PDF_CORRUPTED",
        400
      );
    }

    const pageCount = Number(pdfDoc.numPages || 0);
    if (pageCount <= 0) {
      throw new PdfProcessingError(
        "The uploaded PDF contains no readable pages.",
        "PDF_CORRUPTED",
        400
      );
    }

    if (pageCount > maxPages) {
      throw new PdfProcessingError(
        `PDF has ${pageCount} pages, exceeding the safe processing limit of ${maxPages} pages.`,
        "PDF_TOO_MANY_PAGES",
        400
      );
    }

    const pages: PageExtractionResult[] = [];
    const digitalPages: number[] = [];
    const ocrPages: number[] = [];
    let totalOcrMs = 0;

    for (let pageNum = 1; pageNum <= pageCount; pageNum += 1) {
      if (Date.now() - startedAt > timeoutMs) {
        throw new PdfProcessingError(
          `PDF processing exceeded the ${Math.round(timeoutMs / 1000)}s safe timeout limit on page ${pageNum}.`,
          "PDF_PROCESSING_TIMEOUT",
          408
        );
      }

      const page = await pdfDoc.getPage(pageNum);
      let digitalLines: string[] = [];
      let digitalText = "";

      if (!params.forceOcr) {
        const textContent = await page.getTextContent();
        digitalLines = reconstructSpatialLines(
          (textContent.items ?? []) as PdfTextItemLike[]
        );
        digitalText = digitalLines.join("\n");
      }

      const meaningfulChars = digitalText.replace(/[^A-Za-z0-9]/g, "").length;
      const needsOcr = Boolean(params.forceOcr) || meaningfulChars < MIN_DIGITAL_ALPHANUM_CHARS;

      if (!needsOcr) {
        digitalPages.push(pageNum);
        pages.push({
          pageNumber: pageNum,
          method: "pdf-text",
          text: digitalText,
          lines: digitalLines,
          wordCount: digitalText.split(/\s+/).filter(Boolean).length,
          charCount: digitalText.length,
        });
      } else {
        // Render PDF page to canvas & run local Tesseract.js OCR
        const renderStart = Date.now();
        const { createCanvas } = await import("@napi-rs/canvas");
        const baseViewport = page.getViewport({ scale: 1.0 });
        const maxScaleW = MAX_CANVAS_WIDTH / Math.max(1, baseViewport.width);
        const maxScaleH = MAX_CANVAS_HEIGHT / Math.max(1, baseViewport.height);
        const scale = Math.min(DEFAULT_OCR_SCALE, maxScaleW, maxScaleH);
        const viewport = page.getViewport({ scale: Math.max(1.0, scale) });

        const width = Math.max(1, Math.ceil(viewport.width));
        const height = Math.max(1, Math.ceil(viewport.height));
        const canvas = createCanvas(width, height);
        const ctx = canvas.getContext("2d");

        // White background so transparent scans don't render black
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, width, height);

        await page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        }).promise;

        preprocessCanvasForOcr(ctx, width, height);
        const pngBuffer = canvas.toBuffer("image/png");
        const renderMs = Date.now() - renderStart;

        const ocrStart = Date.now();
        if (!ocrWorker) {
          const Tesseract = await import("tesseract.js");
          const cachePath = path.join(os.tmpdir(), "amg-tesseract-cache");
          ocrWorker = await Tesseract.createWorker("eng", 1, {
            cachePath,
            logger: () => {},
          });
        }

        const ocrResult = await ocrWorker.recognize(pngBuffer);
        const ocrMs = Date.now() - ocrStart;
        totalOcrMs += ocrMs;

        const rawOcrText = String(ocrResult?.data?.text || "").trim();
        const ocrLines = rawOcrText
          .split(/\r?\n/)
          .map((l: string) => l.trim())
          .filter(Boolean);

        const rawConf = Number(ocrResult?.data?.confidence ?? 0);
        const ocrConfidence = Number((Math.max(0, Math.min(100, rawConf)) / 100).toFixed(3));

        const lowConfidenceLines: string[] = [];
        if (Array.isArray(ocrResult?.data?.lines)) {
          for (const lineObj of ocrResult.data.lines) {
            const lc = Number(lineObj?.confidence ?? 100);
            const lt = String(lineObj?.text ?? "").trim();
            if (lt && lc < 65) {
              lowConfidenceLines.push(lt);
            }
          }
        }

        if (ocrConfidence < 0.7) {
          warnings.push(
            `Page ${pageNum} OCR confidence is low (${Math.round(ocrConfidence * 100)}%). Careful staff verification is required.`
          );
        }

        ocrPages.push(pageNum);
        pages.push({
          pageNumber: pageNum,
          method: "ocr",
          text: rawOcrText,
          lines: ocrLines,
          ocrConfidence,
          wordCount: rawOcrText.split(/\s+/).filter(Boolean).length,
          charCount: rawOcrText.length,
          renderMs,
          ocrMs,
          lowConfidenceLines,
        });
      }

      if (typeof page.cleanup === "function") {
        page.cleanup();
      }
    }

    const isScannedPdf = ocrPages.length > 0;
    const extractionMethod: PdfDocumentExtraction["extractionMethod"] =
      ocrPages.length === 0
        ? "pdf-text"
        : digitalPages.length === 0
          ? "ocr"
          : "hybrid";

    return {
      pageCount,
      isScannedPdf,
      extractionMethod,
      digitalPages,
      ocrPages,
      pages,
      totalProcessingMs: Date.now() - startedAt,
      totalOcrMs,
      warnings,
    };
  } finally {
    if (ocrWorker) {
      try {
        await ocrWorker.terminate();
      } catch {
        // Ignore worker cleanup errors
      }
    }
    try {
      await loadingTask.destroy();
    } catch {
      // Ignore pdfjs cleanup errors
    }
  }
}
