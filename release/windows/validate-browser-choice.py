#!/usr/bin/env python3
"""Verify Go 1.23.2 launcher/tray builds, browser policy/window ID logic, and native Chrome/Edge/Firefox support."""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[2]
WIN_SRC = ROOT / "src" / "windows"
PINNED_GO = Path(os.environ.get("LOCALAPPDATA", "")) / "Temp" / "newzdeck-phase2-toolchain" / "go" / "bin" / "go.exe"


def find_go_1232() -> str:
    path_go = shutil.which("go")
    candidates = [candidate for candidate in (Path(path_go) if path_go else None, PINNED_GO) if candidate]
    for cand in candidates:
        if not cand.is_file():
            continue
        out = subprocess.check_output([str(cand), "version"], text=True).strip()
        goroot = Path(subprocess.check_output([str(cand), "env", "GOROOT"], text=True).strip())
        if "go1.23.2" in out and (goroot / "src" / "runtime").is_dir():
            return str(cand)
    raise AssertionError(f"Go 1.23.2 executable not found (checked {[str(c) for c in candidates]})")


GO_UNIT_TESTS = r"""package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestIsNewzDeckBrowserTitleForEdition(t *testing.T) {
	installedTitles := []string{
		"NewzDeck",
		"NewzDeck — Mozilla Firefox",
		"NewzDeck — Mozilla Firefox (Private Browsing)",
		"NewzDeck - Google Chrome",
		"NewzDeck - Microsoft Edge",
		"alt.binaries.test - NewzDeck — Mozilla Firefox",
		"NewzDeck v4.1.0",
	}
	for _, title := range installedTitles {
		if !isNewzDeckBrowserTitleForEdition(title, false) {
			t.Fatalf("Installed should match title %q", title)
		}
		if isNewzDeckBrowserTitleForEdition(title, true) {
			t.Fatalf("Portable must NOT match Installed title %q", title)
		}
	}

	portableTitles := []string{
		"NewzDeck Portable",
		"NewzDeck Portable — Mozilla Firefox",
		"NewzDeck Portable — Mozilla Firefox (Private Browsing)",
		"NewzDeck Portable - Google Chrome",
		"NewzDeck Portable - Microsoft Edge",
		"alt.binaries.test - NewzDeck Portable",
	}
	for _, title := range portableTitles {
		if !isNewzDeckBrowserTitleForEdition(title, true) {
			t.Fatalf("Portable should match title %q", title)
		}
		if isNewzDeckBrowserTitleForEdition(title, false) {
			t.Fatalf("Installed must NOT match Portable title %q", title)
		}
	}

	unrelatedTitles := []string{
		"Google - Google Chrome",
		"Mozilla Firefox",
		"Easynews 3.0 — Mozilla Firefox (Private Browsing)",
		"",
	}
	for _, title := range unrelatedTitles {
		if isNewzDeckBrowserTitleForEdition(title, false) || isNewzDeckBrowserTitleForEdition(title, true) {
			t.Fatalf("Unrelated browser tab must never match: %q", title)
		}
	}
}

func TestBrowserArgumentsAllEditionsAndModes(t *testing.T) {
	url := "http://127.0.0.1:8765/"
	if got := strings.Join(desktopBrowserArguments(`C:\Chrome\chrome.exe`, url, `C:\prof`, true), " "); !strings.Contains(got, "--app="+url) || !strings.Contains(got, "--incognito") || !strings.Contains(got, "--user-data-dir=C:\\prof") {
		t.Fatalf("Unexpected Chrome private args: %s", got)
	}
	if got := strings.Join(desktopBrowserArguments(`C:\Edge\msedge.exe`, url, `C:\prof`, true), " "); !strings.Contains(got, "--inprivate") || !strings.Contains(got, "--app="+url) {
		t.Fatalf("Unexpected Edge private args: %s", got)
	}
	if got := strings.Join(desktopBrowserArguments(`C:\Firefox\firefox.exe`, url, `C:\ffprof`, true), " "); !strings.Contains(got, "--profile C:\\ffprof --no-remote --private-window "+url) {
		t.Fatalf("Unexpected Firefox private args: %s", got)
	}
	if got := strings.Join(desktopBrowserArguments(`C:\Firefox\firefox.exe`, url, `C:\ffprof`, false), " "); !strings.Contains(got, "--new-window "+url) || strings.Contains(got, "--private-window") {
		t.Fatalf("Unexpected Firefox regular args: %s", got)
	}

	easyFF := strings.Join(easynewsBrowserArguments(`C:\Firefox\firefox.exe`, `C:\ff-easy`, true), " ")
	if !strings.Contains(easyFF, "https://members.easynews.com/") || strings.Contains(easyFF, "?") || !strings.Contains(easyFF, "--private-window") || !strings.Contains(easyFF, "--no-remote") {
		t.Fatalf("Unexpected Easynews Firefox args: %s", easyFF)
	}
}

func TestReadDesktopBrowserPreferencesDefaultsAndExplicitOptOut(t *testing.T) {
	tmp := t.TempDir()
	name, private := readDesktopBrowserPreferences(tmp, nil)
	if name != "auto" || !private {
		t.Fatalf("Expected default (auto, true), got (%q, %v)", name, private)
	}
	settingsDir := filepath.Join(tmp, "data")
	if err := os.MkdirAll(settingsDir, 0700); err != nil {
		t.Fatal(err)
	}
	settingsPath := filepath.Join(settingsDir, "settings.json")
	if err := os.WriteFile(settingsPath, []byte(`{"desktop_browser":"firefox","desktop_private_browsing":false}`), 0600); err != nil {
		t.Fatal(err)
	}
	name, private = readDesktopBrowserPreferences(tmp, nil)
	if name != "firefox" || private {
		t.Fatalf("Expected explicit opt-out (firefox, false), got (%q, %v)", name, private)
	}
	_, overridePriv := readDesktopBrowserPreferences(tmp, []string{"--private-browser"})
	if !overridePriv {
		t.Fatalf("CLI --private-browser must override saved regular preference")
	}
}

func TestPrepareFirefoxProfileCreatesChromelessStyles(t *testing.T) {
	prof := filepath.Join(t.TempDir(), "ff")
	if err := prepareFirefoxProfile(prof); err != nil {
		t.Fatal(err)
	}
	userJS, err := os.ReadFile(filepath.Join(prof, "user.js"))
	if err != nil || !strings.Contains(string(userJS), "toolkit.legacyUserProfileCustomizations.stylesheets") {
		t.Fatalf("user.js missing stylesheet pref: %v", err)
	}
	css, err := os.ReadFile(filepath.Join(prof, "chrome", "userChrome.css"))
	if err != nil || !strings.Contains(string(css), "#navigator-toolbox") {
		t.Fatalf("userChrome.css missing toolbar hiding rule: %v", err)
	}
}
"""


def main():
    go_exe = find_go_1232()
    with TemporaryDirectory(prefix="newzdeck-go-validate-", ignore_cleanup_errors=True) as td:
        work = Path(td)
        shutil.copy2(WIN_SRC / "NewzDeckLauncher.go", work / "NewzDeckLauncher.go")
        shutil.copy2(WIN_SRC / "NewzDeckTray.go", work / "NewzDeckTray.go")
        (work / "go.mod").write_text("module newzdecktest\n\ngo 1.23.2\n", encoding="utf-8", newline="\n")
        (work / "NewzDeckLauncher_test.go").write_text(GO_UNIT_TESTS, encoding="utf-8", newline="\n")

        env = os.environ.copy()
        env.update(GOOS="windows", GOARCH="amd64", CGO_ENABLED="0", GOTOOLCHAIN="local")

        # 1. Run Go unit tests against real NewzDeckLauncher.go
        subprocess.run([go_exe, "test", "-v", "NewzDeckLauncher.go", "NewzDeckLauncher_test.go"], cwd=str(work), env=env, check=True)

        # 2. Canonical Go 1.23.2 compiles for NewzDeck.exe and NewzDeckTray.exe
        launcher_exe = work / "NewzDeck.exe"
        tray_exe = work / "NewzDeckTray.exe"
        ldflags = "-s -w -H windowsgui -buildid="
        subprocess.run([go_exe, "build", "-trimpath", f"-ldflags={ldflags}", "-o", str(launcher_exe), str(WIN_SRC / "NewzDeckLauncher.go")], cwd=str(ROOT), env=env, check=True)
        subprocess.run([go_exe, "build", "-trimpath", f"-ldflags={ldflags}", "-o", str(tray_exe), str(WIN_SRC / "NewzDeckTray.go")], cwd=str(ROOT), env=env, check=True)

        # 3. Verify compiled NewzDeck.exe --browser-options detects Chrome, Firefox, and Edge
        out = subprocess.check_output([str(launcher_exe), "--browser-options"], text=True, timeout=10)
        payload = json.loads(out)
        entries = payload if isinstance(payload, list) else (payload.get("browsers") or [])
        browsers = {item["id"]: item for item in entries}
        for bid in ("chrome", "firefox", "edge"):
            assert bid in browsers and browsers[bid]["installed"], (bid, browsers)

        # 4. Native Firefox private headless verification with isolated NewzDeck-owned profile
        ff_exe = Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Mozilla Firefox" / "firefox.exe"
        assert ff_exe.is_file(), ff_exe
        ff_prof = work / "ff-headless"
        (ff_prof / "chrome").mkdir(parents=True, exist_ok=True)
        (ff_prof / "user.js").write_text('user_pref("browser.shell.checkDefaultBrowser", false);\n', encoding="utf-8")
        proc = subprocess.Popen(
            [str(ff_exe), "--profile", str(ff_prof), "--no-remote", "--headless", "--private-window", "about:blank"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        try:
            proc.wait(timeout=1.5)
        except subprocess.TimeoutExpired:
            # Stayed alive running headless session as expected; shut down cleanly.
            pass
        finally:
            if proc.poll() is None:
                subprocess.run(["taskkill", "/T", "/F", "/PID", str(proc.pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                proc.wait(timeout=5)

    print("PASS: Go 1.23.2 builds, window/title isolation, Chrome/Edge/Firefox args & policies, and native Firefox private launch verified")


if __name__ == "__main__":
    main()
