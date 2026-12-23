package engine

import (
	"container/heap"
	"errors"
	"fmt"
	"slices"
	"strings"

	"matter"
)

// Command describes one local edit or a read request. Steps use the same
// vocabulary on disk, in the Go API and in the live JSONL protocol.
type Command struct {
	Impulse   RayVector     `json:"冲量,omitempty"`
	Neighbor  Coordinates   `json:"邻格,omitempty"`
	Load      int64         `json:"载荷,omitempty"`
	Observer  ObserverID    `json:"观察者,omitempty"`
	Action    string        `json:"动作"`
	At        Coordinates   `json:"位置,omitempty"`
	Material  string        `json:"材料,omitempty"`
	Qty       int           `json:"数量,omitempty"`
	Store     string        `json:"容器,omitempty"`
	Target    string        `json:"目标容器,omitempty"`
	Density   *int          `json:"粒子密度,omitempty"`
	Ticks     uint64        `json:"时长,omitempty"`
	ID        int           `json:"编号,omitempty"`
	Stride    int           `json:"步长,omitempty"`
	Limit     int           `json:"上限,omitempty"`
	Cells     []Coordinates `json:"范围,omitempty"`
	Origin    RayVector     `json:"射线起点,omitempty"`
	Direction RayVector     `json:"方向,omitempty"`
	Revision  *uint64       `json:"版本,omitempty"`
}

// Rule is triggered once per matching rigid body movement. Minimum delay one
// tick keeps cycles from recursively executing in the current transaction.
type Rule struct {
	Name   string  `json:"名称"`
	Body   string  `json:"物体"`
	Motion string  `json:"变化"`
	Delay  uint64  `json:"延迟"`
	Then   Command `json:"执行"`
}
type Event struct {
	Bond      *matter.Bond    `json:"连接,omitempty"`
	Tick      uint64          `json:"时刻"`
	Revision  uint64          `json:"版本"`
	Cause     string          `json:"规则,omitempty"`
	Op        Command         `json:"指令"`
	Changes   []matter.Change `json:"移动,omitempty"`
	Dirty     []matter.Cell   `json:"更新格,omitempty"`
	Scheduled int             `json:"已安排,omitempty"`
	Rejected  int             `json:"调度超限,omitempty"`
	Failure   string          `json:"失败,omitempty"`
}

type job struct {
	Due, Order uint64
	Rule       int
	Wave       *wave `json:",omitempty"`
}
type agenda []job

func (a agenda) Len() int { return len(a) }
func (a agenda) Less(i, j int) bool {
	return a[i].Due < a[j].Due || a[i].Due == a[j].Due && a[i].Order < a[j].Order
}
func (a agenda) Swap(i, j int) { a[i], a[j] = a[j], a[i] }
func (a *agenda) Push(x any)   { *a = append(*a, x.(job)) }
func (a *agenda) Pop() any     { n := len(*a) - 1; j := (*a)[n]; *a = (*a)[:n]; return j }

const maxTime = 1<<53 - 1
const MaxPending = 65536
const MaxEvents = 4096

// Session owns the world. Make edits only through this session to dispatch
// rules. Access from one simulation thread or synchronize at the caller.
type Session struct {
	name         string
	world        *matter.World
	rules        []Rule
	triggers     map[string][]int
	tick, serial uint64
	queue        agenda
	observers    observers
}

func (s *Session) Name() string { return s.name }
func (s *Session) Tick() uint64 { return s.tick }
func (s *Session) Pending() int { return len(s.queue) }

// World exposes the mutable world for legacy integrations only.
//
// Deprecated: use View for reads and Apply, DigFace or Advance for writes.
// Direct writes bypass rules and invalidate all observers.
func (s *Session) World() *matter.World { return s.world }

func copyEdit(c Command) Command {
	c.At = slices.Clone(c.At)
	c.Impulse = slices.Clone(c.Impulse)
	c.Neighbor = slices.Clone(c.Neighbor)
	if c.Revision != nil {
		rev := *c.Revision
		c.Revision = &rev
	}
	if c.Density != nil {
		d := *c.Density
		c.Density = &d
	}
	return c
}

// NewSession takes ownership of a prepared world and seals it after validation.
func NewSession(name string, w *matter.World, rules []Rule) (*Session, error) {
	return newSession(name, w, rules, false)
}

func newSession(name string, w *matter.World, rules []Rule, dynamic bool) (*Session, error) {
	if w == nil || strings.TrimSpace(name) == "" {
		return nil, errors.New("请输入名称及初始世界")
	}
	s := &Session{name: name, world: w, triggers: map[string][]int{}}
	bodies, seen := map[string]bool{}, map[string]bool{}
	for _, b := range w.Bodies() {
		bodies[b.Name] = true
	}
	for i, r := range rules {
		if strings.TrimSpace(r.Name) == "" || seen[r.Name] || !bodies[r.Body] || r.Delay < 1 || r.Delay > maxTime || (r.Motion != "升高" && r.Motion != "下降" && r.Motion != "移动") {
			return nil, fmt.Errorf("规则 %d：检查名称、物体、变化和正整数延迟", i+1)
		}
		if err := r.Then.checkEdit(); err != nil {
			return nil, fmt.Errorf("规则 %s：%w", r.Name, err)
		}
		if r.Then.Revision != nil {
			return nil, errors.New("延迟规则不能要求指定世界版本")
		}
		seen[r.Name] = true
		r.Then = copyEdit(r.Then)
		s.rules = append(s.rules, r)
		s.triggers[r.Body] = append(s.triggers[r.Body], i)
	}
	if err := w.Seal(); err != nil {
		return nil, err
	}
	if dynamic {
		if err := w.EnableMotion(); err != nil {
			return nil, err
		}
	}
	return s, nil
}

func (c Command) checkEdit() error {
	if c.Action != "推动" && c.Impulse != nil {
		return errors.New("仅推动接受冲量")
	}
	if c.Action != "施力" && c.Action != "修复" && c.Neighbor != nil {
		return errors.New("当前指令无需邻格")
	}
	if c.Action != "撕裂" && c.Action != "施力" && c.Load != 0 {
		return errors.New("只有施力或撕裂指令接受载荷")
	}
	if c.Observer != 0 || c.Ticks != 0 || c.ID != 0 || c.Stride != 0 || c.Limit != 0 || c.Cells != nil || c.Origin != nil || c.Direction != nil {
		return errors.New("变更指令含多余的查询参数")
	}
	if c.Action != "调密度" && c.Density != nil {
		return errors.New("只有调密度动作可以指定粒子密度")
	}
	if c.Action != "转存" && c.Target != "" {
		return errors.New("只有转存需要目标容器")
	}
	switch c.Action {
	case "推动":
		if len(c.Impulse) != 3 || c.Store != "" || c.Material != "" || c.Qty != 0 || matter.Vec3(c.Impulse) == (matter.Vec3{}) {
			return errors.New("推动需要三维非零冲量")
		}
	case "施力", "修复":
		a, err := c.At.Cell()
		b, err2 := c.Neighbor.Cell()
		if err != nil || err2 != nil || !((matter.Edge{A: a, B: b}).Valid() || (matter.Edge{A: b, B: a}).Valid()) || c.Store != "" || c.Qty != 0 || c.Material != "" || c.Action == "施力" && (c.Load <= 0 || c.Load > maxTime) {
			return errors.New("请提供相邻位置与邻格，施力还需正整数载荷")
		}
	case "撕裂":
		if c.Load < 1 || c.Load > maxTime || c.Qty < 1 || strings.TrimSpace(c.Store) == "" || c.Material != "" {
			return errors.New("撕裂需要正整数载荷、数量和回收容器")
		}
	case "挖掘", "放置", "转存":
		if c.Qty <= 0 || strings.TrimSpace(c.Store) == "" || c.Action != "挖掘" && strings.TrimSpace(c.Material) == "" {
			return errors.New("请指定容器、正整数数量和所需材料")
		}
		if c.Action == "转存" {
			if c.At != nil || strings.TrimSpace(c.Target) == "" || c.Store == c.Target {
				return errors.New("转存需要两个不同的容器，无需位置")
			}
			return nil
		}
	case "调密度":
		if c.Density == nil || !matter.ValidDensity(*c.Density) {
			return errors.New("粒子密度须为正整数且不超过 536870912")
		}
		if c.Qty != 0 || c.Store != "" || c.Material != "" {
			return errors.New("调密度只需要位置和粒子密度")
		}
	default:
		return fmt.Errorf("不支持的变更指令 %q", c.Action)
	}
	_, err := c.At.Cell()
	return err
}

// Apply executes a single edit and queues dependent rules in declaration order.
func (s *Session) Apply(c Command) (Event, error) {
	if err := c.checkEdit(); err != nil {
		return Event{}, err
	}
	if c.Revision != nil && *c.Revision != s.world.Revision() {
		return Event{}, matter.ErrInvalidFace
	}
	return s.execute(c, "")
}

func (s *Session) execute(c Command, cause string) (Event, error) {
	w := s.world
	s.checkObservers()
	var moves []matter.Change
	var err error
	at, _ := c.At.Cell() // checkEdit verified position unless this is a store transfer.
	switch c.Action {
	case "推动":
		err = w.Push(at, matter.Vec3(c.Impulse))
	case "施力", "修复":
		return s.actOnBond(c, cause, 0)
	case "调密度":
		if _, ok := w.Top(at); !ok {
			return Event{}, errors.New("该地格没有可调整的粒子层")
		}
		moves, err = w.SetDensity(at, *c.Density)
	case "撕裂":
		top, _ := w.Top(at)
		moves, err = w.Tear(at, c.Qty, c.Store, c.Load)
		c.Material = top.Material
	case "挖掘":
		top, ok := w.Top(at)
		if !ok {
			return Event{}, errors.New("该地格没有可挖的材料")
		}
		m := top.Material
		if c.Material != "" && c.Material != m {
			return Event{}, fmt.Errorf("当前表层为%s，无法直接挖%s", m, c.Material)
		}
		c.Material = m
		moves, err = w.Dig(at, c.Qty, c.Store)
	case "放置":
		moves, err = w.Drop(c.Store, c.Material, c.Qty, at)
	case "转存":
		err = w.Transfer(c.Store, c.Target, c.Material, c.Qty)
	default:
		return Event{}, errors.New("未知编辑")
	}
	if err != nil {
		return Event{}, fmt.Errorf("%s失败：%w", c.Action, err)
	}
	return s.commit(c, cause, moves), nil
}

// DigFace enters the same rule pipeline as a scripted action. A renderer may
// hold a handle from a previously requested mesh; the world revalidates it.
func (s *Session) DigFace(f matter.Face, qty int, store string) (Event, error) {
	s.checkObservers()
	moves, err := s.world.DigFace(f, qty, store)
	if err != nil {
		return Event{}, err
	}
	return s.commit(Command{Action: "挖面", At: Coordinates{f.Cell.X, f.Cell.Z}, Store: store, Qty: qty, Material: f.Material}, "", moves), nil
}

func (s *Session) commit(c Command, cause string, moves []matter.Change) Event {
	e := Event{Tick: s.tick, Revision: s.world.Revision(), Cause: cause, Op: copyEdit(c), Changes: moves, Dirty: s.world.DirtyCells()}
	s.observers.edit(e.Revision, e.Dirty)
	for _, m := range moves {
		for _, idx := range s.triggers[m.Name] {
			r := s.rules[idx]
			if r.Motion == "升高" && m.To <= m.From || r.Motion == "下降" && m.To >= m.From {
				continue
			}
			if s.tick > maxTime-r.Delay || len(s.queue) >= MaxPending || s.serial == ^uint64(0) {
				e.Rejected++
				continue
			}
			s.serial++
			heap.Push(&s.queue, job{Due: s.tick + r.Delay, Order: s.serial, Rule: idx})
			e.Scheduled++
		}
	}
	return e
}

// Advance jumps over idle time. It returns every executed event, including
// failed actions, in deterministic order. No due event is silently skipped.
// A bounded batch can stop early: use Tick() to compute the remaining time.
func (s *Session) Advance(delta uint64) ([]Event, error) {
	if delta > maxTime-s.tick {
		return nil, errors.New("时间越界")
	}
	until := s.tick + delta
	var events []Event
	for (s.Pending() > 0 && s.queue[0].Due <= until) || (s.tick < until && s.world.Awake()) {
		if len(events) >= MaxEvents {
			return events, errors.New("单次事件预算耗尽，保留队列；请从当前时刻继续推进")
		}
		if s.world.Awake() && (s.Pending() == 0 || s.queue[0].Due > s.tick) {
			s.tick++
			s.checkObservers()
			s.world.StepMotion()
			s.observers.motion(s.world)
			events = append(events, Event{Tick: s.tick, Revision: s.world.Revision(), Op: Command{Action: "物理步"}})
			continue
		}
		j := heap.Pop(&s.queue).(job)
		s.tick = j.Due
		if j.Wave != nil {
			events = append(events, s.spread(*j.Wave))
			continue
		}
		r := s.rules[j.Rule]
		e, err := s.execute(r.Then, r.Name)
		if err != nil {
			e = Event{Tick: s.tick, Revision: s.world.Revision(), Cause: r.Name, Op: copyEdit(r.Then), Failure: err.Error()}
		}
		events = append(events, e)
	}
	s.tick = until
	return events, nil
}
