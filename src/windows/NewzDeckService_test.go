package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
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
