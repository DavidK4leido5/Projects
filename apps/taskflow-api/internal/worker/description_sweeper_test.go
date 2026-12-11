package worker

import (
	"reflect"
	"testing"
)

func TestOrphanedDescriptionImages(t *testing.T) {
	keep := "boards/b/tasks/t/description/keep.png"
	stale := "boards/b/tasks/t/description/stale.png"
	description := "![keep](taskflow-image:" + "boards%2Fb%2Ftasks%2Ft%2Fdescription%2Fkeep.png" + ")"

	got := orphanedDescriptionImages([]string{keep, stale}, []string{description})
	want := []string{stale}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("orphanedDescriptionImages() = %#v, want %#v", got, want)
	}
}
