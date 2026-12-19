# Локальний сервер для розробки на ПК: роздає теку app і виконує HTTP-запити
# замість фонового сервісу телевізора (той самий JSON-контракт, що й service/service.js).
# Запуск:  powershell -ExecutionPolicy Bypass -File dev-server.ps1   ->  http://localhost:8765/
param([int]$Port = 0)
# Port: -Port argument, else the PORT environment variable (set by the preview pane), else the default.
if (-not $Port) { if ($env:PORT) { $Port = [int]$env:PORT } else { $Port = 8765 } }

$root = Join-Path $PSScriptRoot 'app'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$mime = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'application/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8';
           '.json' = 'application/json; charset=utf-8'; '.png' = 'image/png'; '.svg' = 'image/svg+xml' }

function Invoke-Upstream($p) {
    $url = $p.url
    $method = if ($p.method) { $p.method } else { 'GET' }
    $body = $p.body
    $cookie = ''
    if ($p.headers -and $p.headers.Cookie) { $cookie = $p.headers.Cookie }
    $setCookies = @()
    for ($hop = 0; $hop -lt 6; $hop++) {
        $req = [Net.HttpWebRequest]::Create($url)
        $req.Method = $method
        $req.AllowAutoRedirect = $false
        $req.Timeout = 20000
        $req.AutomaticDecompression = [Net.DecompressionMethods]::GZip -bor [Net.DecompressionMethods]::Deflate
        if ($p.headers) {
            foreach ($h in $p.headers.PSObject.Properties) {
                switch ($h.Name) {
                    'User-Agent'   { $req.UserAgent = $h.Value }
                    'Referer'      { $req.Referer = $h.Value }
                    'Accept'       { $req.Accept = $h.Value }
                    'Content-Type' { if ($method -ne 'GET') { $req.ContentType = $h.Value } }
                    'Cookie'       { }
                    default        { $req.Headers[$h.Name] = $h.Value }
                }
            }
        }
        if ($cookie) { $req.Headers['Cookie'] = $cookie }
        if ($body -and $method -ne 'GET') {
            $bytes = [Text.Encoding]::UTF8.GetBytes($body)
            $req.ContentLength = $bytes.Length
            $s = $req.GetRequestStream(); $s.Write($bytes, 0, $bytes.Length); $s.Close()
        }
        try { $res = $req.GetResponse() }
        catch {
            $ex = $_.Exception
            while ($ex -and -not ($ex -is [Net.WebException])) { $ex = $ex.InnerException }
            if (-not $ex -or -not $ex.Response) { throw }
            $res = $ex.Response
        }
        $status = [int]$res.StatusCode
        $sc = $res.Headers.GetValues('Set-Cookie')
        if ($sc) {
            $setCookies += $sc
            foreach ($c in $sc) {
                $first = ($c -split ';')[0].Trim()
                if ($first -match '^[^=\s,]+=') { $cookie = if ($cookie) { "$cookie; $first" } else { $first } }
            }
        }
        $loc = $res.Headers['Location']
        if ($status -ge 300 -and $status -lt 400 -and $loc) {
            $res.Close()
            $url = (New-Object Uri((New-Object Uri($url)), $loc)).AbsoluteUri
            if ($status -ne 307 -and $status -ne 308) { $method = 'GET'; $body = $null }
            continue
        }
        $reader = New-Object IO.StreamReader($res.GetResponseStream(), [Text.Encoding]::UTF8)
        $text = $reader.ReadToEnd()
        $reader.Close(); $res.Close()
        return @{ returnValue = $true; status = $status; body = $text; setCookie = @($setCookies); finalUrl = $url }
    }
    return @{ returnValue = $false; errorText = 'too many redirects' }
}

function Send-Bytes($ctx, [int]$code, [string]$type, [byte[]]$bytes) {
    $ctx.Response.StatusCode = $code
    $ctx.Response.ContentType = $type
    $ctx.Response.Headers['Cache-Control'] = 'no-store'
    $ctx.Response.ContentLength64 = $bytes.Length
    if ($ctx.Request.HttpMethod -ne 'HEAD') { $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length) }
    $ctx.Response.OutputStream.Close()
}

$listener = New-Object Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "Rezka TV dev server: http://localhost:$Port/  (Ctrl+C - stop)"

while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    try {
        $path = $ctx.Request.Url.AbsolutePath
        if ($path -eq '/svc/request' -and $ctx.Request.HttpMethod -eq 'POST') {
            $json = (New-Object IO.StreamReader($ctx.Request.InputStream, [Text.Encoding]::UTF8)).ReadToEnd()
            try {
                $p = $json | ConvertFrom-Json
                if ($p.url -notmatch '^https?://') { throw 'bad url' }
                $out = Invoke-Upstream $p
            } catch {
                $out = @{ returnValue = $false; errorText = "$($_.Exception.Message)" }
            }
            Write-Host ("{0} {1} -> {2}" -f $p.method, $p.url, $out.status)
            $bytes = [Text.Encoding]::UTF8.GetBytes(($out | ConvertTo-Json -Compress -Depth 4))
            Send-Bytes $ctx 200 'application/json; charset=utf-8' $bytes
        } else {
            if ($path -eq '/') { $path = '/index.html' }
            $file = [IO.Path]::GetFullPath((Join-Path $root ($path.TrimStart('/') -replace '/', '\')))
            if ($file.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -and (Test-Path $file -PathType Leaf)) {
                $type = $mime[[IO.Path]::GetExtension($file).ToLower()]
                if (-not $type) { $type = 'application/octet-stream' }
                Send-Bytes $ctx 200 $type ([IO.File]::ReadAllBytes($file))
            } else {
                Send-Bytes $ctx 404 'text/plain' ([Text.Encoding]::UTF8.GetBytes('not found'))
            }
        }
    } catch {
        Write-Host "ERROR: $($_.Exception.Message)"
        try { $ctx.Response.Abort() } catch {}
    }
}
