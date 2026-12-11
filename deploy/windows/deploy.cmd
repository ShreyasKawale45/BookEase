@echo off
rem ==========================================================================================
rem  BookEase home server: builds this repository and installs (or updates) BookEase as a
rem  Windows service that starts with the PC. Run from an Administrator Command Prompt.
rem
rem    deploy.cmd           build, install or update, then start
rem    deploy.cmd config    apply changed settings in C:\BookEase\config.cmd and restart (no build)
rem
rem  Folder layout (BOOKEASE_HOME, default C:\BookEase, Administrators only):
rem    config.cmd  jwt.key  backup.cmd  paths.cmd    settings and secrets
rem    app\  web\                                    the API and the Angular build
rem    data\logs  data\keys  data\mail               written by the service
rem    backups\                                      nightly database + key backups
rem  See README.md in this folder for the full guide.
rem ==========================================================================================
setlocal EnableExtensions DisableDelayedExpansion
set "KIT=%~dp0"
for %%i in ("%KIT%..\..") do set "REPO=%%~fi"
if not defined BOOKEASE_HOME set "BOOKEASE_HOME=C:\BookEase"
set "SERVICE=BookEase"
set "MODE=%~1"
rem A SQL login in these variables would override -E (Windows sign-in) below.
set "SQLCMDUSER="
set "SQLCMDPASSWORD="

net session >nul 2>&1
if errorlevel 1 (
  echo Please run this from an Administrator Command Prompt: Start, type cmd, right-click, Run as administrator.
  exit /b 1
)

rem ---------- 0. Settings ------------------------------------------------------------------
if exist "%BOOKEASE_HOME%\config.cmd" goto haveconfig
mkdir "%BOOKEASE_HOME%" 2>nul
icacls "%BOOKEASE_HOME%" /inheritance:r /grant:r *S-1-5-32-544:(OI)(CI)F *S-1-5-18:(OI)(CI)F >nul || goto fail
copy /y "%KIT%config.example.cmd" "%BOOKEASE_HOME%\config.cmd" >nul || goto fail
echo.
echo Created %BOOKEASE_HOME%\config.cmd - it is opening in Notepad now.
echo Fill in at least SITE_URL, save it, then run deploy.cmd again.
if not "%BOOKEASE_NO_BROWSER%"=="1" start "" notepad "%BOOKEASE_HOME%\config.cmd"
exit /b 0

:haveconfig
call "%BOOKEASE_HOME%\config.cmd"
if not defined SITE_URL goto badconfig
if /i "%SITE_URL%"=="https://book.example.in" goto badconfig
if "%SITE_URL:~-1%"=="/" set "SITE_URL=%SITE_URL:~0,-1%"
if not defined PORT set "PORT=5090"
if not defined SQL_SERVER set "SQL_SERVER=.\SQLEXPRESS"
if not defined SQL_DATABASE set "SQL_DATABASE=BookEase"
if not defined BACKUP_TIME set "BACKUP_TIME=02:30"
if not defined BACKUP_DAYS set "BACKUP_DAYS=14"

rem ---------- Tools -----------------------------------------------------------------------
where node >nul 2>&1 || (echo Node.js not found. Install Node.js LTS from nodejs.org. & exit /b 1)
set "SQLCMD="
for /f "delims=" %%s in ('where sqlcmd 2^>nul') do if not defined SQLCMD set "SQLCMD=%%s"
if not defined SQLCMD for /d %%d in ("%ProgramFiles%\Microsoft SQL Server\Client SDK\ODBC\*") do if exist "%%d\Tools\Binn\SQLCMD.EXE" set "SQLCMD=%%d\Tools\Binn\SQLCMD.EXE"
if not defined SQLCMD (
  echo sqlcmd not found. Install it with:  winget install Microsoft.Sqlcmd   then open a new Administrator Command Prompt.
  exit /b 1
)
"%SQLCMD%" -E -C -S "%SQL_SERVER%" -b -l 15 -Q "SET NOCOUNT ON" >nul 2>&1
if errorlevel 1 (
  echo Can't connect to SQL Server "%SQL_SERVER%" with your Windows account.
  echo Is SQL Server Express installed and running? Check SQL_SERVER in %BOOKEASE_HOME%\config.cmd.
  exit /b 1
)

if /i "%MODE%"=="config" goto configure

rem ---------- 1. Build ----------------------------------------------------------------------
where dotnet >nul 2>&1 || (echo .NET SDK not found. Install the .NET 8 SDK. & exit /b 1)
set "STAGE=%BOOKEASE_HOME%\staging"
if exist "%STAGE%" rmdir /s /q "%STAGE%"
echo [1/6] Building the API ...
dotnet publish "%REPO%\src\BookEase.Api\BookEase.Api.csproj" -c Release -o "%STAGE%\app" --nologo -v q || goto fail
echo [2/6] Building the web app (takes a minute) ...
pushd "%REPO%\web" || goto fail
if not exist node_modules (
  call npm ci || (popd & goto fail)
)
call npx ng build --configuration production || (popd & goto fail)
popd
robocopy "%REPO%\web\dist\web\browser" "%STAGE%\web" /MIR /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 goto fail

:configure
rem ---------- 3. Service --------------------------------------------------------------------
echo [3/6] Installing the service ...
set "EXISTS="
sc query %SERVICE% >nul 2>&1 && set "EXISTS=1"
if defined EXISTS call :stopservice

if /i "%MODE%"=="config" goto nocopy
robocopy "%STAGE%\app" "%BOOKEASE_HOME%\app" /MIR /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 goto fail
robocopy "%STAGE%\web" "%BOOKEASE_HOME%\web" /MIR /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 goto fail
rmdir /s /q "%STAGE%"
:nocopy
if not exist "%BOOKEASE_HOME%\app\BookEase.Api.exe" (
  echo The app isn't built yet. Run deploy.cmd without "config" first.
  exit /b 1
)
copy /y "%KIT%backup.cmd" "%BOOKEASE_HOME%\backup.cmd" >nul || goto fail
copy /y "%KIT%setup.sql" "%BOOKEASE_HOME%\setup.sql" >nul || goto fail
(echo @set "SQLCMD=%SQLCMD%")> "%BOOKEASE_HOME%\paths.cmd"

if not defined EXISTS (
  sc create %SERVICE% binPath= "\"%BOOKEASE_HOME%\app\BookEase.Api.exe\"" start= delayed-auto obj= "NT SERVICE\%SERVICE%" DisplayName= "BookEase" >nul || goto fail
)
sc description %SERVICE% "BookEase appointment booking (API and web app). Settings: %BOOKEASE_HOME%\config.cmd" >nul
sc failure %SERVICE% reset= 86400 actions= restart/5000/restart/15000/restart/60000 >nul

rem Folders: the service may read the app and write only under data\.
for %%f in (data data\logs data\keys data\mail backups) do if not exist "%BOOKEASE_HOME%\%%f" mkdir "%BOOKEASE_HOME%\%%f"
icacls "%BOOKEASE_HOME%\app" /grant "NT SERVICE\%SERVICE%:(OI)(CI)RX" >nul || goto fail
icacls "%BOOKEASE_HOME%\web" /grant "NT SERVICE\%SERVICE%:(OI)(CI)RX" >nul || goto fail
icacls "%BOOKEASE_HOME%\data" /grant "NT SERVICE\%SERVICE%:(OI)(CI)M" >nul || goto fail

rem ---------- 4. Settings for the service (environment variables, never files in the repo) --
if not exist "%BOOKEASE_HOME%\jwt.key" (
  for /f "delims=" %%k in ('node -e "process.stdout.write(require('crypto').randomBytes(48).toString('base64'))"') do (echo %%k)> "%BOOKEASE_HOME%\jwt.key"
)
set /p JWT=<"%BOOKEASE_HOME%\jwt.key"
if not defined JWT goto fail

set "ENVS="
call :env ASPNETCORE_ENVIRONMENT "Production"
call :env ASPNETCORE_URLS "http://127.0.0.1:%PORT%"
call :env ConnectionStrings__Default "Server=%SQL_SERVER%;Database=%SQL_DATABASE%;Integrated Security=True;TrustServerCertificate=True"
call :env Jwt__SigningKey "%JWT%"
call :env Database__MigrateOnStartup "true"
call :env Seed__Enabled "false"
call :env Seed__PromoteSuperAdminEmail "%SUPERADMIN_EMAIL%"
call :env Cors__AllowedOrigins__0 "%SITE_URL%"
call :env Auth__RefreshCookieSecure "true"
call :env Payments__PublicApiBaseUrl "%SITE_URL%"
call :env Notifications__PublicWebBaseUrl "%SITE_URL%"
call :env SpaHost__RootPath "%BOOKEASE_HOME%\web"
call :env DataProtection__KeysPath "%BOOKEASE_HOME%\data\keys"
call :env Email__PickupDirectory "%BOOKEASE_HOME%\data\mail"
call :env Email__Host "%EMAIL_HOST%"
call :env Email__Port "%EMAIL_PORT%"
call :env Email__Security "%EMAIL_SECURITY%"
call :env Email__User "%EMAIL_USER%"
call :env Email__Password "%EMAIL_PASSWORD%"
call :env Email__FromAddress "%EMAIL_FROM%"
call :env Email__FromName "%EMAIL_FROM_NAME%"
call :env Billing__EnforceFreeLimits "%BILLING_ENFORCE_FREE_LIMITS%"
call :env Billing__RazorpayKeyId "%BILLING_RAZORPAY_KEY_ID%"
call :env Billing__RazorpayKeySecret "%BILLING_RAZORPAY_KEY_SECRET%"
call :env Billing__RazorpayWebhookSecret "%BILLING_RAZORPAY_WEBHOOK_SECRET%"
call :env Billing__RazorpayPlanMonthly "%BILLING_RAZORPAY_PLAN_MONTHLY%"
call :env Billing__RazorpayPlanYearly "%BILLING_RAZORPAY_PLAN_YEARLY%"
call :env Serilog__WriteTo__1__Name "File"
call :env Serilog__WriteTo__1__Args__path "%BOOKEASE_HOME%\data\logs\bookease-.log"
call :env Serilog__WriteTo__1__Args__rollingInterval "Day"
call :env Serilog__WriteTo__1__Args__retainedFileCountLimit "30"
if /i "%TUNNEL%"=="cloudflare" (
  call :env ForwardedHeaders__Enabled "true"
  call :env ForwardedHeaders__ForwardLimit "1"
  call :env ForwardedHeaders__ForHeaderName "CF-Connecting-IP"
)
if /i "%TUNNEL%"=="ngrok" (
  call :env ForwardedHeaders__Enabled "true"
  call :env ForwardedHeaders__ForwardLimit "1"
)
reg add "HKLM\SYSTEM\CurrentControlSet\Services\%SERVICE%" /v Environment /t REG_MULTI_SZ /s ~ /d "%ENVS%" /f >nul || goto fail

rem ---------- 5. Database --------------------------------------------------------------------
echo [4/6] Preparing the database ...
"%SQLCMD%" -E -C -S "%SQL_SERVER%" -b -i "%BOOKEASE_HOME%\setup.sql" -v DB=%SQL_DATABASE% SVCNAME=%SERVICE% >nul || goto fail

rem Nightly backup as SYSTEM. SQL Server itself writes the .bak, so its service account needs the folder.
set "INSTANCE=%SQL_SERVER:*\=%"
if "%INSTANCE%"=="%SQL_SERVER%" (set "SQLSVC=NT SERVICE\MSSQLSERVER") else (set "SQLSVC=NT SERVICE\MSSQL$%INSTANCE%")
icacls "%BOOKEASE_HOME%\backups" /grant "%SQLSVC%:(OI)(CI)M" >nul 2>&1 || echo   Note: couldn't give "%SQLSVC%" access to the backups folder. Backups may fail; see README.
rem Let you (not elevated) read the backups, e.g. for Google Drive for desktop to copy them.
icacls "%BOOKEASE_HOME%\backups" /grant "%USERDOMAIN%\%USERNAME%:(OI)(CI)RX" >nul 2>&1
schtasks /create /tn "BookEase backup" /tr "\"%BOOKEASE_HOME%\backup.cmd\"" /sc daily /st %BACKUP_TIME% /ru SYSTEM /rl HIGHEST /f >nul || goto fail

rem ---------- 6. Start ----------------------------------------------------------------------
echo [5/6] Starting BookEase ...
net start %SERVICE% >nul 2>&1
set /a tries=0
:wait
set /a tries+=1
curl -fs -o nul "http://127.0.0.1:%PORT%/health" && goto up
if %tries% geq 90 goto notup
timeout /t 2 /nobreak >nul
goto wait

:up
echo [6/6] Done. BookEase is running.
echo.
echo   On this PC:   http://localhost:%PORT%
echo   Public:       %SITE_URL%   (once the tunnel is set up, see README.md)
echo   Logs:         %BOOKEASE_HOME%\data\logs
echo   Backups:      %BOOKEASE_HOME%\backups  (daily at %BACKUP_TIME%; test now: schtasks /run /tn "BookEase backup")
if not defined SUPERADMIN_EMAIL echo   Next:         set SUPERADMIN_EMAIL in config.cmd after you sign up, then: deploy.cmd config
if /i "%SITE_URL:~0,8%" neq "https://" echo   Warning:      SITE_URL should start with https:// - logins need HTTPS.
if not "%BOOKEASE_NO_BROWSER%"=="1" start "" "http://localhost:%PORT%"
exit /b 0

:notup
echo.
echo BookEase didn't answer on http://127.0.0.1:%PORT%/health within 3 minutes.
echo Look at the newest file in %BOOKEASE_HOME%\data\logs and at Event Viewer - Windows Logs - Application.
sc query %SERVICE% | findstr STATE
exit /b 1

:badconfig
echo Set SITE_URL in %BOOKEASE_HOME%\config.cmd first (your https:// address), then run deploy.cmd again.
if not "%BOOKEASE_NO_BROWSER%"=="1" start "" notepad "%BOOKEASE_HOME%\config.cmd"
exit /b 1

:fail
echo.
echo Deployment stopped: the step above failed. Nothing was removed; fix the problem and run deploy.cmd again.
exit /b 1

rem ---------- helpers ------------------------------------------------------------------------
:env
rem Adds NAME=VALUE to the service environment when VALUE isn't empty.
if "%~2"=="" exit /b 0
if defined ENVS goto envappend
set "ENVS=%~1=%~2"
exit /b 0
:envappend
set "ENVS=%ENVS%~%~1=%~2"
exit /b 0

:stopservice
net stop %SERVICE% >nul 2>&1
set /a waited=0
:stopwait
sc query %SERVICE% | find "STOPPED" >nul && exit /b 0
set /a waited+=1
if %waited% geq 30 exit /b 0
timeout /t 1 /nobreak >nul
goto stopwait
