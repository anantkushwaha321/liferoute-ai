@echo off
setlocal EnableExtensions

title LifeRoute AI - One-Click Launcher
color 0B

set "ROOT_DIR=%~dp0"
if "%ROOT_DIR:~-1%"=="\" set "ROOT_DIR=%ROOT_DIR:~0,-1%"
set "FRONTEND_DIR=%ROOT_DIR%\frontend"
set "BACKEND_DIR=%ROOT_DIR%\backend"
set "APP_URL=http://127.0.0.1:5173/"

echo.
echo ============================================================
echo   LifeRoute AI - Smart Emergency Dispatch Quick Start
echo   Made by Anant For You
echo ============================================================
echo.

:: Ensure Node.js is on PATH even if user PATH was not refreshed
where npm.cmd >nul 2>&1
if errorlevel 1 (
    if exist "C:\Program Files\nodejs\npm.cmd" (
        set "PATH=C:\Program Files\nodejs;%PATH%"
    ) else if exist "%LOCALAPPDATA%\Programs\nodejs\npm.cmd" (
        set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"
    )
)

where npm.cmd >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js / npm.cmd was not found on this PC.
    echo Please install Node.js LTS from https://nodejs.org/ and try again.
    echo.
    pause
    exit /b 1
)

if not exist "%FRONTEND_DIR%\package.json" (
    echo [ERROR] Frontend folder not found at "%FRONTEND_DIR%".
    pause
    exit /b 1
)

:: Install frontend dependencies automatically on first run
if not exist "%FRONTEND_DIR%\node_modules" (
    echo [1/3] Installing frontend dependencies ^(first-time setup^)...
    pushd "%FRONTEND_DIR%"
    call npm.cmd install
    if errorlevel 1 (
        popd
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
    popd
) else (
    echo [1/3] Frontend dependencies ready.
)

:: Optional FastAPI WebSocket Backend (starts automatically if Python + uvicorn exist)
set "PY_CMD="
if exist "%BACKEND_DIR%\.venv\Scripts\python.exe" (
    set "PY_CMD=%BACKEND_DIR%\.venv\Scripts\python.exe"
) else (
    python -c "import fastapi, uvicorn" >nul 2>&1
    if not errorlevel 1 (
        set "PY_CMD=python"
    ) else (
        py -c "import fastapi, uvicorn" >nul 2>&1
        if not errorlevel 1 (
            set "PY_CMD=py"
        )
    )
)

if defined PY_CMD (
    netstat -ano 2>nul | findstr ":8000 " | findstr "LISTENING" >nul 2>&1
    if errorlevel 1 (
        echo [2/3] Starting FastAPI WebSocket backend on port 8000...
        start "LifeRoute AI - Backend (Port 8000)" /D "%BACKEND_DIR%" cmd /k "%PY_CMD%" -m uvicorn main:app --host 127.0.0.1 --port 8000
    ) else (
        echo [2/3] FastAPI backend already running on port 8000.
    )
) else (
    echo [2/3] Running in Standalone Live Mode ^(BroadcastChannel + AI Fallback^).
)

:: Start Vite Frontend Dev Server if port 5173 is not already listening
netstat -ano 2>nul | findstr ":5173 " | findstr "LISTENING" >nul 2>&1
if errorlevel 1 (
    echo [3/3] Starting LifeRoute AI frontend server on port 5173...
    start "LifeRoute AI - Frontend (Port 5173)" /D "%FRONTEND_DIR%" cmd /k "set PATH=C:\Program Files\nodejs;%PATH%&& npm.cmd run dev -- --host 127.0.0.1 --port 5173"
) else (
    echo [3/3] Frontend server is already running on port 5173.
)

echo.
echo Waiting for %APP_URL% to become ready...
set /a TRIES=0
:WAIT_LOOP
set /a TRIES+=1
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri '%APP_URL%' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if not errorlevel 1 goto SERVER_READY
if %TRIES% GEQ 15 goto SERVER_READY
ping -n 2 127.0.0.1 >nul
goto WAIT_LOOP

:SERVER_READY
if /I not "%LIFEROUTE_NO_BROWSER%"=="1" (
    echo Opening %APP_URL% in your browser...
    start "" "%APP_URL%"
)

echo.
echo LifeRoute AI is live at %APP_URL%
ping -n 3 127.0.0.1 >nul
endlocal
exit /b 0
