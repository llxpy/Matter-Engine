//go:build js && wasm

// Command wasm adapts engine sessions to a synchronous JavaScript dispatcher.
package main

import (
	"encoding/binary"
	"fmt"
	"math"
	"matter"
	"os"
	"strconv"
	"syscall/js"

	"matter/engine"
)

type handle struct {
	*engine.Session
	cursor matter.MotionCursor
}

type registry struct {
	next     uint64
	sessions map[string]*handle
	done     chan struct{}
	poses    matter.MotionState
	packet   []byte
}

// Commands return strings; binary pose transfers return byte counts. A transport failure returns an object,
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
	if len(args) != 3 || args[0].Type() != js.TypeString || args[1].Type() != js.TypeString {
		return failure("调用参数无效")
	}
	op, id := args[0].String(), args[1].String()
	if op == "poses" || op == "step" {
		s := r.sessions[id]
		if s == nil {
			return failure("会话已关闭或不存在")
		}
		active = id
		return r.motionFrame(s, args[2], op == "step")
	}
	if args[2].Type() != js.TypeString {
		return failure("调用参数无效")
	}
	text := args[2].String()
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
		r.sessions[key] = &handle{Session: session}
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

// One synchronous scratch packet per runtime, copied into a private JS arena
// per session. Frame layout is shared with web/matter.mjs, all numbers f64 LE.
const frameBytes = (8 + 256*16) * 8

func (r *registry) motionFrame(s *handle, dst js.Value, step bool) any {
	if dst.Type() != js.TypeObject || !dst.InstanceOf(js.Global().Get("Uint8Array")) || dst.Length() != frameBytes {
		return failure("姿态缓冲区无效")
	}
	// Queued wave/rule events need their full payload. Decline before advancing,
	// letting the normal command path handle the tick exactly once.
	if step && s.Pending() != 0 {
		return 0
	}
	if !s.View().MotionEnabled() {
		return failure("场景未启用分块动力学")
	}
	moved := 0.
	if step {
		events, err := s.Advance(1)
		if err != nil {
			return failure(err)
		}
		if len(events) > 0 {
			moved = 1
		}
	}
	if r.packet == nil {
		r.packet = make([]byte, frameBytes)
	}
	// Commit the cursor only once JS owns the complete packet.
	cursor := s.cursor
	total, full := s.View().ReadMotion(&cursor, &r.poses)
	m := &r.poses
	put := func(i int, v float64) { binary.LittleEndian.PutUint64(r.packet[8*i:], math.Float64bits(v)) }
	put(0, float64(s.Tick()))
	put(1, float64(s.View().Revision()))
	put(2, float64(s.Pending()))
	put(3, float64(total))
	put(4, float64(m.Hits))
	put(5, float64(m.Landings))
	put(6, moved)
	put(7, 2) // Full frames carry 16 floats/part. Deltas omit immutable properties.
	stride := 16
	if !full {
		stride = 10
	}
	for i := range m.Parts {
		p := &m.Parts[i]
		start := 8 + stride*i
		put(start, float64(p.ID))
		sleep := 0.
		if p.Sleeping {
			sleep = 1
		}
		if stride == 10 {
			for k := range 3 {
				put(start+1+k, p.Center[k])
				put(start+4+k, p.Velocity[k])
			}
			put(start+7, p.Angle)
			put(start+8, p.Spin)
			put(start+9, sleep)
			continue
		}
		put(start+1, float64(p.Mass))
		for k := range 3 {
			put(start+2+k, p.Pivot[k])
			put(start+5+k, p.Center[k])
			put(start+8+k, p.Velocity[k])
		}
		put(start+11, p.Angle)
		put(start+12, p.Spin)
		put(start+13, p.Inertia)
		put(start+14, p.Restitution)
		put(start+15, sleep)
	}
	n := 8 * (8 + len(m.Parts)*stride)
	if js.CopyBytesToJS(dst, r.packet[:n]) != n {
		return failure("姿态传输不完整")
	}
	s.cursor = cursor
	return n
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
	r := registry{sessions: make(map[string]*handle), done: make(chan struct{})}
	dispatch := js.FuncOf(r.call)
	defer dispatch.Release()
	register.Invoke(dispatch)
	<-r.done
}
