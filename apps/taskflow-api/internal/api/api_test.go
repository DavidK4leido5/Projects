package api

import (
	"strings"
	"testing"
	"time"
)

func TestParseDueAt(t *testing.T) {
	str := func(value string) *string { return &value }
	manila := time.FixedZone("Asia/Manila", 8*60*60)
	cases := []struct {
		name string
		in   *string
		want *string
	}{
		{name: "nil clears", in: nil, want: nil},
		{name: "blank clears", in: str("   "), want: nil},
		{name: "strict date", in: str("2026-01-02"), want: str("2026-01-02")},
		{name: "trims date", in: str(" 2026-01-02 "), want: str("2026-01-02")},
		{name: "legacy UTC timestamp", in: str("2026-01-02T12:00:00Z"), want: str("2026-01-02")},
		{name: "legacy timestamp uses Manila date", in: str("2026-01-02T00:00:00+08:00"), want: str("2026-01-02")},
		{name: "legacy timestamp advances UTC date", in: str("2026-01-02T23:30:00-05:00"), want: str("2026-01-03")},
		{name: "legacy timestamp matches migration timezone", in: str("2026-03-04T20:00:00Z"), want: str("2026-03-05")},
	}
	for _, tc := range cases {
		got, err := parseDueAt(tc.in, manila)
		if err != nil {
			t.Fatalf("%s: unexpected error: %v", tc.name, err)
		}
		if got == nil || tc.want == nil {
			if got != tc.want {
				t.Fatalf("%s: got %v want %v", tc.name, got, tc.want)
			}
			continue
		}
		if *got != *tc.want {
			t.Fatalf("%s: got %q want %q", tc.name, *got, *tc.want)
		}
	}
}

func TestParseDueAtRejectsInvalid(t *testing.T) {
	for _, value := range []string{"not-a-date", "2026-13-01", "2026-1-2", "2026-01-02T12:00:00"} {
		got, err := parseDueAt(&value, time.FixedZone("Asia/Manila", 8*60*60))
		if err == nil {
			t.Fatalf("%q: expected an error, got %v", value, got)
		}
		if !strings.Contains(err.Error(), "YYYY-MM-DD") {
			t.Fatalf("%q: error %q must mention YYYY-MM-DD", value, err.Error())
		}
	}
}
