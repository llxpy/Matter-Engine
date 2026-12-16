package engine_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"testing"

	"matter/engine"
)

func TestProtocolPicksBuriedMaterialAndRejectsStaleRevision(t *testing.T) {
	scene, err := engine.Parse([]byte(`{"名称":"侧面命中","地格":[{"位置":[2,1],"各层":[{"材料":"冰","数量":2},{"材料":"雪","数量":1}]}],"刚体":[{"名称":"托板","起点":[2,1],"尺寸":[1,1,1]}],"规则":[{"名称":"回收","物体":"托板","变化":"下降","延迟":1,"执行":{"动作":"转存","容器":"手","目标容器":"箱","材料":"冰","数量":1}}]}`))
	if err != nil {
		t.Fatal(err)
	}
	s, err := scene.Build()
	if err != nil {
		t.Fatal(err)
	}
	rev := s.World().Revision()
	hit := []byte(fmt.Sprintf(`{"动作":"射线挖掘","范围":[[2,1]],"射线起点":[0,1.5,1.5],"方向":[1,0,0],"数量":1,"容器":"手","版本":%d}`, rev))
	bad := bytes.Replace(hit, []byte(`[0,1.5,1.5]`), []byte(`[null,1.5,1.5]`), 1)
	if reply := s.Request(bad); reply.Error == "" || reply.Revision != rev {
		t.Fatal("null coordinate changed world", reply)
	}
	r := s.Request(hit)
	if r.Error != "" || r.Pending != 1 || s.World().Stored("手", "冰") != 1 || s.World().Bodies()[0].Bottom != 2 {
		t.Fatalf("failed to edit through mesh: %+v", r)
	}
	if r = s.Request(hit); r.Error == "" || r.Revision != rev+1 || r.Pending != 1 {
		t.Fatal("stale hit performed a second edit", r)
	}
	if r = s.Request([]byte(`{"动作":"推进","时长":1}`)); r.Error != "" || s.World().Stored("箱", "冰") != 1 {
		t.Fatal(r)
	}
	if loc, ok := s.World().Locate(2); !ok || loc.Store != "箱" {
		t.Fatal("wrong ID moved", loc)
	}
}

func TestReadOnlyRequestsAndRejectedEdits(t *testing.T) {
	s, err := factoryScene(t).Build()
	if err != nil {
		t.Fatal(err)
	}
	before, err := s.Save()
	if err != nil {
		t.Fatal(err)
	}
	for _, op := range []string{
		`{"动作":"状态"}`, `{"动作":"审计"}`, `{"动作":"取样","位置":[0,0],"上限":3,"步长":2}`,
		`{"动作":"定位","编号":1}`, `{"动作":"库存","容器":"料仓","材料":"砂"}`,
		`{"动作":"网格","范围":[[0,0],[4,0]]}`, `{"动作":"射线","范围":[[0,0]],"射线起点":[0.5,9,0.5],"方向":[0,-1,0]}`,
	} {
		if r := s.Request([]byte(op)); r.Error != "" {
			t.Fatal(op, r.Error)
		}
	}
	for _, op := range []string{
		`{"动作":"挖掘","位置":[0,0],"数量":1,"容器":"箱","误写":1}`,
		`{"动作":"放置","位置":[null,0],"数量":1,"容器":"料仓","材料":"砂"}`,
		`{"动作":"推进","时长":1} {}`, `{"动作":"挖掘","位置":[0,0],"数量":80,"容器":"箱"}`,
		`{"动作":"射线挖掘","范围":[[0,0]],"射线起点":[0.5,9,0.5],"方向":[0,-1,0],"数量":1,"容器":"箱"}`,
	} {
		if r := s.Request([]byte(op)); r.Error == "" {
			t.Fatal("invalid edit accepted", op)
		}
	}
	var result struct {
		Data json.RawMessage `json:"结果"`
	}
	if err := json.Unmarshal(s.JSON([]byte(`{"动作":"存档"}`)), &result); err != nil || !bytes.Equal(result.Data, before) {
		t.Fatal("query or failed edit changed world", err)
	}
}
