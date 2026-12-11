@echo off
rem Removes the BookEase service and the nightly backup task. Keeps your data:
rem the database (in SQL Server) and C:\BookEase (settings, keys, logs, backups).
setlocal EnableExtensions
if not defined BOOKEASE_HOME set "BOOKEASE_HOME=C:\BookEase"
net session >nul 2>&1
if errorlevel 1 (
  echo Please run this from an Administrator Command Prompt.
  exit /b 1
)
net stop BookEase >nul 2>&1
sc delete BookEase >nul 2>&1 && echo Removed the BookEase service.
schtasks /delete /tn "BookEase backup" /f >nul 2>&1 && echo Removed the nightly backup task.
echo.
echo Kept: the database in SQL Server and the folder %BOOKEASE_HOME% (settings, keys, backups).
echo Delete them yourself only if you're sure; copy %BOOKEASE_HOME%\backups somewhere safe first.
