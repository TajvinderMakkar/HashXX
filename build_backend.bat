@echo off
echo Building GpuHasher Backend...

REM Setup Visual Studio environment
call "C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars64.bat"

REM Compile
cd /d "%~dp0"
cl.exe /EHsc /std:c++20 /O2 /Fe:GpuHasher.exe backend\main.cpp ^
    /I"C:\Program Files\OpenSSL-Win64\include" ^
    /link /LIBPATH:"C:\Program Files\OpenSSL-Win64\lib" ^
    libcrypto.lib libssl.lib ws2_32.lib

if %ERRORLEVEL% == 0 (
    echo.
    echo ✓ Build successful! GpuHasher.exe created
) else (
    echo.
    echo ✗ Build failed
)

pause
