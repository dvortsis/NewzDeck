package main

import (
	"fmt"
	"os"
	"syscall"
	"testing"
	"unsafe"
)

func TestTrayMutex(t *testing.T) {
	if _, ok, err := trayMutexResult(0, syscall.ERROR_ACCESS_DENIED); ok || err != syscall.ERROR_ACCESS_DENIED {
		t.Fatal(ok, err)
	}
	name := p16(fmt.Sprintf("Local\\NewzDeck-test-tray-%d", os.Getpid()))
	for i := 0; i < 2; i++ {
		h, _, callErr := procCreateMutexW.Call(0, 0, uintptr(unsafe.Pointer(name)))
		handle, ok, err := trayMutexResult(h, callErr)
		if err != nil || ok != (i == 0) {
			t.Fatal(i, ok, err)
		}
		if ok {
			defer procCloseHandle.Call(handle)
		}
	}
}
