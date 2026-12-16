//go:build js && wasm

// Command wasm adapts engine sessions to a synchronous JavaScript dispatcher.
package main

import (
	"fmt"
	"os"
	"strconv"
	"syscall/js"

	"matter/engine"
)

type registry struct {
	next     uint64
	sessions map[string]*engine.Session
	done     chan struct{}
}

// Successful calls return strings. A transport failure returns an object,
// distinct from a JSON command reply that may include both results and errors.
func failure(err any) map[string]any {
	return map[string]any{"error": fmt.Sprint(err)}
}

func (r *registry) call(_ js.Value, args []js.Value) (result any) {
	var active string
	defer func() {
		if cause := recover(); cause != nil {
			// A panicking mutation may have left its own session inconsistent.
			// Drop only that handle; other worlds must remain available.
			delete(r.sessions, active)
			result = failure(fmt.Errorf("引擎调用异常：%v", cause))
		}
	}()
	if len(args) != 3 || args[0].Type() != js.TypeString || args[1].Type() != js.TypeString || args[2].Type() != js.TypeString {
		return failure("调用参数无效")
	}
	op, id, text := args[0].String(), args[1].String(), args[2].String()
	switch op {
	case "create", "load":
		var session *engine.Session
		var err error
		if op == "create" {
			scene, parseErr := engine.Parse([]byte(text))
			if parseErr != nil {
				return failure(parseErr)
			}
			session, err = scene.Build()
		} else {
			session, err = engine.Load([]byte(text))
		}
		if err != nil {
			return failure(err)
		}
		r.next++
		key := strconv.FormatUint(r.next, 10)
		r.sessions[key] = session
		return key
	case "close":
		delete(r.sessions, id)
		return ""
	case "shutdown":
		clear(r.sessions)
		close(r.done)
		return ""
	}
	s := r.sessions[id]
	if s == nil {
		return failure("会话已关闭或不存在")
	}
	active = id
	switch op {
	case "request":
		return string(s.JSON([]byte(text)))
	case "save":
		data, err := s.Save()
		if err != nil {
			return failure(err)
		}
		return string(data)
	default:
		return failure("未知的会话操作")
	}
}

func main() {
	// A per-runtime registration key avoids sharing handles between modules
	// even when two independent initMatter calls start concurrently.
	if len(os.Args) != 2 {
		return
	}
	register := js.Global().Get(os.Args[1])
	if register.Type() != js.TypeFunction {
		return
	}
	r := registry{sessions: make(map[string]*engine.Session), done: make(chan struct{})}
	dispatch := js.FuncOf(r.call)
	defer dispatch.Release()
	register.Invoke(dispatch)
	<-r.done
}
