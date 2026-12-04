package auth

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/MicahParks/keyfunc/v3"
	"github.com/golang-jwt/jwt/v5"
)

type User struct {
	ID       string    `json:"id"`
	Email    string    `json:"email"`
	Role     string    `json:"role"`
	IsActive bool      `json:"isActive"`
	IssuedAt time.Time `json:"-"`
}

type Authenticator struct {
	secret []byte
	jwks   keyfunc.Keyfunc
}

func NewAuthenticator(secret, jwksURL string) (*Authenticator, error) {
	authenticator := &Authenticator{secret: []byte(secret)}
	if strings.TrimSpace(jwksURL) != "" {
		jwks, err := keyfunc.NewDefaultCtx(context.Background(), []string{jwksURL})
		if err != nil {
			return nil, fmt.Errorf("load Supabase JWKS: %w", err)
		}
		authenticator.jwks = jwks
	}
	if len(authenticator.secret) == 0 && authenticator.jwks == nil {
		return nil, errors.New("SUPABASE_URL or SUPABASE_JWT_SECRET is required")
	}
	return authenticator, nil
}

func (a *Authenticator) Verify(rawToken string) (User, error) {
	tokenString := strings.TrimSpace(strings.TrimPrefix(rawToken, "Bearer "))
	if tokenString == "" {
		return User{}, errors.New("missing bearer token")
	}

	claims := jwt.MapClaims{}
	parser := jwt.NewParser(jwt.WithValidMethods([]string{
		"HS256", "HS384", "HS512", "ES256", "ES384", "RS256", "RS384", "RS512",
	}))
	token, err := parser.ParseWithClaims(tokenString, claims, func(token *jwt.Token) (any, error) {
		if _, ok := token.Method.(*jwt.SigningMethodHMAC); ok {
			if len(a.secret) == 0 {
				return nil, errors.New("HMAC token but no JWT secret is configured")
			}
			return a.secret, nil
		}
		if a.jwks == nil {
			return nil, fmt.Errorf("asymmetric token %s but no Supabase JWKS is configured", token.Method.Alg())
		}
		return a.jwks.Keyfunc(token)
	})
	if err != nil || !token.Valid {
		return User{}, errors.New("invalid or expired session")
	}

	subject, _ := claims["sub"].(string)
	if subject == "" {
		return User{}, errors.New("token has no subject")
	}
	email, _ := claims["email"].(string)
	issuedAt := time.Time{}
	if raw, ok := claims["iat"].(float64); ok {
		issuedAt = time.Unix(int64(raw), 0).UTC()
	}
	return User{ID: subject, Email: email, IssuedAt: issuedAt}, nil
}
