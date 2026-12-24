# نقشه‌ی راه SP-CHROMA DJS

**هدف:** اجرای زنده. بیت را قفل می‌کنی و با bassline، بعد با pad، حال‌وهوای موسیقی را عوض می‌کنی.

| فاز | کار | نتیجه برای کاربر | task | وضعیت |
|---|---|---|---|---|
| 0 | جمع‌کردن PR شماره‌ی 1 | تب‌ها، XY/DRIVE و sliderها درست | `docs/tasks/00-merge-pr1.md` | ☑ |
| 1 | موتور bass و دنباله‌ی نت | bassline واقعی، جدا از الگوی درام | `docs/tasks/01-bass-engine.md` | ☑ |
| 2 | piano roll | نوشتن و ویرایش نت، accent و slide | `docs/tasks/02-piano-roll.md` | ◐ |
| 3 | سبک‌های bass و تاس هوشمند | ساخت سریع bassline موسیقایی | `docs/tasks/03-bass-styles.md` | ◐ |
| 4 | صفحه‌ی اجرای زنده | تعویض سر میزان و knobهای bass | `docs/tasks/04-performance.md` | ◐ |
| 5 | ترک pad و آکورد | لایه‌ی کشیده، هماهنگ با گام bass | هنوز نوشته نشده | ☐ |
| 6 | الگوی 32/64 و arranger | ترتیب آزاد مثل A A B A | هنوز نوشته نشده | ☐ |

☑ انجام شده · ◐ بخشی انجام شده · ☐ شروع نشده

## مانده‌ها (وضعیت کد در v6.1.0)
- **فاز 2:** ساخته شده: افزودن و حذف نت، accent، slide، پاک‌کردن. مانده: کشیدن برای طول نت، حالت chromatic، octave shift، copy/paste الگوی bass، ضبط زنده‌ی نت.
- **فاز 3:** ساخته شده: ۸ bassline آماده (`presets.js`). مانده: تاس هوشمند seeded با style، density، variation و قفل نت یا ریتم.
- **فاز 4:** ساخته شده: تعویض سر میزان، قفل اجرا، scene‌ها، افکت لحظه‌ای، knobهای bass، MIDI Learn، ضبط و tap tempo. مانده: نمای مستقل «زنده»، drop/mute سر میزان، sidechain از kick، knobهای wobble و sub، کلید میانبر الگوهای bass.

### ترتیب پیشنهادی (هنوز انتخاب نشده)
1. sidechain و drop سر میزان
2. فاز 5: pad آکوردی
3. تاس هوشمند bass

## تصمیم‌های پایه
- bass یک synth تک‌صدایی (mono) است، نه سمپل 808 با پیچ عوض‌شده. slide و accent فقط این‌طور طبیعی می‌شوند.
- الگوهای bass از الگوهای درام (A-D) جدا هستند؛ شرط «قفل بیت» همین است.
- یک `root` و `scale` مشترک: piano roll، تاس و بعداً pad همه از آن پیروی می‌کنند تا نت خارج از گام نیفتد.

## روش کار
هر بار یک task به agent داده می‌شود. PR را بررسی و merge می‌کنی، صدا را خودت گوش می‌دهی، بعد task بعدی.

### قدم‌های هر task
1. task را از تب **Agents** بده (بعد از merge شدن task قبلی):
   `Read AGENTS.md and ROADMAP.md, then carry out docs/tasks/<file>.md. One pull request, nothing outside that task.`
2. **بازبینی در چت:** فقط برای taskهای **1** و **4**. بنویس «PR آماده است».
3. بقیه: اگر تست‌ها سبز بود و از نتیجه راضی بودی، خودت merge کن.
4. بعد از هر merge، `gh-pages` باید با `main` یکی شود، مگر اینکه منبع Pages را `main` گذاشته باشی.
5. سایت را باز کن و **گوش بده**. قضاوت صدا با توست.

برای task 0 (چون PR شماره‌ی 1 از قبل باز است)، در تب Agents شاخه‌ی `fix/sound-panel-controls` را انتخاب کن.
