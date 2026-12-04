package main

import (
	"context"
	"fmt"
	"os"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/davidk4leido5/taskflow-api/internal/model"
	"github.com/davidk4leido5/taskflow-api/internal/permissions"
	"github.com/davidk4leido5/taskflow-api/internal/queue"
	"github.com/davidk4leido5/taskflow-api/internal/store"
)

type seedUser struct {
	Email string
	Name  string
	Role  string
}

func main() {
	databaseURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if databaseURL == "" {
		fmt.Fprintln(os.Stderr, "DATABASE_URL is required")
		os.Exit(1)
	}
	password := strings.TrimSpace(os.Getenv("SEED_PASSWORD"))
	if password == "" {
		password = "TaskflowDemo123!"
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		panic(err)
	}
	defer pool.Close()

	seedStore := store.New(pool, queue.New(pool))
	users := []seedUser{
		{"admin@taskflow.local", "Taskflow Admin", permissions.RoleAdmin},
		{"pm1@taskflow.local", "Morgan Lee", permissions.RoleProjectManager},
		{"pm2@taskflow.local", "Riley Chen", permissions.RoleProjectManager},
		{"user1@taskflow.local", "Alex Rivera", permissions.RoleUser},
		{"user2@taskflow.local", "Sam Patel", permissions.RoleUser},
		{"user3@taskflow.local", "Jordan Kim", permissions.RoleUser},
	}

	profiles := make(map[string]model.Profile, len(users))
	for _, user := range users {
		profile, err := seedStore.FindUserByEmail(ctx, user.Email)
		if err == nil {
			fmt.Printf("exists  %s (%s)\n", user.Email, profile.Role)
			profiles[user.Email] = profile
			continue
		}
		if err != store.ErrNotFound {
			panic(err)
		}
		profile, err = seedStore.CreateUser(ctx, user.Email, user.Name, password, user.Role)
		if err != nil {
			panic(err)
		}
		profiles[user.Email] = profile
		fmt.Printf("created %s (%s)\n", user.Email, user.Role)
	}

	admin := profiles["admin@taskflow.local"]
	if err := seedStore.EnsureInitialAdmin(ctx, admin.Email); err != nil {
		panic(err)
	}

	boards := []struct {
		Name    string
		Members []string
	}{
		{"Website Refresh", []string{"admin@taskflow.local", "pm1@taskflow.local", "user1@taskflow.local"}},
		{"Product Launch", []string{"admin@taskflow.local", "pm1@taskflow.local", "pm2@taskflow.local", "user1@taskflow.local", "user2@taskflow.local"}},
		{"Operations", []string{"admin@taskflow.local", "pm2@taskflow.local", "user3@taskflow.local"}},
	}

	for _, definition := range boards {
		board, err := seedStore.FindBoardByName(ctx, definition.Name)
		if err == store.ErrNotFound {
			board, err = seedStore.CreateBoard(ctx, model.Board{
				Name: definition.Name, Description: "Seeded RBAC board", Kind: "team",
				Tint: "violet", Icon: "kanban", CreatedBy: admin.ID,
			})
		}
		if err != nil {
			panic(err)
		}
		for _, email := range definition.Members {
			member := profiles[email]
			if _, err := seedStore.UpsertBoardMember(ctx, board.ID, member.ID, admin.ID); err != nil {
				panic(err)
			}
		}
		fmt.Printf("board   %s (%d members)\n", definition.Name, len(definition.Members))
	}

	fmt.Println("\nSeed credentials (password: " + password + "):")
	for _, user := range users {
		fmt.Printf("  %-24s %s\n", user.Email, user.Role)
	}
}
