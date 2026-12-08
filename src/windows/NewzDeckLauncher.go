// NewzDeck desktop launcher v3.5.33 - Source-Complete Runtime & Handoff
//
// v3.6.5 preserves the source-complete runtime/handoff path and adds Windows taskbar
// identity for the browser-hosted application window. The legacy opaque Bootstrap/Core
// executables are no longer required or shipped.
package main

import (
	"archive/zip"
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"math/bits"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

type healthReply struct {
	OK                   bool     `json:"ok"`
	Version              string   `json:"version"`
	DesktopMode          bool     `json:"desktop_mode"`
	ServiceMode          bool     `json:"service_mode"`
	DesktopHeartbeatSeen bool     `json:"desktop_heartbeat_seen"`
	DesktopHeartbeatAge  *float64 `json:"desktop_heartbeat_age_seconds"`
	Portable             bool     `json:"portable"`
	PackageID            string   `json:"package_id"`
	Generation           string   `json:"runtime_generation"`
}

var httpClient = &http.Client{
	Timeout:       750 * time.Millisecond,
	CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse },
}
var kernel32 = syscall.NewLazyDLL("kernel32.dll")
var procCreateMutexW = kernel32.NewProc("CreateMutexW")
var procCloseHandle = kernel32.NewProc("CloseHandle")
var user32 = syscall.NewLazyDLL("user32.dll")
var procMessageBoxW = user32.NewProc("MessageBoxW")
var iphlpapi = syscall.NewLazyDLL("iphlpapi.dll")
var procGetExtendedTcpTable = iphlpapi.NewProc("GetExtendedTcpTable")

// v3.6.5 taskbar identity support. Edge/Chrome still render NewzDeck's localhost
// UI, but the hosted application window is assigned an explicit NewzDeck Windows
// identity so Explorer uses NewzDeck branding instead of the browser's taskbar icon.
type taskbarGUID struct {
	Data1 uint32
	Data2 uint16
	Data3 uint16
	Data4 [8]byte
}

type taskbarPROPERTYKEY struct {
	Fmtid taskbarGUID
	Pid   uint32
}

type taskbarPROPVARIANT struct {
	Vt        uint16
	Reserved1 uint16
	Reserved2 uint16
	Reserved3 uint16
	Data      [2]uintptr
}

type taskbarIPropertyStore struct {
	Vtbl *taskbarIPropertyStoreVtbl
}

type taskbarIPropertyStoreVtbl struct {
	QueryInterface uintptr
	AddRef         uintptr
	Release        uintptr
	GetCount       uintptr
	GetAt          uintptr
	GetValue       uintptr
	SetValue       uintptr
	Commit         uintptr
}

var shell32 = syscall.NewLazyDLL("shell32.dll")
var ole32 = syscall.NewLazyDLL("ole32.dll")
var procEnumWindows = user32.NewProc("EnumWindows")
var procIsWindowVisible = user32.NewProc("IsWindowVisible")
var procGetWindowThreadProcessId = user32.NewProc("GetWindowThreadProcessId")
var procGetClassNameW = user32.NewProc("GetClassNameW")
var procGetWindowTextLengthW = user32.NewProc("GetWindowTextLengthW")
var procGetWindowTextW = user32.NewProc("GetWindowTextW")
var procSendMessageTimeoutW = user32.NewProc("SendMessageTimeoutW")
var procLoadImageW = user32.NewProc("LoadImageW")
var procOpenProcess = kernel32.NewProc("OpenProcess")
var procQueryFullProcessImageNameW = kernel32.NewProc("QueryFullProcessImageNameW")
var procSHGetPropertyStoreForWindow = shell32.NewProc("SHGetPropertyStoreForWindow")
var procSetCurrentProcessExplicitAUMID = shell32.NewProc("SetCurrentProcessExplicitAppUserModelID")
var procCoInitializeEx = ole32.NewProc("CoInitializeEx")
var procCoUninitialize = ole32.NewProc("CoUninitialize")

const (
	taskbarProcessQueryLimitedInformation = 0x1000
	taskbarWMClose                        = 0x0010
	taskbarWMSetIcon                      = 0x0080
	taskbarIconSmall                      = 0
	taskbarIconBig                        = 1
	taskbarImageIcon                      = 1
	taskbarLRLoadFromFile                 = 0x0010
	taskbarLRDefaultSize                  = 0x0040
	taskbarSMTOAbortIfHung                = 0x0002
	taskbarVTLPWSTR                       = 31
	taskbarCOINITApartmentThreaded        = 0x2
)

var taskbarIIDPropertyStore = taskbarGUID{0x886D8EEB, 0x8CF2, 0x4446, [8]byte{0x8D, 0x02, 0xCD, 0xBA, 0x1D, 0xBD, 0xCF, 0x99}}
var taskbarAppUserModelFmtid = taskbarGUID{0x9F4C2855, 0x9F79, 0x4B39, [8]byte{0xA8, 0xD0, 0xE1, 0xD4, 0x2D, 0xE1, 0xD5, 0xF3}}
var taskbarPkeyRelaunchCommand = taskbarPROPERTYKEY{taskbarAppUserModelFmtid, 2}
var taskbarPkeyRelaunchIcon = taskbarPROPERTYKEY{taskbarAppUserModelFmtid, 3}
var taskbarPkeyRelaunchName = taskbarPROPERTYKEY{taskbarAppUserModelFmtid, 4}
var taskbarPkeyAppID = taskbarPROPERTYKEY{taskbarAppUserModelFmtid, 5}

func taskbarHRESULTFailed(hr uintptr) bool { return int32(uint32(hr)) < 0 }

func taskbarSetCurrentAUMID(start time.Time, id string) {
	p, err := syscall.UTF16PtrFromString(id)
	if err != nil {
		return
	}
	hr, _, _ := procSetCurrentProcessExplicitAUMID.Call(uintptr(unsafe.Pointer(p)))
	if taskbarHRESULTFailed(hr) {
		logLine(start, "taskbar SetCurrentProcessExplicitAppUserModelID failed hr=0x%08x", uint32(hr))
	}
}

func taskbarPropVariantString(s string) (taskbarPROPVARIANT, *uint16, error) {
	p, err := syscall.UTF16PtrFromString(s)
	if err != nil {
		return taskbarPROPVARIANT{}, nil, err
	}
	return taskbarPROPVARIANT{Vt: taskbarVTLPWSTR, Data: [2]uintptr{uintptr(unsafe.Pointer(p)), 0}}, p, nil
}

func taskbarSetStoreString(store *taskbarIPropertyStore, key *taskbarPROPERTYKEY, value string) error {
	pv, keep, err := taskbarPropVariantString(value)
	if err != nil {
		return err
	}
	hr, _, _ := syscall.SyscallN(store.Vtbl.SetValue, uintptr(unsafe.Pointer(store)), uintptr(unsafe.Pointer(key)), uintptr(unsafe.Pointer(&pv)))
	runtime.KeepAlive(keep)
	if taskbarHRESULTFailed(hr) {
		return fmt.Errorf("SetValue hr=0x%08x", uint32(hr))
	}
	return nil
}

func taskbarReleaseStore(store *taskbarIPropertyStore) {
	if store == nil || store.Vtbl == nil {
		return
	}
	_, _, _ = syscall.SyscallN(store.Vtbl.Release, uintptr(unsafe.Pointer(store)))
}

func taskbarCommitStore(store *taskbarIPropertyStore) error {
	hr, _, _ := syscall.SyscallN(store.Vtbl.Commit, uintptr(unsafe.Pointer(store)))
	if taskbarHRESULTFailed(hr) {
		return fmt.Errorf("Commit hr=0x%08x", uint32(hr))
	}
	return nil
}

func taskbarProcessImage(pid uint32) string {
	h, _, _ := procOpenProcess.Call(taskbarProcessQueryLimitedInformation, 0, uintptr(pid))
	if h == 0 {
		return ""
	}
	defer procCloseHandle.Call(h)
	return processImage(h)
}

func processImage(h uintptr) string {
	buf := make([]uint16, 32768)
	size := uint32(len(buf))
	r, _, _ := procQueryFullProcessImageNameW.Call(h, 0, uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&size)))
	if r == 0 || size == 0 {
		return ""
	}
	return syscall.UTF16ToString(buf[:size])
}

func taskbarWindowClass(hwnd uintptr) string {
	buf := make([]uint16, 256)
	n, _, _ := procGetClassNameW.Call(hwnd, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	if n == 0 {
		return ""
	}
	return syscall.UTF16ToString(buf[:n])
}

func taskbarWindowTitle(hwnd uintptr) string {
	n, _, _ := procGetWindowTextLengthW.Call(hwnd)
	if n == 0 {
		return ""
	}
	buf := make([]uint16, n+1)
	got, _, _ := procGetWindowTextW.Call(hwnd, uintptr(unsafe.Pointer(&buf[0])), n+1)
	if got == 0 {
		return ""
	}
	return syscall.UTF16ToString(buf[:got])
}

func taskbarBrowserWindows() map[uintptr]bool {
	found := map[uintptr]bool{}
	cb := syscall.NewCallback(func(hwnd uintptr, lparam uintptr) uintptr {
		visible, _, _ := procIsWindowVisible.Call(hwnd)
		if visible == 0 {
			return 1
		}
		class := taskbarWindowClass(hwnd)
		isChromium := strings.HasPrefix(class, "Chrome_WidgetWin_")
		isFirefox := class == "MozillaWindowClass"
		if !isChromium && !isFirefox {
			return 1
		}
		var pid uint32
		procGetWindowThreadProcessId.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
		if pid == 0 {
			return 1
		}
		image := strings.ToLower(filepath.Base(taskbarProcessImage(pid)))
		if (isChromium && (image == "msedge.exe" || image == "chrome.exe")) || (isFirefox && image == "firefox.exe") {
			found[hwnd] = true
		}
		return 1
	})
	procEnumWindows.Call(cb, 0)
	return found
}

func isNewzDeckBrowserTitleForEdition(title string, isPortable bool) bool {
	low := strings.ToLower(strings.TrimSpace(title))
	for _, suffix := range []string{
		" — mozilla firefox (private browsing)",
		" - mozilla firefox (private browsing)",
		" — mozilla firefox",
		" - mozilla firefox",
		" (private browsing)",
		" - google chrome",
		" - microsoft edge",
		" - inprivate",
		" - incognito",
	} {
		low = strings.TrimSuffix(low, suffix)
	}
	low = strings.TrimSpace(low)
	if isPortable {
		return low == "newzdeck portable" ||
			strings.HasPrefix(low, "newzdeck portable -") ||
			strings.HasPrefix(low, "newzdeck portable —") ||
			strings.HasPrefix(low, "newzdeck portable v") ||
			strings.HasSuffix(low, " - newzdeck portable") ||
			strings.HasSuffix(low, " | newzdeck portable") ||
			strings.HasSuffix(low, " — newzdeck portable")
	}
	if strings.Contains(low, "newzdeck portable") {
		return false
	}
	return low == "newzdeck" ||
		strings.HasPrefix(low, "newzdeck -") ||
		strings.HasPrefix(low, "newzdeck —") ||
		strings.HasPrefix(low, "newzdeck v") ||
		strings.HasSuffix(low, " - newzdeck") ||
		strings.HasSuffix(low, " | newzdeck") ||
		strings.HasSuffix(low, " — newzdeck")
}

func isNewzDeckBrowserTitle(title string) bool {
	return isNewzDeckBrowserTitleForEdition(title, portable != nil)
}

// A window property follows the HWND lifetime, even when Windows later
// reuses its numeric value for a different window.
func windowOwnerProperty() *uint16 {
	digest := sha256.Sum256([]byte(strings.ToLower(filepath.Clean(appDir()))))
	name, _ := syscall.UTF16PtrFromString(fmt.Sprintf("NewzDeck.Desktop.%x", digest[:16]))
	return name
}

func windowPID(hwnd uintptr) uint32 {
	var pid uint32
	procGetWindowThreadProcessId.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
	return pid
}

func trackedBrowserWindow(hwnd uintptr) bool {
	owner, _, _ := user32.NewProc("GetPropW").Call(hwnd, uintptr(unsafe.Pointer(windowOwnerProperty())))
	return owner != 0 && owner == uintptr(windowPID(hwnd))
}

func closeNewzDeckBrowserWindows(start time.Time) int {
	deadline := time.Now().Add(6 * time.Second)
	for {
		remaining := false
		for hwnd := range taskbarBrowserWindows() {
			if !trackedBrowserWindow(hwnd) {
				continue
			}
			remaining = true
			var ignored uintptr
			procSendMessageTimeoutW.Call(hwnd, taskbarWMClose, 0, 0, taskbarSMTOAbortIfHung, 1000, uintptr(unsafe.Pointer(&ignored)))
		}
		if !remaining {
			return 0
		}
		if time.Now().After(deadline) {
			logLine(start, "tracked app window remained open")
			return 1
		}
		time.Sleep(100 * time.Millisecond)
	}
}

func taskbarApplyWindowIdentity(hwnd uintptr) error {
	var store *taskbarIPropertyStore
	hr, _, _ := procSHGetPropertyStoreForWindow.Call(hwnd, uintptr(unsafe.Pointer(&taskbarIIDPropertyStore)), uintptr(unsafe.Pointer(&store)))
	if taskbarHRESULTFailed(hr) || store == nil {
		return fmt.Errorf("SHGetPropertyStoreForWindow hr=0x%08x", uint32(hr))
	}
	defer taskbarReleaseStore(store)

	exe := filepath.Join(appDir(), "NewzDeck.exe")
	icon := filepath.Join(appDir(), "NewzDeck.ico") + ",0"
	relaunch := `"` + exe + `"`
	appID := "NewzDeck.Desktop"
	appName := "NewzDeck"
	if portable != nil {
		appID = "NewzDeck.Portable"
		appName = "NewzDeck Portable"
	}
	if err := taskbarSetStoreString(store, &taskbarPkeyAppID, appID); err != nil {
		return fmt.Errorf("AppID: %w", err)
	}
	if err := taskbarSetStoreString(store, &taskbarPkeyRelaunchCommand, relaunch); err != nil {
		return fmt.Errorf("RelaunchCommand: %w", err)
	}
	if err := taskbarSetStoreString(store, &taskbarPkeyRelaunchName, appName); err != nil {
		return fmt.Errorf("RelaunchName: %w", err)
	}
	if err := taskbarSetStoreString(store, &taskbarPkeyRelaunchIcon, icon); err != nil {
		return fmt.Errorf("RelaunchIcon: %w", err)
	}
	if err := taskbarCommitStore(store); err != nil {
		return err
	}

	iconPath, _ := syscall.UTF16PtrFromString(filepath.Join(appDir(), "NewzDeck.ico"))
	hIcon, _, _ := procLoadImageW.Call(0, uintptr(unsafe.Pointer(iconPath)), taskbarImageIcon, 0, 0, taskbarLRLoadFromFile|taskbarLRDefaultSize)
	if hIcon != 0 {
		var ignored uintptr
		procSendMessageTimeoutW.Call(hwnd, taskbarWMSetIcon, taskbarIconBig, hIcon, taskbarSMTOAbortIfHung, 250, uintptr(unsafe.Pointer(&ignored)))
		procSendMessageTimeoutW.Call(hwnd, taskbarWMSetIcon, taskbarIconSmall, hIcon, taskbarSMTOAbortIfHung, 250, uintptr(unsafe.Pointer(&ignored)))
	}
	return nil
}

func taskbarPatchNewWindow(start time.Time, before map[uintptr]bool, launchedPID uint32) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	hr, _, _ := procCoInitializeEx.Call(0, taskbarCOINITApartmentThreaded)
	if !taskbarHRESULTFailed(hr) {
		defer procCoUninitialize.Call()
	}

	deadline := time.Now().Add(18 * time.Second)
	patched := map[uintptr]bool{}
	firstPatch := time.Time{}
	for time.Now().Before(deadline) {
		for hwnd := range taskbarBrowserWindows() {
			pid := windowPID(hwnd)
			owned := pid == launchedPID
			// Chromium can hand off to its existing dedicated profile process.
			if !owned {
				for previous := range before {
					if trackedBrowserWindow(previous) && windowPID(previous) == pid {
						owned = true
						break
					}
				}
			}
			if before[hwnd] || !owned {
				continue
			}
			title := taskbarWindowTitle(hwnd)
			if !isNewzDeckBrowserTitle(title) {
				continue
			}
			marked, _, _ := user32.NewProc("SetPropW").Call(hwnd, uintptr(unsafe.Pointer(windowOwnerProperty())), uintptr(pid))
			if marked == 0 {
				continue
			}
			if err := taskbarApplyWindowIdentity(hwnd); err != nil {
				logLine(start, "taskbar identity failed for window 0x%x title=%q: %v", hwnd, title, err)
				continue
			}
			if !patched[hwnd] {
				logLine(start, "assigned NewzDeck.Desktop taskbar identity to browser window 0x%x title=%q", hwnd, title)
			}
			patched[hwnd] = true
			if firstPatch.IsZero() {
				firstPatch = time.Now()
			}
		}
		if !firstPatch.IsZero() && time.Since(firstPatch) > 5*time.Second {
			break
		}
		time.Sleep(200 * time.Millisecond)
	}
	if len(patched) == 0 {
		logLine(start, "taskbar identity: no new Edge/Chrome NewzDeck application window found before timeout")
	} else {
		logLine(start, "taskbar identity applied to %d NewzDeck browser window(s)", len(patched))
	}
}

const errorAlreadyExists = 183
const (
	pythonRuntimeURL    = "https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip"
	pythonRuntimeSHA256 = "4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3"
	mbOK                = 0x00000000
	mbYesNo             = 0x00000004
	mbIconError         = 0x00000010
	mbIconQuestion      = 0x00000020
	idYes               = 6
)

func appDir() string {
	exe, err := os.Executable()
	if err != nil {
		return "."
	}
	return filepath.Dir(exe)
}

func userRoot() string {
	if portable != nil {
		return portable.storage
	}
	if v := strings.TrimSpace(os.Getenv("NEWZDECK_USER_ROOT")); v != "" {
		return v
	}
	base := strings.TrimSpace(os.Getenv("LOCALAPPDATA"))
	if base == "" {
		base = os.TempDir()
	}
	return filepath.Join(base, "NewzDeck")
}

func localVersion() string {
	b, err := os.ReadFile(filepath.Join(appDir(), "version.txt"))
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(b))
}

func logLine(start time.Time, format string, args ...any) {
	root := filepath.Join(userRoot(), "data")
	if portable != nil {
		root = filepath.Join(portable.storage, "logs")
	}
	_ = os.MkdirAll(root, 0755)
	path := filepath.Join(root, "launcher-handoff.log")
	if portable != nil && validatePortablePath(portable.root, path) != nil {
		return
	}
	f, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0644)
	if err != nil {
		return
	}
	defer f.Close()
	if portable != nil {
		var info syscall.ByHandleFileInformation
		if syscall.GetFileInformationByHandle(syscall.Handle(f.Fd()), &info) != nil || info.NumberOfLinks > 1 {
			return
		}
	}
	msg := fmt.Sprintf(format, args...)
	elapsed := time.Since(start).Round(time.Millisecond)
	version := localVersion()
	if version == "" {
		version = "unknown"
	}
	_, _ = fmt.Fprintf(f, "%s [startup-v%s +%s] %s\r\n", time.Now().Format("2006-01-02 15:04:05.000"), version, elapsed, msg)
}

func acquireStartupMutex() (uintptr, bool, error) {
	return acquireNamedStartupMutex(`Local\NewzDeck-Desktop-Startup-Handoff`)
}

func acquireNamedStartupMutex(mutex string) (uintptr, bool, error) {
	name, _ := syscall.UTF16PtrFromString(mutex)
	handle, _, callErr := procCreateMutexW.Call(0, 0, uintptr(unsafe.Pointer(name)))
	return startupMutexResult(handle, callErr)
}

func startupMutexResult(handle uintptr, callErr error) (uintptr, bool, error) {
	if handle == 0 {
		return 0, false, callErr
	}
	if errno, ok := callErr.(syscall.Errno); ok && errno == errorAlreadyExists {
		procCloseHandle.Call(handle)
		return 0, false, nil
	}
	return handle, true, nil
}

func closeHandle(h uintptr) {
	if h != 0 {
		procCloseHandle.Call(h)
	}
}

func listenerPID(port int) (uint32, bool) {
	// GetExtendedTcpTable lets us terminate only the exact desktop backend that
	// answered NewzDeck health on a stale localhost port. This avoids a slow
	// Bootstrap/Core round trip during an installed-version upgrade while leaving
	// Windows service-mode listeners entirely to the compatibility path.
	const (
		afInet              = 2
		tcpTableOwnerPIDAll = 5
	)
	var size uint32
	r1, _, _ := procGetExtendedTcpTable.Call(0, uintptr(unsafe.Pointer(&size)), 0, afInet, tcpTableOwnerPIDAll, 0)
	if size < 4 || (r1 != 0 && r1 != 122) { // ERROR_INSUFFICIENT_BUFFER = 122
		return 0, false
	}
	buf := make([]byte, size)
	r1, _, _ = procGetExtendedTcpTable.Call(uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&size)), 0, afInet, tcpTableOwnerPIDAll, 0)
	if r1 != 0 || len(buf) < 4 {
		return 0, false
	}
	return listenerInTable(buf, port)
}

func listenerInTable(buf []byte, port int) (uint32, bool) {
	const rowSize = 24
	if len(buf) < 4 {
		return 0, false
	}
	count := binary.LittleEndian.Uint32(buf[:4])
	for i := uint32(0); i < count; i++ {
		off := 4 + int(i)*rowSize
		if off+rowSize > len(buf) {
			break
		}
		state := binary.LittleEndian.Uint32(buf[off : off+4])
		localPortRaw := binary.LittleEndian.Uint32(buf[off+8 : off+12])
		owningPID := binary.LittleEndian.Uint32(buf[off+20 : off+24])
		localPort := int(bits.ReverseBytes16(uint16(localPortRaw & 0xffff)))
		if state == 2 && binary.BigEndian.Uint32(buf[off+4:off+8]) == 0x7f000001 && localPort == port && owningPID > 0 {
			return owningPID, true
		}
	}
	return 0, false
}

func terminateStaleDesktopBackend(start time.Time, port int, version string) bool {
	pid, ok := listenerPID(port)
	if !ok {
		logLine(start, "stale desktop backend v%s is on port %d but its listener PID could not be resolved", version, port)
		return false
	}
	// Pin the process object across validation, shutdown, and escalation.
	h, err := syscall.OpenProcess(syscall.PROCESS_TERMINATE|syscall.SYNCHRONIZE|taskbarProcessQueryLimitedInformation, false, pid)
	if err != nil {
		return false
	}
	defer syscall.CloseHandle(h)
	path := processImage(uintptr(h))
	dir := filepath.Join(appDir(), "runtime")
	if !strings.EqualFold(path, filepath.Join(dir, "python.exe")) && !strings.EqualFold(path, filepath.Join(dir, "pythonw.exe")) {
		return false
	}
	current, ok := health(port)
	if !ok || current.Version != version || !current.DesktopMode || current.ServiceMode || current.Portable {
		return false
	}
	if owner, ok := listenerPID(port); !ok || owner != pid {
		return false
	}
	body, _ := json.Marshal(map[string]any{"pid": pid, "version": version})
	resp, err := httpClient.Post(fmt.Sprintf("http://127.0.0.1:%d/api/desktop/shutdown", port), "application/json", bytes.NewReader(body))
	if err == nil {
		var ack struct {
			Accepted bool
			PID      uint32
		}
		accepted := resp.StatusCode == 200 && json.NewDecoder(io.LimitReader(resp.Body, 2048)).Decode(&ack) == nil && ack.Accepted && ack.PID == pid
		resp.Body.Close()
		if accepted {
			if state, err := syscall.WaitForSingleObject(h, 8000); err == nil && state == syscall.WAIT_OBJECT_0 {
				return true
			}
		}
	}
	if owner, ok := listenerPID(port); !ok || owner != pid {
		state, err := syscall.WaitForSingleObject(h, 3000)
		return err == nil && state == syscall.WAIT_OBJECT_0
	}
	if err := syscall.TerminateProcess(h, 1); err != nil {
		logLine(start, "could not terminate owned stale backend: %v", err)
		return false
	}
	state, err := syscall.WaitForSingleObject(h, 3000)
	return err == nil && state == syscall.WAIT_OBJECT_0
}

func readPort() int {
	b, err := os.ReadFile(filepath.Join(userRoot(), "newzdeck.port"))
	if err != nil {
		return 0
	}
	p, _ := strconv.Atoi(strings.TrimSpace(string(b)))
	if p < 1 || p > 65535 {
		return 0
	}
	return p
}

func heartbeatActive(h healthReply) bool {
	// The browser posts a heartbeat every 3 seconds. Treat a recent beat as an
	// active desktop lease, but do not suppress relaunches for the full backend
	// stale-heartbeat lifetime after the Chromium window has been closed.
	if !h.DesktopHeartbeatSeen || h.DesktopHeartbeatAge == nil {
		return false
	}
	return *h.DesktopHeartbeatAge <= 6.5
}

func health(port int) (healthReply, bool) {
	return healthWithGeneration(port, "")
}

func healthWithGeneration(port int, generation string) (healthReply, bool) {
	var h healthReply
	if port < 1 {
		return h, false
	}
	req, err := http.NewRequest(http.MethodGet, fmt.Sprintf("http://127.0.0.1:%d/api/health?startup=1", port), nil)
	if err != nil {
		return h, false
	}
	if generation != "" {
		req.Header.Set("X-NewzDeck-Generation", generation)
	}
	r, err := httpClient.Do(req)
	if err != nil {
		return h, false
	}
	defer r.Body.Close()
	if r.StatusCode != http.StatusOK {
		return h, false
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 64*1024)).Decode(&h); err != nil {
		return h, false
	}
	return h, h.OK
}

func candidatePorts() []int {
	seen := map[int]bool{}
	ports := make([]int, 0, 26)
	if p := readPort(); p > 0 {
		ports = append(ports, p)
		seen[p] = true
	}
	for p := 8765; p < 8790; p++ {
		if !seen[p] {
			ports = append(ports, p)
		}
	}
	return ports
}

func primaryPorts() []int {
	seen := map[int]bool{}
	ports := make([]int, 0, 2)
	if p := readPort(); p > 0 {
		ports = append(ports, p)
		seen[p] = true
	}
	if !seen[8765] {
		ports = append(ports, 8765)
	}
	return ports
}

func currentHealth(version string) (int, healthReply, bool) {
	// Once a backend starts it writes its actual port to newzdeck.port. Poll only
	// that port plus the default instead of scanning 25 localhost ports on every
	// 100 ms startup tick.
	for _, p := range primaryPorts() {
		h, ok := health(p)
		if ok && !h.Portable && strings.TrimSpace(h.Version) == version {
			return p, h, true
		}
	}
	return 0, healthReply{}, false
}

func anyExistingHealth() (int, healthReply, bool) {
	// A full small-range scan is used only once before starting a new backend so
	// an unusual stale listener whose port file was lost can still be handed to
	// the compatibility cleanup path.
	for _, p := range candidatePorts() {
		h, ok := health(p)
		if ok && !h.Portable && strings.TrimSpace(h.Version) != "" {
			return p, h, true
		}
	}
	return 0, healthReply{}, false
}

func launchDetached(path string, env []string, args ...string) error {
	return detachedCommand(path, env, args...).Start()
}

func detachedCommand(path string, env []string, args ...string) *exec.Cmd {
	cmd := exec.Command(path, args...)
	cmd.Dir = appDir()
	if portable != nil {
		cmd.Dir = portable.root
	}
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x00000008}
	cmd.Stdout, cmd.Stderr, cmd.Stdin = nil, nil, nil
	if env != nil {
		cmd.Env = env
	}
	return cmd
}

func runtimePython() string {
	if portable != nil {
		for _, dir := range []string{filepath.Join(portable.storage, "runtime"), filepath.Join(portable.root, "runtime")} {
			for _, name := range []string{"pythonw.exe", "python.exe"} {
				path := filepath.Join(dir, name)
				if validatePortablePath(portable.root, path) == nil {
					if st, err := os.Stat(path); err == nil && st.Mode().IsRegular() {
						return path
					}
				}
			}
		}
		return ""
	}
	candidates := []string{
		filepath.Join(appDir(), "runtime", "pythonw.exe"),
		filepath.Join(appDir(), "runtime", "python.exe"),
	}
	for _, p := range candidates {
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			return p
		}
	}
	return ""
}

func withEnv(base []string, values map[string]string) []string {
	blocked := map[string]bool{}
	for k := range values {
		blocked[strings.ToUpper(k)] = true
	}
	out := make([]string, 0, len(base)+len(values))
	for _, item := range base {
		key := item
		if i := strings.IndexByte(item, '='); i >= 0 {
			key = item[:i]
		}
		if !blocked[strings.ToUpper(key)] {
			out = append(out, item)
		}
	}
	for k, v := range values {
		out = append(out, k+"="+v)
	}
	return out
}

func startFastDesktopBackend(python, version string) error {
	server := filepath.Join(appDir(), "server.py")
	if _, err := os.Stat(server); err != nil {
		return fmt.Errorf("server.py missing: %w", err)
	}
	defaultDownload := filepath.Join(strings.TrimSpace(os.Getenv("USERPROFILE")), "Downloads", "NewzDeck")
	env := withEnv(os.Environ(), map[string]string{
		"NEWZDECK_DESKTOP":              "1",
		"NEWZDECK_SERVICE":              "0",
		"NEWZDECK_NO_OPEN":              "1",
		"NEWZDECK_USER_ROOT":            userRoot(),
		"NEWZDECK_PORT_FILE":            filepath.Join(userRoot(), "newzdeck.port"),
		"NEWZDECK_EXPECTED_VERSION":     version,
		"NEWZDECK_LAUNCHER_PID":         strconv.Itoa(os.Getpid()),
		"NEWZDECK_DEFAULT_DOWNLOAD_DIR": defaultDownload,
	})
	return launchDetached(python, env, server)
}

type desktopBrowserPreferences struct {
	Browser string `json:"desktop_browser"`
	Private *bool  `json:"desktop_private_browsing"`
}

var desktopBrowsers = []struct{ name, exe, label string }{
	{"edge", "msedge.exe", "Microsoft Edge"},
	{"chrome", "chrome.exe", "Google Chrome"},
	{"firefox", "firefox.exe", "Mozilla Firefox"},
}

type desktopBrowserOption struct {
	ID        string `json:"id"`
	Installed bool   `json:"installed"`
	Regular   bool   `json:"regular"`
	Private   bool   `json:"private"`
}

func listDesktopBrowsers() {
	options := make([]desktopBrowserOption, 0, len(desktopBrowsers))
	for _, browser := range desktopBrowsers {
		exe := findBrowserExecutable(browser.exe)
		options = append(options, desktopBrowserOption{
			ID: browser.name, Installed: exe != "",
			Regular: exe != "" && desktopBrowserAllowsMode(exe, false),
			Private: exe != "" && desktopBrowserAllowsMode(exe, true),
		})
	}
	_ = json.NewEncoder(os.Stdout).Encode(options)
}

func readDesktopBrowserPreferences(root string, args []string) (name string, private bool) {
	var saved desktopBrowserPreferences
	if raw, err := os.ReadFile(filepath.Join(root, "data", "settings.json")); err == nil {
		if err := json.Unmarshal(bytes.TrimPrefix(raw, []byte{0xef, 0xbb, 0xbf}), &saved); err != nil {
			saved = desktopBrowserPreferences{}
		}
	}
	name = saved.Browser
	private = saved.Private == nil || *saved.Private
	for _, arg := range args {
		switch {
		case strings.HasPrefix(arg, "--browser="):
			name = strings.TrimPrefix(arg, "--browser=")
		case arg == "--private-browser":
			private = true
		case arg == "--regular-browser":
			private = false
		}
	}
	for _, browser := range desktopBrowsers {
		if name == browser.name {
			return name, private
		}
	}
	return "auto", private
}

func findBrowserExecutable(preferred string) string {
	pf := strings.TrimSpace(os.Getenv("ProgramFiles"))
	pfx86 := strings.TrimSpace(os.Getenv("ProgramFiles(x86)"))
	local := strings.TrimSpace(os.Getenv("LOCALAPPDATA"))
	candidates := []string{
		filepath.Join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(pfx86, "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(pf, "Google", "Chrome", "Application", "chrome.exe"),
		filepath.Join(pfx86, "Google", "Chrome", "Application", "chrome.exe"),
		filepath.Join(local, "Google", "Chrome", "Application", "chrome.exe"),
		filepath.Join(local, "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(pf, "Mozilla Firefox", "firefox.exe"),
		filepath.Join(pfx86, "Mozilla Firefox", "firefox.exe"),
		filepath.Join(local, "Mozilla Firefox", "firefox.exe"),
		filepath.Join(local, "Programs", "Mozilla Firefox", "firefox.exe"),
	}
	for _, p := range candidates {
		if !filepath.IsAbs(p) || (preferred != "" && filepath.Base(p) != preferred) {
			continue
		}
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			return p
		}
	}
	if p, err := exec.LookPath(preferred); err == nil && filepath.IsAbs(p) {
		return p
	}
	return ""
}

// Match the browser's mandatory Windows privacy settings without changing them.
func desktopBrowserAllowsMode(path string, private bool) bool {
	var key, value string
	switch strings.ToLower(filepath.Base(path)) {
	case "chrome.exe":
		key, value = `SOFTWARE\Policies\Google\Chrome`, "IncognitoModeAvailability"
	case "msedge.exe":
		key, value = `SOFTWARE\Policies\Microsoft\Edge`, "InPrivateModeAvailability"
	case "firefox.exe":
		key, value = `SOFTWARE\Policies\Mozilla\Firefox`, "PrivateBrowsingModeAvailability"
		policyPath := filepath.Join(filepath.Dir(path), "distribution", "policies.json")
		if raw, err := os.ReadFile(policyPath); err == nil {
			var policy struct {
				Policies struct {
					Availability *uint32 `json:"PrivateBrowsingModeAvailability"`
					Disabled     bool    `json:"DisablePrivateBrowsing"`
				}
			}
			if json.Unmarshal(raw, &policy) == nil {
				mode := policy.Policies.Availability
				if (mode != nil && (*mode == 1 && private || *mode == 2 && !private)) ||
					(mode == nil && policy.Policies.Disabled && private) {
					return false
				}
			}
		}
	default:
		return false
	}
	subKey, _ := syscall.UTF16PtrFromString(key)
	for _, hive := range []syscall.Handle{syscall.HKEY_LOCAL_MACHINE, syscall.HKEY_CURRENT_USER} {
		var handle syscall.Handle
		err := syscall.RegOpenKeyEx(hive, subKey, 0, syscall.KEY_QUERY_VALUE, &handle)
		if err == syscall.ERROR_FILE_NOT_FOUND || err == syscall.ERROR_PATH_NOT_FOUND || err == syscall.ERROR_ACCESS_DENIED {
			continue
		}
		if err != nil {
			continue
		}
		mode, present := desktopPolicyDWORD(handle, value)
		if !present && strings.HasSuffix(key, `\Firefox`) {
			mode, _ = desktopPolicyDWORD(handle, "DisablePrivateBrowsing")
		}
		syscall.RegCloseKey(handle)
		if mode == 1 && private || mode == 2 && !private {
			return false
		}
	}
	return true
}

func desktopPolicyDWORD(handle syscall.Handle, name string) (uint32, bool) {
	value, _ := syscall.UTF16PtrFromString(name)
	var data [4]byte
	var kind uint32
	size := uint32(len(data))
	if err := syscall.RegQueryValueEx(handle, value, nil, &kind, &data[0], &size); err != nil || size != 4 || kind != syscall.REG_DWORD {
		return 0, false
	}
	return binary.LittleEndian.Uint32(data[:]), true
}

func chooseDesktopBrowser(title, target string) (path string, private bool, err error) {
	name, private := readDesktopBrowserPreferences(userRoot(), os.Args[1:])
	requested := "Chrome, Firefox, or Edge"
	var alternativePath, alternativeName string
	for _, browser := range desktopBrowsers {
		exe := findBrowserExecutable(browser.exe)
		if name == browser.name {
			requested = browser.label
		}
		if exe == "" || !desktopBrowserAllowsMode(exe, private) {
			continue
		}
		if name == "auto" || browser.name == name {
			return exe, private, nil
		}
		if alternativePath == "" {
			alternativePath, alternativeName = exe, browser.label
		}
	}
	mode := "regular"
	otherFlag := "--private-browser"
	if private {
		mode = "private"
		otherFlag = "--regular-browser"
	}
	if alternativePath != "" {
		note := fmt.Sprintf("%s is unavailable in %s mode. Open %s in %s in the same mode this time?", requested, mode, target, alternativeName)
		if messageBox(note, title, mbYesNo|mbIconQuestion) == idYes {
			return alternativePath, private, nil
		}
		return "", private, nil
	}
	return "", private, fmt.Errorf("%s is unavailable in %s mode. Install a supported browser, review its browsing policy, or explicitly launch NewzDeck once with %s", requested, mode, otherFlag)
}

func desktopBrowserArguments(browser, url, profile string, private bool) []string {
	name := strings.ToLower(filepath.Base(browser))
	if name == "firefox.exe" {
		mode := "--new-window"
		if private {
			mode = "--private-window"
		}
		args := []string{mode, url}
		if profile != "" {
			args = append([]string{"--profile", profile, "--no-remote"}, args...)
		}
		return args
	}
	args := []string{"--start-maximized", "--app=" + url}
	if private {
		flag := "--incognito"
		if name == "msedge.exe" {
			flag = "--inprivate"
		}
		args = append(args, flag)
	}
	if profile != "" {
		args = append(args, "--user-data-dir="+profile, "--disable-sync", "--no-first-run",
			"--disable-background-mode", "--disable-crash-reporter")
	}
	return args
}

func easynewsBrowserArguments(browser, profile string, private bool) []string {
	const url = "https://members.easynews.com/"
	name := strings.ToLower(filepath.Base(browser))
	if name == "firefox.exe" {
		mode := "--new-window"
		if private {
			mode = "--private-window"
		}
		args := []string{mode, url}
		if profile != "" {
			args = append([]string{"--profile", profile, "--no-remote"}, args...)
		}
		return args
	}
	args := []string{"--new-window", url}
	if private {
		flag := "--incognito"
		if name == "msedge.exe" {
			flag = "--inprivate"
		}
		args = append([]string{flag}, args...)
	}
	if profile != "" {
		args = append(args, "--user-data-dir="+profile, "--disable-sync", "--no-first-run", "--disable-background-mode")
	}
	return args
}

func openEasynews() error {
	browser, private, err := chooseDesktopBrowser("Open Easynews", "Easynews")
	if err != nil || browser == "" {
		return err
	}
	profile := ""
	var environment []string
	name := strings.TrimSuffix(strings.ToLower(filepath.Base(browser)), ".exe")
	easynewsName := name + "-easynews"
	if private {
		easynewsName += "-private"
	}
	if portable != nil {
		if err := portable.prepare(); err != nil {
			return err
		}
		profile = filepath.Join(portable.storage, "browser-profile", easynewsName)
		if err := validatePortablePath(portable.root, profile); err != nil {
			return err
		}
		if err := os.MkdirAll(profile, 0700); err != nil {
			return err
		}
		environment = portable.childEnv(map[string]string{})
	} else if name == "firefox" {
		profile = filepath.Join(userRoot(), "browser-profile", easynewsName)
		if err := os.MkdirAll(profile, 0700); err != nil {
			return err
		}
	}
	return launchDetached(browser, environment, easynewsBrowserArguments(browser, profile, private)...)
}

func backupLaunchURL(root string, port int) string {
	url := fmt.Sprintf("http://127.0.0.1:%d/", port)
	b, err := os.ReadFile(filepath.Join(root, "data", fmt.Sprintf("backup-authorization-%d.txt", port)))
	if err == nil && len(b) == 64 && strings.Trim(string(b), "0123456789abcdef") == "" {
		url += "#ndtoken=" + string(b)
	}
	return url
}

func openDesktopApp(start time.Time, port int) error {
	return openDesktopBrowserURL(start, backupLaunchURL(userRoot(), port))
}

func openDesktopBrowserURL(start time.Time, url string) error {
	title := "NewzDeck"
	if portable != nil {
		title = "NewzDeck Portable"
	}
	browser, private, err := chooseDesktopBrowser(title, title)
	if err != nil || browser == "" {
		if err != nil {
			return err
		}
		return fmt.Errorf("browser selection was cancelled")
	}
	if portable != nil {
		profile, err := portable.prepareBrowserProfile(browser, private)
		if err != nil {
			return err
		}
		return launchDetached(browser, portable.childEnv(map[string]string{}), desktopBrowserArguments(browser, url, profile, private)...)
	}
	profile := filepath.Join(userRoot(), "browser-profile", strings.ToLower(filepath.Base(browser)))
	if strings.EqualFold(filepath.Base(browser), "firefox.exe") {
		profile = filepath.Join(userRoot(), "browser-profile", firefoxProfileName(private))
		if err := prepareFirefoxProfile(profile); err != nil {
			return err
		}
	}
	before := taskbarBrowserWindows()
	cmd := detachedCommand(browser, nil, desktopBrowserArguments(browser, url, profile, private)...)
	if err := cmd.Start(); err != nil {
		return err
	}
	defer cmd.Process.Release()
	taskbarPatchNewWindow(start, before, uint32(cmd.Process.Pid))
	return nil
}

func browserHandoffRequest(baseURL, token, action string) bool {
	body, _ := json.Marshal(map[string]string{"token": token})
	response, err := httpClient.Post(baseURL+"api/app/browser-window/"+action, "application/json", bytes.NewReader(body))
	if err != nil {
		return false
	}
	defer response.Body.Close()
	var result struct {
		Accepted bool `json:"accepted"`
	}
	return response.StatusCode == 200 && json.NewDecoder(io.LimitReader(response.Body, 2048)).Decode(&result) == nil && result.Accepted
}

func handleBrowserHandoff(start time.Time) bool {
	var token string
	var port int
	for _, arg := range os.Args[1:] {
		if strings.HasPrefix(arg, "--replace-window=") {
			token = strings.TrimPrefix(arg, "--replace-window=")
		}
		if strings.HasPrefix(arg, "--backend-port=") {
			port, _ = strconv.Atoi(strings.TrimPrefix(arg, "--backend-port="))
		}
	}
	if token == "" {
		return false
	}
	if len(token) != 64 || strings.Trim(token, "0123456789abcdef") != "" || port < 1 || port > 65535 {
		return true
	}
	baseURL := fmt.Sprintf("http://127.0.0.1:%d/", port)
	if !browserHandoffRequest(baseURL, token, "claim") {
		return true
	}
	if opened, err := detectPortable(); err == nil {
		if opened != nil {
			rec := opened.portRecord()
			_, ownsPort := opened.ownHealth(rec)
			if !ownsPort || rec.Port != port || opened.prepare() != nil {
				browserHandoffRequest(baseURL, token, "failed")
				return true
			}
			portable = opened
		}
	} else {
		browserHandoffRequest(baseURL, token, "failed")
		return true
	}
	if err := openDesktopBrowserURL(start, baseURL+"#newzdeck-window="+token); err != nil {
		browserHandoffRequest(baseURL, token, "failed")
	}
	return true
}

func waitCurrentBackend(version string, deadline time.Time) (int, healthReply, bool) {
	for time.Now().Before(deadline) {
		if p, h, ok := currentHealth(version); ok {
			return p, h, true
		}
		time.Sleep(100 * time.Millisecond)
	}
	return 0, healthReply{}, false
}

func waitHeartbeat(version string, deadline time.Time) (int, bool) {
	for time.Now().Before(deadline) {
		if p, h, ok := currentHealth(version); ok && h.DesktopMode && heartbeatActive(h) {
			return p, true
		}
		time.Sleep(125 * time.Millisecond)
	}
	return 0, false
}

func messageBox(text, title string, flags uintptr) int {
	ptext, _ := syscall.UTF16PtrFromString(text)
	ptitle, _ := syscall.UTF16PtrFromString(title)
	r, _, _ := procMessageBoxW.Call(0, uintptr(unsafe.Pointer(ptext)), uintptr(unsafe.Pointer(ptitle)), flags)
	return int(r)
}

func runtimeReadyAt(dir string) bool {
	for _, name := range []string{"python.exe", "pythonw.exe"} {
		if st, err := os.Stat(filepath.Join(dir, name)); err == nil && !st.IsDir() {
			return true
		}
	}
	return false
}

func unzipRuntime(data []byte, dst string) error {
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return err
	}
	cleanDst, err := filepath.Abs(dst)
	if err != nil {
		return err
	}
	for _, f := range zr.File {
		name := filepath.Clean(filepath.FromSlash(f.Name))
		if filepath.IsAbs(name) || name == ".." || strings.HasPrefix(name, ".."+string(os.PathSeparator)) {
			return fmt.Errorf("unsafe path in CPython archive: %q", f.Name)
		}
		target := filepath.Join(cleanDst, name)
		absTarget, err := filepath.Abs(target)
		if err != nil {
			return err
		}
		if absTarget != cleanDst && !strings.HasPrefix(strings.ToLower(absTarget), strings.ToLower(cleanDst+string(os.PathSeparator))) {
			return fmt.Errorf("unsafe extraction target: %q", f.Name)
		}
		if f.FileInfo().IsDir() {
			if err := os.MkdirAll(target, 0755); err != nil {
				return err
			}
			continue
		}
		if err := os.MkdirAll(filepath.Dir(target), 0755); err != nil {
			return err
		}
		r, err := f.Open()
		if err != nil {
			return err
		}
		w, err := os.OpenFile(target, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0644)
		if err != nil {
			r.Close()
			return err
		}
		_, copyErr := io.Copy(w, io.LimitReader(r, 64*1024*1024))
		closeErr := w.Close()
		r.Close()
		if copyErr != nil {
			return copyErr
		}
		if closeErr != nil {
			return closeErr
		}
	}
	return nil
}

func provisionRuntime(start time.Time) error {
	if runtimePython() != "" {
		return nil
	}
	if messageBox("NewzDeck needs its private Python 3.12 runtime.\n\nDownload and install the official CPython 3.12.10 embeddable runtime now?", "NewzDeck", mbYesNo|mbIconQuestion) != idYes {
		return fmt.Errorf("runtime installation canceled")
	}
	logLine(start, "downloading official CPython 3.12.10 embeddable runtime")
	client := &http.Client{Timeout: 3 * time.Minute}
	req, _ := http.NewRequest("GET", pythonRuntimeURL, nil)
	req.Header.Set("User-Agent", "NewzDeck/3.6.7")
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("CPython download failed: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("python.org returned HTTP %d", resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, 32*1024*1024+1))
	if err != nil {
		return err
	}
	if len(data) == 0 || len(data) > 32*1024*1024 {
		return fmt.Errorf("CPython runtime download has an invalid size")
	}
	actual := fmt.Sprintf("%x", sha256.Sum256(data))
	if !strings.EqualFold(actual, pythonRuntimeSHA256) {
		return fmt.Errorf("CPython SHA-256 verification failed (got %s)", actual)
	}
	target := filepath.Join(appDir(), "runtime")
	tmp := filepath.Join(appDir(), fmt.Sprintf("runtime.new-%d", os.Getpid()))
	if portable != nil {
		target = filepath.Join(portable.storage, "runtime")
		tmp, err = os.MkdirTemp(portable.temp, "runtime-new-")
		if err != nil {
			return err
		}
	} else {
		_ = os.RemoveAll(tmp)
		if err := os.MkdirAll(tmp, 0755); err != nil {
			return err
		}
	}
	if err := unzipRuntime(data, tmp); err != nil {
		_ = os.RemoveAll(tmp)
		return fmt.Errorf("runtime extraction failed: %w", err)
	}
	if !runtimeReadyAt(tmp) {
		_ = os.RemoveAll(tmp)
		return fmt.Errorf("runtime extraction did not produce python.exe")
	}
	// The embeddable distribution's default ._pth already contains python312.zip
	// and '.', which is sufficient because NewzDeck loads its sibling modules by
	// explicit file path. Keep the upstream isolation policy intact.
	if runtimeReadyAt(target) {
		_ = os.RemoveAll(tmp)
		return nil
	}
	_ = os.RemoveAll(target)
	if err := os.Rename(tmp, target); err != nil {
		_ = os.RemoveAll(tmp)
		return fmt.Errorf("could not activate private runtime: %w", err)
	}
	logLine(start, "verified CPython runtime installed successfully")
	return nil
}

func fatal(start time.Time, format string, args ...any) {
	msg := fmt.Sprintf(format, args...)
	logLine(start, "%s", msg)
	messageBox(msg, "NewzDeck", mbOK|mbIconError)
}

const portableMarker = "NewzDeck.portable"

type portablePaths struct {
	root, storage, temp, id string
}

type portablePortRecord struct {
	Port       int    `json:"port"`
	PackageID  string `json:"package_id"`
	Generation string `json:"runtime_generation"`
}

var portable *portablePaths

func detectPortable() (*portablePaths, error) {
	exe, err := os.Executable()
	if err != nil {
		return nil, fmt.Errorf("could not locate the NewzDeck launcher: %w", err)
	}
	root, err := filepath.EvalSymlinks(filepath.Dir(exe))
	if err != nil {
		return nil, fmt.Errorf("could not resolve the NewzDeck folder: %w", err)
	}
	marker := filepath.Join(root, portableMarker)
	st, err := os.Lstat(marker)
	if os.IsNotExist(err) {
		return nil, nil
	} else if err != nil {
		return nil, err
	}
	if !st.Mode().IsRegular() || st.Size() > 128 {
		return nil, fmt.Errorf("invalid NewzDeck portable marker at %s", marker)
	}
	if err := validatePortablePath(root, marker); err != nil {
		return nil, err
	}
	if data, err := os.ReadFile(marker); err != nil || strings.TrimSpace(string(data)) != "NewzDeck Portable 1" {
		return nil, fmt.Errorf("invalid NewzDeck portable marker at %s", marker)
	}
	directory, err := os.Open(root)
	if err != nil {
		return nil, err
	}
	defer directory.Close()
	var info syscall.ByHandleFileInformation
	if err := syscall.GetFileInformationByHandle(syscall.Handle(directory.Fd()), &info); err != nil {
		return nil, err
	}
	identity := fmt.Sprintf("%s:%x:%x:%x", strings.ToLower(root), info.VolumeSerialNumber, info.FileIndexHigh, info.FileIndexLow)
	storage := filepath.Join(root, "storage")
	return &portablePaths{root, storage, filepath.Join(storage, "temp"), fmt.Sprintf("%x", sha256.Sum256([]byte(identity)))}, nil
}

func validatePortablePath(root, path string) error {
	rel, err := filepath.Rel(root, path)
	if err != nil || rel == ".." || strings.HasPrefix(rel, `..\`) {
		return fmt.Errorf("portable path escapes the package: %s", path)
	}
	for p := path; !strings.EqualFold(p, root); p = filepath.Dir(p) {
		wide, err := syscall.UTF16PtrFromString(p)
		if err != nil {
			return err
		}
		attrs, err := syscall.GetFileAttributes(wide)
		if err == nil && attrs&syscall.FILE_ATTRIBUTE_REPARSE_POINT != 0 {
			return fmt.Errorf("portable path uses a link or reparse point: %s", p)
		}
		if err != nil && !os.IsNotExist(err) {
			return fmt.Errorf("could not inspect portable path %s: %w", p, err)
		}
	}
	return nil
}

func (p *portablePaths) prepare() error {
	for _, name := range []string{"", "temp", "logs", "browser-profile"} {
		dir := filepath.Join(p.storage, name)
		if err := validatePortablePath(p.root, dir); err != nil {
			return err
		}
		if err := os.MkdirAll(dir, 0700); err != nil {
			return err
		}
		f, err := os.CreateTemp(dir, ".write-test-")
		if err != nil {
			return err
		}
		if err := f.Close(); err != nil {
			return err
		}
		if err := os.Remove(f.Name()); err != nil {
			return err
		}
	}
	return filepath.WalkDir(p.storage, func(path string, entry os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.Type()&os.ModeType != 0 && !entry.IsDir() {
			return fmt.Errorf("portable storage contains a link or special file: %s", path)
		}
		profile := filepath.Join(p.storage, "browser-profile")
		if rel, err := filepath.Rel(profile, path); err == nil && !entry.IsDir() && rel != ".." && !strings.HasPrefix(rel, `..\`) {
			wide, err := syscall.UTF16PtrFromString(path)
			if err != nil {
				return err
			}
			handle, err := syscall.CreateFile(wide, 0, syscall.FILE_SHARE_READ|syscall.FILE_SHARE_WRITE|syscall.FILE_SHARE_DELETE,
				nil, syscall.OPEN_EXISTING, syscall.FILE_FLAG_OPEN_REPARSE_POINT, 0)
			if os.IsNotExist(err) {
				return nil // Chromium can remove temporary files during a reattach.
			}
			if err != nil {
				return fmt.Errorf("could not inspect portable browser file %s: %w", path, err)
			}
			var info syscall.ByHandleFileInformation
			err = syscall.GetFileInformationByHandle(handle, &info)
			syscall.CloseHandle(handle)
			if err != nil {
				return fmt.Errorf("could not inspect portable browser file %s: %w", path, err)
			}
			if info.NumberOfLinks > 1 || info.FileAttributes&syscall.FILE_ATTRIBUTE_REPARSE_POINT != 0 {
				return fmt.Errorf("portable browser profile contains a linked file: %s", path)
			}
		}
		return nil
	})
}

func (p *portablePaths) portRecord() portablePortRecord {
	var rec portablePortRecord
	b, err := os.ReadFile(filepath.Join(p.storage, "desktop-port.json"))
	if err != nil || json.Unmarshal(b, &rec) != nil || rec.Port < 1024 || rec.Port > 65535 {
		return portablePortRecord{}
	}
	return rec
}

func (p *portablePaths) ownHealth(rec portablePortRecord) (healthReply, bool) {
	if p.id != rec.PackageID || len(rec.Generation) != 64 {
		return healthReply{}, false
	}
	h, ok := healthWithGeneration(rec.Port, rec.Generation)
	return h, ok && h.Portable && h.DesktopMode && !h.ServiceMode && h.PackageID == p.id && h.Generation == rec.Generation
}

func (p *portablePaths) childEnv(values map[string]string) []string {
	for _, key := range []string{"TEMP", "TMP", "TMPDIR"} {
		values[key] = p.temp
	}
	return withEnv(os.Environ(), values)
}

func preparePortableProfile(profile string) error {
	directory := filepath.Join(profile, "Default")
	if err := os.MkdirAll(directory, 0700); err != nil {
		return err
	}
	prefs := filepath.Join(directory, "Preferences")
	file, err := os.OpenFile(prefs, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if os.IsExist(err) {
		return nil
	}
	if err != nil {
		return err
	}
	_, writeErr := io.WriteString(file, `{"credentials_enable_service":false,"credentials_enable_autosignin":false,"profile":{"password_manager_enabled":false}}`)
	closeErr := file.Close()
	if writeErr != nil || closeErr != nil {
		_ = os.Remove(prefs)
		return fmt.Errorf("could not initialize portable browser preferences: %v / %v", writeErr, closeErr)
	}
	return nil
}

func firefoxProfileName(private bool) string {
	if private {
		return "firefox-private"
	}
	return "firefox"
}

func prepareFirefoxProfile(profile string) error {
	chrome := filepath.Join(profile, "chrome")
	if err := os.MkdirAll(chrome, 0700); err != nil {
		return err
	}
	// Firefox app windows are regular-only. In these NewzDeck-owned profiles,
	// retain the Windows caption and remove the Firefox toolbars in both modes.
	prefs := `user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.aboutwelcome.enabled", false);
user_pref("browser.startup.homepage_override.mstone", "ignore");
user_pref("signon.rememberSignons", false);
user_pref("browser.tabs.inTitlebar", 0);
user_pref("browser.tabs.drawInTitlebar", false);
user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);
`
	if err := os.WriteFile(filepath.Join(profile, "user.js"), []byte(prefs), 0600); err != nil {
		return err
	}
	const stylesheet = `@-moz-document url("chrome://browser/content/browser.xhtml") {
  #navigator-toolbox, #sidebar-main, #sidebar-box, #sidebar-splitter {
    display: none !important;
  }
}
`
	return os.WriteFile(filepath.Join(chrome, "userChrome.css"), []byte(stylesheet), 0600)
}

func (p *portablePaths) prepareBrowserProfile(browser string, private bool) (string, error) {
	name := strings.ToLower(filepath.Base(browser))
	profileName := strings.TrimSuffix(name, ".exe")
	if name == "firefox.exe" {
		// Firefox holds a profile lock. An independent private profile lets the
		// replacement window start while the regular window is still open.
		profileName = firefoxProfileName(private)
	}
	profile := filepath.Join(p.storage, "browser-profile", profileName)
	if err := validatePortablePath(p.root, profile); err != nil {
		return "", err
	}
	var err error
	if name == "firefox.exe" {
		err = prepareFirefoxProfile(profile)
	} else {
		err = preparePortableProfile(profile)
	}
	return profile, err
}

func runPortable(start time.Time, p *portablePaths) error {
	mutex, acquired, err := acquireNamedStartupMutex(`Local\NewzDeck-Portable-` + p.id)
	if err != nil {
		return fmt.Errorf("could not coordinate startup for this portable folder: %w", err)
	}
	if !acquired {
		return nil
	}
	defer closeHandle(mutex)
	if err := p.prepare(); err != nil {
		return fmt.Errorf("NewzDeck cannot use portable storage at %s: %w", p.storage, err)
	}
	portable = p
	version := localVersion()
	if version == "" {
		return fmt.Errorf("NewzDeck Portable could not read version.txt. Extract the complete ZIP and try again")
	}
	browser, private, err := chooseDesktopBrowser("NewzDeck Portable", "NewzDeck Portable")
	if err != nil || browser == "" {
		return err
	}
	profile, err := p.prepareBrowserProfile(browser, private)
	if err != nil {
		return fmt.Errorf("could not prepare a portable browser profile: %w", err)
	}
	rec := p.portRecord()
	if h, ok := p.ownHealth(rec); ok {
		if h.Version != version {
			return fmt.Errorf("NewzDeck Portable v%s is still running from this folder. Close its window and wait for the backend to exit before starting v%s", h.Version, version)
		}
		if heartbeatActive(h) {
			return nil
		}
	} else {
		if err := provisionRuntime(start); err != nil {
			return fmt.Errorf("NewzDeck Portable could not prepare Python: %w", err)
		}
		server := filepath.Join(p.root, "server.py")
		if err := validatePortablePath(p.root, server); err != nil {
			return err
		}
		if st, err := os.Stat(server); err != nil || !st.Mode().IsRegular() {
			return fmt.Errorf("NewzDeck Portable could not read server.py. Extract the complete ZIP and try again")
		}
		var token [32]byte
		if _, err := rand.Read(token[:]); err != nil {
			return err
		}
		generation := fmt.Sprintf("%x", token[:])
		env := p.childEnv(map[string]string{
			"NEWZDECK_PORTABLE_ROOT": p.root, "NEWZDECK_PORTABLE_ID": p.id,
			"NEWZDECK_PORTABLE_GENERATION": generation, "NEWZDECK_PORT": strconv.Itoa(rec.Port),
			"NEWZDECK_LAUNCHER_PID": strconv.Itoa(os.Getpid()),
		})
		if err := launchDetached(runtimePython(), env, "-B", server); err != nil {
			return fmt.Errorf("NewzDeck Portable could not start its backend: %w", err)
		}
		deadline := time.Now().Add(30 * time.Second)
		for {
			rec = p.portRecord()
			if rec.Generation == generation {
				if h, ok := p.ownHealth(rec); ok && h.Version == version {
					break
				}
			}
			if time.Now().After(deadline) {
				return fmt.Errorf("NewzDeck Portable did not start. Check storage permissions and %s", filepath.Join(p.storage, "logs", "backend-startup.log"))
			}
			time.Sleep(125 * time.Millisecond)
		}
	}
	url := backupLaunchURL(p.storage, rec.Port)
	if err := launchDetached(browser, p.childEnv(map[string]string{}), desktopBrowserArguments(browser, url, profile, private)...); err != nil {
		return fmt.Errorf("NewzDeck Portable could not open its browser window: %w", err)
	}
	deadline := time.Now().Add(25 * time.Second)
	for time.Now().Before(deadline) {
		if h, ok := p.ownHealth(rec); ok && heartbeatActive(h) {
			return nil
		}
		time.Sleep(125 * time.Millisecond)
	}
	return fmt.Errorf("NewzDeck Portable started its backend, but its browser did not connect. Close any window for this folder and try again with Chrome, Firefox, or Edge")
}

func main() {
	started := time.Now()
	if len(os.Args) == 2 && os.Args[1] == "--browser-options" {
		listDesktopBrowsers()
		return
	}
	if handleBrowserHandoff(started) {
		return
	}
	if len(os.Args) == 2 && os.Args[1] == "--open-easynews" {
		detected, err := detectPortable()
		if err == nil {
			portable = detected
			err = openEasynews()
		}
		if err != nil {
			messageBox(err.Error(), "Open Easynews", mbOK|mbIconError)
		}
		return
	}
	if detected, err := detectPortable(); err != nil {
		messageBox(err.Error(), "NewzDeck Portable", mbOK|mbIconError)
		return
	} else if detected != nil {
		for _, arg := range os.Args[1:] {
			if arg == "--close-app-windows" || arg == "--taskbar-identify" {
				return
			}
		}
		if err := runPortable(started, detected); err != nil {
			messageBox(err.Error(), "NewzDeck Portable", mbOK|mbIconError)
		}
		return
	}
	for _, arg := range os.Args[1:] {
		if arg == "--close-app-windows" {
			os.Exit(closeNewzDeckBrowserWindows(started))
		}
	}
	mutex, acquired, err := acquireStartupMutex()
	if err != nil {
		messageBox(fmt.Sprintf("Cannot coordinate NewzDeck startup: %v", err), "NewzDeck", mbOK|mbIconError)
		os.Exit(1)
	}
	if !acquired {
		logLine(started, "startup already in progress; suppressing duplicate shortcut click")
		return
	}
	defer closeHandle(mutex)
	taskbarSetCurrentAUMID(started, "NewzDeck.Desktop")
	version := localVersion()
	if version == "" {
		fatal(started, "NewzDeck could not read version.txt.")
		return
	}

	python := runtimePython()
	if p, h, ok := anyExistingHealth(); ok {
		if strings.TrimSpace(h.Version) != version {
			if h.DesktopMode && !h.ServiceMode && terminateStaleDesktopBackend(started, p, h.Version) {
				// Continue below with the current source-built runtime/backend.
			} else if h.ServiceMode {
				fatal(started, "A different NewzDeck background-service version (v%s) is still running. Stop or repair that service, then launch NewzDeck again.", h.Version)
				return
			} else {
				fatal(started, "An older NewzDeck backend (v%s) is still using local port %d and could not be handed over safely. Close it and try again.", h.Version, p)
				return
			}
		} else {
			if heartbeatActive(h) {
				logLine(started, "active NewzDeck UI heartbeat already exists on port %d; suppressing duplicate launch", p)
				return
			}
			logLine(started, "current-version backend already healthy on port %d (service=%v); attaching UI directly", p, h.ServiceMode)
			if err := openDesktopApp(started, p); err != nil {
				fatal(started, "NewzDeck could not open its application window: %v", err)
				return
			}
			if h.DesktopMode {
				if hp, ok := waitHeartbeat(version, time.Now().Add(15*time.Second)); ok {
					logLine(started, "desktop heartbeat established after direct attach on port %d", hp)
				}
			}
			return
		}
	}

	if python == "" {
		if err := provisionRuntime(started); err != nil {
			fatal(started, "NewzDeck could not install its private runtime.\n\n%v", err)
			return
		}
		python = runtimePython()
		if python == "" {
			fatal(started, "NewzDeck's private runtime was installed but python.exe could not be found.")
			return
		}
	}

	logLine(started, "private runtime ready; starting desktop backend directly")
	if err := startFastDesktopBackend(python, version); err != nil {
		fatal(started, "NewzDeck could not start its local backend.\n\n%v", err)
		return
	}
	p, h, ok := waitCurrentBackend(version, time.Now().Add(25*time.Second))
	if !ok {
		fatal(started, "NewzDeck's local backend did not become ready. Check %%LOCALAPPDATA%%\\NewzDeck\\logs\\server.log and launcher-handoff.log for startup details.")
		return
	}
	if h.ServiceMode {
		logLine(started, "service backend won startup race on port %d; attaching UI", p)
	}
	logLine(started, "backend healthy on port %d; opening UI immediately", p)
	if err := openDesktopApp(started, p); err != nil {
		fatal(started, "NewzDeck could not open its application window.\n\n%v", err)
		return
	}
	if h.DesktopMode {
		if hp, ok := waitHeartbeat(version, time.Now().Add(15*time.Second)); ok {
			logLine(started, "desktop heartbeat established on port %d; startup complete", hp)
		} else {
			logLine(started, "UI process launched but no desktop heartbeat arrived within 15s")
		}
	}
}
