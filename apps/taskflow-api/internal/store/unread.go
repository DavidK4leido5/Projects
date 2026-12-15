package store

import "context"

// UnreadCommentTaskIDs returns the distinct task IDs in taskIDs that have at
// least one unread comment for userID. A comment is unread when it is not
// deleted, is a comment or post written by someone else, and its sequence is
// newer than the reader's cursor. Replies count; task activity does not.
// Empty taskIDs skip the query.
func (s *Store) UnreadCommentTaskIDs(ctx context.Context, userID string, taskIDs []string) (map[string]bool, error) {
	unread := make(map[string]bool)
	if len(taskIDs) == 0 {
		return unread, nil
	}

	rows, err := s.pool.Query(ctx, `
		select distinct c.task_id::text
		from taskflow.comments c
		left join taskflow.comment_reads cr
			on cr.user_id = $1 and cr.task_id = c.task_id
		where c.task_id = any($2::uuid[])
			and c.deleted_at is null
			and c.kind in ('comment', 'post')
			and c.author_id <> $1
			and c.seq > coalesce(cr.last_read_seq, 0)
	`, userID, taskIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		var taskID string
		if err := rows.Scan(&taskID); err != nil {
			return nil, err
		}
		unread[taskID] = true
	}
	return unread, rows.Err()
}
