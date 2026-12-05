package notification

import (
	"strings"
	"testing"
	"time"

	"github.com/davidk4leido5/taskflow-api/internal/permissions"
)

var testNow = time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC)

func testEvent(id, actor, eventType string, payload map[string]any) Event {
	return Event{
		ID: id, BoardID: "board-1", TaskID: "task-1", ActorID: actor,
		Type: eventType, Payload: payload, OccurredAt: testNow,
	}
}

func updateEvent(id, actor string, changes ...Change) Event {
	return testEvent(id, actor, EventTaskUpdated, UpdatePayload(changes))
}

func testPerson(userID, role string, active, member bool) Person {
	name := userID
	if name != "" {
		name = strings.ToUpper(name[:1]) + name[1:]
	}
	return Person{
		UserID: userID, Email: userID + "@example.com", Name: name,
		Role: role, IsActive: active, BoardMember: member,
	}
}

func testDirectory(people ...Person) Directory {
	return Directory{People: people}
}

func recipientsByID(recipients []Recipient) map[string]Recipient {
	out := make(map[string]Recipient, len(recipients))
	for _, recipient := range recipients {
		out[recipient.UserID] = recipient
	}
	return out
}

func composeFor(t *testing.T, recipient Recipient, names map[string]string) Copy {
	t.Helper()
	copy, ok := Compose(recipient, RenderContext{TaskTitle: "Ship it", Names: names})
	if !ok {
		t.Fatalf("Compose returned no copy for %s", recipient.UserID)
	}
	return copy
}

func assertLines(t *testing.T, lines []string, want ...string) {
	t.Helper()
	if len(lines) != len(want) {
		t.Fatalf("lines = %#v, want %#v", lines, want)
	}
	for index := range want {
		if lines[index] != want[index] {
			t.Fatalf("lines[%d] = %q, want %q (all: %#v)", index, lines[index], want[index], lines)
		}
	}
}

func assertContainsLine(t *testing.T, lines []string, want string) {
	t.Helper()
	for _, line := range lines {
		if line == want {
			return
		}
	}
	t.Fatalf("lines %#v do not contain %q", lines, want)
}

var (
	userRole  = permissions.RoleUser
	pmRole    = permissions.RoleProjectManager
	adminRole = permissions.RoleAdmin
)
