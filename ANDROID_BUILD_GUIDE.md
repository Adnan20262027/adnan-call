# دليل تحويل وبناء تطبيق Adnan Call إلى ملف APK للهاتف (بدون إنترنت)

هذا المشروع جاهز بالكامل بصيغة **Capacitor + Kotlin Native Android** بحيث يعمل التطبيق **بشكل حقيقي تماماً على هاتفك بدون إنترنت**:
- يقرأ جهات اتصالك الحقيقية وسجل المكالمات الحقيقي من نظام أندرويد.
- يحتوي على قسم **«جهات الاتصال الآمنة»** كخزنة مستقلة ومعزولة تماماً عن دفتر الهاتف وعن المزامنة مع Google Contacts، ومشفرة محلياً عبر **AndroidKeyStore AES-256-GCM** (`adnan_secure_vault.enc`).
- يدعم **الحفظ المزدوج** عند إضافة أي جهة اتصال (الهاتف + الخزنة، أو الخزنة فقط، أو الهاتف فقط).
- صلاحية الإنترنت (`INTERNET`) محذوفة بالكامل من `AndroidManifest.xml` لضمان العزل الشبكي التام على مستوى نظام التشغيل.
- يشغّل خدمة مراقبة في الخلفية (`ContactWatchdogService`) تستخدم `ContentObserver` لاكتشاف أي حذف خارجي أو تلقائي واستعادة الاسم فوراً.

---

## ملاحظة تقنية مهمة حول Termux و Kali NetHunter على الجوال vs كمبيوتر Kali / GitHub Actions
- أدوات بناء أندرويد الرسمية (`aapt2` في Android Build Tools) مصممة لمعالجات **`x86_64`**. لذلك عند محاولة تشغيل Gradle مباشرة داخل **Termux** أو **Kali NetHunter** على معالج الهاتف (`ARM64`) غالباً يظهر خطأ `Exec format error` في `aapt2`.
- لذلك لديك **طريقتان مضمونتان 100%** لبناء ملف **`AdnanCall.apk`** بدون أي أخطاء:

---

## الخيار 1 (الأسهل من جوالك عبر Termux + GitHub Actions مجاناً)

1. أنشئ مستودعاً خاصاً (Private Repository) على حسابك في **GitHub**.
2. فك ضغط ملف المشروع **`AdnanCall_Project.zip`** في هاتفك، ثم افتح **Termux** داخل مجلد المشروع ونفذ الأوامر التالية:
```bash
pkg update && pkg install git -y
git init
git add .
git commit -m "Adnan Call initial commit"
git branch -M main
git remote add origin https://github.com/USERNAME/adnan-call.git
git push -u origin main
```
3. بمجرد الرفع (`git push`)، سيبدأ ملف **`.github/workflows/build-apk.yml`** المرفق داخل المشروع تلقائياً ببناء التطبيق على خوادم GitHub (Ubuntu + JDK 21 + Android SDK 35).
4. افتح تبويب **Actions** في المستودع، اضغط على أحدث تشغيل مكتمل، ثم نزّل الملف الجاهز **`AdnanCall-APK`** (يحتوي على `AdnanCall.apk`) وثبته مباشرة في هاتفك.

---

## الخيار 2 (البناء المباشر على كمبيوتر Kali Linux x86_64 بدون سحابة)

إذا كان لديك كمبيوتر أو لابتوب عليه **Kali Linux**:

1. ثبّت المتطلبات الأساسية (Node 22 + OpenJDK 21 + أدوات Android SDK):
```bash
sudo apt update
sudo apt install -y nodejs npm openjdk-21-jdk unzip wget
```
2. فك ضغط المشروع وانتقل إلى مجلده:
```bash
unzip AdnanCall_Project.zip -d adnan-call
cd adnan-call
```
3. تأكد من توفر Android SDK (`ANDROID_HOME`) مع `platform-tools` و `platforms;android-35` و `build-tools;35.0.0`:
```bash
mkdir -p ~/android-sdk/cmdline-tools
# بعد تحميل commandlinetools-linux من Android Developers وفكها داخل ~/android-sdk/cmdline-tools/latest:
export ANDROID_HOME=$HOME/android-sdk
export PATH=$PATH:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools
yes | sdkmanager --licenses
sdkmanager "platform-tools" "platforms;android-35" "build-tools;35.0.0"
```
4. ابنِ حزمة الويب وانسخها إلى مشروع أندرويد ثم اصنع ملف الـ APK:
```bash
npm install
npm run build
npx cap sync android
cd android
chmod +x ./gradlew
./gradlew assembleDebug
```
5. ستجد ملف التطبيق الجاهز للتثبيت على المسار:
`android/app/build/outputs/apk/debug/app-debug.apk`
(ولبناء نسخة موقعة نهائية لاحقاً استخدم `./gradlew assembleRelease`).

---

## بعد تثبيت Adnan Call على هاتفك
1. افتح التطبيق واضغط **«منح الصلاحيات ومزامنة جهات اتصال الهاتف»**.
2. وافق على صلاحيات (جهات الاتصال، سجل المكالمات، الهاتف، والإشعارات).
3. من **الضبط ← الخزنة والحماية** تأكد أن **الاستعادة التلقائية (Auto-Restore)** مفعّلة.
4. لأفضل ثبات في الخلفية على هواتف أندرويد الحديثة، استثنِ التطبيق من قيود البطارية:
   **إعدادات الهاتف ← التطبيقات ← Adnan Call ← البطارية ← غير مقيد (Unrestricted)**.
