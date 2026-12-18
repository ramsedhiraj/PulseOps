@echo off
setlocal enabledelayedexpansion

title PulseOps Launcher
set "ROOT=%~dp0"
set "BACKEND=%ROOT%backend"
set "FRONTEND=%ROOT%frontend"

echo ========================================
echo   PulseOps Full-Stack Startup Check
echo ========================================

where java >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Java is not installed or not on PATH. Install Java 21 LTS and retry.
  exit /b 1
)

set "JAVA_VER="
for /f "tokens=3" %%v in ('java -version 2^>^&1 ^| findstr /i "version"') do (
  set "JAVA_VER=%%~v"
)
echo [INFO] Detected Java version: !JAVA_VER!
echo !JAVA_VER! | findstr /b "21." >nul
if errorlevel 1 (
  echo [ERROR] Java 21 is required by backend\pom.xml. Current version: !JAVA_VER!
  exit /b 1
)

set "MVN_CMD="
if exist "%BACKEND%\mvnw.cmd" (
  set "MVN_CMD=%BACKEND%\mvnw.cmd"
) else (
  where mvn >nul 2>&1
  if not errorlevel 1 set "MVN_CMD=mvn"
)
if "!MVN_CMD!"=="" (
  echo [ERROR] Maven (mvn) is not installed and backend\mvnw.cmd was not found.
  echo         Install Maven 3.9+ or add Maven Wrapper and retry.
  exit /b 1
)
echo [INFO] Using Maven: !MVN_CMD!

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js is not installed or not on PATH. Install Node.js 20+ and retry.
  exit /b 1
)

where npm.cmd >nul 2>&1
if errorlevel 1 (
  echo [ERROR] npm.cmd is not available on PATH.
  exit /b 1
)

if not exist "%FRONTEND%\node_modules" (
  echo [INFO] Installing frontend dependencies...
  pushd "%FRONTEND%"
  call npm.cmd install
  if errorlevel 1 (
    popd
    echo [ERROR] Frontend dependency installation failed.
    exit /b 1
  )
  popd
)

echo [INFO] Starting PulseOps Backend on http://localhost:8080 ...
start "PulseOps Backend (8080)" cmd /k "cd /d "%BACKEND%" && !MVN_CMD! spring-boot:run"

echo [INFO] Starting PulseOps Frontend on http://localhost:5173 ...
start "PulseOps Frontend (5173)" cmd /k "cd /d "%FRONTEND%" && npm.cmd run dev"

echo [OK] Launch commands issued.
echo      Backend API : http://localhost:8080/api/usage
echo      Frontend UI : http://localhost:5173
endlocal
