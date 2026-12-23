// Package engine compiles scene recipes and runs bounded causal chains over a
// sealed matter.World. It has no process, device or rendering dependencies.
package engine

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
	"unicode/utf8"

	"matter"
)

// Coordinates are validated before use. The JSON decoder normally accepts
// null as zero and silently truncates arrays decoded into a fixed-size array.
type Coordinates []int

// RayVector rejects null components rather than silently aiming at coordinate 0.
type RayVector []float64

func (v *RayVector) UnmarshalJSON(data []byte) error {
	var p []*float64
	if err := json.Unmarshal(data, &p); err != nil || len(p) != 3 || p[0] == nil || p[1] == nil || p[2] == nil {
		return errors.New("射线坐标、方向或冲量必须由三个数值组成")
	}
	*v = RayVector{*p[0], *p[1], *p[2]}
	return nil
}

func (v *Coordinates) UnmarshalJSON(data []byte) error {
	var parts []*int
	if err := json.Unmarshal(data, &parts); err != nil {
		return errors.New("坐标或尺寸必须是整数数组")
	}
	*v = make(Coordinates, len(parts))
	for i, p := range parts {
		if p == nil {
			return errors.New("坐标或尺寸不能为 null")
		}
		(*v)[i] = *p
	}
	return nil
}
func (v Coordinates) Cell() (matter.Cell, error) {
	if len(v) != 2 {
		return matter.Cell{}, errors.New("坐标须为两个整数 [x, z]")
	}
	c := matter.Cell{X: v[0], Z: v[1]}
	if !matter.ValidCell(c) {
		return matter.Cell{}, errors.New("坐标越界")
	}
	return c, nil
}

type Material struct {
	Physics *matter.Physics `json:"物理,omitempty"`
	Name    string          `json:"名称"`
	Density int             `json:"粒子密度"`
}
type Layer struct {
	Material string `json:"材料"`
	Qty      int    `json:"数量"`
}
type Column struct {
	At     Coordinates `json:"位置"`
	Layers []Layer     `json:"各层"`
}
type Body struct {
	Name   string      `json:"名称"`
	Origin Coordinates `json:"起点"`
	Size   Coordinates `json:"尺寸"`
}
type Stock struct {
	Name     string `json:"名称"`
	Material string `json:"材料"`
	Qty      int    `json:"数量"`
}
type Template struct {
	Physics *matter.Physics `json:"物理,omitempty"`
	Name    string          `json:"名称"`
	Cells   []Column        `json:"地格"`
	Bodies  []Body          `json:"刚体"`
}
type Instance struct {
	Model  string      `json:"模型"`
	Name   string      `json:"名称"`
	Origin Coordinates `json:"起点"`
	Turns  int         `json:"旋转"`
}
type Scene struct {
	Dynamic bool `json:"分块动力学,omitempty"`
	// Presentation data is interpreted by Studio and the player. The physics
	// kernel accepts it in project files but keeps it out of world snapshots.
	Coast     json.RawMessage            `json:"街区,omitempty"`
	Finishes  []json.RawMessage          `json:"材质,omitempty"`
	HUD       map[string]json.RawMessage `json:"界面,omitempty"`
	Name      string                     `json:"名称"`
	Materials []Material                 `json:"材料"`
	Models    []Template                 `json:"模型"`
	Instances []Instance                 `json:"实例"`
	Cells     []Column                   `json:"地格"`
	Stores    []Stock                    `json:"容器"`
	Bodies    []Body                     `json:"刚体"`
	Rules     []Rule                     `json:"规则"`
	Steps     []Command                  `json:"步骤"`
}

func (t Template) model() (matter.Model, error) {
	m := matter.Model{Template: t.Name}
	if t.Physics != nil {
		if !t.Physics.Valid() {
			return m, errors.New("物理属性无效")
		}
		m.Physics = *t.Physics
	}
	for i, col := range t.Cells {
		at, err := col.At.Cell()
		if err != nil {
			return m, fmt.Errorf("地格 %d：%w", i+1, err)
		}
		c := matter.ModelCell{Cell: at}
		for _, l := range col.Layers {
			c.Layers = append(c.Layers, matter.Layer{Material: l.Material, Qty: l.Qty})
		}
		m.Cells = append(m.Cells, c)
	}
	for i, b := range t.Bodies {
		at, err := b.Origin.Cell()
		if err != nil {
			return m, fmt.Errorf("刚体 %d：%w", i+1, err)
		}
		if len(b.Size) != 3 {
			return m, fmt.Errorf("刚体 %d：尺寸须为 [宽, 深, 高]", i+1)
		}
		m.Bodies = append(m.Bodies, matter.Body{Name: b.Name, Origin: at, Width: b.Size[0], Depth: b.Size[1], Height: b.Size[2]})
	}
	return m, nil
}

func decode(data []byte, dst any) error {
	if !utf8.Valid(data) {
		return errors.New("输入须为 UTF-8")
	}
	dec := json.NewDecoder(bytes.NewReader(bytes.TrimPrefix(data, []byte("\xef\xbb\xbf"))))
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		return err
	}
	if dec.Decode(new(any)) != io.EOF {
		return errors.New("输入须有且仅有一个 JSON 对象")
	}
	return nil
}

// Parse decodes a recipe. Build creates a fresh session; steps are opt-in.
func Parse(data []byte) (Scene, error) {
	var s Scene
	if err := decode(data, &s); err != nil {
		return s, fmt.Errorf("场景 JSON 无效：%w", err)
	}
	return s, nil
}

func (s Scene) Build() (*Session, error) {
	if strings.TrimSpace(s.Name) == "" {
		return nil, errors.New("场景需要名称")
	}
	w := matter.New()
	for i, m := range s.Materials {
		if m.Density <= 0 {
			return nil, fmt.Errorf("材料 %d：粒子密度须为正整数", i+1)
		}
		if err := w.Define(m.Name, m.Density); err != nil {
			return nil, fmt.Errorf("材料 %d：%w", i+1, err)
		}
		if m.Physics != nil {
			if err := w.DefinePhysics(m.Name, *m.Physics); err != nil {
				return nil, fmt.Errorf("材料 %d：%w", i+1, err)
			}
		}
	}
	root, err := (Template{Cells: s.Cells, Bodies: s.Bodies}).model()
	if err != nil {
		return nil, err
	}
	for i, c := range root.Cells {
		if err := w.Seed(c.Cell, c.Layers...); err != nil {
			return nil, fmt.Errorf("地格 %d：%w", i+1, err)
		}
	}
	for i, st := range s.Stores {
		if err := w.Stock(st.Name, st.Material, st.Qty); err != nil {
			return nil, fmt.Errorf("容器 %d：%w", i+1, err)
		}
	}
	models := make(map[string]matter.Model)
	for _, t := range s.Models {
		if _, ok := models[t.Name]; ok || strings.TrimSpace(t.Name) == "" {
			return nil, fmt.Errorf("模型名称重复或为空：%q", t.Name)
		}
		m, err := t.model()
		if err != nil {
			return nil, fmt.Errorf("模型 %s：%w", t.Name, err)
		}
		if err := matter.New().Instantiate(m, "check", matter.Cell{}, 0); err != nil {
			return nil, fmt.Errorf("模型 %s：%w", t.Name, err)
		}
		models[t.Name] = m
	}
	used := make(map[string]bool)
	for _, inst := range s.Instances {
		m, ok := models[inst.Model]
		if !ok {
			return nil, fmt.Errorf("未定义的模型 %q", inst.Model)
		}
		if used[inst.Name] {
			return nil, fmt.Errorf("实例名称重复：%q", inst.Name)
		}
		used[inst.Name] = true
		at, err := inst.Origin.Cell()
		if err != nil {
			return nil, err
		}
		if err := w.Instantiate(m, inst.Name, at, inst.Turns); err != nil {
			return nil, fmt.Errorf("实例 %s：%w", inst.Name, err)
		}
	}
	for i, b := range root.Bodies {
		if err := w.Place(b); err != nil {
			return nil, fmt.Errorf("刚体 %d：%w", i+1, err)
		}
	}
	if s.Dynamic && (len(s.Instances) != 1 || len(s.Coast) != 0) {
		return nil, matter.ErrRig
	}
	return newSession(s.Name, w, s.Rules, s.Dynamic)
}
