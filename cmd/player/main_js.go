package main

import (
	"encoding/json"
	"matter/engine"
	"syscall/js"
)

func main() {
	var scene *engine.MotionIndex
	js.Global().Set("matterDrop", js.FuncOf(func(_ js.Value, args []js.Value) any {
		b := make([]byte, args[0].Length())
		js.CopyBytesToGo(b, args[0])
		s, e := engine.ReadPhysics(b)
		if e != nil {
			return js.ValueOf(map[string]any{"error": e.Error()})
		}
		result, _ := json.Marshal(s.DropObjects(args[1].String(), -1))
		return string(result)
	}))
	js.Global().Set("matterStart", js.FuncOf(func(_ js.Value, args []js.Value) any {
		b := make([]byte, args[0].Length())
		js.CopyBytesToGo(b, args[0])
		s, e := engine.ReadPhysics(b)
		if e != nil {
			return e.Error()
		}
		scene = engine.NewMotionIndex(s)
		return ""
	}))
	js.Global().Set("matterStop", js.FuncOf(func(_ js.Value, args []js.Value) any { scene = nil; return nil }))
	js.Global().Set("matterMove", js.FuncOf(func(_ js.Value, args []js.Value) any {
		if scene == nil {
			return nil
		}
		v, hit := scene.Move(args[0].String(), [3]float64{args[1].Float(), args[2].Float(), args[3].Float()})
		if v == nil {
			return nil
		}
		return []any{v[0], v[1], v[2], hit, scene.Checked}
	}))
	select {}
}
