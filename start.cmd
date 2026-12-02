@echo off
setlocal
cd /d "%~dp0"
call setup.cmd
if errorlevel 1 exit /b 1

start "iVehicle Backend" cmd /k "cd /d "%~dp0backend" && npm run dev"
start "iVehicle Web" cmd /k "cd /d "%~dp0apps\technician" && npm run web"
