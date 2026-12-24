# SP-CHROMA DJS

نسخهٔ وب SP-CHROMA DJS؛ سمپلر، درام‌ماشین و سینث هیبریدی مبتنی بر مرورگر.

**نسخهٔ آنلاین:** https://thechurchofzacidriver.github.io/sp-chroma-djs/

## اجرا

این پروژه بدون مرحلهٔ build اجرا می‌شود. برای اجرای محلی، فایل‌ها را از طریق یک وب‌سرور محلی باز کنید؛ برای انتشار عمومی می‌توانید GitHub Pages را روی شاخهٔ `main` و پوشهٔ `/(root)` تنظیم کنید.

## ساختار

- `index.html` — رابط اصلی برنامه
- `styles.css` — استایل‌ها و چیدمان واکنش‌گرا
- `app.js` — منطق برنامه و کنترل‌های رابط
- `audio-engine.js` — موتور صوتی
- `knobs-ui.js` — کنترل‌های چرخشی
- `smart-dice.js` — تولید هوشمند الگو و پارامتر
- `bass-engine.js` و `bass-ui.js` — بیس‌لاین
- `chord-engine.js` و `chord-ui.js` — پد آکوردی
- `scheduler-worker.js` — زمان‌بندی سکوئنسر
- `sw.js` و `manifest.json` — قابلیت‌های PWA
- `assets/` — آیکن‌های برنامه
- `FEATURES.md` — جای قابلیت‌ها در دسکتاپ و موبایل
- `measure-peaks.py` — بررسی منحنی Drive و سقف لیمیتر

## مجوز

نسخهٔ وب این پروژه تحت **PolyForm Noncommercial License 1.0.0** منتشر شده است. استفادهٔ شخصی، آموزشی، پژوهشی و سرگرمیِ غیرتجاری مجاز است. استفادهٔ تجاری، از جمله فروش، عرضه در محصول پولی یا استفاده در پروژهٔ مشتریِ پولی، به مجوز تجاری جداگانه و کتبی از دارندهٔ حق نشر نیاز دارد.

متن کامل مجوز در [LICENSES/PolyForm-Noncommercial-1.0.0.md](LICENSES/PolyForm-Noncommercial-1.0.0.md) آمده است.

Required Notice: Copyright (c) 2026 thechurchofzacidriver (https://github.com/thechurchofzacidriver)

Copyright (c) 2026 thechurchofzacidriver (AcidRiver). All rights reserved except as expressly granted under the license above.
