@echo off
rem ======================================================================================
rem  BookEase home-server settings. deploy.cmd copies this file to C:\BookEase\config.cmd
rem  (outside the repository, readable by Administrators only). Edit THAT copy, then run
rem  deploy.cmd again. Never commit a filled-in copy.
rem
rem  In values, avoid: ampersand, caret, percent, exclamation mark, double quote, pipe, angle brackets.
rem ======================================================================================

rem Public address of the site, no trailing slash. The Cloudflare tunnel hostname, for example
rem https://book.yourname.in  (or the https://....trycloudflare.com address while trying it out).
set "SITE_URL=https://book.example.in"

rem Local port the app listens on (127.0.0.1 only; the tunnel connects to it). 5080 is used by dev.
set "PORT=5090"

rem SQL Server Express instance. The default install is .\SQLEXPRESS
set "SQL_SERVER=.\SQLEXPRESS"
set "SQL_DATABASE=BookEase"

rem How visitors reach the PC: cloudflare (recommended), ngrok, or none (local network only).
set "TUNNEL=cloudflare"

rem Your own account becomes the platform admin. Sign up at SITE_URL/auth/register with this email,
rem then run "deploy.cmd config" (or restart the BookEase service).
set "SUPERADMIN_EMAIL="

rem ---- Email (confirmations, reminders). Leave EMAIL_HOST empty to only save mail as files.
rem Gmail: smtp.gmail.com, 587, StartTls, your Gmail address, a 16-letter App Password
rem        (Google account - Security - 2-Step Verification - App passwords).
rem Brevo: smtp-relay.brevo.com, 587, StartTls, your Brevo SMTP login and key.
set "EMAIL_HOST="
set "EMAIL_PORT=587"
set "EMAIL_SECURITY=StartTls"
set "EMAIL_USER="
set "EMAIL_PASSWORD="
set "EMAIL_FROM="
set "EMAIL_FROM_NAME=BookEase"

rem ---- Plans. false = Free limits are only shown (you can also give a business Pro in /admin).
set "BILLING_ENFORCE_FREE_LIMITS=false"

rem ---- BookEase Pro online billing (your own Razorpay account). Leave empty to hide online upgrades.
set "BILLING_RAZORPAY_KEY_ID="
set "BILLING_RAZORPAY_KEY_SECRET="
set "BILLING_RAZORPAY_WEBHOOK_SECRET="
set "BILLING_RAZORPAY_PLAN_MONTHLY="
set "BILLING_RAZORPAY_PLAN_YEARLY="

rem ---- Backups: daily at BACKUP_TIME into C:\BookEase\backups, kept BACKUP_DAYS days. Copy that
rem folder off this PC too (README: Google Drive for desktop), or a dead disk takes them with it.
set "BACKUP_TIME=02:30"
set "BACKUP_DAYS=14"
