# Shows the built app from the folder "app" in the browser. Runs with the PowerShell that is part of Windows
# (5.1), so nothing has to be installed. It only answers this computer, not the network.
param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'app')) + [IO.Path]::DirectorySeparatorChar
$types = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.mjs' = 'text/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json'; '.svg' = 'image/svg+xml'; '.png' = 'image/png'
  '.jpg' = 'image/jpeg'; '.woff' = 'font/woff'; '.woff2' = 'font/woff2'
}

# The first free port of these. The same one each time keeps the plants saved in the browser.
$server = $null
foreach ($port in 4321..4330) {
  $try = New-Object Net.HttpListener
  $try.Prefixes.Add("http://localhost:$port/")
  try { $try.Start(); $server = $try; break } catch { }
}
if (-not $server) { Write-Host 'Redline could not start: no free port between 4321 and 4330.'; exit 1 }

$address = "http://localhost:$port/"
Write-Host ''
Write-Host "  Redline is running: $address"
Write-Host '  Keep this window open. Close it to stop.'
Write-Host ''
if (-not $NoBrowser) { try { Start-Process $address } catch { Write-Host '  Open this address in your browser.' } }

while ($server.IsListening) {
  $call = $server.GetContext()
  $answer = $call.Response
  try {
    $path = [Uri]::UnescapeDataString($call.Request.Url.AbsolutePath).TrimStart('/')
    if ($path -eq '') { $path = 'index.html' }
    $file = [IO.Path]::GetFullPath((Join-Path $root $path))
    if ($file.StartsWith($root) -and [IO.File]::Exists($file)) {
      $bytes = [IO.File]::ReadAllBytes($file)
      $type = $types[[IO.Path]::GetExtension($file).ToLower()]
      if ($type) { $answer.ContentType = $type } else { $answer.ContentType = 'application/octet-stream' }
      $answer.Headers.Add('Cache-Control', 'no-cache')
      $answer.ContentLength64 = $bytes.Length
      if ($call.Request.HttpMethod -ne 'HEAD') { $answer.OutputStream.Write($bytes, 0, $bytes.Length) }
    } else { $answer.StatusCode = 404 }
  } catch { } # the browser went away in the middle of an answer
  try { $answer.Close() } catch { }
}
