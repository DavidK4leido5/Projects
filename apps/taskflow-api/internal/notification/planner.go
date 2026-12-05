package notification

import "time"

// Options controls when a task's pending events are flushed into one batch.
type Options struct {
	// QuietWindow is how long a task must be quiet before its events flush.
	QuietWindow time.Duration
	// MaxAge flushes a task even while it keeps changing.
	MaxAge time.Duration
	// MaxEvents flushes as soon as the pending event count reaches this number.
	MaxEvents int
}

// DefaultOptions matches the locked Taskflow phase 1 behavior.
func DefaultOptions() Options {
	return Options{
		QuietWindow: 30 * time.Second,
		MaxAge:      5 * time.Minute,
		MaxEvents:   25,
	}
}

func (o Options) normalized() Options {
	defaults := DefaultOptions()
	if o.QuietWindow <= 0 {
		o.QuietWindow = defaults.QuietWindow
	}
	if o.MaxAge <= 0 {
		o.MaxAge = defaults.MaxAge
	}
	if o.MaxEvents <= 0 {
		o.MaxEvents = defaults.MaxEvents
	}
	return o
}

// TaskAggregate is the pending event count and time window for one task.
type TaskAggregate struct {
	TaskID  string
	Count   int
	FirstAt time.Time
	LastAt  time.Time
}

// AggregateEvents builds a task aggregate from ordered pending events.
func AggregateEvents(events []Event) TaskAggregate {
	aggregate := TaskAggregate{Count: len(events)}
	for index, event := range events {
		if index == 0 || event.OccurredAt.Before(aggregate.FirstAt) {
			aggregate.FirstAt = event.OccurredAt
		}
		if index == 0 || event.OccurredAt.After(aggregate.LastAt) {
			aggregate.LastAt = event.OccurredAt
		}
		if aggregate.TaskID == "" {
			aggregate.TaskID = event.TaskID
		}
	}
	return aggregate
}

// Ready reports whether the task's pending events should flush now: quiet
// window reached, max events reached, or max age reached.
func (a TaskAggregate) Ready(now time.Time, options Options) bool {
	if a.Count <= 0 {
		return false
	}
	options = options.normalized()
	if a.Count >= options.MaxEvents {
		return true
	}
	if !a.LastAt.IsZero() && now.Sub(a.LastAt) >= options.QuietWindow {
		return true
	}
	if !a.FirstAt.IsZero() && now.Sub(a.FirstAt) >= options.MaxAge {
		return true
	}
	return false
}

// PlanReady filters ready aggregates and caps how many task batches one tick
// may flush.
func PlanReady(aggregates []TaskAggregate, now time.Time, options Options, limit int) []TaskAggregate {
	ready := make([]TaskAggregate, 0, len(aggregates))
	for _, aggregate := range aggregates {
		if !aggregate.Ready(now, options) {
			continue
		}
		ready = append(ready, aggregate)
		if limit > 0 && len(ready) >= limit {
			break
		}
	}
	return ready
}
