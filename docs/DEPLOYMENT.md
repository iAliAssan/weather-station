# راهنمای استقرار | Deployment

## ۱. انتخاب سرویس (تحلیل مقایسه‌ای)

| سرویس | پلن رایگان | سازگاری با معماری | محدودیت‌ها | نتیجه |
| --- | --- | --- | --- | --- |
| **Vercel** | Hobby: کافی برای سایت محلی | Next.js بومی (App Router/SSR/API Routes) پشتیبانی کامل | تابع Serverless حداکثر ۱۰ث (Hobby)، بدون سرور همیشگی، سرور سرد | ✅ انتخاب اصلی Frontend+API |
| **Supabase** | دو پروژه، 500MB دیتابیس | PostgreSQL کامل + pgBouncer | پس از ۷ روز غیرفعالی، پروژه pause می‌شود (با فعالیت دورهای جلوگیری می‌شود) | ✅ انتخاب اصلی دیتابیس |
| Netlify | 100GB پهنای باند | اجرای Next.js از طریق آداپتور غیررسمی؛ SSR محدودتر | اجرای Next روی Netlify همیشه با اصطکاک نسخه‌ها همراه بوده است | ⚠️ جایگزین، نه اولویت |
| Render | سرویس Web رایگان با خوابیدن | اجرای کامل Node (standalone) | خواب بعد از ۱۵ دقیقه بی‌کاری + ری‌استارت سرد (~30-60s)؛ برای API دستگاه نامطلوب | ⚠️ مناسب حالت کمعمولیت |
| GitHub Pages | فقط محتوای ایستا | ❌ بدون Backend/دیتابیس | اجرای Next SSR و API ممکن نیست | ❌ به‌تنهایی کافی نیست |

**ترکیب پیشنهادی:** Vercel (Hobby) + Supabase (Free) — هزینه صفر، بدون خوابیدن سرویس (Vercel سرد-شروع کمی دارد ولی برای سایت داده‌ای قابل قبول است؛ کش پیش‌بینی در دیتابیس است و پس از سرِ سرد هم در دسترس می‌ماند).

> اگر در آینده اتصال لحظه‌ای دستگاه حساسیت بالای latency پیدا کرد، گزینه بعدی: VPS ارزان (Hetzner/آروان) با Docker و `bun run start` (خروجی standalone همین پروژه).

## ۲. استقرار گام‌به‌گام (Vercel + Supabase)

### گام ۱ — دیتابیس Supabase
1. در [supabase.com](https://supabase.com) پروژه جدید بسازید (نزدیک‌ترین منطقه: فرانکفورت).
2. از `Project Settings → Database → Connection string → URI` رشته اتصال **Pooler (Transaction, port 6543)** را بگیرید.
3. رشته را به این شکل تکمیل کنید:
   ```
   postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?pgbouncer=true
   ```
   (پارامتر `pgbouncer=true` برای محیط Serverless ضروری است.)
4. اعمال Migrationها از سیستم خودتان:
   ```bash
   DATABASE_URL="<رشته بالا>" bunx prisma migrate deploy --schema prisma/schema.postgres.prisma
   DATABASE_URL="<رشته بالا>" bun scripts/seed.ts
   ```

### گام ۲ — مخزن GitHub
```bash
git remote add origin https://github.com/ialiassan/mahdiabad-weather-station.git
git push -u origin main
```

### گام ۳ — Vercel
1. در [vercel.com](https://vercel.com) پروژه جدید ← Import Git Repository ← مخزن پروژه.
2. Environment Variables (برای Production و Preview):
   | متغیر | مقدار |
   | --- | --- |
   | `DATABASE_URL` | رشته Supabase (pooler) |
   | `ENCRYPTION_KEY` | رشته تصادفی ≥۳۲ نویسه — **حتماً همان مقداری که موقع ساخت رمز دستگاه استفاده می‌شود** |
   | `IP_HASH_SALT` | رشته تصادفی |
   | `SETUP_SECRET_KEY` | رشته تصادفی (پس از ساخت اولین مدیر حذفش کنید) |
   | `OPEN_METEO_API_KEY` | (اختیاری) کلید رایگان Open-Meteo — در میزبان اشتراکی جلوی خطای 429 «Daily API request limit exceeded» را می‌گیرد |
3. Deploy. Build command و خروجی به‌صورت پیش‌فرض (`next build`) تشخیص داده می‌شود.
4. پس از Deploy: به `https://<your-app>.vercel.app/admin/setup` بروید و اولین مدیر کل را بسازید.
5. دامنه اختصاصی (اختیاری): Settings → Domains.

### گام ۴ — تنظیمات پس از استقرار
1. در پنل ← تنظیمات: **مختصات دقیق روستا** را وارد و تأیید کنید (مقدار پیش‌فرض تقریبی است).
2. در پنل ← داده‌های هواشناسی: رمز HMAC دستگاه را بگیرید و در Pico قرار دهید.
3. در پنل ← مناطق اطراف: مناطق و مختصات را بازبینی کنید.
4. کلید API لازم برای مصرف‌کننده‌ها را در بخش کلیدها بسازید.

## ۳. نکات عملیاتی

- **CORS:** پیش‌فرض same-origin است؛ اگر دامنه جدا برای مصرف API خواستید، در `next.config.ts` هدرهای CORS را برای مبدأهای مجاز اضافه کنید.
- **Rate Limit حافظه‌ای:** در محیط Serverless هر نمونه پنجره خود را دارد (محافظت واقعی‌تر برای کلیدها از سقف‌های دیتابیسی requestCount پیگیری می‌شود). برای سقف‌های سفت‌وسخت، ماژول `src/lib/api/rate-limit.ts` را با Upstash Redis جایگزین کنید (رابط تابع ثابت است).
- **پشتیبان‌گیری:** در Supabase از Database → Backups نسخه روزانه خودکار در پلن رایگان فعال است؛ خروجی دستی: `pg_dump`.
- **پاکسازی دوره‌ای:** اجرای ماهانه (مثلاً با GitHub Actions/Cron):
  ```sql
  DELETE FROM ApiUsageLog WHERE createdAt < now() - interval '90 days';
  DELETE FROM SystemLog     WHERE createdAt < now() - interval '90 days';
  DELETE FROM AdminSession  WHERE expiresAt < now();
  DELETE FROM CacheEntry    WHERE expiresAt < now();
  ```
- **مانیتورینگ ساده:** داشبورد پنل (خطاهای اخیر + وضعیت پیش‌بینی + آخرین ارتباط دستگاه) هر ۶۰ ثانیه رفرش می‌شود؛ برای هشدار فعال، در آینده Cron Job اضافه کنید.

## ۴. اجرای مستقل (VPS/Docker)

```bash
bun install
bun run build            # خروجی standalone در .next/standalone
DATABASE_URL=... ENCRYPTION_KEY=... NODE_ENV=production \
  bun .next/standalone/server.js    # یا: npm run start
```

پشت Nginx/Caddy با HTTPS قرار دهید؛ `X-Forwarded-For` را از پروکسی پاس دهید تا Rate Limit بر اساس IP درست کار کند.
