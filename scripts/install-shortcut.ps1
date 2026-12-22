# Put a "Rambleboard" shortcut on the desktop: the R speech bubble, which runs start-rambleboard.ps1.
# Run once:  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-shortcut.ps1
$root = Split-Path -Parent $PSScriptRoot
$lnk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Rambleboard.lnk'
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
$s.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$s.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$(Join-Path $PSScriptRoot 'start-rambleboard.ps1')`""
$s.WorkingDirectory = $root
$s.IconLocation = (Join-Path $root 'app\public\rambleboard.ico') + ',0'
$s.Description = 'Start Rambleboard and open the board'
$s.WindowStyle = 7
$s.Save()
Write-Output "Shortcut: $lnk"
