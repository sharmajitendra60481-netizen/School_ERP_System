# Android release

This directory is the native Capacitor Android shell for Greenfield School ERP.

Before making a release APK, set the production frontend environment values:

```text
VITE_API_URL=https://api.your-school-domain.example/api
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
VITE_HCAPTCHA_SITE_KEY=your_hcaptcha_site_key
```

Then run from `frontend/`:

```text
npm run android:sync
npm run android:open
```

Open the Android project in Android Studio, configure a signing key, then use
**Build > Generate Signed Bundle / APK**. Upload the signed APK to the school
website for direct download, or build an AAB for Google Play.

Do not publish a debug APK. Use HTTPS for both the API and the deployed web
services.
