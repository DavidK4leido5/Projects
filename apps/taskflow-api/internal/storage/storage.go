package storage

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Client is the narrow Supabase Storage API surface needed for asset cleanup.
type Client struct {
	baseURL string
	secret  string
	http    *http.Client
}

func New(baseURL, secret string) *Client {
	return &Client{
		baseURL: strings.TrimRight(baseURL, "/"),
		secret:  strings.TrimSpace(secret),
		http:    &http.Client{Timeout: 15 * time.Second},
	}
}

func (c *Client) Enabled(accessToken string) bool {
	return c.baseURL != "" && (c.secret != "" || strings.TrimSpace(accessToken) != "")
}

// DeleteObjects removes storage objects using the service role. Missing objects
// are ignored because cleanup must be idempotent.
func (c *Client) DeleteObjects(ctx context.Context, bucket string, paths []string, accessToken string) error {
	if !c.Enabled(accessToken) {
		return fmt.Errorf("supabase storage credentials are not configured")
	}
	authToken := c.secret
	if strings.TrimSpace(accessToken) != "" {
		authToken = strings.TrimSpace(accessToken)
	}
	for _, storagePath := range paths {
		storagePath = strings.TrimSpace(storagePath)
		if storagePath == "" {
			continue
		}
		endpoint := c.baseURL + "/storage/v1/object/" + url.PathEscape(bucket) + "/" + encodePath(storagePath)
		request, err := http.NewRequestWithContext(ctx, http.MethodDelete, endpoint, nil)
		if err != nil {
			return err
		}
		request.Header.Set("Authorization", "Bearer "+authToken)
		request.Header.Set("apikey", authToken)

		response, err := c.http.Do(request)
		if err != nil {
			return err
		}
		_, _ = io.Copy(io.Discard, response.Body)
		response.Body.Close()
		if response.StatusCode == http.StatusNotFound {
			continue
		}
		if response.StatusCode < 200 || response.StatusCode >= 300 {
			return fmt.Errorf("delete storage object %q: HTTP %d", storagePath, response.StatusCode)
		}
	}
	return nil
}

func encodePath(value string) string {
	parts := strings.Split(strings.TrimPrefix(value, "/"), "/")
	for index, part := range parts {
		parts[index] = url.PathEscape(part)
	}
	return strings.Join(parts, "/")
}
