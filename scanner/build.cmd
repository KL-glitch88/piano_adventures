@echo off
cd /d "%~dp0"
"%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /codepage:65001 /r:System.Web.Extensions.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /resource:scan.py,scan.py /resource:READ_ME_FIRST.txt,READ_ME_FIRST.txt /out:PianoAdventuresScanner.exe Scanner.cs
