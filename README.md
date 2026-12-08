# Peptide Log

A personal, offline Android app for logging peptide doses, getting dose reminders, and tracking mood, weight and how you feel. No login; all data stays on the phone.

The `peptide-log` branch builds automatically with GitHub Actions. Each build publishes an APK on the repo's **Releases** page.

## Updating
Edit files in `www/` and push to `peptide-log`. A new APK is built and released. It installs over the old one and keeps your data, because every build is signed with the same key (`android/app/peptidelog.keystore`).

Peptide information in the app is general, not medical advice.
