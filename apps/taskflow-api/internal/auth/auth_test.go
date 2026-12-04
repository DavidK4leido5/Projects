package auth

import (
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

func TestVerifyAcceptsSupabaseStyleToken(t *testing.T) {
	secret := "test-secret-at-least-32-characters-long"
	authenticator, err := NewAuthenticator(secret, "")
	if err != nil {
		t.Fatal(err)
	}
	claims := jwt.MapClaims{
		"sub":   "4a0f4f7e-4f43-4b9b-9f60-2f0f3a0f2b11",
		"email": "demo@example.com",
		"aud":   "authenticated",
		"exp":   time.Now().Add(time.Hour).Unix(),
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	signed, err := token.SignedString([]byte(secret))
	if err != nil {
		t.Fatal(err)
	}

	user, err := authenticator.Verify("Bearer " + signed)
	if err != nil {
		t.Fatalf("expected valid token: %v", err)
	}
	if user.ID != claims["sub"] || user.Email != claims["email"] {
		t.Fatalf("unexpected user: %+v", user)
	}
}

func TestVerifyRejectsWrongSecret(t *testing.T) {
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"sub": "user-1",
		"exp": time.Now().Add(time.Hour).Unix(),
	})
	signed, err := token.SignedString([]byte("a-different-secret"))
	if err != nil {
		t.Fatal(err)
	}
	authenticator, err := NewAuthenticator("expected-secret", "")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := authenticator.Verify(signed); err == nil {
		t.Fatal("expected verification to fail")
	}
}
