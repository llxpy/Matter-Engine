package main

import (
	"archive/zip"
	"bytes"
	"io"
	"net/http"
	"os"
	"path/filepath"
)

// The browser supplies only the already stripped, self-contained game. Paths
// and the launcher are fixed by Studio, never selected by the request body.
func (s studio) buildGame(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Origin") != "http://"+s.host || r.Header.Get("Content-Type") != "text/html;charset=utf-8" {
		http.Error(w, "请求来源无效", 403)
		return
	}
	page, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 32<<20))
	if err != nil || !bytes.HasPrefix(page, []byte("<!doctype html>")) || !bytes.Contains(page, []byte(`<script id="world"`)) {
		http.Error(w, "游戏页面无效或超过 32 MB", 400)
		return
	}
	exe, err := os.Executable()
	if err != nil {
		http.Error(w, "未找到程序目录", 500)
		return
	}
	launcher, err := os.ReadFile(filepath.Join(filepath.Dir(exe), "Matter Player.exe"))
	if err != nil {
		http.Error(w, "请将 Matter Player.exe 放在 Studio 同一目录", 500)
		return
	}
	if err = writeGame(w, launcher, page); err != nil {
		return
	}
}
func writeGame(w http.ResponseWriter, launcher, page []byte) error {
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	for _, file := range []struct {
		name string
		data []byte
	}{{"Game.exe", launcher}, {"index.html", page}} {
		f, err := z.Create(file.name)
		if err != nil {
			return err
		}
		if _, err = f.Write(file.data); err != nil {
			return err
		}
	}
	if err := z.Close(); err != nil {
		return err
	}
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", `attachment; filename="Game-windows-x64.zip"`)
	_, err := w.Write(b.Bytes())
	return err
}
