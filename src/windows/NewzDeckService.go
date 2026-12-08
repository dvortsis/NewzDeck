// NewzDeckService is NewzDeck's Windows Service wrapper and elevated service
// maintenance helper. It contains no downloader implementation; it starts the
// same published Python backend in NEWZDECK_SERVICE mode.
// Copyright (C) 2026 NewzDeck contributors.
// SPDX-License-Identifier: GPL-3.0-only
package main

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

const serviceName = "NewzDeckService"
const (
	serviceWin32OwnProcess              = 0x10
	serviceStartPending                 = 2
	serviceStopPending                  = 3
	serviceRunning                      = 4
	serviceStopped                      = 1
	serviceAcceptStop                   = 1
	serviceControlStop                  = 1
	errorFailedServiceControllerConnect = 1063
)

type serviceStatus struct {
	ServiceType             uint32
	CurrentState            uint32
	ControlsAccepted        uint32
	Win32ExitCode           uint32
	ServiceSpecificExitCode uint32
	CheckPoint              uint32
	WaitHint                uint32
}
type serviceTableEntry struct {
	Name *uint16
	Proc uintptr
}

var (
	advapi32                        = syscall.NewLazyDLL("advapi32.dll")
	procStartServiceCtrlDispatcherW = advapi32.NewProc("StartServiceCtrlDispatcherW")
	procRegisterServiceCtrlHandlerW = advapi32.NewProc("RegisterServiceCtrlHandlerW")
	procSetServiceStatus            = advapi32.NewProc("SetServiceStatus")
	statusHandle                    uintptr
	stopOnce                        sync.Once
	stopCh                          = make(chan struct{})
)

func p16(s string) *uint16 { p, _ := syscall.UTF16PtrFromString(s); return p }
func appDir() string       { p, _ := os.Executable(); return filepath.Dir(p) }
func defaultUserRoot() string {
	b := strings.TrimSpace(os.Getenv("LOCALAPPDATA"))
	if b == "" {
		b = os.TempDir()
	}
	return filepath.Join(b, "NewzDeck")
}
func argValue(name, fallback string) string {
	for i := 1; i < len(os.Args)-1; i++ {
		if os.Args[i] == name {
			return os.Args[i+1]
		}
	}
	return fallback
}
func hasArg(name string) bool {
	for _, a := range os.Args[1:] {
		if a == name {
			return true
		}
	}
	return false
}

func writeJSONAtomic(path string, v any) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	f, err := os.CreateTemp(dir, ".service-state-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	err = json.NewEncoder(f).Encode(v)
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	ok, _, err := syscall.NewLazyDLL("kernel32.dll").NewProc("MoveFileExW").Call(uintptr(unsafe.Pointer(p16(f.Name()))), uintptr(unsafe.Pointer(p16(path))), 1|8)
	if ok == 0 {
		return err
	}
	return nil
}
func writeState(root, status, detail string, restarts int) error {
	return writeJSONAtomic(filepath.Join(root, "data", "service-state.json"), map[string]any{"status": status, "detail": detail, "pid": os.Getpid(), "restarts": restarts, "updated_at": time.Now().Format(time.RFC3339)})
}
func setStatus(state, accepted, checkpoint, waitHint, exitCode uint32) {
	if statusHandle == 0 {
		return
	}
	s := serviceStatus{ServiceType: serviceWin32OwnProcess, CurrentState: state, ControlsAccepted: accepted, CheckPoint: checkpoint, WaitHint: waitHint, Win32ExitCode: exitCode}
	procSetServiceStatus.Call(statusHandle, uintptr(unsafe.Pointer(&s)))
}
func serviceHandler(ctrl uint32) uintptr {
	if ctrl == serviceControlStop {
		setStatus(serviceStopPending, 0, 1, 15000, 0)
		stopOnce.Do(func() { close(stopCh) })
	}
	return 0
}

func runtimePython() string {
	for _, n := range []string{"python.exe", "pythonw.exe"} {
		p := filepath.Join(appDir(), "runtime", n)
		if st, e := os.Stat(p); e == nil && !st.IsDir() {
			return p
		}
	}
	return ""
}
func localVersion() string {
	b, e := os.ReadFile(filepath.Join(appDir(), "version.txt"))
	if e != nil {
		return ""
	}
	return strings.TrimSpace(string(b))
}
func withEnv(base []string, vals map[string]string) []string {
	blocked := map[string]bool{}
	for k := range vals {
		blocked[strings.ToUpper(k)] = true
	}
	out := make([]string, 0, len(base)+len(vals))
	for _, item := range base {
		k := item
		if i := strings.IndexByte(item, '='); i >= 0 {
			k = item[:i]
		}
		if !blocked[strings.ToUpper(k)] {
			out = append(out, item)
		}
	}
	for k, v := range vals {
		out = append(out, k+"="+v)
	}
	return out
}

const serviceSID = "S-1-5-80-3440036889-2097701975-3454342796-3277902848-934701993"
const serviceAccount = "NT SERVICE\\NewzDeckService"

func protectedDir() (string, error) {
	var buf [260]uint16
	hr, _, _ := syscall.NewLazyDLL("shell32.dll").NewProc("SHGetFolderPathW").Call(0, 0x26, 0, 0, uintptr(unsafe.Pointer(&buf[0])))
	if hr != 0 {
		return "", fmt.Errorf("cannot locate Program Files: HRESULT %x", hr)
	}
	return filepath.Join(syscall.UTF16ToString(buf[:]), "NewzDeck", "Service"), nil
}

func isServiceIdentity() bool {
	token, err := syscall.OpenCurrentProcessToken()
	if err != nil {
		return false
	}
	defer token.Close()
	user, err := token.GetTokenUser()
	if err != nil {
		return false
	}
	sid, err := user.User.Sid.String()
	return err == nil && sid == serviceSID
}

func trustedSID(s string) bool {
	return s == "S-1-5-18" || s == "S-1-5-32-544" ||
		s == "S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464"
}

func verifyACL(path string, volumeRoot bool) error {
	name, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return err
	}
	attrs, err := syscall.GetFileAttributes(name)
	if err != nil {
		return err
	}
	if attrs&syscall.FILE_ATTRIBUTE_REPARSE_POINT != 0 {
		return fmt.Errorf("reparse point: %s", path)
	}

	var owner *syscall.SID
	var acl unsafe.Pointer
	var descriptor uintptr
	code, _, _ := advapi32.NewProc("GetNamedSecurityInfoW").Call(uintptr(unsafe.Pointer(name)), 1, 5,
		uintptr(unsafe.Pointer(&owner)), 0, uintptr(unsafe.Pointer(&acl)), 0, uintptr(unsafe.Pointer(&descriptor)))
	if code != 0 {
		return syscall.Errno(code)
	}
	defer syscall.LocalFree(syscall.Handle(descriptor))
	return verifyDACL(path, volumeRoot, owner, acl)
}

func verifyDACL(path string, volumeRoot bool, owner *syscall.SID, acl unsafe.Pointer) error {
	if owner == nil || acl == nil {
		return fmt.Errorf("missing owner or DACL: %s", path)
	}
	sid, err := owner.String()
	if err != nil || !trustedSID(sid) {
		return fmt.Errorf("untrusted owner on %s", path)
	}
	count := *(*uint16)(unsafe.Add(acl, 4))
	// The system drive permits users to create sibling directories. Replacing
	// an existing ancestor requires delete-child, delete, or ACL control.
	mask := uint32(0x500d0156)
	if volumeRoot {
		mask &^= 6
	}
	for i := uint16(0); i < count; i++ {
		var ace unsafe.Pointer
		ok, _, err := advapi32.NewProc("GetAce").Call(uintptr(acl), uintptr(i), uintptr(unsafe.Pointer(&ace)))
		if ok == 0 {
			return err
		}
		kind := *(*byte)(ace)
		flags := *(*byte)(unsafe.Add(ace, 1))
		if (volumeRoot && flags&8 != 0) || kind == 1 {
			continue
		} // inherit-only or deny
		if kind != 0 {
			return fmt.Errorf("unsupported DACL entry on %s", path)
		}
		rights := *(*uint32)(unsafe.Add(ace, 4))
		sid, err := (*syscall.SID)(unsafe.Add(ace, 8)).String()
		if err != nil || (rights&mask != 0 && !trustedSID(sid) && !(flags&8 != 0 && sid == "S-1-3-0")) {
			return fmt.Errorf("untrusted write permission on %s", path)
		}
	}
	return nil
}

func verifyTree(root string, installing bool) error {
	dir, err := protectedDir()
	if err != nil {
		return err
	}
	if !strings.EqualFold(dir, root) {
		return fmt.Errorf("service requires the all-users Setup installation at %s", dir)
	}
	for p := filepath.Dir(root); ; p = filepath.Dir(p) {
		err := verifyACL(p, p == filepath.Dir(p))
		if err != nil && !(installing && os.IsNotExist(err) && p == filepath.Dir(root)) {
			return err
		}
		if filepath.Dir(p) == p {
			break
		}
	}
	if _, err := os.Lstat(root); installing && os.IsNotExist(err) {
		return nil
	}
	if err := filepath.WalkDir(root, func(path string, entry os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		return verifyACL(path, false)
	}); err != nil {
		return err
	}
	if !installing {
		for _, name := range []string{"NewzDeckService.exe", "server.py", filepath.Join("runtime", "python.exe")} {
			if st, err := os.Stat(filepath.Join(root, name)); err != nil || !st.Mode().IsRegular() {
				return fmt.Errorf("repair the all-users installation: missing %s", name)
			}
		}
	}
	return nil
}

// Called only by the embedded Setup helper, before Inno writes any payload.
func prepareInstallTarget() error {
	root, err := protectedDir()
	if err != nil {
		return err
	}
	if err := verifyTree(root, true); err != nil {
		return err
	}
	sddl := "O:BAG:BAD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;GRGX;;;BU)(A;OICI;GRGX;;;" + serviceSID + ")"
	var descriptor uintptr
	ok, _, err := advapi32.NewProc("ConvertStringSecurityDescriptorToSecurityDescriptorW").Call(
		uintptr(unsafe.Pointer(p16(sddl))), 1, uintptr(unsafe.Pointer(&descriptor)), 0)
	if ok == 0 {
		return err
	}
	defer syscall.LocalFree(syscall.Handle(descriptor))
	attrs := syscall.SecurityAttributes{SecurityDescriptor: descriptor}
	attrs.Length = uint32(unsafe.Sizeof(attrs))
	for _, path := range []string{filepath.Dir(root), root} {
		err := syscall.CreateDirectory(p16(path), &attrs)
		if err != nil && err != syscall.ERROR_ALREADY_EXISTS {
			return err
		}
		if err := verifyACL(path, false); err != nil {
			return err
		}
	}
	ok, _, err = advapi32.NewProc("SetFileSecurityW").Call(uintptr(unsafe.Pointer(p16(root))), 0x80000004, descriptor)
	if ok == 0 {
		return err
	}
	return verifyTree(root, true)
}

func startBackend(root, defaultDownload, generation string) (*exec.Cmd, error) {
	if !isServiceIdentity() {
		return nil, fmt.Errorf("backend requires %s", serviceAccount)
	}
	if err := verifyTree(appDir(), false); err != nil {
		return nil, err
	}
	py := runtimePython()
	if py == "" {
		return nil, fmt.Errorf("private CPython runtime is missing; repair the all-users installation")
	}
	server := filepath.Join(appDir(), "server.py")
	if _, e := os.Stat(server); e != nil {
		return nil, e
	}
	cmd := exec.Command(py, server)
	cmd.Dir = appDir()
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
	cmd.Stdout = nil
	cmd.Stderr = nil
	cmd.Stdin = nil
	cmd.Env = withEnv(os.Environ(), map[string]string{
		"NEWZDECK_SERVICE": "1", "NEWZDECK_DESKTOP": "0", "NEWZDECK_NO_OPEN": "1",
		"NEWZDECK_USER_ROOT": root, "NEWZDECK_PORT_FILE": filepath.Join(root, "newzdeck.port"),
		"NEWZDECK_SERVICE_GENERATION": generation,
		"NEWZDECK_EXPECTED_VERSION":   localVersion(), "NEWZDECK_DEFAULT_DOWNLOAD_DIR": defaultDownload,
	})
	if e := cmd.Start(); e != nil {
		return nil, e
	}
	return cmd, nil
}
func readPort(root string) int {
	b, e := os.ReadFile(filepath.Join(root, "newzdeck.port"))
	if e != nil {
		return 0
	}
	p, _ := strconv.Atoi(strings.TrimSpace(string(b)))
	return p
}
func requestBackendShutdown(port, pid int) {
	body, _ := json.Marshal(map[string]int{"pid": pid})
	response, err := probeClient.Post(fmt.Sprintf("http://127.0.0.1:%d/api/service/shutdown", port), "application/json", bytes.NewReader(body))
	if err == nil {
		response.Body.Close()
	}
}

var probeClient = &http.Client{Timeout: time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func backendReady(port, pid int, generation string) bool {
	if port < 1 || port > 65535 {
		return false
	}
	resp, err := probeClient.Get(fmt.Sprintf("http://127.0.0.1:%d/api/health?startup=1", port))
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	var health struct {
		Generation  string `json:"service_generation"`
		OK          bool
		ServiceMode bool `json:"service_mode"`
		PID         int  `json:"backend_pid"`
	}
	return resp.StatusCode == 200 && json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&health) == nil && health.OK && health.ServiceMode && health.PID == pid && generation != "" && health.Generation == generation
}

func waitForBackend(root, generation string, cmd *exec.Cmd, done <-chan error) error {
	deadline := time.Now().Add(45 * time.Second)
	for time.Now().Before(deadline) {
		select {
		case err := <-done:
			return fmt.Errorf("backend exited before readiness: %v", err)
		default:
		}
		if backendReady(readPort(root), cmd.Process.Pid, generation) {
			return nil
		}
		time.Sleep(200 * time.Millisecond)
	}
	_ = cmd.Process.Kill()
	<-done
	return errors.New("backend readiness timed out")
}

// Checkpoints also cover the protected runtime ACL walk before process creation.
func pendingCheckpoints() func() {
	finish := make(chan struct{})
	stopped := make(chan struct{})
	setStatus(serviceStartPending, 0, 1, 12000, 0)
	go func() {
		defer close(stopped)
		ticker := time.NewTicker(2 * time.Second)
		defer ticker.Stop()
		for checkpoint := uint32(2); ; checkpoint++ {
			select {
			case <-finish:
				return
			case <-ticker.C:
				setStatus(serviceStartPending, 0, checkpoint, 12000, 0)
			}
		}
	}()
	return func() { close(finish); <-stopped }
}

func runWorker(root, dd string, restarts int, endPending func()) error {
	defer func() {
		if endPending != nil {
			endPending()
		}
	}()
	if err := writeState(root, "starting", "Starting NewzDeck background backend.", restarts); err != nil {
		return err
	}
	var token [32]byte
	if _, err := rand.Read(token[:]); err != nil {
		return err
	}
	generation := fmt.Sprintf("%x", token[:])
	cmd, err := startBackend(root, dd, generation)
	if err != nil {
		return err
	}
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()
	if err := waitForBackend(root, generation, cmd, done); err != nil {
		return err
	}
	if err := writeState(root, "running", "NewzDeck background backend is running.", restarts); err != nil {
		_ = cmd.Process.Kill()
		<-done
		return err
	}
	endPending()
	endPending = nil
	setStatus(serviceRunning, serviceAcceptStop, 0, 0, 0)
	select {
	case <-stopCh:
		port := readPort(root)
		if backendReady(port, cmd.Process.Pid, generation) {
			requestBackendShutdown(port, cmd.Process.Pid)
		}
		select {
		case <-done:
		case <-time.After(8 * time.Second):
			_ = cmd.Process.Kill()
			<-done
		}
		return writeState(root, "stopped", "Background service stopped normally.", restarts)
	case <-done:
		return errWorkerExited
	}
}

var errWorkerExited = errors.New("backend exited unexpectedly")

func serviceMain(argc, argv uintptr) uintptr {
	h, _, _ := procRegisterServiceCtrlHandlerW.Call(uintptr(unsafe.Pointer(p16(serviceName))), syscall.NewCallback(serviceHandler))
	if h == 0 {
		return 0
	}
	statusHandle = h
	root := argValue("--user-root", defaultUserRoot())
	dd := argValue("--default-download-dir", filepath.Join(os.Getenv("USERPROFILE"), "Downloads", "NewzDeck"))
	endPending := pendingCheckpoints()
	if !isServiceIdentity() || verifyRegistration() != nil {
		endPending()
		setStatus(serviceStopped, 0, 0, 0, 5)
		return 0
	}
	for restarts := 0; ; restarts++ {
		err := runWorker(root, dd, restarts, endPending)
		if err == errWorkerExited {
			select {
			case <-stopCh:
				err = writeState(root, "stopped", "Background service stopped normally.", restarts)
			default:
				endPending = pendingCheckpoints()
				continue
			}
		}
		var code uint32
		if err != nil {
			code = 1067
			if publishErr := writeState(root, "failed", err.Error(), restarts); publishErr != nil {
				fmt.Fprintln(os.Stderr, publishErr)
				code = 29 // ERROR_WRITE_FAULT
			}
		}
		setStatus(serviceStopped, 0, 0, 0, code)
		return 0
	}
}
func runAsService() error {
	entries := []serviceTableEntry{{Name: p16(serviceName), Proc: syscall.NewCallback(serviceMain)}, {}}
	r, _, e := procStartServiceCtrlDispatcherW.Call(uintptr(unsafe.Pointer(&entries[0])))
	if r == 0 {
		if errno, ok := e.(syscall.Errno); ok && errno == errorFailedServiceControllerConnect {
			return fmt.Errorf("not started by Windows Service Control Manager")
		}
		return e
	}
	return nil
}

func sc(args ...string) (string, error) {
	var buf [260]uint16
	n, _, err := syscall.NewLazyDLL("kernel32.dll").NewProc("GetSystemDirectoryW").Call(uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	if n == 0 || n >= uintptr(len(buf)) {
		return "", fmt.Errorf("Windows system directory unavailable: %v", err)
	}
	cmd := exec.Command(filepath.Join(syscall.UTF16ToString(buf[:]), "sc.exe"), args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	b, e := cmd.CombinedOutput()
	return string(b), e
}
func classifyService(s serviceStatus, err error) string {
	switch err {
	case syscall.Errno(1060):
		return "not_installed"
	case syscall.ERROR_ACCESS_DENIED:
		return "access_denied"
	case nil:
	default:
		return "unknown"
	}
	switch s.CurrentState {
	case serviceStopped:
		if s.Win32ExitCode != 0 || s.ServiceSpecificExitCode != 0 {
			return "failed"
		}
		return "stopped"
	case serviceStartPending:
		return "starting"
	case serviceStopPending:
		return "stopping"
	case serviceRunning:
		return "running"
	default:
		return "installed"
	}
}
func queryService() (serviceStatus, error) {
	var s serviceStatus
	manager, _, err := advapi32.NewProc("OpenSCManagerW").Call(0, 0, 1)
	if manager == 0 {
		return s, err
	}
	closeHandle := advapi32.NewProc("CloseServiceHandle")
	defer closeHandle.Call(manager)
	svc, _, err := advapi32.NewProc("OpenServiceW").Call(manager, uintptr(unsafe.Pointer(p16(serviceName))), 4)
	if svc == 0 {
		return s, err
	}
	defer closeHandle.Call(svc)
	ok, _, err := advapi32.NewProc("QueryServiceStatus").Call(svc, uintptr(unsafe.Pointer(&s)))
	if ok == 0 {
		return s, err
	}
	return s, nil
}
func serviceStatusText() string { return classifyService(queryService()) }
func configuredBinPath(root, dd string) string {
	return syscall.EscapeArg(filepath.Join(appDir(), "NewzDeckService.exe")) + " --service --user-root " + syscall.EscapeArg(root) + " --default-download-dir " + syscall.EscapeArg(dd)
}
func registrationArgs(action, bin string) []string {
	return []string{action, serviceName, "binPath=", bin, "obj=", serviceAccount, "type=", "own", "start=", "auto", "DisplayName=", "NewzDeck Background Service"}
}
func ensureRegistration(root, dd string) error {
	if err := verifyTree(appDir(), false); err != nil {
		return err
	}
	action := "create"
	if serviceStatusText() != "not_installed" {
		if err := stopService(); err != nil {
			return err
		}
		action = "config"
	}
	if out, err := sc(registrationArgs(action, configuredBinPath(root, dd))...); err != nil {
		return fmt.Errorf("service registration failed: %w (%s)", err, out)
	}
	if out, err := sc("sidtype", serviceName, "unrestricted"); err != nil {
		return fmt.Errorf("service SID setup failed: %w (%s)", err, out)
	}
	return nil
}

func verifyRegistration() error {
	if err := verifyTree(appDir(), false); err != nil {
		return err
	}
	path := p16("SYSTEM\\CurrentControlSet\\Services\\" + serviceName)
	var k syscall.Handle
	if err := syscall.RegOpenKeyEx(syscall.HKEY_LOCAL_MACHINE, path, 0, syscall.KEY_READ, &k); err != nil {
		return err
	}
	defer syscall.RegCloseKey(k)
	read := func(name string) string {
		var buf [32768]uint16
		size := uint32(len(buf) * 2)
		var typ uint32
		if syscall.RegQueryValueEx(k, p16(name), nil, &typ, (*byte)(unsafe.Pointer(&buf[0])), &size) != nil || (typ != 1 && typ != 2) {
			return ""
		}
		return syscall.UTF16ToString(buf[:])
	}
	checkDWORD := func(name string, want uint32) bool {
		var value, typ uint32
		size := uint32(4)
		err := syscall.RegQueryValueEx(k, p16(name), nil, &typ, (*byte)(unsafe.Pointer(&value)), &size)
		return err == nil && typ == 4 && size == 4 && value == want
	}
	if !checkDWORD("ServiceSidType", 1) || !checkDWORD("Type", serviceWin32OwnProcess) {
		return fmt.Errorf("repair the NewzDeck service process and SID configuration")
	}
	prefix := syscall.EscapeArg(filepath.Join(appDir(), "NewzDeckService.exe")) + " --service --user-root "
	if !strings.EqualFold(read("ObjectName"), serviceAccount) || !strings.HasPrefix(strings.ToLower(read("ImagePath")), strings.ToLower(prefix)) {
		return fmt.Errorf("unsafe service registration; repair from the all-users installation")
	}
	return nil
}
func waitStatus(want string, timeout time.Duration) bool {
	d := time.Now().Add(timeout)
	for time.Now().Before(d) {
		state := serviceStatusText()
		if state == want || (want == "stopped" && state == "failed") {
			return true
		}
		if state == "access_denied" || state == "not_installed" || (want == "running" && state == "failed") {
			return false
		}
		time.Sleep(250 * time.Millisecond)
	}
	return serviceStatusText() == want
}
func scExitCode(err error, code int) bool {
	var exit *exec.ExitError
	return errors.As(err, &exit) && exit.ExitCode() == code
}
func startService() error {
	if err := verifyRegistration(); err != nil {
		return err
	}
	st := serviceStatusText()
	if st == "running" {
		return nil
	}
	out, e := sc("start", serviceName)
	if e != nil && !scExitCode(e, 1056) {
		return fmt.Errorf("sc start failed: %v (%s)", e, strings.TrimSpace(out))
	}
	if !waitStatus("running", 75*time.Second) {
		return fmt.Errorf("service did not reach running state")
	}
	return nil
}
func stopService() error {
	st := serviceStatusText()
	if st == "not_installed" || st == "stopped" || st == "failed" {
		return nil
	}
	out, e := sc("stop", serviceName)
	if e != nil && !scExitCode(e, 1062) {
		return fmt.Errorf("sc stop failed: %v (%s)", e, strings.TrimSpace(out))
	}
	if !waitStatus("stopped", 25*time.Second) {
		return fmt.Errorf("service did not stop")
	}
	return nil
}
func uninstallService() error {
	if serviceStatusText() == "not_installed" {
		return nil
	}
	if err := stopService(); err != nil {
		return err
	}
	out, e := sc("delete", serviceName)
	if e != nil {
		return fmt.Errorf("sc delete failed: %v (%s)", e, strings.TrimSpace(out))
	}
	return nil
}

func runHelper(action string) error {
	delay, _ := strconv.Atoi(argValue("--delay-ms", "0"))
	if delay > 0 {
		time.Sleep(time.Duration(delay) * time.Millisecond)
	}
	root := argValue("--user-root", defaultUserRoot())
	dd := argValue("--default-download-dir", filepath.Join(os.Getenv("USERPROFILE"), "Downloads", "NewzDeck"))
	switch action {
	case "install":
		if e := ensureRegistration(root, dd); e != nil {
			return e
		}
		return startService()
	case "repair":
		return ensureRegistration(root, dd)
	case "start":
		return startService()
	case "stop":
		return stopService()
	case "restart":
		if e := stopService(); e != nil {
			return e
		}
		return startService()
	case "uninstall", "remove":
		return uninstallService()
	case "verify-backend":
		if !isServiceIdentity() {
			return fmt.Errorf("service backend requires %s", serviceAccount)
		}
		return verifyRegistration()
	case "verify-registration":
		return verifyRegistration()
	case "verify-install-target":
		root, err := protectedDir()
		if err != nil {
			return err
		}
		return verifyTree(root, false)
	case "prepare-install-target":
		return prepareInstallTarget()
	case "status":
		s, err := queryService()
		var code syscall.Errno
		errors.As(err, &code)
		return json.NewEncoder(os.Stdout).Encode(map[string]any{"status": classifyService(s, err), "query_error": code, "win32_exit_code": s.Win32ExitCode, "service_exit_code": s.ServiceSpecificExitCode})
	default:
		return fmt.Errorf("unknown service action %q", action)
	}
}
func main() {
	if _, err := os.Lstat(filepath.Join(appDir(), "NewzDeck.portable")); !os.IsNotExist(err) {
		os.Exit(1)
	}
	if hasArg("--service") {
		_ = runAsService()
		return
	}
	action := ""
	for _, a := range os.Args[1:] {
		if !strings.HasPrefix(a, "--") {
			action = a
			break
		}
	}
	if action == "" {
		_ = runAsService()
		return
	}
	err := runHelper(strings.ToLower(action))
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
	}
	if err != nil {
		os.Exit(1)
	}
}
