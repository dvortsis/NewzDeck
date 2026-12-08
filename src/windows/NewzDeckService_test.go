package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"syscall"
	"testing"
	"unsafe"
)

func TestRestrictedRegistration(t *testing.T) {
	for _, action := range []string{"create", "config"} {
		args := registrationArgs(action, configuredBinPath("profile with spaces", "downloads"))
		if args[0] != action || args[1] != serviceName || args[2] != "binPath=" ||
			args[4] != "obj=" || args[5] != "NT SERVICE\\NewzDeckService" {
			t.Fatalf("unsafe service registration: %q", args)
		}
	}
}

func TestRuntimeRequiresProtectedInstallation(t *testing.T) {
	for _, installing := range []bool{true, false} {
		if err := verifyTree(t.TempDir(), installing); err == nil {
			t.Fatal("accepted runtime outside the protected installation")
		}
	}
}

func TestWindowsRuntimeACL(t *testing.T) {
	root, err := protectedDir()
	if err != nil {
		t.Fatal(err)
	}
	if err := verifyACL(filepath.Dir(filepath.Dir(root)), false); err != nil {
		t.Fatalf("Program Files ACL: %v", err)
	}
	path := filepath.Join(t.TempDir(), "server.py")
	if err := os.WriteFile(path, []byte("# fixture"), 0600); err != nil {
		t.Fatal(err)
	}
	command := exec.Command(filepath.Join(os.Getenv("SystemRoot"), "System32", "icacls.exe"), path, "/grant", "*S-1-1-0:M")
	if out, err := command.CombinedOutput(); err != nil {
		t.Fatalf("fixture ACL: %v %s", err, out)
	}
	if err := verifyACL(path, false); err == nil || !strings.Contains(err.Error(), "untrusted") {
		t.Fatalf("user-modifiable app file accepted: %v", err)
	}
	if isServiceIdentity() {
		t.Fatal("a desktop process passed the service identity check")
	}
}

func TestServiceDACLWithAdministratorOwner(t *testing.T) {
	for _, tc := range []struct {
		sddl string
		safe bool
	}{
		{"(A;;GRGX;;;BU)(A;;FA;;;BA)", true},
		{"(A;;FW;;;BU)", false},
		{"(A;;WD;;;AU)", false},
		{"(A;;WO;;;WD)", false},
		{"(A;;DC;;;BU)", false},
		{"(A;OICIIO;GW;;;AU)", false},
	} {
		t.Run(tc.sddl, func(t *testing.T) {
			var descriptor uintptr
			ok, _, err := advapi32.NewProc("ConvertStringSecurityDescriptorToSecurityDescriptorW").Call(
				uintptr(unsafe.Pointer(p16("O:BAD:P"+tc.sddl))), 1, uintptr(unsafe.Pointer(&descriptor)), 0)
			if ok == 0 {
				t.Fatal(err)
			}
			defer syscall.LocalFree(syscall.Handle(descriptor))
			var owner *syscall.SID
			var acl unsafe.Pointer
			var present, defaulted uint32
			ok, _, err = advapi32.NewProc("GetSecurityDescriptorOwner").Call(descriptor, uintptr(unsafe.Pointer(&owner)), uintptr(unsafe.Pointer(&defaulted)))
			if ok == 0 {
				t.Fatal(err)
			}
			ok, _, err = advapi32.NewProc("GetSecurityDescriptorDacl").Call(descriptor, uintptr(unsafe.Pointer(&present)), uintptr(unsafe.Pointer(&acl)), uintptr(unsafe.Pointer(&defaulted)))
			if ok == 0 || present == 0 {
				t.Fatalf("missing fixture DACL: %v", err)
			}
			if err := verifyDACL("fixture", false, owner, acl); (err == nil) != tc.safe {
				t.Fatalf("unexpected DACL decision: %v", err)
			}
		})
	}
}

func TestServiceStates(t *testing.T) {
	for _, c := range []struct {
		state, code uint32
		err         error
		want        string
	}{
		{0, 0, syscall.Errno(1060), "not_installed"}, {0, 0, syscall.ERROR_ACCESS_DENIED, "access_denied"}, {0, 0, syscall.Errno(6), "unknown"},
		{1, 0, nil, "stopped"}, {1, 1067, nil, "failed"}, {2, 0, nil, "starting"}, {3, 0, nil, "stopping"}, {4, 0, nil, "running"},
	} {
		if got := classifyService(serviceStatus{CurrentState: c.state, Win32ExitCode: c.code}, c.err); got != c.want {
			t.Errorf("got %q want %q", got, c.want)
		}
	}
}
func TestAtomicReplacement(t *testing.T) {
	path := filepath.Join(t.TempDir(), "state.json")
	if err := writeJSONAtomic(path, "old"); err != nil {
		t.Fatal(err)
	}
	h, err := syscall.CreateFile(p16(path), syscall.GENERIC_READ, syscall.FILE_SHARE_READ, nil, syscall.OPEN_EXISTING, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	err = writeJSONAtomic(path, "new")
	syscall.CloseHandle(h)
	if err == nil {
		t.Fatal("replaced a locked destination")
	}
	b, err := os.ReadFile(path)
	if err != nil || strings.TrimSpace(string(b)) != "\"old\"" {
		t.Fatal(string(b), err)
	}
	if err := writeJSONAtomic(path, "new"); err != nil {
		t.Fatal(err)
	}
}

func TestChildReadiness(t *testing.T) {
	var mode atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		replies := []string{
			`{"ok":true,"service_mode":true,"backend_pid":42,"service_generation":"launch"}`,
			`{"ok":true,"service_mode":false,"backend_pid":42,"service_generation":"launch"}`,
			`{"ok":true,"service_mode":true,"backend_pid":41,"service_generation":"launch"}`,
			`{"ok":true,"service_mode":true,"backend_pid":42,"service_generation":"old"}`,
		}
		w.Write([]byte(replies[mode.Load()]))
	}))
	defer srv.Close()
	port, err := strconv.Atoi(strings.TrimPrefix(srv.URL, "http://127.0.0.1:"))
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 4; i++ {
		mode.Store(int32(i))
		if backendReady(port, 42, "launch") != (i == 0) {
			t.Fatalf("unexpected readiness for response %d", i)
		}
	}
	exited := make(chan error, 1)
	exited <- nil
	if err := waitForBackend(t.TempDir(), "launch", &exec.Cmd{}, exited); err == nil {
		t.Fatal("accepted exited child")
	}
}
