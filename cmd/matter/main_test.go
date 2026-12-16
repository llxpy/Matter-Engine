package main

import (
	"bytes"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestExample(t *testing.T) {
	checkScene(t, "example.json", []string{
		"刚体位置不变", "桥板 底面高度 5 → 2", "石头 底面高度 6 → 3",
		"观察 (1,0)", "桥板 底面高度 2 → 3", "树冠现存雪 4 份",
		"最终：石头 起点 (1,0)，底面高度 5", "粒子身份校验通过", "冰 4 → 4", "雪 12 → 12",
	})
}

func TestDensity(t *testing.T) {
	checkScene(t, "density.json", []string{
		"初始：石头 起点 (0,0)，底面高度 6", "雪 13 个粒子，密度 4，厚度 4",
		"调密度 (0,0)：雪 13 个粒子，密度 4 → 8", "石头 底面高度 6 → 4",
		"雪 13 个粒子，密度 8，厚度 2", "石头 底面高度 4 → 6",
		"石头 底面高度 6 → 2", "收集箱现存冰 3 份", "石头 底面高度 2 → 1",
		"冰 3 个粒子，密度 3，厚度 1", "石头 底面高度 1 → 2", "石头 底面高度 2 → 6",
		"雪 13 个粒子，密度 4，厚度 4", "最终：石头 起点 (0,0)，底面高度 6",
		"粒子身份校验通过", "冰 6 → 6", "雪 13 → 13",
	})
}

func checkScene(t *testing.T, path string, expected []string) {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("..", "..", path))
	if err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer
	if err := run(data, &out); err != nil {
		t.Fatal(err)
	}
	left := out.String()
	for _, want := range expected {
		_, tail, ok := strings.Cut(left, want)
		if !ok {
			t.Fatalf("missing or out of order: %q\n%s", want, out.String())
		}
		left = tail
	}
}

func TestInvalidScenes(t *testing.T) {
	for _, tc := range []struct{ input, want string }{
		{`{"名称":"x","地格":[{"位置":[0]}]}`, "坐标"},
		{`{"名称":"x","地格":[{"位置":[0,null]}]}`, "坐标"},
		{`{"名称":"x","刚体":[{"起点":[0,0],"尺寸":[1,2]}]}`, "尺寸"},
		{`{"名称":"x","步骤":[{"动作":"观察","位置":[1,2,3]}]}`, "第 1 步"},
		{`{"名称":"x","步骤":[{"动作":"挖掘","位置":[0,0],"数目":1}]}`, "数目"},
		{`{"名称":"x","材料":[{"名称":"雪","粒子密度":0}]}`, "粒子密度须为正整数"},
		{`{"名称":"x","步骤":[{"动作":"调密度","位置":[0,0]}]}`, "粒子密度须为正整数"},
		{`{"名称":"x","步骤":[{"动作":"调密度","位置":[0,0],"粒子密度":-2}]}`, "粒子密度须为正整数"},
		{`{"名称":"x","步骤":[{"动作":"调密度","位置":[0,0],"粒子密度":4}]}`, "没有可调整的粒子层"},
		{`{"名称":"x","步骤":[{"动作":"观察","位置":[0,0],"粒子密度":2}]}`, "只有调密度"},
		{`{"名称":"x"} {}`, "仅有一个"},
		{`{"名称":"x","地格":[{"位置":[-1,2],"各层":[{"材料":"沙","数量":9},{"材料":"土","数量":1}]}],
		  "步骤":[{"动作":"观察","位置":[-1,2]},{"动作":"挖掘","位置":[-1,2],"数量":2,"容器":"箱"}]}`, "第 2 步"},
	} {
		if err := run([]byte(tc.input), io.Discard); err == nil || !strings.Contains(err.Error(), tc.want) {
			t.Errorf("%s: expected error containing %q; got %v", tc.input, tc.want, err)
		}
	}
}
