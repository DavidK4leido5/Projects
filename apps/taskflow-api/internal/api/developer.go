package api

import (
	"errors"
	"net/url"
	"regexp"
	"strings"

	"github.com/davidk4leido5/taskflow-api/internal/model"
)

var commitSHAPattern = regexp.MustCompile(`^[0-9a-f]{7,40}$`)

func validTaskType(value string) bool {
	return value == model.TaskTypeGeneric || value == model.TaskTypeDeveloper
}

// normalizeCommitSHA trims and lowercases a commit SHA and enforces the
// lowercase hexadecimal shape the database check also enforces.
func normalizeCommitSHA(raw string) (string, error) {
	sha := strings.ToLower(strings.TrimSpace(raw))
	if !commitSHAPattern.MatchString(sha) {
		return "", errors.New("commitSha must be 7 to 40 lowercase hexadecimal characters")
	}
	return sha, nil
}

// parsePullRequestURL trims an optional pull request URL and validates that it
// is an absolute http or https URL with a host.
func parsePullRequestURL(value *string) (*string, error) {
	if value == nil || strings.TrimSpace(*value) == "" {
		return nil, nil
	}
	trimmed := strings.TrimSpace(*value)
	if len(trimmed) > 2048 {
		return nil, errors.New("pullRequestUrl must be 2048 characters or fewer")
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || parsed.Hostname() == "" {
		return nil, errors.New("pullRequestUrl must be an absolute http or https URL")
	}
	scheme := strings.ToLower(parsed.Scheme)
	if scheme != "http" && scheme != "https" {
		return nil, errors.New("pullRequestUrl must be an absolute http or https URL")
	}
	return &trimmed, nil
}

func sameOptionalString(before, after *string) bool {
	if before == nil || after == nil {
		return before == nil && after == nil
	}
	return *before == *after
}

func optionalStringValue(value *string) any {
	if value == nil {
		return nil
	}
	return *value
}
