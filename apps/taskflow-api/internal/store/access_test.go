package store

import "testing"

func TestRoleAllows(t *testing.T) {
	cases := []struct {
		role, minimum string
		want          bool
	}{
		{"admin", "viewer", true},
		{"member", "viewer", true},
		{"viewer", "viewer", true},
		{"admin", "member", true},
		{"member", "member", true},
		{"viewer", "member", false},
		{"member", "admin", false},
		{"", "viewer", false},
	}
	for _, tc := range cases {
		if got := RoleAllows(tc.role, tc.minimum); got != tc.want {
			t.Fatalf("RoleAllows(%q, %q) = %v, want %v", tc.role, tc.minimum, got, tc.want)
		}
	}
}

func TestWorkspaceName(t *testing.T) {
	if got := workspaceName("ada.lovelace@example.com"); got != "Ada Lovelace" {
		t.Fatalf("workspaceName = %q", got)
	}
	if got := workspaceName(""); got != "Member" {
		t.Fatalf("workspaceName empty = %q", got)
	}
}
