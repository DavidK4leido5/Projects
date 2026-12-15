package api

import (
	"regexp"
	"strings"

	"github.com/google/uuid"
)

// mentionSpanPattern matches the normalized mention span emitted by
// sanitizeHTML: <span data-type="mention" data-id="UUID" data-label="...">.
// The sanitizer fixes attribute order and double quotes, so the parser can
// rely on that shape. Raw data-id values are escaped, so a quote cannot leak
// out of the attribute.
var mentionSpanPattern = regexp.MustCompile(`<span\b[^>]*\bdata-type="mention"[^>]*\bdata-id="([^"]*)"`)

// mentionIDsFromCommentHTML returns the valid, deduplicated user IDs mentioned
// in sanitized comment HTML, in first-appearance order, and whether the special
// @everyone mention is present. Mentions are derived from the stored/rendered
// HTML itself so a client-supplied mention list can never notify someone the
// comment does not actually mention.
func mentionIDsFromCommentHTML(sanitizedHTML string) ([]string, bool) {
	matches := mentionSpanPattern.FindAllStringSubmatch(sanitizedHTML, -1)
	ids := make([]string, 0, len(matches))
	seen := make(map[string]bool, len(matches))
	everyone := false
	for _, match := range matches {
		raw := strings.TrimSpace(match[1])
		if strings.EqualFold(raw, "everyone") {
			everyone = true
			continue
		}
		parsed, err := uuid.Parse(raw)
		if err != nil {
			continue
		}
		id := parsed.String()
		if seen[id] {
			continue
		}
		seen[id] = true
		ids = append(ids, id)
	}
	return ids, everyone
}
