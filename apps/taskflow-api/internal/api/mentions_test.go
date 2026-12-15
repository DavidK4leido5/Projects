package api

import (
	"reflect"
	"strings"
	"testing"
)

const (
	mentionUserA = "11111111-1111-4111-8111-111111111111"
	mentionUserB = "22222222-2222-4222-8222-222222222222"
)

func TestMentionIDsFromCommentHTML(t *testing.T) {
	cases := []struct {
		name         string
		html         string
		want         []string
		wantEveryone bool
	}{
		{
			name: "extracts mentions in order and ignores other spans",
			html: `<p><span data-type="mention" data-id="` + mentionUserB + `" data-label="Bea">@Bea</span> hi <span class="x">plain</span> <span data-type="mention" data-id="` + mentionUserA + `">@Ada</span></p>`,
			want: []string{mentionUserB, mentionUserA},
		},
		{
			name: "deduplicates repeated mentions",
			html: `<p><span data-type="mention" data-id="` + mentionUserA + `">@Ada</span> and <span data-type="mention" data-id="` + mentionUserA + `" data-label="Ada">@Ada</span></p>`,
			want: []string{mentionUserA},
		},
		{
			name: "canonicalizes and deduplicates uppercase UUIDs",
			html: `<span data-type="mention" data-id="` + strings.ToUpper(mentionUserA) + `">@Ada</span><span data-type="mention" data-id="` + mentionUserA + `">@Ada</span>`,
			want: []string{mentionUserA},
		},
		{
			name: "filters invalid and empty UUIDs",
			html: `<p><span data-type="mention" data-id="user-1">@bad</span><span data-type="mention" data-id="">@empty</span><span data-type="mention" data-id="` + mentionUserA + `">@Ada</span></p>`,
			want: []string{mentionUserA},
		},
		{
			name: "ignores non-mention spans and bare text",
			html: `<p>` + mentionUserA + ` <span data-id="` + mentionUserB + `">x</span><span data-type="mention">@no-id</span></p>`,
			want: []string{},
		},
		{
			name: "parses normalized mention spans from raw markup",
			html: sanitizeHTML(`<span onclick="evil()" data-label="Ada > Bob" data-id="` + mentionUserA + `" data-type="mention">@Ada</span>`),
			want: []string{mentionUserA},
		},
		{
			name: "ignores mention-like text inside a label",
			html: sanitizeHTML(`<span data-type="mention" data-id="` + mentionUserA + `" data-label='data-id="` + mentionUserB + `"'>@Ada</span>`),
			want: []string{mentionUserA},
		},
		{
			name: "returns empty for comments without mentions",
			html: `<p>hello <strong>world</strong></p>`,
			want: []string{},
		},
		{
			name:         "detects everyone special mention",
			html:         `<p><span data-type="mention" data-id="everyone" data-label="Everyone">@Everyone</span> please read.</p>`,
			want:         []string{},
			wantEveryone: true,
		},
		{
			name:         "detects everyone case-insensitively alongside users",
			html:         `<span data-type="mention" data-id="Everyone">@Everyone</span><span data-type="mention" data-id="` + mentionUserA + `">@Ada</span>`,
			want:         []string{mentionUserA},
			wantEveryone: true,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, everyone := mentionIDsFromCommentHTML(tc.html)
			if !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("mentionIDsFromCommentHTML(%q) = %#v, want %#v", tc.html, got, tc.want)
			}
			if everyone != tc.wantEveryone {
				t.Fatalf("mentionIDsFromCommentHTML(%q) everyone = %v, want %v", tc.html, everyone, tc.wantEveryone)
			}
		})
	}
}

func TestMentionIDsFromCommentHTMLDropsUnsafeIDs(t *testing.T) {
	// sanitizeHTML keeps the mention shape for any short data-id, including one
	// that is not a UUID. The parser must drop it instead of handing it to the
	// store or an email job.
	html := sanitizeHTML(`<span data-type="mention" data-id="../../etc/passwd">@x</span>`)
	if got, everyone := mentionIDsFromCommentHTML(html); len(got) != 0 || everyone {
		t.Fatalf("unsafe mention id must be dropped, got %#v everyone=%v", got, everyone)
	}
}
