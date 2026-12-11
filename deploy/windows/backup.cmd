@echo off
rem BookEase nightly backup. deploy.cmd copies this to C:\BookEase and schedules it daily as SYSTEM
rem ("BookEase backup" in Task Scheduler). Run it by hand from an Administrator prompt any time:
rem   schtasks /run /tn "BookEase backup"
rem Writes backups\BookEase-YYYY-MM-DD.bak (database) and backups\keys-YYYY-MM-DD.zip (Data
rem Protection keys: without them saved Razorpay secrets can't be read after a restore).
setlocal EnableExtensions DisableDelayedExpansion
set "HOME_DIR=%~dp0"
set "HOME_DIR=%HOME_DIR:~0,-1%"
set "BACKUPS=%HOME_DIR%\backups"
call :main >> "%BACKUPS%\backup.log" 2>&1
exit /b %errorlevel%

:main
call "%HOME_DIR%\config.cmd"
call "%HOME_DIR%\paths.cmd"
if not defined SQL_SERVER set "SQL_SERVER=.\SQLEXPRESS"
if not defined SQL_DATABASE set "SQL_DATABASE=BookEase"
if not defined BACKUP_DAYS set "BACKUP_DAYS=14"
set "SQLCMDUSER="
set "SQLCMDPASSWORD="
set "DAY="
"%SQLCMD%" -E -C -S "%SQL_SERVER%" -b -h -1 -W -Q "SET NOCOUNT ON; SELECT CONVERT(char(10), GETDATE(), 23)" -o "%BACKUPS%\day.tmp"
if not errorlevel 1 set /p DAY=<"%BACKUPS%\day.tmp"
del "%BACKUPS%\day.tmp" 2>nul
if not defined DAY (
  echo %date% %time% FAILED: can't reach SQL Server "%SQL_SERVER%".
  exit /b 1
)
echo %DAY% %time% backup started
"%SQLCMD%" -E -C -S "%SQL_SERVER%" -b -Q "BACKUP DATABASE [%SQL_DATABASE%] TO DISK = N'%BACKUPS%\BookEase-%DAY%.bak' WITH INIT, CHECKSUM" || (echo %DAY% FAILED: database backup. & exit /b 1)
"%SystemRoot%\System32\tar.exe" -a -c -f "%BACKUPS%\keys-%DAY%.zip" -C "%HOME_DIR%\data\keys" . || (echo %DAY% FAILED: keys backup. & exit /b 1)
forfiles /p "%BACKUPS%" /m BookEase-*.bak /d -%BACKUP_DAYS% /c "cmd /c del @path" 2>nul
forfiles /p "%BACKUPS%" /m keys-*.zip /d -%BACKUP_DAYS% /c "cmd /c del @path" 2>nul
echo %DAY% %time% backup finished
exit /b 0
