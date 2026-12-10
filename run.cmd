@echo off
rem BookEase local dev: starts the API (http://localhost:5080) and the web app (http://localhost:4200).
rem Double-click it, or run "run.cmd" from the project folder. Safe to run again: running parts are left alone.
setlocal
cd /d "%~dp0"

where dotnet >nul 2>nul || (echo .NET SDK not found. Install the .NET 8 SDK or newer. & exit /b 1)
where node >nul 2>nul || (echo Node.js not found. Install Node.js LTS. & exit /b 1)

rem 1) JWT signing key: a per-user secret (dotnet user-secrets, never in the repo). Created once if missing.
dotnet user-secrets list --project src\BookEase.Api 2>nul | findstr /b /c:"Jwt:SigningKey" >nul
if errorlevel 1 (
  echo Creating a local JWT signing key for %USERNAME% ...
  for /f "delims=" %%k in ('node -e "process.stdout.write(require('crypto').randomBytes(48).toString('base64'))"') do (
    dotnet user-secrets set "Jwt:SigningKey" "%%k" --project src\BookEase.Api >nul
  )
)

rem 2) Web dependencies, first run only.
if not exist web\node_modules (
  echo Installing web dependencies ...
  pushd web
  call npm install
  popd
)

rem 3) Start whatever is not already running, each in its own window (close a window to stop it).
curl -s -o nul http://localhost:5080/swagger/v1/swagger.json
if errorlevel 1 (
  start "BookEase API" cmd /k dotnet run --project src\BookEase.Api --launch-profile http
) else (
  echo API already running on http://localhost:5080
)
curl -s -o nul http://localhost:4200
if errorlevel 1 (
  start "BookEase Web" cmd /k "cd /d web && npm start"
) else (
  echo Web app already running on http://localhost:4200
)

rem 4) Wait for both, then open the browser.
echo Waiting for the API and web app to start ...
set /a tries=0
:wait
set /a tries+=1
if %tries% gtr 90 (
  echo Still not up after 3 minutes. Check the "BookEase API" and "BookEase Web" windows for errors.
  exit /b 1
)
curl -s -o nul http://localhost:5080/swagger/v1/swagger.json || (timeout /t 2 /nobreak >nul & goto wait)
curl -s -o nul http://localhost:4200 || (timeout /t 2 /nobreak >nul & goto wait)

echo BookEase is running: http://localhost:4200
if not "%BOOKEASE_NO_BROWSER%"=="1" start "" http://localhost:4200
endlocal
