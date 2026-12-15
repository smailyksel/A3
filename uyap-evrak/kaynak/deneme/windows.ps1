# UYAP Evrak'in Windows denemesi. Depodaki UyapEvrak.exe calistirilir; gercek
# adres yerine bir deneme sayfasi acilir. Chrome penceresinin acildigi ve
# gorev cubugu disindaki ekranin tamamini kapladigi sinanir.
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

$p = Start-Process -FilePath $exe -PassThru
if (-not $p.WaitForExit(90000)) { throw 'KALDI   program 90 saniyede bitmedi' }
Get-Content $gunluk | Write-Host
if ($p.ExitCode -ne 0) { throw "KALDI   program cikis kodu $($p.ExitCode)" }
Write-Host 'GECTI   program hatasiz bitti'

$alan = New-Object P+R
[P]::SystemParametersInfo(0x30, 0, [ref]$alan, 0) | Out-Null
$sol = [P]::Bul('DENEME-SOL')
Write-Host "calisma alani $($alan.L),$($alan.T) - $($alan.Ri),$($alan.B)"
Write-Host "pencere       $($sol.L),$($sol.T) - $($sol.Ri),$($sol.B)"
function Yakin($a, $b) { [Math]::Abs($a - $b) -le 3 }
if (-not ((Yakin $sol.L $alan.L) -and (Yakin $sol.Ri $alan.Ri) -and (Yakin $sol.T $alan.T) -and (Yakin $sol.B $alan.B))) { throw 'KALDI   pencere ekrani kaplamadi' }
Write-Host 'GECTI   EVRAK penceresi ekranin tamamini kapliyor'
