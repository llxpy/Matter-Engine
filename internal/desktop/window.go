// Package desktop launches the hardware-backed web runtime in its own window.
package desktop

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
)

func Open(address string) error {
	if runtime.GOOS != "windows" {
		return errors.New("请在浏览器中打开 " + address)
	}
	for _, dir := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
		base := os.Getenv(dir)
		if !filepath.IsAbs(base) {
			continue
		}
		exe := filepath.Join(base, "Microsoft", "Edge", "Application", "msedge.exe")
		if _, err := os.Stat(exe); err == nil {
			if err = exec.Command(exe, "--app="+address, "--start-maximized").Start(); err == nil {
				return nil
			}
		}
	}
	return exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", address).Start()
}
