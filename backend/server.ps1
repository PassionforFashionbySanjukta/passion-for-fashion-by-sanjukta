# =============================================================================
# PassionforFashionbySanjukta — Zero-Install Windows PowerShell Backend Server
# Uses built-in .NET System.Net.HttpListener + identical REST API & data/db.json
# contract as backend/server.js so it works immediately without installing Node.
# =============================================================================
param(
  [int]$Port = 3000
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Web.Extensions

# Real multi-threaded C# HTTP listener helper prevents browser preconnect sockets
# from EVER blocking parallel CSS / JS / image / API requests (fixes 3-minute hangs!)
Add-Type -TypeDefinition @"
using System;
using System.Collections.Concurrent;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;

public class PffHttpServer {
  public class RequestItem {
    public TcpClient Client;
    public NetworkStream Stream;
    public string Method;
    public string Path;
    public string Query;
    public string HeadersRaw;
    public string BodyText;
    public ManualResetEventSlim Done = new ManualResetEventSlim(false);
  }

  private TcpListener _listener;
  private string _publicDir;
  private string _uploadDir;
  private volatile bool _running;
  public BlockingCollection<RequestItem> ApiQueue = new BlockingCollection<RequestItem>();
  private ConcurrentDictionary<string, Tuple<byte[], string, string, long>> _cache = new ConcurrentDictionary<string, Tuple<byte[], string, string, long>>();

  public PffHttpServer(int port, string publicDir, string uploadDir) {
    _listener = new TcpListener(IPAddress.Loopback, port);
    _publicDir = publicDir;
    _uploadDir = uploadDir;
  }

  public void Start() {
    _running = true;
    _listener.Start(128);
    var t = new Thread(AcceptLoop) { IsBackground = true };
    t.Start();
  }

  public void Stop() {
    _running = false;
    try { _listener.Stop(); } catch {}
    ApiQueue.CompleteAdding();
  }

  private void AcceptLoop() {
    while (_running) {
      try {
        var client = _listener.AcceptTcpClient();
        ThreadPool.QueueUserWorkItem(_ => HandleClient(client));
      } catch {
        if (!_running) break;
      }
    }
  }

  private static string GetMime(string ext) {
    switch (ext) {
      case ".html": return "text/html; charset=utf-8";
      case ".css": return "text/css; charset=utf-8";
      case ".js": return "application/javascript; charset=utf-8";
      case ".json": return "application/json; charset=utf-8";
      case ".png": return "image/png";
      case ".jpg":
      case ".jpeg": return "image/jpeg";
      case ".webp": return "image/webp";
      case ".svg": return "image/svg+xml";
      case ".ico": return "image/x-icon";
      case ".webm": return "audio/webm";
      case ".pdf": return "application/pdf";
      default: return "application/octet-stream";
    }
  }

  private void HandleClient(TcpClient client) {
    try {
      client.NoDelay = true;
      client.ReceiveTimeout = 2000;
      client.SendTimeout = 5000;
      var stream = client.GetStream();
      stream.ReadTimeout = 2000;
      stream.WriteTimeout = 5000;

      var buf = new byte[16384];
      var ms = new MemoryStream();
      int headerEnd = -1;
      int scanFrom = 0;

      while (headerEnd < 0) {
        int read;
        try { read = stream.Read(buf, 0, buf.Length); }
        catch { client.Close(); return; }
        if (read <= 0) { client.Close(); return; }
        ms.Write(buf, 0, read);
        var arr = ms.GetBuffer();
        int len = (int)ms.Length;
        for (int i = scanFrom; i <= len - 4; i++) {
          if (arr[i] == 13 && arr[i+1] == 10 && arr[i+2] == 13 && arr[i+3] == 10) {
            headerEnd = i; break;
          }
        }
        scanFrom = Math.Max(0, len - 3);
        if (len > 65536) { client.Close(); return; }
      }

      var all = ms.GetBuffer();
      int allLen = (int)ms.Length;
      string hdrText = Encoding.ASCII.GetString(all, 0, headerEnd);
      var lines = hdrText.Split(new[] { "\r\n" }, StringSplitOptions.None);
      if (lines.Length == 0) { client.Close(); return; }
      var reqParts = lines[0].Split(' ');
      if (reqParts.Length < 2) { client.Close(); return; }

      string method = reqParts[0].ToUpperInvariant();
      string target = reqParts[1];
      int qIdx = target.IndexOf('?');
      string path = Uri.UnescapeDataString(qIdx >= 0 ? target.Substring(0, qIdx) : target);
      string query = qIdx >= 0 ? target.Substring(qIdx + 1) : "";

      int contentLen = 0;
      string ifNoneMatch = null;
      for (int i = 1; i < lines.Length; i++) {
        int ci = lines[i].IndexOf(':');
        if (ci <= 0) continue;
        string k = lines[i].Substring(0, ci).Trim().ToLowerInvariant();
        string v = lines[i].Substring(ci + 1).Trim();
        if (k == "content-length") int.TryParse(v, out contentLen);
        else if (k == "if-none-match") ifNoneMatch = v;
      }

      // Serve static files & uploads directly on ThreadPool threads — zero PowerShell bottleneck!
      if (!path.StartsWith("/api/")) {
        string filePath;
        if (path.StartsWith("/uploads/")) {
          filePath = Path.Combine(_uploadDir, Path.GetFileName(path));
        } else {
          string rel = (path == "/" ? "index.html" : path.TrimStart('/').Replace('/', Path.DirectorySeparatorChar));
          string cand = Path.Combine(_publicDir, rel);
          filePath = File.Exists(cand) ? cand : Path.Combine(_publicDir, "index.html");
        }
        ServeStatic(stream, filePath, ifNoneMatch);
        client.Close();
        return;
      }

      // Read API body completely on this worker thread (never stalls main loop!)
      var bodyMs = new MemoryStream();
      int bodyStart = headerEnd + 4;
      int have = allLen - bodyStart;
      if (have > 0) bodyMs.Write(all, bodyStart, have);
      while (bodyMs.Length < contentLen) {
        int toRead = Math.Min(buf.Length, contentLen - (int)bodyMs.Length);
        int r = stream.Read(buf, 0, toRead);
        if (r <= 0) break;
        bodyMs.Write(buf, 0, r);
      }

      var item = new RequestItem {
        Client = client,
        Stream = stream,
        Method = method,
        Path = path,
        Query = query,
        HeadersRaw = hdrText,
        BodyText = bodyMs.Length > 0 ? Encoding.UTF8.GetString(bodyMs.ToArray()) : ""
      };
      ApiQueue.Add(item);
      item.Done.Wait(15000);
      try { client.Close(); } catch {}
    } catch {
      try { client.Close(); } catch {}
    }
  }

  private void ServeStatic(NetworkStream stream, string filePath, string ifNoneMatch) {
    if (!File.Exists(filePath)) {
      var nf = Encoding.ASCII.GetBytes("HTTP/1.1 404 Not Found\r\nContent-Length: 9\r\nConnection: close\r\n\r\nNot found");
      stream.Write(nf, 0, nf.Length); stream.Flush(); return;
    }
    var fi = new FileInfo(filePath);
    long ticks = fi.LastWriteTimeUtc.Ticks;
    string ext = fi.Extension.ToLowerInvariant();
    string cc = (ext == ".jpg" || ext == ".jpeg" || ext == ".png" || ext == ".webp" || ext == ".svg" || ext == ".ico") ? "public, max-age=86400" : "no-cache";

    Tuple<byte[], string, string, long> entry;
    if (!_cache.TryGetValue(filePath, out entry) || entry.Item4 != ticks) {
      byte[] bytes = File.ReadAllBytes(filePath);
      string etag = "\"" + bytes.Length + "-" + ticks + "\"";
      entry = Tuple.Create(bytes, GetMime(ext), etag, ticks);
      _cache[filePath] = entry;
    }

    if (!string.IsNullOrEmpty(ifNoneMatch) && ifNoneMatch == entry.Item3) {
      var nm = Encoding.ASCII.GetBytes("HTTP/1.1 304 Not Modified\r\nETag: " + entry.Item3 + "\r\nCache-Control: " + cc + "\r\nConnection: close\r\n\r\n");
      stream.Write(nm, 0, nm.Length); stream.Flush(); return;
    }

    var hdr = Encoding.ASCII.GetBytes(
      "HTTP/1.1 200 OK\r\nContent-Type: " + entry.Item2 +
      "\r\nCache-Control: " + cc +
      "\r\nETag: " + entry.Item3 +
      "\r\nContent-Length: " + entry.Item1.Length +
      "\r\nConnection: close\r\n\r\n"
    );
    stream.Write(hdr, 0, hdr.Length);
    if (entry.Item1.Length > 0) stream.Write(entry.Item1, 0, entry.Item1.Length);
    stream.Flush();
  }
}
"@

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root = Split-Path -Parent $ScriptDir
$PublicDir = Join-Path $Root 'public'
$DataDir = Join-Path $Root 'data'
$UploadDir = Join-Path $DataDir 'uploads'
$DbPath = Join-Path $DataDir 'db.json'
$SeedPath = Join-Path $Root 'database\seed.json'

New-Item -ItemType Directory -Force -Path $UploadDir | Out-Null

$TokenSecret = $env:TOKEN_SECRET
if (-not $TokenSecret) {
  if ($env:NODE_ENV -eq 'production') { throw 'TOKEN_SECRET is required in production.' }
  $TokenSecret = 'pff-dev-secret-change-in-production-' + (Split-Path -Leaf $Root)
}

function Get-Sha256Hex([string]$Text) {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($Text)
  $hash = $sha.ComputeHash($bytes)
  return ($hash | ForEach-Object { $_.ToString('x2') }) -join ''
}

function Get-PasswordHash([string]$Password, [string]$Salt) {
  return Get-Sha256Hex ($Salt + ':' + $Password)
}

function New-Uid([string]$Prefix = 'id') {
  $ts = [Convert]::ToString([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(), 16)
  $rand = [Guid]::NewGuid().ToString('N').Substring(0, 8)
  return "$Prefix-$ts-$rand"
}

function Get-InitialFounder {
  $name = ([string]$env:INITIAL_FOUNDER_NAME).Trim()
  $email = ([string]$env:INITIAL_FOUNDER_EMAIL).Trim().ToLowerInvariant()
  $password = [string]$env:INITIAL_FOUNDER_PASSWORD
  if (-not $name -and -not $email -and -not $password) { return $null }
  if (-not $name -or -not $email -or -not $email.Contains('@') -or $password.Length -lt 12) {
    throw 'Set INITIAL_FOUNDER_NAME, INITIAL_FOUNDER_EMAIL, and an INITIAL_FOUNDER_PASSWORD of at least 12 characters.'
  }
  $saltBytes = New-Object byte[] 16
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($saltBytes)
  $rng.Dispose()
  $salt = ($saltBytes | ForEach-Object { $_.ToString('x2') }) -join ''
  return @{
    id = New-Uid 'u-founder'
    role = 'founder'
    email = $email
    password_salt = $salt
    password_hash = Get-PasswordHash $password $salt
    auth_providers = @('email')
    is_verified = $true
    name = $name
    country_code = 'IN'
    preferred_currency = 'INR'
    preferred_language = 'en'
    timezone = 'Asia/Kolkata'
    date_of_birth = $null
    guardian_consent = $false
    marketing_photo_consent = $false
    referral_code = 'SANJUKTA-STUDIO'
    lifestyle_notes = ''
    created_at = [DateTime]::UtcNow.ToString('o')
  }
}

function To-Base64Url([byte[]]$Bytes) {
  return [Convert]::ToBase64String($Bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function From-Base64Url([string]$Str) {
  $s = $Str.Replace('-', '+').Replace('_', '/')
  switch ($s.Length % 4) { 2 { $s += '==' } 3 { $s += '=' } }
  return [Convert]::FromBase64String($s)
}

function New-HmacToken([hashtable]$Payload) {
  $Payload['exp'] = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + (7 * 24 * 60 * 60 * 1000)
  $jsonStr = $Serializer.Serialize($Payload)
  $dataB64 = To-Base64Url ([System.Text.Encoding]::UTF8.GetBytes($jsonStr))
  $hmac = New-Object System.Security.Cryptography.HMACSHA256 (,[System.Text.Encoding]::UTF8.GetBytes($TokenSecret))
  $sigB64 = To-Base64Url ($hmac.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($dataB64)))
  return "$dataB64.$sigB64"
}

function Read-HmacToken([string]$Token) {
  if (-not $Token -or -not $Token.Contains('.')) { return $null }
  $parts = $Token.Split('.')
  if ($parts.Length -ne 2) { return $null }
  $hmac = New-Object System.Security.Cryptography.HMACSHA256 (,[System.Text.Encoding]::UTF8.GetBytes($TokenSecret))
  $expected = To-Base64Url ($hmac.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($parts[0])))
  if ($parts[1] -ne $expected) { return $null }
  try {
    $raw = [System.Text.Encoding]::UTF8.GetString((From-Base64Url $parts[0]))
    $obj = $Serializer.DeserializeObject($raw)
    if ($obj['exp'] -lt [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) { return $null }
    return $obj
  } catch { return $null }
}

$Serializer = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$Serializer.MaxJsonLength = 52428800

function Load-DB {
  $isNew = -not (Test-Path $DbPath)
  if ($isNew) {
    $raw = [System.IO.File]::ReadAllText($SeedPath, [System.Text.Encoding]::UTF8)
    $db = $Serializer.DeserializeObject($raw)
  } else {
    $raw = [System.IO.File]::ReadAllText($DbPath, [System.Text.Encoding]::UTF8)
    $db = $Serializer.DeserializeObject($raw)
  }
  if (-not $db.ContainsKey('users')) { $db['users'] = @() }
  $founder = Get-InitialFounder
  $hasFounder = @($db['users'] | Where-Object { $_['role'] -eq 'founder' -or $_['role'] -eq 'admin' }).Count -gt 0
  if ($founder -and -not $hasFounder) {
    $db['users'] = @($db['users']) + @($founder)
    $hasFounder = $true
  }
  if ($isNew -or $hasFounder) {
    $out = $Serializer.Serialize($db)
    [System.IO.File]::WriteAllText($DbPath, $out, [System.Text.Encoding]::UTF8)
  }
  return $db
}

$global:DB = Load-DB

$global:FileCache = @{}
$global:BootstrapCache = $null

function Save-DB {
  $clean = Unwrap-Ps $global:DB
  $out = $Serializer.Serialize($clean)
  [System.IO.File]::WriteAllText($DbPath, $out, [System.Text.Encoding]::UTF8)
  $global:BootstrapCache = $null
}

function Safe-User($U) {
  if ($null -eq $U) { return $null }
  $copy = @{}
  foreach ($k in $U.Keys) {
    if ($k -ne 'password_hash' -and $k -ne 'password_salt') { $copy[$k] = $U[$k] }
  }
  return $copy
}

function Is-Founder($U) {
  return ($null -ne $U) -and ($U['role'] -eq 'founder' -or $U['role'] -eq 'admin')
}

function Get-AuthUser($Req) {
  $auth = $null
  foreach ($hk in $Req.Headers.Keys) { if ($hk.ToLower() -eq 'authorization') { $auth = $Req.Headers[$hk]; break } }
  if (-not $auth -or -not $auth.StartsWith('Bearer ')) { return $null }
  $payload = Read-HmacToken ($auth.Substring(7))
  if ($null -eq $payload) { return $null }
  foreach ($u in $global:DB['users']) {
    if ($u['id'] -eq $payload['sub'] -and -not $u['deleted_at']) { return $u }
  }
  return $null
}

function Get-ActiveSub([string]$UserId) {
  $now = [DateTimeOffset]::UtcNow
  foreach ($s in $global:DB['subscriptions']) {
    if ($s['user_id'] -eq $UserId -and $s['status'] -eq 'active') {
      try {
        if ([DateTimeOffset]::Parse($s['expires_at']) -gt $now) { return $s }
      } catch {}
    }
  }
  return $null
}

function Add-ListItem([string]$Key, $Item) {
  $arr = New-Object System.Collections.ArrayList
  $arr.Add($Item) | Out-Null
  foreach ($x in $global:DB[$Key]) { $arr.Add($x) | Out-Null }
  $global:DB[$Key] = $arr
}

function Add-Notification([string]$UserId, [string]$Category, [string]$Title, [string]$Body, [string]$Route = '') {
  Add-ListItem 'notifications' @{
    id = New-Uid 'n'; user_id = $UserId; category = $Category; title = $Title; body = $Body
    link_route = $Route; is_read = $false; channel = 'in_app'; created_at = (Get-Date).ToUniversalTime().ToString('o')
  }
}

function Save-DataUrl([string]$DataUrl, [string]$Prefix = 'asset') {
  if (-not $DataUrl -or -not $DataUrl.StartsWith('data:')) { return $null }
  if ($DataUrl -match '^data:([a-zA-Z0-9/+.-]+);base64,(.+)$') {
    $mime = $Matches[1]
    $b64 = $Matches[2]
    $extMap = @{ 'image/png'='png'; 'image/jpeg'='jpg'; 'image/webp'='webp'; 'image/gif'='gif'; 'audio/webm'='webm'; 'audio/ogg'='ogg'; 'audio/mp4'='m4a'; 'application/pdf'='pdf' }
    $ext = if ($extMap.ContainsKey($mime)) { $extMap[$mime] } else { 'bin' }
    $fname = (New-Uid $Prefix) + '.' + $ext
    [System.IO.File]::WriteAllBytes((Join-Path $UploadDir $fname), [Convert]::FromBase64String($b64))
    return "/uploads/$fname"
  }
  return $null
}

function Compute-DueDate([string]$Priority = 'standard') {
  $avail = $global:DB['availability']
  $add = switch ($Priority) { 'express' { [int]$avail['express_days'] } 'priority' { [int]$avail['priority_days'] } default { [int]$avail['standard_days'] } }
  $d = (Get-Date).Date
  $added = 0
  while ($added -lt $add) {
    $d = $d.AddDays(1)
    $iso = $d.ToString('yyyy-MM-dd')
    $wd = [int]$d.DayOfWeek
    if ($wd -eq 0) { $wd = 7 }
    $ok = ($avail['working_days'] -contains $wd)
    $blk = ($avail['blocked_dates'] -contains $iso)
    if ($ok -and -not $blk) { $added++ }
  }
  return $d.ToString('yyyy-MM-dd')
}

function Unwrap-Ps($Val) {
  if ($null -eq $Val) { return $null }
  if ($Val -is [System.Collections.IDictionary]) {
    $ht = @{}
    foreach ($k in $Val.Keys) { $ht[[string]$k] = Unwrap-Ps $Val[$k] }
    return $ht
  }
  if ($Val -is [System.Management.Automation.PSObject] -and $Val.BaseObject -ne $null -and $Val.BaseObject -isnot [System.Management.Automation.PSCustomObject]) {
    return Unwrap-Ps $Val.BaseObject
  }
  if (($Val -is [System.Collections.IEnumerable]) -and ($Val -isnot [string])) {
    $list = New-Object System.Collections.ArrayList
    foreach ($item in $Val) { $null = $list.Add((Unwrap-Ps $item)) }
    return ,$list.ToArray()
  }
  return $Val
}

function Send-Json($Stream, [int]$Status, $Obj) {
  $reason = switch ($Status) { 200 {'OK'} 201 {'Created'} 204 {'No Content'} 400 {'Bad Request'} 401 {'Unauthorized'} 403 {'Forbidden'} 404 {'Not Found'} 409 {'Conflict'} 500 {'Internal Server Error'} 501 {'Not Implemented'} default {'OK'} }
  $clean = Unwrap-Ps $Obj
  $bodyBytes = if ($Status -eq 204) { [byte[]]@() } else { [System.Text.Encoding]::UTF8.GetBytes($Serializer.Serialize($clean)) }
  $hdr = "HTTP/1.1 $Status $reason`r`nContent-Type: application/json; charset=utf-8`r`nCache-Control: no-store`r`nAccess-Control-Allow-Origin: *`r`nAccess-Control-Allow-Headers: Content-Type, Authorization`r`nAccess-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS`r`nContent-Length: $($bodyBytes.Length)`r`nConnection: close`r`n`r`n"
  $hdrBytes = [System.Text.Encoding]::ASCII.GetBytes($hdr)
  $Stream.Write($hdrBytes, 0, $hdrBytes.Length)
  if ($bodyBytes.Length -gt 0) { $Stream.Write($bodyBytes, 0, $bodyBytes.Length) }
  $Stream.Flush()
}

function Read-JsonBody($Req) {
  if (-not $Req.BodyText) { return @{} }
  return $Serializer.DeserializeObject($Req.BodyText)
}

$MimeMap = @{
  '.html'='text/html; charset=utf-8'; '.css'='text/css; charset=utf-8'; '.js'='application/javascript; charset=utf-8'
  '.json'='application/json; charset=utf-8'; '.png'='image/png'; '.jpg'='image/jpeg'; '.jpeg'='image/jpeg'
  '.webp'='image/webp'; '.svg'='image/svg+xml'; '.ico'='image/x-icon'; '.webm'='audio/webm'; '.pdf'='application/pdf'
}

function Serve-File($Stream, [string]$Path, $Req) {
  if (-not (Test-Path $Path -PathType Leaf)) {
    $hdr = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 404 Not Found`r`nContent-Length: 9`r`nConnection: close`r`n`r`nNot found")
    $Stream.Write($hdr, 0, $hdr.Length); $Stream.Flush(); return
  }
  $fi = [System.IO.FileInfo]::new($Path)
  $mtime = $fi.LastWriteTimeUtc.Ticks
  $etag = "`"$($fi.Length)-$mtime`""
  $ext = $fi.Extension.ToLower()
  $cc = if ($ext -eq '.html') { 'no-cache' } elseif ($ext -in @('.jpg','.jpeg','.png','.webp','.svg','.ico')) { 'public, max-age=86400' } else { 'public, max-age=3600' }

  $inm = $null
  if ($Req -and $Req.Headers) {
    foreach ($hk in $Req.Headers.Keys) { if ($hk.ToLower() -eq 'if-none-match') { $inm = $Req.Headers[$hk]; break } }
  }
  if ($inm -eq $etag) {
    $hdr = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 304 Not Modified`r`nETag: $etag`r`nCache-Control: $cc`r`nConnection: close`r`n`r`n")
    $Stream.Write($hdr, 0, $hdr.Length); $Stream.Flush(); return
  }

  $entry = $global:FileCache[$Path]
  if (-not $entry -or $entry.Mtime -ne $mtime) {
    $ct = if ($MimeMap.ContainsKey($ext)) { $MimeMap[$ext] } else { 'application/octet-stream' }
    $bytes = [System.IO.File]::ReadAllBytes($Path)
    $entry = @{ Bytes=$bytes; Ct=$ct; Mtime=$mtime; Etag=$etag }
    $global:FileCache[$Path] = $entry
  }
  $hdr = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nContent-Type: $($entry.Ct)`r`nCache-Control: $cc`r`nETag: $etag`r`nContent-Length: $($entry.Bytes.Length)`r`nConnection: close`r`n`r`n")
  $Stream.Write($hdr, 0, $hdr.Length)
  if ($entry.Bytes.Length -gt 0) { $Stream.Write($entry.Bytes, 0, $entry.Bytes.Length) }
  $Stream.Flush()
}

function Read-HttpRequest($Stream) {
  $ms = New-Object System.IO.MemoryStream
  $buf = New-Object byte[] 32768
  $headerEnd = -1
  $scanFrom = 0
  while ($headerEnd -lt 0) {
    $read = $Stream.Read($buf, 0, $buf.Length)
    if ($read -le 0) { return $null }
    $ms.Write($buf, 0, $read)
    $arr = $ms.GetBuffer()
    $len = [int]$ms.Length
    for ($i = $scanFrom; $i -le $len - 4; $i++) {
      if ($arr[$i] -eq 13 -and $arr[$i+1] -eq 10 -and $arr[$i+2] -eq 13 -and $arr[$i+3] -eq 10) {
        $headerEnd = $i; break
      }
    }
    $scanFrom = [Math]::Max(0, $len - 3)
    if ($len -gt 65536) { return $null }
  }
  $all = $ms.GetBuffer()
  $allLen = [int]$ms.Length
  $hdrText = [System.Text.Encoding]::ASCII.GetString($all, 0, $headerEnd)
  $lines = $hdrText -split "`r`n"
  $reqLine = $lines[0].Split(' ')
  if ($reqLine.Length -lt 2) { return $null }
  $method = $reqLine[0].ToUpper()
  $rawTarget = $reqLine[1]
  $qIdx = $rawTarget.IndexOf('?')
  $pathPart = if ($qIdx -ge 0) { $rawTarget.Substring(0, $qIdx) } else { $rawTarget }
  $qsPart = if ($qIdx -ge 0) { $rawTarget.Substring($qIdx + 1) } else { '' }
  $qs = @{}
  if ($qsPart) {
    foreach ($pair in $qsPart.Split('&')) {
      $kv = $pair.Split('=', 2)
      if ($kv[0]) { $qs[[Uri]::UnescapeDataString($kv[0])] = $(if ($kv.Length -gt 1) { [Uri]::UnescapeDataString($kv[1].Replace('+',' ')) } else { '' }) }
    }
  }
  $headers = @{}
  for ($j = 1; $j -lt $lines.Length; $j++) {
    $ci = $lines[$j].IndexOf(':')
    if ($ci -gt 0) { $headers[$lines[$j].Substring(0, $ci).Trim()] = $lines[$j].Substring($ci + 1).Trim() }
  }
  $contentLen = 0
  foreach ($hk in $headers.Keys) { if ($hk.ToLower() -eq 'content-length') { $contentLen = [int]$headers[$hk] } }
  $bodyStart = $headerEnd + 4
  $haveBytes = $allLen - $bodyStart
  $bodyMs = New-Object System.IO.MemoryStream
  if ($haveBytes -gt 0) { $bodyMs.Write($all, $bodyStart, $haveBytes) }
  while ($bodyMs.Length -lt $contentLen) {
    $r = $Stream.Read($buf, 0, [Math]::Min($buf.Length, $contentLen - [int]$bodyMs.Length))
    if ($r -le 0) { break }
    $bodyMs.Write($buf, 0, $r)
  }
  $bodyText = if ($bodyMs.Length -gt 0) { [System.Text.Encoding]::UTF8.GetString($bodyMs.ToArray()) } else { '' }
  return [PSCustomObject]@{ Method=$method; Path=[Uri]::UnescapeDataString($pathPart); Query=$qs; Headers=$headers; BodyText=$bodyText }
}

function Find-ById([string]$Col, [string]$Id) {
  foreach ($x in $global:DB[$Col]) { if ($x['id'] -eq $Id) { return $x } }
  return $null
}

function Find-Founder {
  foreach ($u in $global:DB['users']) { if (Is-Founder $u) { return $u } }
  return $null
}

$Server = New-Object PffHttpServer ($Port, $PublicDir, $UploadDir)
$Server.Start()
$Prefix = "http://localhost:$Port/"

Write-Host ""
Write-Host "  * PassionforFashionbySanjukta API & Web Platform (Multi-Threaded C# + PowerShell)"
Write-Host "  * Running at $Prefix"
Write-Host "  * Payment Mode: sandbox (never fakes live charges)"
Write-Host "  * Database: $DbPath"
Write-Host ""

try {
  while ($true) {
    $item = $Server.ApiQueue.Take()
    $res = $item.Stream
    try {
      $method = $item.Method
      $path = $item.Path
      $qs = @{}
      if ($item.Query) {
        foreach ($pair in $item.Query.Split('&')) {
          $kv = $pair.Split('=', 2)
          if ($kv[0]) { $qs[[Uri]::UnescapeDataString($kv[0])] = $(if ($kv.Length -gt 1) { [Uri]::UnescapeDataString($kv[1].Replace('+',' ')) } else { '' }) }
        }
      }
      $headers = @{}
      $hLines = $item.HeadersRaw -split "`r`n"
      for ($j = 1; $j -lt $hLines.Length; $j++) {
        $ci = $hLines[$j].IndexOf(':')
        if ($ci -gt 0) { $headers[$hLines[$j].Substring(0, $ci).Trim()] = $hLines[$j].Substring($ci + 1).Trim() }
      }
      $req = [PSCustomObject]@{ Method=$method; Path=$path; Query=$qs; Headers=$headers; BodyText=$item.BodyText }

      if ($method -eq 'OPTIONS') { Send-Json $res 204 @{}; continue }

      if (-not $path.StartsWith('/api/')) {
        if ($path.StartsWith('/uploads/')) {
          $fname = [System.IO.Path]::GetFileName($path)
          Serve-File $res (Join-Path $UploadDir $fname) $req
          continue
        }
        $rel = if ($path -eq '/') { 'index.html' } else { $path.TrimStart('/').Replace('/', '\') }
        $candidate = Join-Path $PublicDir $rel
        if (Test-Path $candidate -PathType Leaf) { Serve-File $res $candidate $req }
        else { Serve-File $res (Join-Path $PublicDir 'index.html') $req }
        continue
      }

      # -------- API ROUTES --------
      $user = Get-AuthUser $req

      if ($path -eq '/api/bootstrap' -and $method -eq 'GET') {
        if ($null -eq $global:BootstrapCache) {
          $sampleLb = @($global:DB['lookbooks'] | Where-Object { $_['is_public_sample'] -and $_['is_published'] })
          $sampleCols = @($global:DB['lookbook_collections'] | Where-Object { $_['is_public_sample'] })
          $pubRevs = @($global:DB['reviews'] | Where-Object { $_['is_published'] } | ForEach-Object { @{ id=$_['id']; author_name=$_['author_name']; country=$_['country']; rating=$_['rating']; public_review=$_['public_review']; created_at=$_['created_at'] } })
          $svcs = @($global:DB['services'] | Where-Object { $_['is_active'] })
          $plans = @($global:DB['plans'] | Where-Object { $_['is_active'] })
          $bObj = Unwrap-Ps @{
            app = @{ name='PassionforFashionbySanjukta'; tagline='Your wardrobe. Your style. Your confidence.'; payment_mode='sandbox' }
            integrations = @{ razorpay=$false; stripe=$false; remove_bg_api=$false; google_oauth=$false; apple_oauth=$false; otp_sms=$false; email=$false }
            currencies = @($global:DB['currencies'] | Where-Object { $_['is_active'] })
            countries = @($global:DB['countries'] | Where-Object { $_['is_active'] })
            services = $svcs; plans = $plans; sample_lookbooks = $sampleLb; sample_collections = $sampleCols
            published_reviews = $pubRevs; availability = $global:DB['availability']; cms = $global:DB['cms']
          }
          $global:BootstrapCache = [System.Text.Encoding]::UTF8.GetBytes($Serializer.Serialize($bObj))
        }
        $hdr = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nContent-Type: application/json; charset=utf-8`r`nCache-Control: no-store`r`nAccess-Control-Allow-Origin: *`r`nContent-Length: $($global:BootstrapCache.Length)`r`nConnection: close`r`n`r`n")
        $res.Write($hdr, 0, $hdr.Length)
        $res.Write($global:BootstrapCache, 0, $global:BootstrapCache.Length)
        $res.Flush()
        continue
      }

      if ($path -eq '/api/auth/register' -and $method -eq 'POST') {
        $b = Read-JsonBody $req
        $name = ([string]$b['name']).Trim()
        $email = ([string]$b['email']).Trim().ToLower()
        $phone = ([string]$b['phone']).Trim()
        if (-not $name) { Send-Json $res 400 @{ error='Name is required.' }; continue }
        if (-not $email -and -not $phone) { Send-Json $res 400 @{ error='Email or phone is required.' }; continue }
        if ($email) {
          $dup = $global:DB['users'] | Where-Object { $_['email'] -eq $email -and -not $_['deleted_at'] }
          if ($dup) { Send-Json $res 409 @{ error='An account with this email already exists.' }; continue }
        }
        $pw = [string]$b['password']
        if ($pw.Length -lt 6) { Send-Json $res 400 @{ error='Password must be at least 6 characters.' }; continue }
        $salt = [Guid]::NewGuid().ToString('N').Substring(0, 12)
        $cc = if ($b['country_code']) { [string]$b['country_code'] } else { 'IN' }
        $cur = if ($b['preferred_currency']) { [string]$b['preferred_currency'] } else { ($global:DB['countries'] | Where-Object { $_['code'] -eq $cc } | Select-Object -First 1)['default_currency'] }
        if (-not $cur) { $cur = 'INR' }
        $nu = @{
          id = New-Uid 'u'; role = 'customer'; email = $(if ($email) { $email } else { $null }); phone = $(if ($phone) { $phone } else { $null })
          password_salt = $salt; password_hash = (Get-PasswordHash $pw $salt); auth_providers = @('email'); is_verified = $true
          name = $name; country_code = $cc; preferred_currency = $cur; preferred_language = $(if ($b['preferred_language']) { $b['preferred_language'] } else { 'en' })
          timezone = 'Asia/Kolkata'; date_of_birth = $b['date_of_birth']; guardian_consent = [bool]$b['guardian_consent']; guardian_contact = [string]$b['guardian_contact']
          marketing_photo_consent = $false; referral_code = ('STYLE-' + [Guid]::NewGuid().ToString('N').Substring(0,4).ToUpper())
          style_preferences = @{}; lifestyle_notes = [string]$b['lifestyle_notes']; created_at = (Get-Date).ToUniversalTime().ToString('o')
        }
        Add-ListItem 'users' $nu
        Add-Notification $nu['id'] 'account' 'Welcome to PassionforFashionbySanjukta' 'Your personal wardrobe and style studio are private by default.' 'overview'
        $f = Find-Founder; if ($f) { Add-Notification $f['id'] 'customer' 'New customer registered' "$name ($cc) joined." 'founder-customers' }
        Save-DB
        $tok = New-HmacToken @{ sub=$nu['id']; role=$nu['role'] }
        Send-Json $res 201 @{ token=$tok; user=(Safe-User $nu); subscription=$null }
        continue
      }

      if ($path -eq '/api/auth/login' -and $method -eq 'POST') {
        $b = Read-JsonBody $req
        $idStr = ([string]($b['email'] + $b['identifier'])).Trim().ToLower()
        $idDigits = $idStr -replace '[^\d]', ''
        $found = $null
        foreach ($u in $global:DB['users']) {
          if ($u['deleted_at']) { continue }
          $emailMatch = $u['email'] -and ([string]$u['email']).ToLower() -eq $idStr
          $phoneDigits = if ($u['phone']) { ([string]$u['phone']) -replace '[^\d]', '' } else { '' }
          $phoneMatch = $idDigits.Length -ge 7 -and $phoneDigits -and ($phoneDigits -eq $idDigits -or $phoneDigits.EndsWith($idDigits))
          if ($emailMatch -or $phoneMatch) { $found = $u; break }
        }
        if (-not $found -or $found['password_hash'] -ne (Get-PasswordHash ([string]$b['password']) ([string]$found['password_salt']))) {
          Send-Json $res 401 @{ error='Invalid credentials.' }; continue
        }
        $tok = New-HmacToken @{ sub=$found['id']; role=$found['role'] }
        Send-Json $res 200 @{ token=$tok; user=(Safe-User $found); subscription=(Get-ActiveSub $found['id']) }
        continue
      }

      if ($path -eq '/api/auth/provider-notice' -and $method -eq 'POST') {
        Send-Json $res 501 @{ configured=$false; message='External OAuth / SMS OTP / Email credentials are not configured in this local environment. See docs/SETUP_AND_CREDENTIALS.md.' }
        continue
      }

      if ($null -eq $user) { Send-Json $res 401 @{ error='Please sign in to access this resource.' }; continue }

      if ($path -eq '/api/auth/me' -and $method -eq 'GET') {
        $subs = @($global:DB['subscriptions'] | Where-Object { $_['user_id'] -eq $user['id'] })
        Send-Json $res 200 @{ user=(Safe-User $user); subscription=(Get-ActiveSub $user['id']); subscriptions=$subs }
        continue
      }

      if ($path -eq '/api/profile' -and ($method -eq 'PUT' -or $method -eq 'PATCH')) {
        $b = Read-JsonBody $req
        foreach ($k in @('name','phone','country_code','preferred_currency','preferred_language','timezone','style_preferences','lifestyle_notes','date_of_birth','guardian_consent','guardian_contact')) {
          if ($b.ContainsKey($k)) { $user[$k] = $b[$k] }
        }
        if ($b.ContainsKey('marketing_photo_consent')) {
          $user['marketing_photo_consent'] = [bool]$b['marketing_photo_consent']
          $user['marketing_consent_at'] = (Get-Date).ToUniversalTime().ToString('o')
        }
        Save-DB
        Send-Json $res 200 @{ user=(Safe-User $user) }
        continue
      }

      if ($path -eq '/api/account/export' -and $method -eq 'GET') {
        Send-Json $res 200 @{
          exported_at=(Get-Date).ToUniversalTime().ToString('o'); profile=(Safe-User $user)
          wardrobe_items=@($global:DB['wardrobe_items'] | Where-Object { $_['user_id'] -eq $user['id'] })
          styling_requests=@($global:DB['styling_requests'] | Where-Object { $_['user_id'] -eq $user['id'] })
          lookbooks=@($global:DB['lookbooks'] | Where-Object { $_['customer_id'] -eq $user['id'] })
        }
        continue
      }

      if ($path -eq '/api/account' -and $method -eq 'DELETE') {
        if (Is-Founder $user) { Send-Json $res 400 @{ error='Founder account cannot be deleted here.' }; continue }
        $user['deleted_at'] = (Get-Date).ToUniversalTime().ToString('o')
        $user['name'] = 'Deleted Account'; $user['email'] = "deleted-$($user['id'])@redacted.local"
        $global:DB['wardrobe_items'] = @($global:DB['wardrobe_items'] | Where-Object { $_['user_id'] -ne $user['id'] })
        Save-DB
        Send-Json $res 200 @{ deleted=$true }
        continue
      }

      # Style Discovery
      if ($path -eq '/api/style-profile' -and $method -eq 'GET') {
        $tid = if ((Is-Founder $user) -and $qs['user_id']) { $qs['user_id'] } else { $user['id'] }
        $sp = $global:DB['style_profiles'] | Where-Object { $_['user_id'] -eq $tid } | Select-Object -First 1
        Send-Json $res 200 @{ profile=$sp }; continue
      }
      if ($path -eq '/api/style-profile' -and $method -eq 'PUT') {
        $b = Read-JsonBody $req
        $up = @()
        if ($b['inspiration_uploads']) { foreach ($d in $b['inspiration_uploads']) { $u = Save-DataUrl ([string]$d) 'inspo'; if ($u) { $up += $u } } }
        $rec = @{ user_id=$user['id']; aesthetics=$b['aesthetics']; preferred_colors=$b['preferred_colors']; avoided_colors=$b['avoided_colors']; preferred_silhouettes=$b['preferred_silhouettes']; comfort_preferences=$b['comfort_preferences']; lifestyle_needs=$b['lifestyle_needs']; budget_comfort=[string]$b['budget_comfort']; needs_founder_help=[bool]$b['needs_founder_help']; notes=[string]$b['notes']; inspiration_urls=@(@($b['inspiration_urls']) + $up | Where-Object { $_ }); completed_at=(Get-Date).ToUniversalTime().ToString('o') }
        $global:DB['style_profiles'] = @($global:DB['style_profiles'] | Where-Object { $_['user_id'] -ne $user['id'] })
        Add-ListItem 'style_profiles' $rec
        Save-DB; Send-Json $res 200 @{ profile=$rec }; continue
      }

      # Wardrobe
      if ($path -eq '/api/wardrobe/collections' -and $method -eq 'GET') {
        $tid = if ((Is-Founder $user) -and $qs['user_id']) { $qs['user_id'] } else { $user['id'] }
        $sub = Get-ActiveSub $tid
        $lim = if (Is-Founder $user) { 999 } elseif ($sub) { [int]$sub['collection_limit'] } else { 2 }
        Send-Json $res 200 @{ collections=@($global:DB['wardrobe_collections'] | Where-Object { $_['user_id'] -eq $tid }); collection_limit=$lim }; continue
      }
      if ($path -eq '/api/wardrobe/collections' -and $method -eq 'POST') {
        $b = Read-JsonBody $req
        $sub = Get-ActiveSub $user['id']
        $lim = if ($sub) { [int]$sub['collection_limit'] } else { 2 }
        $cur = @($global:DB['wardrobe_collections'] | Where-Object { $_['user_id'] -eq $user['id'] })
        if ($cur.Count -ge $lim) { Send-Json $res 403 @{ error="Your current plan allows up to $lim collections. Recharge to unlock more." }; continue }
        $col = @{ id=New-Uid 'wc'; user_id=$user['id']; name=([string]$b['name']).Trim(); description=[string]$b['description']; season=([string]$b['season']); occasion=([string]$b['occasion']); sort_order=($cur.Count+1) }
        Add-ListItem 'wardrobe_collections' $col; Save-DB; Send-Json $res 201 @{ collection=$col }; continue
      }
      if ($path.StartsWith('/api/wardrobe/collections/') -and $method -eq 'DELETE') {
        $cid = $path.Split('/')[-1]
        $c = Find-ById 'wardrobe_collections' $cid
        if (-not $c -or ($c['user_id'] -ne $user['id'] -and -not (Is-Founder $user))) { Send-Json $res 404 @{ error='Not found' }; continue }
        $global:DB['wardrobe_collections'] = @($global:DB['wardrobe_collections'] | Where-Object { $_['id'] -ne $cid })
        Save-DB; Send-Json $res 200 @{ deleted=$true }; continue
      }
      if ($path -eq '/api/wardrobe/items' -and $method -eq 'GET') {
        $tid = if ((Is-Founder $user) -and $qs['user_id']) { $qs['user_id'] } else { $user['id'] }
        $items = @($global:DB['wardrobe_items'] | Where-Object { $_['user_id'] -eq $tid })
        if ($qs['category'] -and $qs['category'] -ne 'All') { $items = @($items | Where-Object { $_['category'] -eq $qs['category'] }) }
        if ($qs['season'] -and $qs['season'] -ne 'All') { $items = @($items | Where-Object { $_['season'] -eq $qs['season'] }) }
        if ($qs['occasion'] -and $qs['occasion'] -ne 'All') { $items = @($items | Where-Object { $_['occasion'] -eq $qs['occasion'] }) }
        if ($qs['collection_id'] -and $qs['collection_id'] -ne 'All') { $items = @($items | Where-Object { $_['collection_id'] -eq $qs['collection_id'] }) }
        if ($qs['favourites'] -eq 'true') { $items = @($items | Where-Object { $_['is_favourite'] }) }
        if ($qs['q']) { $q = $qs['q'].ToLower(); $items = @($items | Where-Object { (([string]$_['title'])+' '+([string]$_['brand'])+' '+([string]$_['color'])+' '+([string]$_['category'])).ToLower().Contains($q) }) }
        Send-Json $res 200 @{ items=$items }; continue
      }
      if ($path -eq '/api/wardrobe/items' -and $method -eq 'POST') {
        $b = Read-JsonBody $req
        $img = if ($b['image_data']) { Save-DataUrl ([string]$b['image_data']) 'garment' } else { [string]$b['image_url'] }
        if (-not $img) { Send-Json $res 400 @{ error='Please upload a garment photograph.' }; continue }
        $it = @{ id=New-Uid 'wi'; user_id=$user['id']; collection_id=$b['collection_id']; title=([string]$b['title']).Trim(); category=$(if ($b['category']) { $b['category'] } else { 'Other clothing' }); brand=[string]$b['brand']; color=[string]$b['color']; fabric=[string]$b['fabric']; season=$(if ($b['season']) { $b['season'] } else { 'All-season' }); occasion=$(if ($b['occasion']) { $b['occasion'] } else { 'Everyday' }); image_url=$img; is_favourite=[bool]$b['is_favourite']; notes=[string]$b['notes']; created_at=(Get-Date).ToUniversalTime().ToString('o') }
        Add-ListItem 'wardrobe_items' $it; Save-DB; Send-Json $res 201 @{ item=$it }; continue
      }
      if ($path.StartsWith('/api/wardrobe/items/') -and ($method -eq 'PUT' -or $method -eq 'PATCH')) {
        $id = $path.Split('/')[-1]; $it = Find-ById 'wardrobe_items' $id
        if (-not $it -or ($it['user_id'] -ne $user['id'] -and -not (Is-Founder $user))) { Send-Json $res 404 @{ error='Not found' }; continue }
        $b = Read-JsonBody $req
        foreach ($k in @('title','category','brand','color','fabric','season','occasion','collection_id','is_favourite','notes')) { if ($b.ContainsKey($k)) { $it[$k] = $b[$k] } }
        Save-DB; Send-Json $res 200 @{ item=$it }; continue
      }
      if ($path.StartsWith('/api/wardrobe/items/') -and $method -eq 'DELETE') {
        $id = $path.Split('/')[-1]; $it = Find-ById 'wardrobe_items' $id
        if (-not $it -or ($it['user_id'] -ne $user['id'] -and -not (Is-Founder $user))) { Send-Json $res 404 @{ error='Not found' }; continue }
        $global:DB['wardrobe_items'] = @($global:DB['wardrobe_items'] | Where-Object { $_['id'] -ne $id })
        Save-DB; Send-Json $res 200 @{ deleted=$true }; continue
      }

      # Requests
      if ($path -eq '/api/requests' -and $method -eq 'GET') {
        $list = if (Is-Founder $user) { $global:DB['styling_requests'] } else { @($global:DB['styling_requests'] | Where-Object { $_['user_id'] -eq $user['id'] }) }
        $enr = @($list | ForEach-Object {
          $cu = Find-ById 'users' $_['user_id']; $sv = Find-ById 'services' $_['service_id']
          $copy = @{}; foreach ($k in $_.Keys) { $copy[$k] = $_[$k] }
          $copy['customer_name'] = if ($cu) { $cu['name'] } else { 'Customer' }
          $copy['customer_country'] = if ($cu) { $cu['country_code'] } else { '' }
          $copy['service_name'] = if ($sv) { $sv['name'] } else { 'Styling Service' }
          $copy
        })
        Send-Json $res 200 @{ requests=$enr }; continue
      }
      if ($path -eq '/api/requests' -and $method -eq 'POST') {
        $b = Read-JsonBody $req; $sub = Get-ActiveSub $user['id']
        if (-not (Is-Founder $user)) {
          if (-not $sub) { Send-Json $res 403 @{ error='An active recharge plan is required to submit a new styling request. Previous lookbooks remain accessible.' }; continue }
          if ([int]$sub['requests_used'] -ge [int]$sub['request_limit']) { Send-Json $res 403 @{ error='Request limit reached on current plan. Recharge to continue.' }; continue }
        }
        $pri = if ($b['priority'] -in @('standard','priority','express')) { $b['priority'] } else { 'standard' }
        $due = Compute-DueDate $pri
        $inspo = @(); if ($b['inspiration_uploads']) { foreach ($d in $b['inspiration_uploads']) { $u = Save-DataUrl ([string]$d) 'req'; if ($u) { $inspo += $u } } }
        $r = @{ id=New-Uid 'req'; user_id=$user['id']; service_id=$b['service_id']; subscription_id=$(if ($sub) { $sub['id'] } else { $null }); title=([string]$b['title']).Trim(); occasion=[string]$b['occasion']; location=[string]$b['location']; weather=[string]$b['weather']; budget=[string]$b['budget']; dress_code=[string]$b['dress_code']; comfort_preferences=[string]$b['comfort_preferences']; requirements=[string]$b['requirements']; inspiration_urls=$inspo; comments=[string]$b['comments']; priority=$pri; scheduled_due_date=$due; revisions_used=0; revision_notes=@(); status='Submitted'; founder_notes=''; created_at=(Get-Date).ToUniversalTime().ToString('o'); updated_at=(Get-Date).ToUniversalTime().ToString('o') }
        Add-ListItem 'styling_requests' $r
        if ($sub) { $sub['requests_used'] = [int]$sub['requests_used'] + 1 }
        $conv = @{ id=New-Uid 'conv'; customer_id=$user['id']; request_id=$r['id']; subject=$r['title']; updated_at=(Get-Date).ToUniversalTime().ToString('o') }
        Add-ListItem 'conversations' $conv
        Add-ListItem 'messages' @{ id=New-Uid 'msg'; conversation_id=$conv['id']; sender_id=$user['id']; sender_role='customer'; message_type='text'; body="New styling request: $($r['title']) ($($r['occasion'])). $($r['requirements'])"; is_read=$false; created_at=(Get-Date).ToUniversalTime().ToString('o') }
        $f = Find-Founder; if ($f) { Add-Notification $f['id'] 'request' 'New Styling Request' "$($user['name']) submitted '$($r['title'])'." 'founder-requests' }
        Add-Notification $user['id'] 'request' 'Request received' "Estimated delivery: $due." 'requests'
        Save-DB; Send-Json $res 201 @{ request=$r; conversation_id=$conv['id'] }; continue
      }
      if ($path.StartsWith('/api/requests/') -and $method -eq 'PATCH') {
        $id = $path.Split('/')[-1]; $r = Find-ById 'styling_requests' $id
        if (-not $r -or ($r['user_id'] -ne $user['id'] -and -not (Is-Founder $user))) { Send-Json $res 404 @{ error='Not found' }; continue }
        $b = Read-JsonBody $req
        if (Is-Founder $user) {
          foreach ($k in @('status','founder_notes','scheduled_due_date','priority')) { if ($b.ContainsKey($k)) { $r[$k] = $b[$k] } }
          Add-Notification $r['user_id'] 'request' "Request updated: $($r['status'])" "'$($r['title'])' is now $($r['status'])." 'requests'
        } else {
          if ($b['action'] -eq 'request_revision') {
            $r['revisions_used'] = [int]$r['revisions_used'] + 1; $r['status'] = 'Revision Requested'
            $r['revision_notes'] = @(@($r['revision_notes']) + @{ note=[string]$b['note']; at=(Get-Date).ToUniversalTime().ToString('o') })
          } elseif ($b['action'] -eq 'cancel') { $r['status'] = 'Cancelled' }
        }
        $r['updated_at'] = (Get-Date).ToUniversalTime().ToString('o')
        Save-DB; Send-Json $res 200 @{ request=$r }; continue
      }

      # Studio Boards
      if ($path -eq '/api/studio/boards' -and $method -eq 'GET') {
        if (-not (Is-Founder $user)) { Send-Json $res 403 @{ error='Founder only' }; continue }
        Send-Json $res 200 @{ boards=$global:DB['studio_boards'] }; continue
      }
      if ($path -eq '/api/studio/boards' -and $method -eq 'POST') {
        if (-not (Is-Founder $user)) { Send-Json $res 403 @{ error='Founder only' }; continue }
        $b = Read-JsonBody $req
        $exp = if ($b['exported_data']) { Save-DataUrl ([string]$b['exported_data']) 'board' } else { $b['exported_url'] }
        $id = if ($b['id']) { [string]$b['id'] } else { New-Uid 'brd' }
        $brd = @{ id=$id; request_id=$b['request_id']; customer_id=$b['customer_id']; title=[string]$b['title']; canvas_bg=$(if ($b['canvas_bg']) { $b['canvas_bg'] } else { '#F7F4EE' }); template_name=[string]$b['template_name']; layers_json=$b['layers_json']; exported_url=$exp; is_external=[bool]$b['is_external']; status=$(if ($b['status']) { $b['status'] } else { 'draft' }); updated_at=(Get-Date).ToUniversalTime().ToString('o') }
        $global:DB['studio_boards'] = @($global:DB['studio_boards'] | Where-Object { $_['id'] -ne $id })
        Add-ListItem 'studio_boards' $brd; Save-DB; Send-Json $res 200 @{ board=$brd }; continue
      }
      if ($path.StartsWith('/api/studio/boards/') -and $method -eq 'DELETE') {
        if (-not (Is-Founder $user)) { Send-Json $res 403 @{ error='Founder only' }; continue }
        $id = $path.Split('/')[-1]
        $global:DB['studio_boards'] = @($global:DB['studio_boards'] | Where-Object { $_['id'] -ne $id })
        Save-DB; Send-Json $res 200 @{ deleted=$true }; continue
      }

      # Lookbooks
      if ($path -eq '/api/lookbooks' -and $method -eq 'GET') {
        $lbs = if (Is-Founder $user) { $global:DB['lookbooks'] } else { @($global:DB['lookbooks'] | Where-Object { $_['customer_id'] -eq $user['id'] -or ($_['is_public_sample'] -and $_['is_published']) }) }
        $cols = if (Is-Founder $user) { $global:DB['lookbook_collections'] } else { @($global:DB['lookbook_collections'] | Where-Object { $_['customer_id'] -eq $user['id'] -or $_['is_public_sample'] }) }
        Send-Json $res 200 @{ lookbooks=$lbs; collections=$cols }; continue
      }
      if ($path -eq '/api/lookbooks' -and $method -eq 'POST') {
        if (-not (Is-Founder $user)) { Send-Json $res 403 @{ error='Founder only' }; continue }
        $b = Read-JsonBody $req
        $colUrl = if ($b['collage_data']) { Save-DataUrl ([string]$b['collage_data']) 'lookbook' } else { [string]$b['collage_url'] }
        $lb = @{ id=New-Uid 'lb'; collection_id=$b['collection_id']; request_id=$b['request_id']; customer_id=$(if ($b['is_public_sample']) { $null } else { $b['customer_id'] }); title=[string]$b['title']; collage_url=$colUrl; garments=@($b['garments']); styling_instructions=[string]$b['styling_instructions']; footwear_suggestions=[string]$b['footwear_suggestions']; accessory_suggestions=[string]$b['accessory_suggestions']; finishing_suggestions=[string]$b['finishing_suggestions']; founder_comments=[string]$b['founder_comments']; reference_urls=@(); shopping_links=@($b['shopping_links']); is_favourited=$false; is_saved=$false; is_published=$true; is_public_sample=[bool]$b['is_public_sample']; created_at=(Get-Date).ToUniversalTime().ToString('o') }
        Add-ListItem 'lookbooks' $lb
        if ($lb['customer_id']) { Add-Notification $lb['customer_id'] 'lookbook' 'New lookbook ready!' "Sanjukta published '$($lb['title'])'." 'lookbooks' }
        if ($lb['request_id']) { $rq = Find-ById 'styling_requests' $lb['request_id']; if ($rq) { $rq['status'] = 'Completed' } }
        Save-DB; Send-Json $res 201 @{ lookbook=$lb }; continue
      }
      if ($path -eq '/api/lookbooks/collections' -and $method -eq 'POST') {
        $b = Read-JsonBody $req
        $c = @{ id=New-Uid 'lbc'; customer_id=$(if ((Is-Founder $user) -and $b['is_public_sample']) { $null } else { $user['id'] }); name=[string]$b['name']; description=[string]$b['description']; is_public_sample=[bool]((Is-Founder $user) -and $b['is_public_sample']) }
        Add-ListItem 'lookbook_collections' $c; Save-DB; Send-Json $res 201 @{ collection=$c }; continue
      }
      if ($path.StartsWith('/api/lookbooks/') -and $method -eq 'PATCH') {
        $id = $path.Split('/')[-1]; $lb = Find-ById 'lookbooks' $id
        if (-not $lb) { Send-Json $res 404 @{ error='Not found' }; continue }
        $b = Read-JsonBody $req
        if ($b.ContainsKey('is_favourited')) { $lb['is_favourited'] = [bool]$b['is_favourited'] }
        if ($b.ContainsKey('is_saved')) { $lb['is_saved'] = [bool]$b['is_saved'] }
        Save-DB; Send-Json $res 200 @{ lookbook=$lb }; continue
      }

      # Conversations & Messages
      if ($path -eq '/api/conversations' -and $method -eq 'GET') {
        $list = if (Is-Founder $user) { $global:DB['conversations'] } else { @($global:DB['conversations'] | Where-Object { $_['customer_id'] -eq $user['id'] }) }
        $enr = @($list | ForEach-Object {
          $c = $_; $cu = Find-ById 'users' $c['customer_id']
          $msgs = @($global:DB['messages'] | Where-Object { $_['conversation_id'] -eq $c['id'] })
          $unread = @($msgs | Where-Object { $_['sender_id'] -ne $user['id'] -and -not $_['is_read'] }).Count
          @{ id=$c['id']; customer_id=$c['customer_id']; request_id=$c['request_id']; subject=$c['subject']; updated_at=$c['updated_at']; customer_name=$(if ($cu) { $cu['name'] } else { 'Customer' }); unread=$unread; last_message=$(if ($msgs.Count -gt 0) { $msgs[-1] } else { $null }) }
        })
        Send-Json $res 200 @{ conversations=$enr }; continue
      }
      if ($path -eq '/api/conversations' -and $method -eq 'POST') {
        $b = Read-JsonBody $req
        $cid = if (Is-Founder $user) { [string]$b['customer_id'] } else { $user['id'] }
        $conv = @{ id=New-Uid 'conv'; customer_id=$cid; request_id=$b['request_id']; subject=$(if ($b['subject']) { [string]$b['subject'] } else { 'Personal Styling Chat' }); updated_at=(Get-Date).ToUniversalTime().ToString('o') }
        Add-ListItem 'conversations' $conv; Save-DB; Send-Json $res 201 @{ conversation=$conv }; continue
      }
      if ($path -match '^/api/conversations/([^/]+)/messages$' -and $method -eq 'GET') {
        $cid = $Matches[1]; $conv = Find-ById 'conversations' $cid
        if (-not $conv -or ($conv['customer_id'] -ne $user['id'] -and -not (Is-Founder $user))) { Send-Json $res 403 @{ error='Forbidden' }; continue }
        $msgs = @($global:DB['messages'] | Where-Object { $_['conversation_id'] -eq $cid })
        $ch = $false; foreach ($m in $msgs) { if ($m['sender_id'] -ne $user['id'] -and -not $m['is_read']) { $m['is_read'] = $true; $ch = $true } }
        if ($ch) { Save-DB }
        Send-Json $res 200 @{ messages=$msgs }; continue
      }
      if ($path -match '^/api/conversations/([^/]+)/messages$' -and $method -eq 'POST') {
        $cid = $Matches[1]; $conv = Find-ById 'conversations' $cid
        if (-not $conv -or ($conv['customer_id'] -ne $user['id'] -and -not (Is-Founder $user))) { Send-Json $res 403 @{ error='Forbidden' }; continue }
        $b = Read-JsonBody $req
        $att = if ($b['attachment_data']) { Save-DataUrl ([string]$b['attachment_data']) 'msg' } else { $null }
        $m = @{ id=New-Uid 'msg'; conversation_id=$cid; sender_id=$user['id']; sender_role=$user['role']; message_type=$(if ($b['message_type']) { $b['message_type'] } else { 'text' }); body=[string]$b['body']; attachment_url=$att; attachment_name=$b['attachment_name']; is_read=$false; created_at=(Get-Date).ToUniversalTime().ToString('o') }
        $arr = New-Object System.Collections.ArrayList
        foreach ($x in $global:DB['messages']) { $arr.Add($x) | Out-Null }
        $arr.Add($m) | Out-Null
        $global:DB['messages'] = $arr
        $conv['updated_at'] = $m['created_at']
        Save-DB; Send-Json $res 201 @{ message=$m }; continue
      }

      # Checkout (Honest Sandbox)
      if ($path -eq '/api/subscriptions/checkout' -and $method -eq 'POST') {
        $b = Read-JsonBody $req; $plan = Find-ById 'plans' $b['plan_id']
        if (-not $plan) { Send-Json $res 404 @{ error='Plan not found' }; continue }
        $cc = if ($b['country_code']) { [string]$b['country_code'] } else { $user['country_code'] }
        $pe = if ($plan['prices'].ContainsKey($cc)) { $plan['prices'][$cc] } else { $plan['prices']['US'] }
        $gross = [double]$pe['amount']; $cur = [string]$pe['currency']; $disc = 0; $gded = 0
        if ($b['promo_code']) {
          $code = ([string]$b['promo_code']).Trim().ToUpper()
          $promo = $global:DB['promotions'] | Where-Object { $_['code'] -eq $code -and $_['is_active'] } | Select-Object -First 1
          if (-not $promo) { Send-Json $res 400 @{ error='Promo code invalid or inactive.' }; continue }
          if ($promo['discount_type'] -eq 'percent') { $disc = [Math]::Round($gross * [double]$promo['discount_value'] / 100) }
          else { $disc = [double]$promo['discount_value'] }
        }
        $gc = $null
        if ($b['gift_card_code']) {
          $gcode = ([string]$b['gift_card_code']).Trim().ToUpper()
          $gc = $global:DB['gift_cards'] | Where-Object { $_['code'] -eq $gcode -and $_['is_active'] -and [double]$_['balance_amount'] -gt 0 } | Select-Object -First 1
          if (-not $gc) { Send-Json $res 400 @{ error='Gift card invalid or empty.' }; continue }
          $gded = [Math]::Min([double]$gc['balance_amount'], [Math]::Max(0, $gross - $disc))
        }
        $net = [Math]::Max(0, $gross - $disc - $gded)
        $prov = if ($cc -eq 'IN') { 'razorpay' } else { 'stripe' }
        if (-not $b['confirm_sandbox'] -and $net -gt 0) {
          Send-Json $res 200 @{
            requires_confirmation=$true; payment_mode='sandbox'; live_provider_configured=$false; provider=$prov
            summary=@{ plan_name=$plan['name']; country=$cc; currency=$cur; gross=$gross; discount=$disc; gift_deduction=$gded; net=$net; validity_days=$plan['validity_days'] }
            message='Live payment keys (Razorpay/Stripe) are not configured. Confirm to record a SANDBOX test authorization — no real charge occurs.'
          }; continue
        }
        $st = if ($net -eq 0) { 'paid' } else { 'sandbox_authorized' }
        $pay = @{ id=New-Uid 'pay'; user_id=$user['id']; item_type=$(if ($plan['is_addon_pack']) { 'pack' } else { 'plan' }); item_id=$plan['id']; provider=$prov; method=[string]$b['method']; country_code=$cc; currency_code=$cur; gross_amount=$gross; discount=($disc+$gded); net_amount=$net; status=$st; created_at=(Get-Date).ToUniversalTime().ToString('o') }
        Add-ListItem 'payments' $pay
        if ($gc) { $gc['balance_amount'] = [double]$gc['balance_amount'] - $gded }
        $sub = Get-ActiveSub $user['id']
        if ($plan['is_addon_pack'] -and $sub) {
          $sub['revision_limit'] = [int]$sub['revision_limit'] + [int]$plan['revision_limit']
          $sub['request_limit'] = [int]$sub['request_limit'] + [int]$plan['request_limit']
        } else {
          $start = [DateTimeOffset]::UtcNow
          $exp = $start.AddDays([int]$plan['validity_days'])
          $sub = @{ id=New-Uid 'sub'; user_id=$user['id']; plan_id=$plan['id']; status='active'; started_at=$start.ToString('o'); expires_at=$exp.ToString('o'); requests_used=0; request_limit=[int]$plan['request_limit']; revision_limit=[int]$plan['revision_limit']; collection_limit=[int]$plan['collection_limit']; auto_renew=[bool]$b['auto_renew']; payment_id=$pay['id'] }
          Add-ListItem 'subscriptions' $sub
        }
        Save-DB; Send-Json $res 201 @{ payment=$pay; subscription=$sub }; continue
      }

      if ($path -eq '/api/payments' -and $method -eq 'GET') {
        $list = if (Is-Founder $user) { $global:DB['payments'] } else { @($global:DB['payments'] | Where-Object { $_['user_id'] -eq $user['id'] }) }
        Send-Json $res 200 @{ payments=$list }; continue
      }

      if ($path -eq '/api/gift-cards/buy' -and $method -eq 'POST') {
        $b = Read-JsonBody $req; $amt = [double]$b['amount']
        if ($amt -le 0) { Send-Json $res 400 @{ error='Enter a valid amount' }; continue }
        $code = 'PFF-' + [Guid]::NewGuid().ToString('N').Substring(0,4).ToUpper() + '-' + [Guid]::NewGuid().ToString('N').Substring(0,4).ToUpper()
        $gc = @{ id=New-Uid 'gc'; code=$code; recipient_name=[string]$b['recipient_name']; recipient_email=[string]$b['recipient_email']; message=[string]$b['message']; currency_code=$(if ($b['currency_code']) { $b['currency_code'] } else { 'INR' }); initial_amount=$amt; balance_amount=$amt; expires_at=(Get-Date).AddYears(1).ToString('yyyy-MM-dd'); is_active=$true; created_at=(Get-Date).ToUniversalTime().ToString('o') }
        Add-ListItem 'gift_cards' $gc; Save-DB; Send-Json $res 201 @{ gift_card=$gc }; continue
      }

      if ($path -eq '/api/reviews' -and $method -eq 'GET') {
        $list = if (Is-Founder $user) { $global:DB['reviews'] } else { @($global:DB['reviews'] | Where-Object { $_['user_id'] -eq $user['id'] -or $_['is_published'] }) }
        Send-Json $res 200 @{ reviews=$list }; continue
      }
      if ($path -eq '/api/reviews' -and $method -eq 'POST') {
        $b = Read-JsonBody $req
        $rev = @{ id=New-Uid 'rev'; user_id=$user['id']; author_name=($user['name'].Split(' ')[0]+'.'); country=$user['country_code']; rating=[Math]::Max(1,[Math]::Min(5,[int]$b['rating'])); public_review=[string]$b['public_review']; private_feedback=[string]$b['private_feedback']; is_published=$false; moderation_status='pending'; created_at=(Get-Date).ToUniversalTime().ToString('o') }
        Add-ListItem 'reviews' $rev; Save-DB; Send-Json $res 201 @{ review=$rev }; continue
      }

      if ($path -eq '/api/notifications' -and $method -eq 'GET') {
        Send-Json $res 200 @{ notifications=@($global:DB['notifications'] | Where-Object { $_['user_id'] -eq $user['id'] }) }; continue
      }
      if ($path -eq '/api/notifications/read-all' -and $method -eq 'POST') {
        foreach ($n in $global:DB['notifications']) { if ($n['user_id'] -eq $user['id']) { $n['is_read'] = $true } }
        Save-DB; Send-Json $res 200 @{ ok=$true }; continue
      }

      # -------- FOUNDER ADMIN ROUTES (STRICT RBAC) --------
      if ($path.StartsWith('/api/admin/')) {
        if (-not (Is-Founder $user)) { Send-Json $res 403 @{ error='Forbidden — Founder/Admin access only.' }; continue }

        if ($path -eq '/api/admin/overview' -and $method -eq 'GET') {
          $custs = @($global:DB['users'] | Where-Object { $_['role'] -eq 'customer' -and -not $_['deleted_at'] } | ForEach-Object { Safe-User $_ })
          $revByCur = @{}; foreach ($p in $global:DB['payments']) { $c = [string]$p['currency_code']; $revByCur[$c] = [double]$revByCur[$c] + [double]$p['net_amount'] }
          $byCountry = @{}; foreach ($u in $custs) { $cc = [string]$u['country_code']; $byCountry[$cc] = [int]$byCountry[$cc] + 1 }
          Send-Json $res 200 @{
            customers=$custs; subscriptions=$global:DB['subscriptions']; payments=$global:DB['payments']
            services=$global:DB['services']; plans=$global:DB['plans']; countries=$global:DB['countries']
            currencies=$global:DB['currencies']; promotions=$global:DB['promotions']; referrals=$global:DB['referrals']
            gift_cards=$global:DB['gift_cards']; consultations=$global:DB['consultations']; availability=$global:DB['availability']
            reviews=$global:DB['reviews']; cms=$global:DB['cms']
            metrics=@{
              total_customers=$custs.Count
              active_subscriptions=@($global:DB['subscriptions'] | Where-Object { $_['status'] -eq 'active' }).Count
              open_requests=@($global:DB['styling_requests'] | Where-Object { $_['status'] -in @('Submitted','Under Review','In Progress','Revision Requested') }).Count
              completed_lookbooks=@($global:DB['lookbooks'] | Where-Object { -not $_['is_public_sample'] }).Count
              total_wardrobe_items=@($global:DB['wardrobe_items']).Count
              revenue_by_currency=$revByCur; customers_by_country=$byCountry
            }
          }; continue
        }

        if ($path -eq '/api/admin/services' -and $method -eq 'POST') {
          $b = Read-JsonBody $req; $id = if ($b['id']) { [string]$b['id'] } else { New-Uid 'svc' }
          $inc = if ($b['inclusions'] -is [string]) { @($b['inclusions'].Split("`n") | Where-Object { $_.Trim() }) } else { @($b['inclusions']) }
          $svc = @{ id=$id; slug=([string]$b['name']).ToLower().Replace(' ','-'); name=[string]$b['name']; name_hi=[string]$b['name_hi']; description=[string]$b['description']; inclusions=$inc; delivery_min_days=[int]$b['delivery_min_days']; delivery_max_days=[int]$b['delivery_max_days']; eligibility=[string]$b['eligibility']; image_url=$(if ($b['image_url']) { $b['image_url'] } else { '/assets/look-soft-tailoring.jpg' }); is_active=($b['is_active'] -ne $false); sort_order=99; prices=$(if ($b['prices']) { $b['prices'] } else { @{} }) }
          $global:DB['services'] = @($global:DB['services'] | Where-Object { $_['id'] -ne $id })
          $arr = New-Object System.Collections.ArrayList; foreach ($x in $global:DB['services']) { $arr.Add($x) | Out-Null }; $arr.Add($svc) | Out-Null; $global:DB['services'] = $arr
          Save-DB; Send-Json $res 200 @{ service=$svc }; continue
        }
        if ($path -eq '/api/admin/plans' -and $method -eq 'POST') {
          $b = Read-JsonBody $req; $id = if ($b['id']) { [string]$b['id'] } else { New-Uid 'plan' }
          $ben = if ($b['benefits'] -is [string]) { @($b['benefits'].Split("`n") | Where-Object { $_.Trim() }) } else { @($b['benefits']) }
          $pl = @{ id=$id; name=[string]$b['name']; description=[string]$b['description']; validity_days=[int]$b['validity_days']; request_limit=[int]$b['request_limit']; revision_limit=[int]$b['revision_limit']; collection_limit=[int]$b['collection_limit']; included_service_ids=@($b['included_service_ids']); benefits=$ben; is_addon_pack=[bool]$b['is_addon_pack']; supports_auto_renew=[bool]$b['supports_auto_renew']; is_featured=[bool]$b['is_featured']; is_active=($b['is_active'] -ne $false); sort_order=99; prices=$(if ($b['prices']) { $b['prices'] } else { @{} }) }
          $global:DB['plans'] = @($global:DB['plans'] | Where-Object { $_['id'] -ne $id })
          $arr = New-Object System.Collections.ArrayList; foreach ($x in $global:DB['plans']) { $arr.Add($x) | Out-Null }; $arr.Add($pl) | Out-Null; $global:DB['plans'] = $arr
          Save-DB; Send-Json $res 200 @{ plan=$pl }; continue
        }
        if ($path -eq '/api/admin/promotions' -and $method -eq 'POST') {
          $b = Read-JsonBody $req; $id = if ($b['id']) { [string]$b['id'] } else { New-Uid 'promo' }
          $pr = @{ id=$id; code=([string]$b['code']).ToUpper(); title=[string]$b['title']; promo_type=[string]$b['promo_type']; discount_type=[string]$b['discount_type']; discount_value=[double]$b['discount_value']; currency_code=$b['currency_code']; country_codes=@($b['country_codes'] | Where-Object { $_ }); valid_until=$b['valid_until']; max_uses=[int]$b['max_uses']; uses_count=0; is_active=($b['is_active'] -ne $false) }
          $global:DB['promotions'] = @($global:DB['promotions'] | Where-Object { $_['id'] -ne $id })
          Add-ListItem 'promotions' $pr; Save-DB; Send-Json $res 200 @{ promotion=$pr }; continue
        }
        if ($path -eq '/api/admin/gift-cards' -and $method -eq 'POST') {
          $b = Read-JsonBody $req
          $code = if ($b['code']) { ([string]$b['code']).ToUpper() } else { 'PFF-' + [Guid]::NewGuid().ToString('N').Substring(0,6).ToUpper() }
          $gc = @{ id=New-Uid 'gc'; code=$code; recipient_name=[string]$b['recipient_name']; recipient_email=[string]$b['recipient_email']; currency_code=$(if ($b['currency_code']) { $b['currency_code'] } else { 'INR' }); initial_amount=[double]$b['initial_amount']; balance_amount=[double]$b['initial_amount']; expires_at=$b['expires_at']; is_active=$true }
          Add-ListItem 'gift_cards' $gc; Save-DB; Send-Json $res 201 @{ gift_card=$gc }; continue
        }
        if ($path -eq '/api/admin/countries' -and $method -eq 'POST') {
          $b = Read-JsonBody $req; $cc = ([string]$b['code']).ToUpper()
          $pm = if ($b['payment_methods'] -is [string]) { @($b['payment_methods'].Split(',') | ForEach-Object { $_.Trim() } | Where-Object { $_ }) } else { @($b['payment_methods']) }
          $c = @{ code=$cc; name=[string]$b['name']; default_currency=[string]$b['default_currency']; default_locale='en'; payment_methods=$pm; provider=[string]$b['provider']; timezone=[string]$b['timezone']; is_active=$true }
          $global:DB['countries'] = @($global:DB['countries'] | Where-Object { $_['code'] -ne $cc }) + @($c)
          Save-DB; Send-Json $res 200 @{ country=$c }; continue
        }
        if ($path -eq '/api/admin/currencies' -and $method -eq 'POST') {
          $b = Read-JsonBody $req; $code = ([string]$b['code']).ToUpper()
          $cu = @{ code=$code; symbol=[string]$b['symbol']; name=[string]$b['name']; decimals=[int]$b['decimals']; is_active=$true }
          $global:DB['currencies'] = @($global:DB['currencies'] | Where-Object { $_['code'] -ne $code }) + @($cu)
          Save-DB; Send-Json $res 200 @{ currency=$cu }; continue
        }
        if ($path -eq '/api/admin/availability' -and $method -eq 'PUT') {
          $b = Read-JsonBody $req
          foreach ($k in $b.Keys) { $global:DB['availability'][$k] = $b[$k] }
          Save-DB; Send-Json $res 200 @{ availability=$global:DB['availability'] }; continue
        }
        if ($path -eq '/api/admin/consultations' -and $method -eq 'POST') {
          $b = Read-JsonBody $req
          $con = @{ id=New-Uid 'con'; customer_id=$b['customer_id']; starts_at=[string]$b['starts_at']; timezone=[string]$b['timezone']; topic=[string]$b['topic']; status='scheduled'; notes=[string]$b['notes'] }
          Add-ListItem 'consultations' $con; Save-DB; Send-Json $res 201 @{ consultation=$con }; continue
        }
        if ($path -eq '/api/admin/reviews' -and $method -eq 'PATCH') {
          $b = Read-JsonBody $req; $rev = Find-ById 'reviews' $b['id']
          if (-not $rev) { Send-Json $res 404 @{ error='Not found' }; continue }
          $rev['is_published'] = [bool]$b['is_published']; $rev['moderation_status'] = $(if ($rev['is_published']) { 'approved' } else { 'hidden' })
          Save-DB; Send-Json $res 200 @{ review=$rev }; continue
        }
        if ($path -eq '/api/admin/cms' -and $method -eq 'PUT') {
          $b = Read-JsonBody $req; foreach ($k in $b.Keys) { $global:DB['cms'][$k] = $b[$k] }
          Save-DB; Send-Json $res 200 @{ cms=$global:DB['cms'] }; continue
        }
        if ($path -eq '/api/admin/notifications/broadcast' -and $method -eq 'POST') {
          $b = Read-JsonBody $req
          $targets = if ($b['user_id']) { @($b['user_id']) } else { @($global:DB['users'] | Where-Object { $_['role'] -eq 'customer' -and -not $_['deleted_at'] } | ForEach-Object { $_['id'] }) }
          foreach ($tid in $targets) { Add-Notification $tid 'announcement' ([string]$b['title']) ([string]$b['body']) 'overview' }
          Save-DB; Send-Json $res 200 @{ sent=$targets.Count }; continue
        }
        if ($path -eq '/api/admin/customers/status' -and $method -eq 'PATCH') {
          $b = Read-JsonBody $req; $cu = Find-ById 'users' $b['user_id']
          if (-not $cu) { Send-Json $res 404 @{ error='Not found' }; continue }
          $cu['is_suspended'] = [bool]$b['is_suspended']; Save-DB; Send-Json $res 200 @{ customer=(Safe-User $cu) }; continue
        }
      }

      Send-Json $res 404 @{ error="Unknown endpoint: $method $path" }
    } catch {
      Write-Host "[ERR] $($_.Exception.Message)" -ForegroundColor Red
      try { Send-Json $res 500 @{ error=$_.Exception.Message } } catch {}
    } finally {
      $item.Done.Set()
    }
  }
} finally {
  $Server.Stop()
}
