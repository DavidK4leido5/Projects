package store

import (
	"errors"
	"testing"

	"github.com/davidk4leido5/taskflow-api/internal/model"
)

func ptrString(value string) *string { return &value }

func sameOptionalString(before, after *string) bool {
	if before == nil || after == nil {
		return before == nil && after == nil
	}
	return *before == *after
}

func TestResolveChecklistStateGenericTask(t *testing.T) {
	commit, completed, err := resolveChecklistState(model.TaskTypeGeneric, nil, false, ChecklistItemPatch{Completed: ptrBool(true)})
	if err != nil {
		t.Fatalf("generic completed toggle error: %v", err)
	}
	if commit != nil || !completed {
		t.Fatalf("generic completed toggle = (%v, %v), want (nil, true)", commit, completed)
	}
	if _, _, err := resolveChecklistState(model.TaskTypeGeneric, nil, false, ChecklistItemPatch{CommitSHA: ptrString("abc1234")}); !errors.Is(err, ErrNotDeveloperTask) {
		t.Fatalf("generic commitSha error = %v, want ErrNotDeveloperTask", err)
	}
	if _, _, err := resolveChecklistState(model.TaskTypeGeneric, nil, false, ChecklistItemPatch{ClearCommitSHA: true}); !errors.Is(err, ErrNotDeveloperTask) {
		t.Fatalf("generic clear commitSha error = %v, want ErrNotDeveloperTask", err)
	}
}

func TestResolveChecklistStateDeveloperTask(t *testing.T) {
	sha := "abc1234"
	cases := []struct {
		name          string
		currentCommit *string
		currentDone   bool
		patch         ChecklistItemPatch
		wantCommit    *string
		wantCompleted bool
		wantErr       error
	}{
		{
			name:          "set sha completes item",
			patch:         ChecklistItemPatch{CommitSHA: &sha, Completed: ptrBool(false)},
			wantCommit:    &sha,
			wantCompleted: true,
		},
		{
			name:          "clear sha reopens item",
			currentCommit: &sha,
			currentDone:   true,
			patch:         ChecklistItemPatch{ClearCommitSHA: true},
			wantCommit:    nil,
			wantCompleted: false,
		},
		{
			name:    "complete without sha rejected",
			patch:   ChecklistItemPatch{Completed: ptrBool(true)},
			wantErr: ErrCommitSHARequired,
		},
		{
			name:          "complete with existing sha allowed",
			currentCommit: &sha,
			patch:         ChecklistItemPatch{Completed: ptrBool(true)},
			wantCommit:    &sha,
			wantCompleted: true,
		},
		{
			name:          "reopen always allowed",
			currentCommit: &sha,
			currentDone:   true,
			patch:         ChecklistItemPatch{Completed: ptrBool(false)},
			wantCommit:    &sha,
			wantCompleted: false,
		},
		{
			name:          "label only keeps state",
			currentCommit: &sha,
			currentDone:   true,
			patch:         ChecklistItemPatch{Label: ptrString("Deploy")},
			wantCommit:    &sha,
			wantCompleted: true,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			commit, completed, err := resolveChecklistState(model.TaskTypeDeveloper, tc.currentCommit, tc.currentDone, tc.patch)
			if tc.wantErr != nil {
				if !errors.Is(err, tc.wantErr) {
					t.Fatalf("error = %v, want %v", err, tc.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if !sameOptionalString(commit, tc.wantCommit) {
				t.Fatalf("commit = %v, want %v", commit, tc.wantCommit)
			}
			if completed != tc.wantCompleted {
				t.Fatalf("completed = %v, want %v", completed, tc.wantCompleted)
			}
		})
	}
}

func TestDeveloperStatusNeedsCommitSHA(t *testing.T) {
	cases := []struct {
		taskType string
		status   string
		want     bool
	}{
		{model.TaskTypeGeneric, "done", false},
		{model.TaskTypeGeneric, "in_review", false},
		{model.TaskTypeDeveloper, "done", true},
		{model.TaskTypeDeveloper, "in_review", true},
		{model.TaskTypeDeveloper, "in_progress", false},
		{model.TaskTypeDeveloper, "todo", false},
	}
	for _, tc := range cases {
		if got := developerStatusNeedsCommitSHA(tc.taskType, tc.status); got != tc.want {
			t.Fatalf("developerStatusNeedsCommitSHA(%q, %q) = %v, want %v", tc.taskType, tc.status, got, tc.want)
		}
	}
}

func ptrBool(value bool) *bool { return &value }
