package api

import "testing"

func TestValidBoardKind(t *testing.T) {
	for _, kind := range []string{"personal", "team", "project"} {
		if !validBoardKind(kind) {
			t.Fatalf("expected %q to be a valid board kind", kind)
		}
	}
	for _, kind := range []string{"", "Personal", "workspace", "admin"} {
		if validBoardKind(kind) {
			t.Fatalf("expected %q to be an invalid board kind", kind)
		}
	}
}

func TestPersonalAssigneeIDsValid(t *testing.T) {
	if !personalAssigneeIDsValid("owner", nil) {
		t.Fatal("empty assignees should be allowed on a personal board")
	}
	if !personalAssigneeIDsValid("owner", []string{"owner"}) {
		t.Fatal("the owner should be assignable on a personal board")
	}
	if !personalAssigneeIDsValid("owner", []string{"owner", "owner"}) {
		t.Fatal("duplicate owner ids should be allowed")
	}
	if personalAssigneeIDsValid("owner", []string{"someone-else"}) {
		t.Fatal("a non-owner must not be assignable on a personal board")
	}
	if personalAssigneeIDsValid("owner", []string{"owner", "someone-else"}) {
		t.Fatal("a mixed assignee list must be rejected on a personal board")
	}
}
