package notification

import (
	"testing"
	"time"
)

func TestTaskAggregateReadyQuietWindow(t *testing.T) {
	options := Options{QuietWindow: 30 * time.Second, MaxAge: 5 * time.Minute, MaxEvents: 25}
	quiet := TaskAggregate{TaskID: "task-1", Count: 2, FirstAt: testNow.Add(-40 * time.Second), LastAt: testNow.Add(-30 * time.Second)}
	if !quiet.Ready(testNow, options) {
		t.Fatal("aggregate at the quiet window should be ready")
	}

	settling := TaskAggregate{TaskID: "task-1", Count: 2, FirstAt: testNow.Add(-40 * time.Second), LastAt: testNow.Add(-29 * time.Second)}
	if settling.Ready(testNow, options) {
		t.Fatal("aggregate inside the quiet window should not be ready")
	}

	if (TaskAggregate{TaskID: "task-1"}).Ready(testNow, options) {
		t.Fatal("empty aggregate should not be ready")
	}
}

func TestTaskAggregateReadyMaxEvents(t *testing.T) {
	options := Options{QuietWindow: 30 * time.Second, MaxAge: 5 * time.Minute, MaxEvents: 25}
	busy := TaskAggregate{TaskID: "task-1", Count: 25, FirstAt: testNow, LastAt: testNow}
	if !busy.Ready(testNow, options) {
		t.Fatal("aggregate at max events should flush even inside the quiet window")
	}

	under := TaskAggregate{TaskID: "task-1", Count: 24, FirstAt: testNow, LastAt: testNow}
	if under.Ready(testNow, options) {
		t.Fatal("aggregate below both thresholds should wait")
	}
}

func TestTaskAggregateReadyMaxAge(t *testing.T) {
	options := Options{QuietWindow: 30 * time.Second, MaxAge: 5 * time.Minute, MaxEvents: 25}
	keepsChanging := TaskAggregate{
		TaskID: "task-1", Count: 3,
		FirstAt: testNow.Add(-5 * time.Minute),
		LastAt:  testNow.Add(-time.Second),
	}
	if !keepsChanging.Ready(testNow, options) {
		t.Fatal("aggregate at max age should flush even while still changing")
	}

	young := TaskAggregate{
		TaskID: "task-1", Count: 3,
		FirstAt: testNow.Add(-4 * time.Minute),
		LastAt:  testNow.Add(-time.Second),
	}
	if young.Ready(testNow, options) {
		t.Fatal("young aggregate inside the quiet window should wait")
	}
}

func TestTaskAggregateReadyDefaultsWhenOptionsZero(t *testing.T) {
	aggregate := TaskAggregate{TaskID: "task-1", Count: 1, FirstAt: testNow.Add(-31 * time.Second), LastAt: testNow.Add(-31 * time.Second)}
	if !aggregate.Ready(testNow, Options{}) {
		t.Fatal("zero options should fall back to the default quiet window")
	}
}

func TestPlanReadyOrderAndLimit(t *testing.T) {
	options := DefaultOptions()
	aggregates := []TaskAggregate{
		{TaskID: "first", Count: 1, FirstAt: testNow.Add(-time.Minute), LastAt: testNow.Add(-time.Minute)},
		{TaskID: "not-ready", Count: 1, FirstAt: testNow, LastAt: testNow},
		{TaskID: "second", Count: 1, FirstAt: testNow.Add(-50 * time.Second), LastAt: testNow.Add(-50 * time.Second)},
		{TaskID: "third", Count: 1, FirstAt: testNow.Add(-40 * time.Second), LastAt: testNow.Add(-40 * time.Second)},
	}

	ready := PlanReady(aggregates, testNow, options, 2)
	if len(ready) != 2 {
		t.Fatalf("PlanReady returned %d aggregates, want 2", len(ready))
	}
	if ready[0].TaskID != "first" || ready[1].TaskID != "second" {
		t.Fatalf("PlanReady order = %s, %s", ready[0].TaskID, ready[1].TaskID)
	}

	if all := PlanReady(aggregates, testNow, options, 0); len(all) != 3 {
		t.Fatalf("PlanReady with no limit returned %d aggregates, want 3", len(all))
	}
}

func TestAggregateEventsWindow(t *testing.T) {
	events := []Event{
		{ID: "b", TaskID: "task-1", OccurredAt: testNow.Add(-time.Minute)},
		{ID: "a", TaskID: "task-1", OccurredAt: testNow.Add(-2 * time.Minute)},
		{ID: "c", TaskID: "task-1", OccurredAt: testNow.Add(-30 * time.Second)},
	}
	aggregate := AggregateEvents(events)
	if aggregate.TaskID != "task-1" || aggregate.Count != 3 {
		t.Fatalf("aggregate = %#v", aggregate)
	}
	if !aggregate.FirstAt.Equal(testNow.Add(-2*time.Minute)) || !aggregate.LastAt.Equal(testNow.Add(-30*time.Second)) {
		t.Fatalf("aggregate window = %s..%s", aggregate.FirstAt, aggregate.LastAt)
	}
}
