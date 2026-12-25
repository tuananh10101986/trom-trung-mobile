@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================
echo   Dong goi game Steal an Egg thanh file .EXE
echo   Thu muc: %CD%
echo ============================================
echo.

if not exist "package.json" (
  echo [LOI] Khong tim thay package.json!
  echo Hay giai nen TOAN BO file .zip ra mot thu muc truoc khi chay .bat.
  goto :error
)

where node >nul 2>nul
if errorlevel 1 (
  echo [LOI] Khong tim thay Node.js! Vui long cai dat Node.js LTS tai https://nodejs.org
  goto :error
)

echo Node version:
call node -v
echo npm version:
call npm -v
echo.

echo [1/4] Dang cai dat cac goi phu thuoc...
call npm install --legacy-peer-deps
if errorlevel 1 goto :error

echo.
echo [2/4] Dang cai dat Electron va Electron Builder...
call npm install --save-dev --legacy-peer-deps electron electron-builder
if errorlevel 1 goto :error

echo.
echo [3/4] Dang bien dich game (npm run build)...
call npm run build
if errorlevel 1 goto :error

if not exist "dist\index.html" (
  echo [LOI] Khong tim thay dist\index.html sau khi build!
  goto :error
)

echo.
echo [4/4] Dang tao file cai dat .EXE cho Windows...
set CSC_IDENTITY_AUTO_DISCOVERY=false
set ELECTRON_BUILDER_ALLOW_UNRESOLVED_DEPENDENCIES=true
call npx electron-builder --config electron-builder.json --win --publish never
if errorlevel 1 goto :error

if not exist "release" (
  echo [LOI] electron-builder da ket thuc nhung khong tao duoc thu muc release.
  goto :error
)

echo.
echo [HOAN TAT] Cac file .EXE da nam trong thu muc: %CD%\release
dir /b "release\*.exe"
start "" "%CD%\release"
pause
exit /b 0

:error
echo.
echo [LOI] Qua trinh tao file .EXE chua thanh cong.
echo Hay chup man hinh hoac copy dong loi ben tren gui lai de duoc ho tro.
pause
exit /b 1
