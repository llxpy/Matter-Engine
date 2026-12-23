package engine

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strconv"

	"matter"
)

// A null or fractional slot must not accidentally consume camera zero's updates.
func (id *ObserverID) UnmarshalJSON(data []byte) error {
	n, err := strconv.Atoi(string(data))
	if err != nil {
		return errors.New("观察者编号须为整数")
	}
	*id = ObserverID(n)
	return nil
}

// State and Inspection are requested explicitly: a local edit never requires
// scanning the full inventory or generating geometry for a hidden world.
type State struct {
	Name   string         `json:"名称"`
	Stats  matter.Stats   `json:"统计"`
	Totals map[string]int `json:"总量"`
	Bodies []matter.Body  `json:"刚体"`
}
type Inspection struct {
	Profile []matter.Band    `json:"剖面"`
	IDs     []matter.IDRange `json:"编号段"`
	Faces   []matter.Face    `json:"外露面"`
}
type StockView struct {
	Qty int              `json:"数量"`
	IDs []matter.IDRange `json:"编号段"`
}
type Reply struct {
	Tick     uint64 `json:"时刻"`
	Revision uint64 `json:"版本"`
	Pending  int    `json:"待执行"`
	Result   any    `json:"结果,omitempty"`
	Error    string `json:"错误,omitempty"`
}

func (s *Session) reply(result any, err error) Reply {
	r := Reply{Tick: s.tick, Revision: s.View().Revision(), Pending: s.Pending(), Result: result}
	if err != nil {
		r.Error = err.Error()
	}
	return r
}

// Request is the transport-neutral entry point. Invalid JSON cannot mutate
// the world. A partial Advance result is kept even on a budget error.
func (s *Session) Request(data []byte) Reply {
	var c Command
	if err := decode(data, &c); err != nil {
		return s.reply(nil, err)
	}
	return s.reply(s.Do(c))
}
func (s *Session) JSON(data []byte) []byte {
	b, err := json.Marshal(s.Request(data))
	if err != nil {
		b, _ = json.Marshal(s.reply(nil, err))
	}
	return b
}

func (c Command) meshCells() ([]matter.Cell, error) {
	if c.Cells == nil || len(c.Cells) == 0 && c.Action != "视野" || len(c.Cells) > 65536 {
		return nil, errors.New("范围须列出 1 至 65536 个地格；清空视野请传 []")
	}
	cells := make([]matter.Cell, len(c.Cells))
	for i, v := range c.Cells {
		at, err := v.Cell()
		if err != nil {
			return nil, err
		}
		cells[i] = at
	}
	return cells, nil
}

// Do accepts the same command format as the live protocol. Mesh queries are
// scoped to the supplied cells. For picking, include intervening occluders.
func (s *Session) Do(c Command) (any, error) {
	w := s.View()
	switch c.Action {
	case "调密度", "挖掘", "放置", "转存", "撕裂", "施力", "修复", "推动":
		e, err := s.Apply(c)
		if err != nil {
			return nil, err
		}
		return e, nil
	}
	if c.Observer != 0 && c.Action != "视野" {
		return nil, errors.New("只有视野可以指定观察者")
	}
	if c.Load != 0 || c.Neighbor != nil || c.Impulse != nil {
		return nil, errors.New("查询包含无关的载荷或邻格")
	}
	if c.Density != nil {
		return nil, errors.New("只有调密度动作可以指定粒子密度")
	}
	if c.Revision != nil && *c.Revision != w.Revision() {
		return nil, matter.ErrInvalidFace
	}
	if c.Action != "射线挖掘" && c.Qty != 0 || c.Action != "库存" && c.Action != "射线挖掘" && c.Store != "" || c.Action != "库存" && c.Material != "" || c.Target != "" {
		return nil, errors.New("指令含无关的库存参数")
	}
	if c.Ticks != 0 && c.Action != "推进" || c.ID != 0 && c.Action != "定位" || (c.Limit != 0 || c.Stride != 0) && c.Action != "取样" {
		return nil, errors.New("指令含无关的时长、编号或取样参数")
	}
	ray := c.Action == "射线" || c.Action == "射线挖掘"
	if c.At != nil && c.Action != "观察" && c.Action != "取样" && c.Action != "连接" || c.Cells != nil && c.Action != "网格" && c.Action != "局部网格" && c.Action != "视野" && !ray || !ray && (c.Origin != nil || c.Direction != nil) {
		return nil, errors.New("指令含无关的空间参数")
	}
	switch c.Action {
	case "推进":
		return s.Advance(c.Ticks)
	case "运动":
		return w.Motion(), nil
	case "结构":
		return w.Structures(), nil
	case "状态":
		return State{s.name, w.Stats(), w.Totals(), w.Bodies()}, nil
	case "存档":
		data, err := s.Save()
		if err != nil {
			return nil, err
		}
		return json.RawMessage(data), nil
	case "审计":
		if err := w.Audit(); err != nil {
			return nil, err
		}
		return w.Stats(), nil
	case "库存":
		if c.Store == "" || c.Material == "" {
			return nil, errors.New("库存需要容器和材料")
		}
		return w.Stock(c.Store, c.Material), nil
	case "定位":
		loc, ok := w.Locate(c.ID)
		if !ok {
			return nil, errors.New("粒子编号不存在")
		}
		return loc, nil
	case "观察", "取样", "连接":
		at, err := c.At.Cell()
		if err != nil {
			return nil, err
		}
		if c.Action == "连接" {
			return w.Bonds(at), nil
		}
		if c.Action == "观察" {
			return w.Inspect(at), nil
		}
		if c.Limit <= 0 || c.Limit > 65536 || c.Stride < 1 || c.Stride > 1<<29 {
			return nil, errors.New("取样需要正整数步长和 1 至 65536 的上限")
		}
		return w.Samples(at, c.Stride, c.Limit), nil
	case "网格", "局部网格", "视野", "射线", "射线挖掘":
		cells, err := c.meshCells()
		if err != nil {
			return nil, err
		}
		if c.Action == "局部网格" {
			return w.LocalMesh(cells), nil
		}
		if c.Action == "视野" {
			delta, err := w.Frame(c.Observer, cells)
			if err != nil {
				return nil, err
			}
			return delta, nil
		}
		if !ray {
			return w.Mesh(cells), nil
		}
		if len(c.Origin) != 3 || len(c.Direction) != 3 || matter.Vec3(c.Direction) == (matter.Vec3{}) {
			return nil, errors.New("射线需要三维起点和非零方向")
		}
		if c.Action == "射线挖掘" && c.Revision == nil {
			return nil, errors.New("射线挖掘需提供所用网格的版本")
		}
		hit, ok := w.Mesh(cells).Raycast(matter.Vec3(c.Origin), matter.Vec3(c.Direction))
		if !ok || math.IsInf(hit.Distance, 0) {
			return nil, errors.New("射线在指定范围内未命中")
		}
		if c.Action == "射线" {
			return hit, nil
		}
		if hit.Face.Body != "" {
			return nil, fmt.Errorf("射线被刚体 %s 挡住", hit.Face.Body)
		}
		event, err := s.DigFace(hit.Face, c.Qty, c.Store)
		if err != nil {
			return nil, err
		}
		return event, nil
	default:
		return nil, fmt.Errorf("不支持的动作 %q", c.Action)
	}
}
