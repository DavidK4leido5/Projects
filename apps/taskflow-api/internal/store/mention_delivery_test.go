package store

import (
	"reflect"
	"strings"
	"testing"
)

func TestNewlyMentionedIDs(t *testing.T) {
	a := "11111111-1111-4111-8111-111111111111"
	b := "22222222-2222-4222-8222-222222222222"
	c := "33333333-3333-4333-8333-333333333333"
	cases := []struct {
		name     string
		current  []string
		previous []string
		want     []string
	}{
		{"first mentions", []string{a, b}, nil, []string{a, b}},
		{"only added are returned in current order", []string{a, b, c}, []string{b}, []string{a, c}},
		{"existing mentions are not re-notified", []string{a, b}, []string{a, b}, []string{}},
		{"removals send nothing", []string{a}, []string{a, b}, []string{}},
		{"deduplicates current", []string{a, a}, []string{b}, []string{a}},
		{"empty current", nil, []string{a}, nil},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := newlyMentionedIDs(tc.current, tc.previous)
			if len(got) == 0 && len(tc.want) == 0 {
				return
			}
			if !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("newlyMentionedIDs(%v, %v) = %v, want %v", tc.current, tc.previous, got, tc.want)
			}
		})
	}
}

func TestSplitMentionIDs(t *testing.T) {
	if got := splitMentionIDs(""); got != nil {
		t.Fatalf("splitMentionIDs(empty) = %#v, want nil", got)
	}
	got := splitMentionIDs("a,b")
	if !reflect.DeepEqual(got, []string{"a", "b"}) {
		t.Fatalf("splitMentionIDs = %#v", got)
	}
}

func TestCapMentionCommentText(t *testing.T) {
	if got := capMentionCommentText("  hello\nworld  ", 4000); got != "hello\nworld" {
		t.Fatalf("short comment = %q", got)
	}
	if got := capMentionCommentText("abcdefghij", 10); got != "abcdefghij" {
		t.Fatalf("exact limit = %q", got)
	}
	got := capMentionCommentText("abcdefghijk", 10)
	if got != "abcdefg..." || len([]rune(got)) > 10 {
		t.Fatalf("truncated = %q", got)
	}
	// Multi-byte runes must be counted as runes, not bytes.
	got = capMentionCommentText("héllo wörld", 8)
	if got != "héllo..." || len([]rune(got)) > 8 {
		t.Fatalf("truncated unicode = %q", got)
	}
	long := strings.Repeat("x", 21000)
	if got := capMentionCommentText(long, maxMentionCommentRunes); len([]rune(got)) != maxMentionCommentRunes {
		t.Fatalf("cap length = %d, want %d", len([]rune(got)), maxMentionCommentRunes)
	}
}

func TestMergeMentionIDs(t *testing.T) {
	a := "11111111-1111-4111-8111-111111111111"
	b := "22222222-2222-4222-8222-222222222222"
	got := mergeMentionIDs([]string{a}, []string{b, a})
	want := []string{a, b}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("mergeMentionIDs() = %#v, want %#v", got, want)
	}
}
