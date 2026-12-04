package api

import "testing"

func TestSanitizeHTML(t *testing.T) {
	cases := []struct {
		name string
		in   string
		want string
	}{
		{"keeps basic markup", "<p>Hello <strong>world</strong></p>", "<p>Hello <strong>world</strong></p>"},
		{"drops script content", "<p>ok</p><script>alert(1)</script><p>done</p>", "<p>ok</p><p>done</p>"},
		{"drops event handlers", `<a href="https://example.com" onclick="evil()">link</a>`, `<a href="https://example.com" target="_blank" rel="noopener noreferrer">link</a>`},
		{"drops javascript links", `<a href="javascript:alert(1)">x</a>`, "<a>x</a>"},
		{"allows mention spans", `<span data-type="mention" data-id="user-1" data-label="Ada">@Ada</span>`, `<span data-type="mention" data-id="user-1" data-label="Ada">@Ada</span>`},
		{"drops images", `<p>hi</p><img src=x onerror=alert(1)>`, "<p>hi</p>"},
		{"escapes text markup", "&lt;script&gt;alert(1)&lt;/script&gt;", "&lt;script&gt;alert(1)&lt;/script&gt;"},
	}
	for _, tc := range cases {
		if got := sanitizeHTML(tc.in); got != tc.want {
			t.Fatalf("%s: got %q want %q", tc.name, got, tc.want)
		}
	}
}
