//go:build windows

// UYAP Evrak: ekranı ikiye böler. Solda EVRAK sayfası (yeni gelen evrak),
// sağda UYAP Avukat Portal, ikisi de Google Chrome'da adres çubuğu olmayan
// sade pencerelerde açılır. Program pencereleri yerleştirip kapanır.
//
// EVRAK sayfası telefondakiyle aynı sayfadır; açılan evrak iki cihazda da
// listeden düşer.
package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const (
	evrakAdresi = "https://claude.ai/artifact/GmedWzTcybE2oKoZ9r8wbg"
	uyapAdresi  = "https://avukat.uyap.gov.tr"
	baslik      = "UYAP Evrak"
)

var (
	user32      = windows.NewLazySystemDLL("user32.dll")
	dwmapi      = windows.NewLazySystemDLL("dwmapi.dll")
	pEnum       = user32.NewProc("EnumWindows")
	pSinif      = user32.NewProc("GetClassNameW")
	pGorunur    = user32.NewProc("IsWindowVisible")
	pYazi       = user32.NewProc("GetWindowTextLengthW")
	pKonum      = user32.NewProc("SetWindowPos")
	pGoster     = user32.NewProc("ShowWindow")
	pDikdortgen = user32.NewProc("GetWindowRect")
	pAlan       = user32.NewProc("SystemParametersInfoW")
	pOnPlan     = user32.NewProc("SetForegroundWindow")
	pDpi        = user32.NewProc("SetProcessDpiAwarenessContext")
	pMesaj      = user32.NewProc("MessageBoxW")
	pCerceve    = dwmapi.NewProc("DwmGetWindowAttribute")
)

type dortgen struct{ Sol, Ust, Sag, Alt int32 }

var gunluk *os.File

func yaz(bicim string, d ...any) {
	if gunluk != nil {
		fmt.Fprintf(gunluk, time.Now().Format("15:04:05.000 ")+bicim+"\n", d...)
	}
}

func uyar(metin string) {
	m, _ := windows.UTF16PtrFromString(metin)
	b, _ := windows.UTF16PtrFromString(baslik)
	pMesaj.Call(0, uintptr(unsafe.Pointer(m)), uintptr(unsafe.Pointer(b)), 0x30) // MB_ICONWARNING
}

// chromeBul, Chrome'un yerini önce kayıt defterinden, sonra bilinen klasörlerden arar.
func chromeBul() string {
	anahtar := `SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe`
	for _, kok := range []registry.Key{registry.CURRENT_USER, registry.LOCAL_MACHINE} {
		if k, err := registry.OpenKey(kok, anahtar, registry.QUERY_VALUE); err == nil {
			yol, _, err := k.GetStringValue("")
			k.Close()
			if err == nil {
				yol = strings.Trim(yol, `"`)
				if _, err := os.Stat(yol); err == nil {
					return yol
				}
			}
		}
	}
	for _, kok := range []string{os.Getenv("ProgramFiles"), os.Getenv("ProgramFiles(x86)"), os.Getenv("LOCALAPPDATA")} {
		if kok == "" {
			continue
		}
		yol := filepath.Join(kok, "Google", "Chrome", "Application", "chrome.exe")
		if _, err := os.Stat(yol); err == nil {
			return yol
		}
	}
	return ""
}

// chromePencereleri, ekranda görünen Chrome pencerelerini döndürür.
func chromePencereleri() map[windows.HWND]bool {
	sonuc := map[windows.HWND]bool{}
	geri := syscall.NewCallback(func(h windows.HWND, _ uintptr) uintptr {
		if v, _, _ := pGorunur.Call(uintptr(h)); v == 0 {
			return 1
		}
		var ad [64]uint16
		n, _, _ := pSinif.Call(uintptr(h), uintptr(unsafe.Pointer(&ad[0])), 64)
		if windows.UTF16ToString(ad[:n]) != "Chrome_WidgetWin_1" {
			return 1
		}
		if l, _, _ := pYazi.Call(uintptr(h)); l == 0 {
			return 1
		}
		sonuc[h] = true
		return 1
	})
	pEnum.Call(geri, 0)
	return sonuc
}

// calismaAlani, ana ekranın görev çubuğu dışında kalan bölümüdür.
func calismaAlani() dortgen {
	var d dortgen
	pAlan.Call(0x0030, 0, uintptr(unsafe.Pointer(&d)), 0) // SPI_GETWORKAREA
	return d
}

// yerlestir, pencereyi istenen dikdörtgene oturtur. Windows'un pencere
// çevresine eklediği görünmez kenarlar hesaba katılır; böylece iki pencere
// arasında boşluk kalmaz.
func yerlestir(h windows.HWND, hedef dortgen) {
	pGoster.Call(uintptr(h), 9) // SW_RESTORE
	var dis, gorunen dortgen
	pDikdortgen.Call(uintptr(h), uintptr(unsafe.Pointer(&dis)))
	sol, ust, sag, alt := int32(0), int32(0), int32(0), int32(0)
	if r, _, _ := pCerceve.Call(uintptr(h), 9, uintptr(unsafe.Pointer(&gorunen)), unsafe.Sizeof(gorunen)); r == 0 {
		sol, ust = gorunen.Sol-dis.Sol, gorunen.Ust-dis.Ust
		sag, alt = dis.Sag-gorunen.Sag, dis.Alt-gorunen.Alt
	}
	x, y := hedef.Sol-sol, hedef.Ust-ust
	g := hedef.Sag - hedef.Sol + sol + sag
	y2 := hedef.Alt - hedef.Ust + ust + alt
	pKonum.Call(uintptr(h), 0, uintptr(x), uintptr(y), uintptr(g), uintptr(y2), 0x0004|0x0040) // SWP_NOZORDER|SWP_SHOWWINDOW
	yaz("yerlestirildi %v -> %d,%d %dx%d", h, hedef.Sol, hedef.Ust, hedef.Sag-hedef.Sol, hedef.Alt-hedef.Ust)
}

// ac, adresi Chrome'da sade pencerede açar ve yeni pencereyi bekleyip yerleştirir.
func ac(chrome, adres string, hedef dortgen) (windows.HWND, error) {
	once := chromePencereleri()
	k := exec.Command(chrome,
		"--app="+adres,
		fmt.Sprintf("--window-position=%d,%d", hedef.Sol, hedef.Ust),
		fmt.Sprintf("--window-size=%d,%d", hedef.Sag-hedef.Sol, hedef.Alt-hedef.Ust),
	)
	if err := k.Start(); err != nil {
		return 0, err
	}
	go k.Wait()
	son := time.Now().Add(25 * time.Second)
	for time.Now().Before(son) {
		for h := range chromePencereleri() {
			if !once[h] {
				yerlestir(h, hedef)
				return h, nil
			}
		}
		time.Sleep(200 * time.Millisecond)
	}
	return 0, fmt.Errorf("pencere açılmadı: %s", adres)
}

func adres(ortam, varsayilan string) string {
	if v := os.Getenv(ortam); v != "" {
		return v
	}
	return varsayilan
}

func main() {
	if yol := os.Getenv("UYAPEVRAK_GUNLUK"); yol != "" {
		gunluk, _ = os.Create(yol)
		defer gunluk.Close()
	}
	// Ölçeklendirme %125 ya da %150 olsa da pencereler tam yarıya otursun diye.
	if pDpi.Find() == nil {
		pDpi.Call(^uintptr(3)) // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 (-4)
	}

	chrome := chromeBul()
	if chrome == "" {
		yaz("chrome bulunamadi")
		uyar("Google Chrome bulunamadı. Chrome'u kurup programı yeniden açın.")
		os.Exit(2)
	}
	yaz("chrome: %s", chrome)

	alan := calismaAlani()
	orta := alan.Sol + (alan.Sag-alan.Sol)/2
	solYari := dortgen{alan.Sol, alan.Ust, orta, alan.Alt}
	sagYari := dortgen{orta, alan.Ust, alan.Sag, alan.Alt}
	yaz("calisma alani %+v", alan)

	solPencere, err := ac(chrome, adres("UYAPEVRAK_SOL", evrakAdresi), solYari)
	if err != nil {
		yaz("hata: %v", err)
	}
	sagPencere, err2 := ac(chrome, adres("UYAPEVRAK_SAG", uyapAdresi), sagYari)
	if err2 != nil {
		yaz("hata: %v", err2)
	}
	if err != nil && err2 != nil {
		uyar("Chrome pencereleri açılamadı. Chrome'u kapatıp programı yeniden deneyin.")
		os.Exit(1)
	}

	// Chrome sayfa yüklenirken pencereyi bir kez daha boyutlandırabiliyor;
	// kısa bir süre sonra yerlerini yeniden düzelt.
	time.Sleep(2500 * time.Millisecond)
	if solPencere != 0 {
		yerlestir(solPencere, solYari)
	}
	if sagPencere != 0 {
		yerlestir(sagPencere, sagYari)
		pOnPlan.Call(uintptr(sagPencere))
	}
	if solPencere != 0 {
		pOnPlan.Call(uintptr(solPencere))
	}
	yaz("bitti")
}
