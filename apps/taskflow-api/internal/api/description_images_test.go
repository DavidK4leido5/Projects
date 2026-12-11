package api

import (
	"reflect"
	"testing"
)

func TestRemovedDescriptionImages(t *testing.T) {
	boardID := "board-1"
	taskID := "task-1"
	keep := "boards/board-1/tasks/task-1/description/keep.png"
	remove := "boards/board-1/tasks/task-1/description/remove.png"
	foreign := "boards/board-1/tasks/task-2/description/foreign.png"

	old := "![keep](taskflow-image:" + keep + ")\n![remove](taskflow-image:" + remove + ")\n![foreign](taskflow-image:" + foreign + ")"
	next := "![keep](taskflow-image:" + keep + ")"

	got := removedDescriptionImages(old, next, boardID, taskID)
	want := []string{remove}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("removedDescriptionImages() = %#v, want %#v", got, want)
	}
}

func TestTaskDescriptionImagePathRejectsTraversal(t *testing.T) {
	if got := taskDescriptionImagePath("boards/b/tasks/t/../../secret.png", "b", "t"); got != "" {
		t.Fatalf("expected traversal path to be rejected, got %q", got)
	}
	if got := taskDescriptionImagePath("boards/b/tasks/t/description/image.png", "b", "t"); got == "" {
		t.Fatal("expected valid path to pass")
	}
}
