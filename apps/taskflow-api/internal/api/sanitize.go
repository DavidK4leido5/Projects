package api

import (
	"html"
	"net/url"
	"regexp"
	"strings"
)

var allowedHTMLTags = map[string]bool{
	"p": true, "br": true, "strong": true, "b": true, "em": true, "i": true,
	"u": true, "s": true, "del": true, "code": true, "pre": true,
	"blockquote": true, "ul": true, "ol": true, "li": true, "a": true,
	"h1": true, "h2": true, "h3": true, "span": true,
}

var voidHTMLTags = map[string]bool{"br": true}

var attributePattern = regexp.MustCompile(`([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+)))?`)

func sanitizeHTML(input string) string {
	var out strings.Builder
	input = strings.ReplaceAll(input, "\x00", "")
	for i := 0; i < len(input); {
		next := strings.IndexByte(input[i:], '<')
		if next < 0 {
			writeSanitizedText(&out, input[i:])
			break
		}
		writeSanitizedText(&out, input[i:i+next])
		i += next

		if strings.HasPrefix(input[i:], "<!--") {
			end := strings.Index(input[i+4:], "-->")
			if end < 0 {
				break
			}
			i += 4 + end + 3
			continue
		}
		if i+1 >= len(input) || input[i+1] == '!' || input[i+1] == '?' {
			end := strings.IndexByte(input[i:], '>')
			if end < 0 {
				break
			}
			i += end + 1
			continue
		}

		end := findTagEnd(input, i+1)
		if end < 0 {
			writeSanitizedText(&out, input[i:])
			break
		}
		rawTag := input[i+1 : end]
		i = end + 1

		closing := strings.HasPrefix(rawTag, "/")
		rawTag = strings.TrimSpace(strings.TrimPrefix(rawTag, "/"))
		selfClosing := strings.HasSuffix(rawTag, "/")
		rawTag = strings.TrimSpace(strings.TrimSuffix(rawTag, "/"))
		if rawTag == "" {
			continue
		}

		name, rest := splitTagName(rawTag)
		name = strings.ToLower(name)
		if name == "script" || name == "style" || name == "iframe" || name == "object" || name == "embed" {
			if !closing && !selfClosing {
				i = skipRawElement(input, i, name)
			}
			continue
		}
		if !allowedHTMLTags[name] {
			continue
		}
		if closing {
			if !voidHTMLTags[name] {
				out.WriteString("</")
				out.WriteString(name)
				out.WriteString(">")
			}
			continue
		}

		out.WriteString("<")
		out.WriteString(name)
		if name == "a" {
			attrs := parseAttributes(rest)
			href := strings.TrimSpace(attrs["href"])
			if safeLink(href) {
				out.WriteString(` href="`)
				out.WriteString(html.EscapeString(href))
				out.WriteString(`" target="_blank" rel="noopener noreferrer"`)
			}
			if title := strings.TrimSpace(attrs["title"]); title != "" {
				out.WriteString(` title="`)
				out.WriteString(html.EscapeString(title))
				out.WriteString(`"`)
			}
		}
		if name == "span" {
			attrs := parseAttributes(rest)
			if strings.EqualFold(attrs["data-type"], "mention") {
				id := strings.TrimSpace(attrs["data-id"])
				label := strings.TrimSpace(attrs["data-label"])
				if id != "" && len(id) <= 64 {
					out.WriteString(` data-type="mention" data-id="`)
					out.WriteString(html.EscapeString(id))
					out.WriteString(`"`)
					if label != "" {
						out.WriteString(` data-label="`)
						out.WriteString(html.EscapeString(label))
						out.WriteString(`"`)
					}
				}
			}
		}
		if selfClosing && !voidHTMLTags[name] {
			// Normalize self-closing non-void tags to an opening tag. Browsers
			// close them when the surrounding block ends.
		}
		out.WriteString(">")
	}
	return out.String()
}

func writeSanitizedText(out *strings.Builder, text string) {
	text = strings.ReplaceAll(text, "<", "&lt;")
	text = strings.ReplaceAll(text, ">", "&gt;")
	out.WriteString(text)
}

func findTagEnd(input string, start int) int {
	quote := byte(0)
	for i := start; i < len(input); i++ {
		ch := input[i]
		if quote != 0 {
			if ch == quote {
				quote = 0
			}
			continue
		}
		if ch == '"' || ch == '\'' {
			quote = ch
			continue
		}
		if ch == '>' {
			return i
		}
	}
	return -1
}

func splitTagName(raw string) (string, string) {
	for i, r := range raw {
		if r == ' ' || r == '\t' || r == '\n' || r == '\r' {
			return raw[:i], raw[i+1:]
		}
	}
	return raw, ""
}

func parseAttributes(raw string) map[string]string {
	attrs := map[string]string{}
	for _, match := range attributePattern.FindAllStringSubmatch(raw, -1) {
		name := strings.ToLower(match[1])
		value := match[2]
		if value == "" {
			value = match[3]
		}
		if value == "" {
			value = match[4]
		}
		attrs[name] = html.UnescapeString(value)
	}
	return attrs
}

func safeLink(raw string) bool {
	if raw == "" || strings.ContainsAny(raw, "\n\r\t") {
		return false
	}
	parsed, err := url.Parse(raw)
	if err != nil {
		return false
	}
	switch strings.ToLower(parsed.Scheme) {
	case "http", "https", "mailto":
		return parsed.Host != "" || parsed.Scheme == "mailto"
	case "":
		return false
	default:
		return false
	}
}

func skipRawElement(input string, start int, name string) int {
	lower := strings.ToLower(input[start:])
	closing := "</" + name
	index := strings.Index(lower, closing)
	if index < 0 {
		return len(input)
	}
	closeStart := start + index
	end := strings.IndexByte(input[closeStart:], '>')
	if end < 0 {
		return len(input)
	}
	return closeStart + end + 1
}
