// Command studio serves Matter Studio and relays Chat Completions on loopback.
package main

import (
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"matter/internal/desktop"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

type studio struct {
	host, base, model, key string
	page                   []byte
}
type call struct {
	Base    string          `json:"base"`
	Key     string          `json:"key"`
	Payload json.RawMessage `json:"payload"`
}

func endpoint(base string) (string, error) {
	u, err := url.Parse(strings.TrimSpace(base))
	if err != nil || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return "", fmt.Errorf("请检查 Base URL，不要包含密钥、参数或片段")
	}
	local := u.Hostname() == "localhost" || net.ParseIP(u.Hostname()).IsLoopback()
	if u.Scheme != "https" && !(local && u.Scheme == "http") {
		return "", fmt.Errorf("远程模型地址需要 HTTPS，本机可使用 HTTP")
	}
	u.Path = strings.TrimRight(u.Path, "/")
	if !strings.HasSuffix(u.Path, "/chat/completions") {
		u.Path += "/chat/completions"
	}
	return u.String(), nil
}

var client = &http.Client{Timeout: 120 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func (s studio) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
	if r.Host != s.host || (r.Header.Get("Origin") != "" && r.Header.Get("Origin") != "http://"+s.host) {
		http.Error(w, "仅允许本机 Studio", 403)
		return
	}
	switch {
	case r.URL.Path == "/" && r.Method == "GET":
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write(s.page)
	case r.URL.Path == "/api/config" && r.Method == "GET":
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]any{"base": s.base, "model": s.model, "hasKey": s.key != ""})
	case r.URL.Path == "/api/build" && r.Method == "POST":
		s.buildGame(w, r)
	case r.URL.Path == "/api/chat" && r.Method == "POST":
		if r.Header.Get("Origin") != "http://"+s.host || r.Header.Get("Content-Type") != "application/json" {
			http.Error(w, "请求来源无效", 403)
			return
		}
		var c call
		raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<20))
		if err != nil || json.Unmarshal(raw, &c) != nil || len(c.Payload) == 0 || c.Payload[0] != '{' {
			http.Error(w, "模型请求无效或超过 1 MiB", 400)
			return
		}
		target, err := endpoint(c.Base)
		if err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		// Environment credentials are never forwarded to a UI-selected alternative endpoint.
		if c.Key == "" && c.Base == s.base {
			c.Key = s.key
		}
		req, err := http.NewRequestWithContext(r.Context(), "POST", target, bytes.NewReader(c.Payload))
		if err != nil {
			http.Error(w, "模型地址无效", 400)
			return
		}
		req.Header.Set("Content-Type", "application/json")
		if c.Key != "" {
			req.Header.Set("Authorization", "Bearer "+c.Key)
		}
		resp, err := client.Do(req)
		if err != nil {
			http.Error(w, "连接模型失败，请检查地址、服务状态或请求超时", 502)
			return
		}
		defer resp.Body.Close()
		if resp.StatusCode != 200 {
			http.Error(w, fmt.Sprintf("模型服务返回 HTTP %d，请检查地址、模型、密钥与协议模式", resp.StatusCode), 502)
			return
		}
		data, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20+1))
		if err != nil || len(data) > 1<<20 || !json.Valid(data) {
			http.Error(w, "模型未返回有效的 JSON，或响应超过 1 MiB", 502)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write(data)
	default:
		http.NotFound(w, r)
	}
}
func main() {
	port := flag.Int("port", 47821, "loopback port")
	quiet := flag.Bool("no-browser", false, "do not launch a browser")
	flag.Parse()
	exe, err := os.Executable()
	if err != nil {
		log.Fatal(err)
	}
	page, err := os.ReadFile(filepath.Join(filepath.Dir(exe), "Matter Studio.html"))
	if err != nil {
		log.Fatal("请将 Matter Studio.html 放在程序同一目录：", err)
	}
	ln, err := net.Listen("tcp4", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		log.Fatal(err)
	}
	s := studio{ln.Addr().String(), os.Getenv("OPENAI_BASE_URL"), os.Getenv("OPENAI_MODEL"), os.Getenv("OPENAI_API_KEY"), page}
	if s.base == "" {
		s.base = "https://api.openai.com/v1"
	}
	address := "http://" + s.host + "/"
	fmt.Println("Matter Studio", address, "  Ctrl+C to stop")
	if !*quiet && runtime.GOOS == "windows" {
		if err := desktop.Open(address); err != nil {
			log.Print(err)
		}
	}
	server := http.Server{Handler: s, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 135 * time.Second, IdleTimeout: 60 * time.Second}
	log.Fatal(server.Serve(ln))
}
