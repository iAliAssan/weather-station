/**
 * Community weather reports service (Feature 3).
 *
 * Residents submit short local weather observations (optionally with
 * a photo). Every submission starts as `pending` and only becomes
 * public after an administrator approves it. Uses the existing
 * GallerySubmission/GalleryImage tables (structure was reserved in
 * the original schema for exactly this purpose).
 *
 * Security: images are re-encoded with sharp (EXIF stripped, pixel
 * limits enforced, random stored names) and are only ever served
 * through the API route for APPROVED submissions.
 */
import { randomBytes } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { db } from "@/lib/db";

const UPLOAD_DIR = path.join(process.cwd(), "uploads", "reports");
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB upload limit
const MAX_IMAGE_WIDTH = 1280;
const STORED_NAME_RE = /^rep_[a-f0-9]{24}\.jpg$/;

export const REPORT_LIMITS = {
  nameMin: 2,
  nameMax: 60,
  descriptionMin: 5,
  descriptionMax: 500,
  maxImageBytes: MAX_IMAGE_BYTES,
};

/** Strip control characters and trim — safe plain text for React. */
export function sanitizeText(input: string): string {
   
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}

/**
 * Validate + re-encode an uploaded image buffer. Returns the stored
 * file name and byte size, or throws on invalid input. Re-encoding
 * with sharp also neutralizes any malicious payload in the file.
 */
export async function storeReportImage(
  buf: Buffer,
  declaredMime: string
): Promise<{ storedFileName: string; fileSize: number }> {
  if (buf.byteLength === 0) throw new Error("empty file");
  if (buf.byteLength > MAX_IMAGE_BYTES) throw new Error("file too large");

  const allowedMimes = ["image/jpeg", "image/png", "image/webp"];
  if (!allowedMimes.includes(declaredMime)) throw new Error("unsupported type");

  let meta;
  try {
    meta = await sharp(buf).metadata();
  } catch {
    throw new Error("not a valid image");
  }
  if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) {
    throw new Error("not a valid image");
  }
  if (!meta.width || !meta.height || meta.width < 16 || meta.height < 16) {
    throw new Error("image dimensions too small");
  }

  await mkdir(UPLOAD_DIR, { recursive: true });
  const storedFileName = `rep_${randomBytes(12).toString("hex")}.jpg`;
  const outBuf = await sharp(buf)
    .rotate() // respect EXIF orientation before stripping metadata
    .resize({ width: MAX_IMAGE_WIDTH, withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();

  await writeFile(path.join(UPLOAD_DIR, storedFileName), outBuf);
  return { storedFileName, fileSize: outBuf.byteLength };
}

/** Read a stored image (name validated against the strict pattern). */
export async function readReportImage(
  storedFileName: string
): Promise<{ buf: Buffer; mime: string } | null> {
  if (!STORED_NAME_RE.test(storedFileName)) return null;
  try {
    const buf = await readFile(path.join(UPLOAD_DIR, storedFileName));
    return { buf, mime: "image/jpeg" };
  } catch {
    return null;
  }
}

/** Delete a stored image file if it exists (best-effort). */
export async function deleteReportImage(storedFileName: string | null): Promise<void> {
  if (!storedFileName || !STORED_NAME_RE.test(storedFileName)) return;
  try {
    await unlink(path.join(UPLOAD_DIR, storedFileName));
  } catch {
    // already gone — fine
  }
}

// ---------------------------------------------------------------------------
// Database operations
// ---------------------------------------------------------------------------

export interface CreateReportInput {
  submitterName: string;
  description: string;
  image?: { buf: Buffer; mime: string } | null;
}

export async function createReport(
  input: CreateReportInput
): Promise<{ id: string }> {
  let imageFields: {
    originalFileName: string | null;
    storedFileName: string | null;
    fileSize: number | null;
    mimeType: string | null;
  } = {
    originalFileName: null,
    storedFileName: null,
    fileSize: null,
    mimeType: null,
  };

  if (input.image && input.image.buf.byteLength > 0) {
    const stored = await storeReportImage(input.image.buf, input.image.mime);
    imageFields = {
      originalFileName: "report.jpg",
      storedFileName: stored.storedFileName,
      fileSize: stored.fileSize,
      mimeType: "image/jpeg",
    };
  }

  const row = await db.gallerySubmission.create({
    data: {
      submitterName: input.submitterName,
      description: input.description,
      status: "pending",
      ...imageFields,
    },
  });
  return { id: row.id };
}

export interface PublicReport {
  id: string;
  submitterName: string;
  description: string | null;
  hasImage: boolean;
  imageUrl: string | null;
  submittedAt: string; // ISO
}

/** Latest APPROVED reports for the public homepage section. */
export async function getApprovedReports(limit = 4): Promise<PublicReport[]> {
  const rows = await db.gallerySubmission.findMany({
    where: { status: "approved" },
    orderBy: { submittedAt: "desc" },
    take: Math.min(Math.max(limit, 1), 10),
  });
  return rows.map((r) => ({
    id: r.id,
    submitterName: r.submitterName,
    description: r.description,
    hasImage: Boolean(r.storedFileName),
    imageUrl: r.storedFileName ? `/api/site/report-image/${r.storedFileName}` : null,
    submittedAt: r.submittedAt.toISOString(),
  }));
}

export interface AdminReportRow {
  id: string;
  submitterName: string;
  contactInfo: string | null;
  description: string | null;
  hasImage: boolean;
  imageUrl: string | null; // admin may preview pending images too
  fileSize: number | null;
  mimeType: string | null;
  status: string;
  submittedAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
}

export async function listReportsForAdmin(
  status: "pending" | "approved" | "rejected" | "all"
): Promise<AdminReportRow[]> {
  const rows = await db.gallerySubmission.findMany({
    where: status === "all" ? {} : { status },
    orderBy: { submittedAt: "desc" },
    take: 100,
  });
  return rows.map((r) => ({
    id: r.id,
    submitterName: r.submitterName,
    contactInfo: r.contactInfo,
    description: r.description,
    hasImage: Boolean(r.storedFileName),
    imageUrl: r.storedFileName ? `/api/site/report-image/${r.storedFileName}?admin=1` : null,
    fileSize: r.fileSize,
    mimeType: r.mimeType,
    status: r.status,
    submittedAt: r.submittedAt.toISOString(),
    reviewedAt: r.reviewedAt?.toISOString() ?? null,
    reviewNote: r.reviewNote,
  }));
}

export async function reviewReport(
  id: string,
  status: "approved" | "rejected",
  reviewedById: string,
  reviewNote?: string
): Promise<boolean> {
  const row = await db.gallerySubmission.updateMany({
    where: { id },
    data: {
      status,
      reviewedById,
      reviewedAt: new Date(),
      reviewNote: reviewNote ?? null,
    },
  });
  return row.count > 0;
}

export async function deleteReport(id: string): Promise<boolean> {
  const row = await db.gallerySubmission.findUnique({ where: { id } });
  if (!row) return false;
  await deleteReportImage(row.storedFileName);
  await db.gallerySubmission.delete({ where: { id } });
  return true;
}

/** Public count of approved reports (used on the admin dashboard). */
export async function countPendingReports(): Promise<number> {
  return db.gallerySubmission.count({ where: { status: "pending" } });
}
