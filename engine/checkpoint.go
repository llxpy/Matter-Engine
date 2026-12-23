package engine

import (
	"container/heap"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"sort"

	"matter"
)

const checkpointFormat = "matter-session/1"

type checkpoint struct {
	Format       string
	World        json.RawMessage
	Name         string
	Rules        []Rule
	Tick, Serial uint64
	Queue        agenda
}

// Save checkpoints both the material inventory and causality still in flight.
// Sorting a copy gives a canonical order without changing the live queue.
func (s *Session) Save() ([]byte, error) {
	if s == nil || s.world == nil {
		return nil, errors.New("没有可保存的会话")
	}
	raw, err := s.world.Save()
	if err != nil {
		return nil, err
	}
	q := slices.Clone(s.queue)
	sort.Sort(q)
	return json.Marshal(checkpoint{Format: checkpointFormat, World: raw, Name: s.name, Rules: s.rules, Tick: s.tick, Serial: s.serial, Queue: q})
}

// Load restores a session without running steps or re-firing old triggers.
func Load(data []byte) (*Session, error) {
	var c checkpoint
	if err := decode(data, &c); err != nil {
		return nil, fmt.Errorf("无法读取会话：%w", err)
	}
	if c.Format != checkpointFormat || c.Tick > maxTime || len(c.Queue) > MaxPending {
		return nil, errors.New("会话版本、时钟或待处理事件数量无效")
	}
	w, err := matter.Load(c.World)
	if err != nil {
		return nil, fmt.Errorf("会话世界无效：%w", err)
	}
	s, err := NewSession(c.Name, w, c.Rules)
	if err != nil {
		return nil, err
	}
	orders := make(map[uint64]bool, len(c.Queue))
	for _, j := range c.Queue {
		if j.Order == 0 || j.Order > c.Serial || orders[j.Order] || j.Due < c.Tick || j.Due > maxTime {
			return nil, errors.New("待处理事件的规则、序号或到期时刻无效")
		}
		// Due == Tick is legitimate when the previous batch hit MaxEvents.
		// The actual trigger must have occurred at some tick in [0, Tick].
		var d uint64
		if j.Wave != nil {
			if j.Rule != -1 || !j.Wave.valid(w.Revision()) {
				return nil, errors.New("无效的载荷传递任务")
			}
			d = 1
		} else {
			if j.Rule < 0 || j.Rule >= len(s.rules) {
				return nil, errors.New("无效的待处理规则")
			}
			d = s.rules[j.Rule].Delay
		}
		if j.Due < d || j.Due-d > c.Tick {
			return nil, errors.New("待处理事件的触发时刻无效")
		}
		orders[j.Order] = true
	}
	s.tick, s.serial, s.queue = c.Tick, c.Serial, c.Queue
	heap.Init(&s.queue)
	return s, nil
}
