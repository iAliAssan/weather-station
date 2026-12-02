/**
 * POST /api/site/reports — public community weather report submission.
 *
 * Multipart form: name (required), description (required), photo
 * (optional image), website (honeypot — must stay empty).
 *
 * Protections: per-IP rate limiting (3/hour), honeypot spam trap,
 * strict server-side validation, image type/size limits and full
 * re-encoding via sharp. Every submission is stored as `pending`
 * and stays invisible until an administrator approves it.
 */
import { apiFail, apiFromError, apiOk, ERRORS } from "@/lib/api/response";
import { rateLimit } from "@/lib/api/rate-limit";
import { getClientIp } from "@/lib/api/client-ip";
import {
  createReport,
  sanitizeText,
  REPORT_LIMITS,
} from "@/lib/services/reports";
import { logEvent } from "@/lib/services/logs";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = rateLimit(`site-reports:${ip}`, 3, 3600_000);
    if (!rl.allowed) {
      return apiFail(
        ERRORS.RATE_LIMITED,
        "برای ارسال گزارش جدید کمی صبر کنید و بعداً دوباره تلاش کنید.",
        429
      );
    }

    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
      return apiFail(ERRORS.BAD_REQUEST, "درخواست معتبر نیست.", 400);
    }

    const form = await req.formData();

    // Honeypot: real users never fill the hidden "website" field.
    const honeypot = String(form.get("website") ?? "").trim();
    if (honeypot !== "") {
      // Silently accept so bots think they succeeded.
      return apiOk({ received: true });
    }

    const name = sanitizeText(String(form.get("name") ?? ""));
    const description = sanitizeText(String(form.get("description") ?? ""));

    if (name.length < REPORT_LIMITS.nameMin || name.length > REPORT_LIMITS.nameMax) {
      return apiFail(
        ERRORS.VALIDATION,
        `نام باید بین ${REPORT_LIMITS.nameMin} تا ${REPORT_LIMITS.nameMax} نویسه باشد.`,
        422
      );
    }
    if (
      description.length < REPORT_LIMITS.descriptionMin ||
      description.length > REPORT_LIMITS.descriptionMax
    ) {
      return apiFail(
        ERRORS.VALIDATION,
        `متن گزارش باید بین ${REPORT_LIMITS.descriptionMin} تا ${REPORT_LIMITS.descriptionMax} نویسه باشد.`,
        422
      );
    }

    // Optional photo
    let image: { buf: Buffer; mime: string } | null = null;
    const photo = form.get("photo");
    if (photo && photo instanceof File && photo.size > 0) {
      if (photo.size > REPORT_LIMITS.maxImageBytes) {
        return apiFail(
          ERRORS.PAYLOAD_TOO_LARGE,
          "حجم تصویر نباید بیشتر از ۴ مگابایت باشد.",
          413
        );
      }
      image = {
        buf: Buffer.from(await photo.arrayBuffer()),
        mime: photo.type,
      };
    }

    let result: { id: string };
    try {
      result = await createReport({ submitterName: name, description, image });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (msg === "file too large") {
        return apiFail(ERRORS.PAYLOAD_TOO_LARGE, "حجم تصویر بیشتر از حد مجاز است.", 413);
      }
      if (msg === "unsupported type" || msg === "not a valid image") {
        return apiFail(
          ERRORS.VALIDATION,
          "فقط تصاویر JPG، PNG یا WebP قابل ارسال هستند.",
          422
        );
      }
      throw e;
    }

    await logEvent("info", "system", "community report submitted", {
      reportId: result.id,
      hasImage: Boolean(image),
    });

    return apiOk(
      { received: true },
      {
        message:
          "گزارش شما ثبت شد و پس از تأیید مدیر روی سایت نمایش داده می‌شود. سپاس!",
      },
      201
    );
  } catch (err) {
    return apiFromError(err);
  }
}
