package store

import (
	"context"
	"time"
)

const descriptionImageObjectPrefix = "boards/%/tasks/%/description/%"

// DescriptionImageObjectsBefore returns description image objects old enough to
// consider for orphan cleanup.
func (s *Store) DescriptionImageObjectsBefore(ctx context.Context, before time.Time) ([]string, error) {
	rows, err := s.pool.Query(ctx, `
		select name
		from storage.objects
		where bucket_id = 'taskflow-attachments'
		  and name like $1
		  and created_at < $2
		order by created_at asc
		limit 500
	`, descriptionImageObjectPrefix, before)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	paths := make([]string, 0)
	for rows.Next() {
		var path string
		if err := rows.Scan(&path); err != nil {
			return nil, err
		}
		paths = append(paths, path)
	}
	return paths, rows.Err()
}

// ActiveDescriptionMarkdown returns descriptions that could reference an image.
func (s *Store) ActiveDescriptionMarkdown(ctx context.Context) ([]string, error) {
	rows, err := s.pool.Query(ctx, `
		select description
		from taskflow.tasks
		where deleted_at is null
		  and description like '%taskflow-image:%'
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	descriptions := make([]string, 0)
	for rows.Next() {
		var description string
		if err := rows.Scan(&description); err != nil {
			return nil, err
		}
		descriptions = append(descriptions, description)
	}
	return descriptions, rows.Err()
}
