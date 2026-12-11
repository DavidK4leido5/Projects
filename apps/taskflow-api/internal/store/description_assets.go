package store

import (
	"context"
	"time"
)

// RegisterDescriptionImage records an uploaded image before it is referenced by
// a saved description. It starts unreferenced so the sweeper can clean it up if
// the editor is abandoned.
func (s *Store) RegisterDescriptionImage(ctx context.Context, taskID, boardID, storagePath string) error {
	_, err := s.pool.Exec(ctx, `
		insert into taskflow.description_images (storage_path, task_id, board_id)
		values ($1, $2, $3)
		on conflict (storage_path) do update
		set task_id = excluded.task_id,
		    board_id = excluded.board_id,
		    referenced_at = null
	`, storagePath, taskID, boardID)
	return err
}

// SetDescriptionImageReferences marks the images still present in a saved
// description. It also registers old references that predate asset tracking.
func (s *Store) SetDescriptionImageReferences(ctx context.Context, taskID, boardID string, storagePaths []string) error {
	for _, storagePath := range storagePaths {
		_, err := s.pool.Exec(ctx, `
			insert into taskflow.description_images (storage_path, task_id, board_id, referenced_at)
			values ($1, $2, $3, now())
			on conflict (storage_path) do update
			set task_id = excluded.task_id,
			    board_id = excluded.board_id,
			    referenced_at = now()
		`, storagePath, taskID, boardID)
		if err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) DeleteDescriptionImageRowsByPath(ctx context.Context, storagePaths []string) error {
	if len(storagePaths) == 0 {
		return nil
	}
	_, err := s.pool.Exec(ctx, `
		delete from taskflow.description_images
		where storage_path = any($1)
	`, storagePaths)
	return err
}

func (s *Store) DeleteDescriptionImageRows(ctx context.Context, taskID string, storagePaths []string) error {
	if len(storagePaths) == 0 {
		return nil
	}
	_, err := s.pool.Exec(ctx, `
		delete from taskflow.description_images
		where task_id = $1 and storage_path = any($2)
	`, taskID, storagePaths)
	return err
}

// UnreferencedDescriptionImagesBefore returns abandoned uploads older than the
// grace period without scanning task descriptions.
func (s *Store) UnreferencedDescriptionImagesBefore(ctx context.Context, before time.Time) ([]string, error) {
	rows, err := s.pool.Query(ctx, `
		select storage_path
		from taskflow.description_images
		where referenced_at is null
		  and created_at < $1
		order by created_at asc
		limit 500
	`, before)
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
