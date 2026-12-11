@echo off
rem Restores BookEase from a backup made by backup.cmd. Run from an Administrator Command Prompt:
rem   restore.cmd C:\BookEase\backups\BookEase-2026-12-01.bak
rem The matching keys-2026-12-01.zip next to it is restored too (saved Razorpay secrets need it).
rem Works on a new PC as well: install SQL Server Express, run deploy.cmd once, then restore.
rem WARNING: replaces the current database with the backup.
setlocal EnableExtensions DisableDelayedExpansion
if not defined BOOKEASE_HOME set "BOOKEASE_HOME=C:\BookEase"
set "BAK=%~f1"
if "%~1"=="" goto usage
if not exist "%BAK%" (echo Backup file not found: %BAK% & exit /b 1)
net session >nul 2>&1
if errorlevel 1 (echo Please run this from an Administrator Command Prompt. & exit /b 1)
call "%BOOKEASE_HOME%\config.cmd"
call "%BOOKEASE_HOME%\paths.cmd"
if not defined SQL_SERVER set "SQL_SERVER=.\SQLEXPRESS"
if not defined SQL_DATABASE set "SQL_DATABASE=BookEase"
set "SQLCMDUSER="
set "SQLCMDPASSWORD="
set "NAME=%~n1"
set "KEYS=%~dp1keys-%NAME:BookEase-=%.zip"

echo This replaces database %SQL_DATABASE% on %SQL_SERVER% with %BAK%.
choice /m "Continue"
if errorlevel 2 exit /b 1

net stop BookEase >nul 2>&1
rem SQL Server reads the file itself, so copy it into the backups folder it already has access to.
if /i not "%~dp1"=="%BOOKEASE_HOME%\backups\" copy /y "%BAK%" "%BOOKEASE_HOME%\backups\" >nul && set "BAK=%BOOKEASE_HOME%\backups\%~nx1"
"%SQLCMD%" -E -C -S "%SQL_SERVER%" -b -Q "IF DB_ID(N'%SQL_DATABASE%') IS NOT NULL ALTER DATABASE [%SQL_DATABASE%] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; RESTORE DATABASE [%SQL_DATABASE%] FROM DISK = N'%BAK%' WITH REPLACE, CHECKSUM; ALTER DATABASE [%SQL_DATABASE%] SET MULTI_USER;" || goto fail

if exist "%KEYS%" (
  if not exist "%BOOKEASE_HOME%\data\keys" mkdir "%BOOKEASE_HOME%\data\keys"
  "%SystemRoot%\System32\tar.exe" -x -f "%KEYS%" -C "%BOOKEASE_HOME%\data\keys" || goto fail
  echo Restored the Data Protection keys from %KEYS%.
) else (
  echo No keys file %KEYS% - businesses may need to re-enter their Razorpay keys.
)
net start BookEase >nul 2>&1 && echo BookEase restarted. || echo Start the service with: net start BookEase
exit /b 0

:usage
echo Usage: restore.cmd path\to\BookEase-YYYY-MM-DD.bak
exit /b 1

:fail
echo Restore failed - see the message above. Start the service again with: net start BookEase
"%SQLCMD%" -E -C -S "%SQL_SERVER%" -Q "IF DB_ID(N'%SQL_DATABASE%') IS NOT NULL ALTER DATABASE [%SQL_DATABASE%] SET MULTI_USER;" >nul 2>&1
exit /b 1
