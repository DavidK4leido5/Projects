package api

import (
	"strings"
	"testing"
)

func ptr(value string) *string { return &value }

func TestNormalizeCommitSHA(t *testing.T) {
	cases := []struct {
		name    string
		input   string
		want    string
		wantErr bool
	}{
		{"lowercase", "abc1234", "abc1234", false},
		{"uppercase lowered", "ABC123DEF", "abc123def", false},
		{"trimmed", "  abc1234  ", "abc1234", false},
		{"forty chars", strings.Repeat("a", 40), strings.Repeat("a", 40), false},
		{"too short", "abc123", "", true},
		{"too long", strings.Repeat("a", 41), "", true},
		{"non hex", "abc123g", "", true},
		{"empty", "", "", true},
		{"full sha", "0123456789abcdef0123456789abcdef01234567", "0123456789abcdef0123456789abcdef01234567", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := normalizeCommitSHA(tc.input)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("normalizeCommitSHA(%q) = %q, want error", tc.input, got)
				}
				return
			}
			if err != nil {
				t.Fatalf("normalizeCommitSHA(%q) error: %v", tc.input, err)
			}
			if got != tc.want {
				t.Fatalf("normalizeCommitSHA(%q) = %q, want %q", tc.input, got, tc.want)
			}
		})
	}
}

func TestParsePullRequestURL(t *testing.T) {
	cases := []struct {
		name    string
		input   *string
		want    *string
		wantErr bool
	}{
		{"nil", nil, nil, false},
		{"empty", ptr(""), nil, false},
		{"blank", ptr("   "), nil, false},
		{"https", ptr("https://github.com/acme/repo/pull/42"), ptr("https://github.com/acme/repo/pull/42"), false},
		{"http", ptr("http://example.com/pull/1"), ptr("http://example.com/pull/1"), false},
		{"trimmed", ptr("  https://example.com/pr/7  "), ptr("https://example.com/pr/7"), false},
		{"missing scheme", ptr("github.com/acme/repo/pull/42"), nil, true},
		{"wrong scheme", ptr("ftp://example.com/pull/1"), nil, true},
		{"missing host", ptr("https://"), nil, true},
		{"empty hostname", ptr("https://:8080/pull/1"), nil, true},
		{"too long", ptr("https://example.com/" + strings.Repeat("a", 2048)), nil, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := parsePullRequestURL(tc.input)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("parsePullRequestURL(%v) = %v, want error", tc.input, got)
				}
				return
			}
			if err != nil {
				t.Fatalf("parsePullRequestURL(%v) error: %v", tc.input, err)
			}
			if !sameOptionalString(got, tc.want) {
				t.Fatalf("parsePullRequestURL(%v) = %v, want %v", tc.input, got, tc.want)
			}
		})
	}
}

func TestValidTaskType(t *testing.T) {
	for _, value := range []string{"generic", "developer"} {
		if !validTaskType(value) {
			t.Fatalf("validTaskType(%q) = false", value)
		}
	}
	for _, value := range []string{"", "GENERIC", "Developer", "other"} {
		if validTaskType(value) {
			t.Fatalf("validTaskType(%q) = true", value)
		}
	}
}
