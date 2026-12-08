package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func TestPickerPublicationExit(t *testing.T) {
	if path := os.Getenv("NEWZDECK_TEST_BLOCKED_PICKER"); path != "" {
		os.Args = []string{"picker", "--result-file", path, "--started-file", filepath.Join(path, "started")}
		main()
		return
	}
	blocked := filepath.Join(t.TempDir(), "file")
	if err := os.WriteFile(blocked, nil, 0600); err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command(os.Args[0], "-test.run=^TestPickerPublicationExit$")
	cmd.Env = append(os.Environ(), "NEWZDECK_TEST_BLOCKED_PICKER="+blocked)
	if err := cmd.Run(); cmd.ProcessState == nil || cmd.ProcessState.ExitCode() != 1 {
		t.Fatalf("picker exit: %v", err)
	}
}

func TestFinalResultPublicationFailure(t *testing.T) {
	original := os.Args
	defer func() { os.Args = original }()
	for _, result := range []string{"OK\\nfolder", "CANCEL", "ERROR"} {
		dir := t.TempDir()
		os.Args = []string{"picker", "--result-file", dir, "--started-file", filepath.Join(dir, "started")}
		if code := runPicker(func(string, string) string { return result }); code != 1 {
			t.Fatalf("result %s: exit %d", result, code)
		}
	}
}
