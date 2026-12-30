@echo off
setlocal
cd /d "%~dp0"
set VITE_MODDER=1
pushd app
call npm ci || goto fail
call npm test || goto fail
call npm run build || goto fail
popd
cargo test --locked -p aviary-core || goto fail
cargo build --locked --release -p aviary-app --features tauri/custom-protocol || goto fail
if not exist ModderBuild mkdir ModderBuild
copy /y target\release\aviary-app.exe ModderBuild\aVIary-Modder.exe || goto fail
if exist target\release\WebView2Loader.dll copy /y target\release\WebView2Loader.dll ModderBuild\
for %%i in (LICENSE MODDER.md) do copy /y "%%i" "ModderBuild\"
echo See ModderBuild
exit /b 0
:fail
echo Build failed. No deployment attempted.
exit /b 1
