# UYAP Evrak'in Windows denemesi. Depodaki UyapEvrak.exe calistirilir; gercek
# adresler yerine iki deneme sayfasi acilir. Chrome'da iki pencere acildigi,
# soldakinin ekranin sol yarisina, sagdakinin sag yarisina oturdugu sinanir.
$ErrorActionPreference = 'Stop'
$depo = Resolve-Path (Join-Path $PSScriptRoot '..\..\..')
$exe = Join-Path $depo 'uyap-evrak\UyapEvrak.exe'
$gunluk = Join-Path $env:RUNNER_TEMP 'uyapevrak.txt'

Add-Type @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class P {
  public delegate bool Cb(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(Cb cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Ri, B; }
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out R r, int s);
  [DllImport("user32.dll")] public static extern bool SystemParametersInfo(int a, int b, out R r, int c);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  public static R Bul(string baslik) {
    R sonuc = new R(); bool var = false;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var sb = new StringBuilder(256); GetWindowText(h, sb, 256);
      if (sb.ToString().StartsWith(baslik)) { DwmGetWindowAttribute(h, 9, out sonuc, 16); var = true; return false; }
      return true;
    }, IntPtr.Zero);
    if (!var) throw new Exception("pencere yok: " + baslik);
    return sonuc;
  }
}
'@
[P]::SetProcessDPIAware() | Out-Null

$env:UYAPEVRAK_GUNLUK = $gunluk
$env:UYAPEVRAK_SOL = 'data:text/html,<title>DENEME-SOL</title><h1>sol</h1>'
$env:UYAPEVRAK_SAG = 'data:text/html,<title>DENEME-SAG</title><h1>sag</h1>'

$p = Start-Process -FilePath $exe -PassThru
if (-not $p.WaitForExit(90000)) { throw 'KALDI   program 90 saniyede bitmedi' }
Get-Content $gunluk | Write-Host
if ($p.ExitCode -ne 0) { throw "KALDI   program cikis kodu $($p.ExitCode)" }
Write-Host 'GECTI   program hatasiz bitti'

$alan = New-Object P+R
[P]::SystemParametersInfo(0x30, 0, [ref]$alan, 0) | Out-Null
$orta = $alan.L + [int](($alan.Ri - $alan.L) / 2)
$sol = [P]::Bul('DENEME-SOL'); $sag = [P]::Bul('DENEME-SAG')
Write-Host "calisma alani $($alan.L),$($alan.T) - $($alan.Ri),$($alan.B)"
Write-Host "sol pencere   $($sol.L),$($sol.T) - $($sol.Ri),$($sol.B)"
Write-Host "sag pencere   $($sag.L),$($sag.T) - $($sag.Ri),$($sag.B)"
function Yakin($a, $b) { [Math]::Abs($a - $b) -le 3 }
if (-not ((Yakin $sol.L $alan.L) -and (Yakin $sol.Ri $orta) -and (Yakin $sol.T $alan.T) -and (Yakin $sol.B $alan.B))) { throw 'KALDI   sol pencere sol yariya oturmadi' }
Write-Host 'GECTI   EVRAK penceresi ekranin sol yarisinda'
if (-not ((Yakin $sag.L $orta) -and (Yakin $sag.Ri $alan.Ri) -and (Yakin $sag.T $alan.T) -and (Yakin $sag.B $alan.B))) { throw 'KALDI   sag pencere sag yariya oturmadi' }
Write-Host 'GECTI   UYAP penceresi ekranin sag yarisinda'
