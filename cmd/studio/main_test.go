package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestCredentialScope(t *testing.T) {
	var used []string
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		used = append(used, r.URL.Path+":"+r.Header.Get("Authorization"))
		if r.URL.Path == "/redirect/chat/completions" {
			http.Redirect(w, r, "/sink", 307)
			return
		}
		w.Write([]byte(`{"choices":[]}`))
	}))
	defer provider.Close()
	s := studio{host: "127.0.0.1:47821", base: provider.URL + "/v1", key: "test-key"}
	send := func(base, origin, key string) int {
		body, _ := json.Marshal(call{Base: base, Key: key, Payload: json.RawMessage(`{"model":"check"}`)})
		req := httptest.NewRequest("POST", "http://"+s.host+"/api/chat", strings.NewReader(string(body)))
		req.Header.Set("Origin", origin)
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		s.ServeHTTP(w, req)
		return w.Code
	}
	origin := "http://" + s.host
	if send(s.base, "https://example.org", "") != 403 || send(s.base, "", "") != 403 || send(s.base, origin, "") != 200 || send(provider.URL+"/other", origin, "") != 200 || send(provider.URL+"/redirect", origin, "custom") != 502 {
		t.Fatal("unexpected relay response")
	}
	if strings.Join(used, ",") != "/v1/chat/completions:Bearer test-key,/other/chat/completions:,/redirect/chat/completions:Bearer custom" {
		t.Fatalf("unexpected upstream requests: %v", used)
	}
	w := httptest.NewRecorder()
	s.ServeHTTP(w, httptest.NewRequest("GET", origin+"/api/config", nil))
	if strings.Contains(w.Body.String(), s.key) {
		t.Fatal("key in config")
	}
}
