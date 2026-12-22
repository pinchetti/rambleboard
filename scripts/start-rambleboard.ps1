# Start Rambleboard: the service (port 8790) and the app (port 5181), each in its own minimized
# window if it is not already running, then open the board in the browser.
# The desktop shortcut runs this (scripts/install-shortcut.ps1 makes it). Close a window to stop that part.
param([switch]$NoBrowser)

$root = Split-Path -Parent $PSScriptRoot
$python = Join-Path $root 'server\.venv\Scripts\python.exe'
$app = Join-Path $root 'app'

function Test-Port([int]$port) {
    $c = New-Object System.Net.Sockets.TcpClient
    try { return $c.ConnectAsync('127.0.0.1', $port).Wait(300) -and $c.Connected } catch { return $false } finally { $c.Dispose() }
}

# A key set in the user's environment after Windows started is missing from processes the
# desktop starts (Explorer keeps its old environment). Read it from the user's settings.
foreach ($name in @('ANTHROPIC_API_KEY')) {
    if (-not [Environment]::GetEnvironmentVariable($name, 'Process')) {
        $v = [Environment]::GetEnvironmentVariable($name, 'User')
        if ($v) { [Environment]::SetEnvironmentVariable($name, $v, 'Process') }
    }
}

if (-not (Test-Port 8790)) {
    if (-not (Test-Path $python)) { throw "No Python environment at $python. See README: Setting up." }
    Start-Process cmd.exe -WindowStyle Minimized -WorkingDirectory $root -ArgumentList '/k', "title Rambleboard service && `"$python`" `"$(Join-Path $root 'server\app.py')`""
}
if (-not (Test-Port 5181)) {
    Start-Process cmd.exe -WindowStyle Minimized -WorkingDirectory $app -ArgumentList '/k', 'title Rambleboard app && npm run dev'
}

# Wait for the app to answer (the service loads its speech model in the background).
$deadline = (Get-Date).AddSeconds(60)
while (-not (Test-Port 5181) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }
if (-not $NoBrowser) { Start-Process 'http://127.0.0.1:5181/' }
