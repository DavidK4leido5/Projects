package store

import "testing"

func TestWorkspaceName(t *testing.T) {
	if got := workspaceName("ada.lovelace@example.com"); got != "Ada Lovelace" {
		t.Fatalf("workspaceName = %q", got)
	}
	if got := workspaceName(""); got != "Member" {
		t.Fatalf("workspaceName empty = %q", got)
	}
}
