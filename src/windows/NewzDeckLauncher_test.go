package main

import (
	"encoding/binary"
	"fmt"
	"os"
	"runtime"
	"syscall"
	"testing"
	"unsafe"
)

func TestLoopbackListener(t *testing.T) {
	table := make([]byte, 4+4*24)
	binary.LittleEndian.PutUint32(table, 4)
	for i, ip := range []uint32{0, 0x7f000002, 0x7f000001, 0x7f000001} {
		row := table[4+i*24:]
		binary.LittleEndian.PutUint32(row, 2)
		binary.BigEndian.PutUint32(row[4:], ip)
		port := uint16(8888)
		if i == 2 {
			port++
		}
		binary.BigEndian.PutUint16(row[8:], port)
		binary.LittleEndian.PutUint32(row[20:], uint32(i+1))
	}
	if pid, ok := listenerInTable(table, 8888); !ok || pid != 4 {
		t.Fatalf("listener %d %t", pid, ok)
	}
	if _, ok := listenerInTable(table[:4+3*24], 8888); ok {
		t.Fatal("foreign endpoint matched")
	}
}
func TestStartupMutex(t *testing.T) {
	if _, ok, err := startupMutexResult(0, syscall.ERROR_ACCESS_DENIED); ok || err != syscall.ERROR_ACCESS_DENIED {
		t.Fatal(ok, err)
	}
	name := "Local\\NewzDeck-test-" + t.Name() + fmt.Sprint(os.Getpid())
	h, ok, err := acquireNamedStartupMutex(name)
	if !ok || err != nil {
		t.Fatal(ok, err)
	}
	defer closeHandle(h)
	if _, ok, err := acquireNamedStartupMutex(name); ok || err != nil {
		t.Fatal(ok, err)
	}
}
func TestTrackedWindowOwnership(t *testing.T) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	class, _ := syscall.UTF16PtrFromString("STATIC")
	hwnd, _, err := user32.NewProc("CreateWindowExW").Call(0, uintptr(unsafe.Pointer(class)), 0, 0, 0, 0, 1, 1, 0, 0, 0, 0)
	if hwnd == 0 {
		t.Fatal(err)
	}
	defer user32.NewProc("DestroyWindow").Call(hwnd)
	for _, pid := range []int{0, os.Getpid() + 1, os.Getpid()} {
		if pid != 0 {
			r, _, err := user32.NewProc("SetPropW").Call(hwnd, uintptr(unsafe.Pointer(windowOwnerProperty())), uintptr(pid))
			if r == 0 {
				t.Fatal(err)
			}
		}
		if trackedBrowserWindow(hwnd) != (pid == os.Getpid()) {
			t.Fatalf("owner PID %d", pid)
		}
	}
}
