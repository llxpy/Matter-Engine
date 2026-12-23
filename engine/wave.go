package engine

import (
	"container/heap"
	"matter"
)

// A wave is one pending front. Both rules and waves use the same tick/order
// heap, event budget and checkpoint. Nothing runs on a resting interface.
type wave struct {
	From  matter.Edge
	Stamp uint64
	Sign  int
	Load  int64
}

func (p wave) valid(revision uint64) bool {
	return p.From.Valid() && (p.Sign == 1 || p.Sign == -1) && p.From.Along(p.Sign).Valid() && p.Stamp > 0 && p.Stamp <= revision && p.Load > 0 && p.Load <= maxTime
}
func (s *Session) actOnBond(c Command, cause string, sign int) (Event, error) {
	a, _ := c.At.Cell()
	b, _ := c.Neighbor.Cell()
	var v matter.Bond
	var spare int64
	var err error
	if c.Action == "修复" {
		v, err = s.world.Repair(a, b)
	} else {
		v, spare, err = s.world.Stress(a, b, c.Load)
	}
	if err != nil {
		return Event{}, err
	}
	e := s.commit(c, cause, nil)
	e.Bond = &v
	transmitted := spare * 3 / 4
	if transmitted == 0 {
		return e, nil
	}
	var paths []int
	for _, d := range []int{-1, 1} {
		if (sign == 0 || d == sign) && s.world.CanSpread(v.Edge, d, e.Revision) {
			paths = append(paths, d)
		}
	}
	for _, d := range paths {
		amount := transmitted / int64(len(paths))
		if amount == 0 {
			break
		}
		if s.tick >= maxTime || s.serial == ^uint64(0) || s.Pending() >= MaxPending {
			e.Rejected++
			continue
		}
		s.serial++
		heap.Push(&s.queue, job{Due: s.tick + 1, Order: s.serial, Rule: -1, Wave: &wave{v.Edge, e.Revision, d, amount}})
		e.Scheduled++
	}
	return e, nil
}
func (s *Session) spread(p wave) Event {
	target := p.From.Along(p.Sign)
	c := Command{Action: "施力", At: Coordinates{target.A.X, target.A.Z}, Neighbor: Coordinates{target.B.X, target.B.Z}, Load: p.Load}
	const cause = "接面传递"
	if !s.world.CanSpread(p.From, p.Sign, p.Stamp) {
		return Event{Tick: s.tick, Revision: s.world.Revision(), Op: c, Cause: "传递中止"}
	}
	s.checkObservers()
	e, err := s.actOnBond(c, cause, p.Sign)
	if err != nil {
		return Event{Tick: s.tick, Revision: s.world.Revision(), Op: c, Cause: cause, Failure: err.Error()}
	}
	return e
}
