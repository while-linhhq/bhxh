import path from 'node:path';

import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { createRequire } from 'node:module';

import { env } from '../../config/env.js';
import type { ReportFormat, ReportType } from './report-types.js';
import { REPORT_META } from './report-types.js';
import type { ReportRow } from './report-queries.js';
import { fetchReportRows } from './report-queries.js';
import {
  getCachedBuffer,
  imageExtensionFromPath,
  loadImageCache,
} from './report-image.js';

const require = createRequire(import.meta.url);
const DEJAVU_DIR = path.dirname(
  require.resolve('dejavu-fonts-ttf/package.json'),
);
const FONT_REGULAR = path.join(DEJAVU_DIR, 'ttf', 'DejaVuSans.ttf');
const FONT_BOLD = path.join(DEJAVU_DIR, 'ttf', 'DejaVuSans-Bold.ttf');

const HEADER_FILL = 'FF1B3A5C';
const EXCEL_IMAGE_ROW_HEIGHT = 58;
const EXCEL_IMAGE_SIZE_PX = 56;
const PDF_IMAGE_SIZE = 44;
const PDF_TEXT_ROW_HEIGHT = 18;
const PDF_IMAGE_ROW_HEIGHT = 52;

function buildFilename(type: ReportType, from: string, to: string, format: ReportFormat): string {
  const prefix = REPORT_META[type].filenamePrefix;
  const ext = format === 'xlsx' ? 'xlsx' : 'pdf';
  return `${prefix}_${from}_${to}.${ext}`;
}

function imageColumnIndex(meta: typeof REPORT_META[ReportType]): number {
  return meta.columns.findIndex((c) => c.isImage);
}

function rowValues(row: ReportRow, meta: typeof REPORT_META[ReportType]): Record<string, string | number> {
  const values: Record<string, string | number> = {};
  for (const col of meta.columns) {
    if (col.isImage) {
      values[col.key] = '';
      continue;
    }
    values[col.key] = row[col.key] ?? '';
  }
  return values;
}

function styleExcelHeader(sheet: ExcelJS.Worksheet) {
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
  headerRow.height = 22;
}

export async function writeExcelReport(
  res: import('express').Response,
  type: ReportType,
  from: string,
  to: string,
): Promise<void> {
  const meta = REPORT_META[type];
  const rows = await fetchReportRows(type, from, to);
  const imageCache = await loadImageCache(rows);
  const imgColIdx = imageColumnIndex(meta);

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(meta.sheetName);

  sheet.columns = meta.columns.map((col) => ({
    header: col.header,
    key: col.key,
    width: col.isImage ? 12 : (col.width ?? 14),
  }));
  styleExcelHeader(sheet);

  for (const row of rows) {
    const excelRow = sheet.addRow(rowValues(row, meta));
    if (imgColIdx < 0 || !row._imagePath) continue;

    const bucket = row._imageBucket ?? env.minio.bucketSnapshots;
    const buffer = getCachedBuffer(imageCache, bucket, row._imagePath);
    if (!buffer) continue;

    excelRow.height = EXCEL_IMAGE_ROW_HEIGHT;
    const imageId = workbook.addImage({
      base64: buffer.toString('base64'),
      extension: imageExtensionFromPath(row._imagePath),
    });
    sheet.addImage(imageId, {
      tl: { col: imgColIdx, row: excelRow.number - 1 },
      ext: { width: EXCEL_IMAGE_SIZE_PX, height: EXCEL_IMAGE_SIZE_PX },
    });
  }

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${buildFilename(type, from, to, 'xlsx')}"`,
  );
  await workbook.xlsx.write(res);
}

export async function writePdfReport(
  res: import('express').Response,
  type: ReportType,
  from: string,
  to: string,
): Promise<void> {
  const meta = REPORT_META[type];
  const rows = await fetchReportRows(type, from, to);
  const imageCache = await loadImageCache(rows);
  const imgColIdx = imageColumnIndex(meta);
  const cols = meta.columns;

  const doc = new PDFDocument({ margin: 40, size: 'A4', layout: 'landscape' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${buildFilename(type, from, to, 'pdf')}"`,
  );
  doc.pipe(res);

  doc.font(FONT_BOLD).fontSize(14).text(meta.title, { align: 'center' });
  doc.font(FONT_REGULAR).fontSize(10).text(`Từ ${from} đến ${to}`, { align: 'center' });
  doc.moveDown(0.5);
  doc.fontSize(9).text(`Tổng số dòng: ${rows.length}`, { align: 'left' });
  doc.moveDown(1);

  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const weights = cols.map((c) => (c.isImage ? 1.4 : 1));
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const colWidths = weights.map((w) => (pageWidth * w) / weightSum);

  let y = doc.y;

  const ensureSpace = (rowHeight: number) => {
    if (y + rowHeight > doc.page.height - doc.page.margins.bottom) {
      doc.addPage({ size: 'A4', layout: 'landscape', margin: 40 });
      y = doc.page.margins.top;
    }
  };

  const drawHeader = () => {
    ensureSpace(PDF_TEXT_ROW_HEIGHT);
    doc.font(FONT_BOLD).fontSize(7);
    let x = doc.page.margins.left;
    for (let i = 0; i < cols.length; i++) {
      doc.text(cols[i].header, x, y, {
        width: colWidths[i] - 4,
        height: PDF_TEXT_ROW_HEIGHT,
        ellipsis: true,
      });
      x += colWidths[i];
    }
    y += PDF_TEXT_ROW_HEIGHT;
  };

  drawHeader();

  for (const row of rows) {
    const hasImage = imgColIdx >= 0 && !!row._imagePath;
    const bucket = row._imageBucket ?? env.minio.bucketSnapshots;
    const imageBuffer = hasImage && row._imagePath
      ? getCachedBuffer(imageCache, bucket, row._imagePath)
      : null;
    const rowHeight = imageBuffer ? PDF_IMAGE_ROW_HEIGHT : PDF_TEXT_ROW_HEIGHT;

    ensureSpace(rowHeight);
    let x = doc.page.margins.left;

    for (let i = 0; i < cols.length; i++) {
      const col = cols[i];
      const cellWidth = colWidths[i] - 4;

      if (col.isImage && imageBuffer) {
        try {
          doc.image(imageBuffer, x + 2, y + 4, {
            width: PDF_IMAGE_SIZE,
            height: PDF_IMAGE_SIZE,
            fit: [PDF_IMAGE_SIZE, PDF_IMAGE_SIZE],
          });
        } catch {
          doc.font(FONT_REGULAR).fontSize(7).text('—', x, y + 8, { width: cellWidth });
        }
      } else if (!col.isImage) {
        doc.font(FONT_REGULAR).fontSize(7).text(String(row[col.key] ?? ''), x, y + 4, {
          width: cellWidth,
          height: rowHeight - 4,
          ellipsis: true,
        });
      }

      x += colWidths[i];
    }

    y += rowHeight;
  }

  doc.end();
}

export async function exportReport(
  res: import('express').Response,
  type: ReportType,
  from: string,
  to: string,
  format: ReportFormat,
): Promise<void> {
  if (format === 'pdf') {
    await writePdfReport(res, type, from, to);
    return;
  }
  await writeExcelReport(res, type, from, to);
}
