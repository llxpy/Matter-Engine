//go:build !js

// Command player opens the game's sibling HTML file without a server or Studio.
package main

import (
	"log"
	"matter/internal/desktop"
	"net/url"
	"os"
	"path/filepath"
)

func main() {
	exe, err := os.Executable()
	if err != nil {
		log.Fatal(err)
	}
	path := filepath.Join(filepath.Dir(exe), "index.html")
	if _, err = os.Stat(path); err != nil {
		log.Fatal("请解压整个游戏目录：", err)
	}
	address := url.URL{Scheme: "file", Path: "/" + filepath.ToSlash(path)}
	if err = desktop.Open(address.String()); err != nil {
		log.Fatal(err)
	}
}
