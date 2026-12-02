/**
 * GET /api/site/report-image/[name]
 *
 * Serves a stored community-report image. Only APPROVED submissions
 * are publicly visible; pending/rejected images are available solely
 * to authenticated admins with the gallery.moderate permission
 * (used in the moderation UI). File names are strictly validated
 * (no path traversal) and every access is looked up through the
 * database.
 */
import { db } from "@/lib/db";
import { getSession, hasPermission } from "@/lib/auth/session";
import { readReportImage } from "@/lib/services/reports";
import { ADMIN_PERMISSIONS } from "@/lib/constants";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  ctx: { params: Promise<{ name: string }> }
) {
  const { name } = await ctx.params;

  const submission = await db.gallerySubmission.findFirst({
    where: { storedFileName: name },
    select: { status: true },
  });

  if (!submission) {
    return new Response("Not found", { status: 404 });
  }

  if (submission.status !== "approved") {
    // Non-approved images: moderators only.
    const session = await getSession();
    const allowed =
      session !== null &&
      (session.admin.isSuperAdmin ||
        hasPermission(session, ADMIN_PERMISSIONS.GALLERY_MODERATE));
    if (!allowed) {
      return new Response("Not found", { status: 404 });
    }
  }

  const image = await readReportImage(name);
  if (!image) {
    return new Response("Not found", { status: 404 });
  }

  return new Response(new Uint8Array(image.buf), {
    status: 200,
    headers: {
      "Content-Type": image.mime,
      "Content-Length": String(image.buf.byteLength),
      "Cache-Control": submission.status === "approved"
        ? "public, max-age=86400, stale-while-revalidate=604800"
        : "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
