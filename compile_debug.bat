@echo off
call "C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvarsall.bat" x64
"C:\Program Files\NVIDIA GPU Computing Toolkit\CUDA\v13.5\bin\nvcc.exe" -O3 -arch=sm_75 main.cu -o GpuHasher_Debug.exe -Xcompiler "/EHsc /W0" -Xlinker "/SUBSYSTEM:CONSOLE user32.lib gdi32.lib"
