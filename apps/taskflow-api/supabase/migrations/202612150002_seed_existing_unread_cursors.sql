-- Seed read cursors for existing board members and implicit workspace admins
-- that predate the unread feature. New members are handled by the trigger in
-- 202612150001. Existing comment_reads rows are preserved.

-- Board members start at the cursor for their actual join time: comments that
-- existed before they joined are read; later comments remain unread.
insert into taskflow.comment_reads (user_id, task_id, last_read_at, last_read_seq)
select
  bm.user_id,
  t.id,
  bm.added_at,
  coalesce((
    select max(c.seq)
    from taskflow.comments c
    where c.task_id = t.id
      and c.created_at <= bm.added_at
  ), 0)
from taskflow.board_members bm
join taskflow.tasks t on t.board_id = bm.board_id and t.deleted_at is null
on conflict (user_id, task_id) do nothing;

-- Workspace admins can access non-personal boards without a board_members row.
-- Seed their cursor at the current state so the deploy itself does not create
-- historical unread dots; future comments remain unread.
insert into taskflow.comment_reads (user_id, task_id, last_read_at, last_read_seq)
select
  wm.user_id,
  t.id,
  now(),
  coalesce((
    select max(c.seq)
    from taskflow.comments c
    where c.task_id = t.id
  ), 0)
from taskflow.workspace_members wm
join taskflow.boards b on b.kind <> 'personal'
join taskflow.tasks t on t.board_id = b.id and t.deleted_at is null
where wm.is_active
  and wm.role = 'ADMIN'
on conflict (user_id, task_id) do nothing;
