-- Taskflow unread comment cursor: a monotonic per-comment sequence and a
-- per-reader cursor on comment_reads. Additive and idempotent where practical.
-- Written but not applied by the API process.

-- ---------------------------------------------------------------------------
-- Comment sequence
-- ---------------------------------------------------------------------------

create sequence if not exists taskflow.comments_seq;

alter table taskflow.comments
  add column if not exists seq bigint;

-- Backfill existing comments in creation order. The base offset makes a rerun
-- safe if a comment row was ever inserted without a seq.
with ordered as (
  select
    id,
    row_number() over (order by created_at asc, id asc) as rn,
    coalesce((select max(seq) from taskflow.comments), 0) as base
  from taskflow.comments
  where seq is null
)
update taskflow.comments c
set seq = ordered.base + ordered.rn
from ordered
where c.id = ordered.id;

alter table taskflow.comments
  alter column seq set default nextval('taskflow.comments_seq'),
  alter column seq set not null;

alter sequence taskflow.comments_seq owned by taskflow.comments.seq;

-- Keep the sequence ahead of every assigned value so nextval stays monotonic
-- across reruns and deletes.
select setval(
  'taskflow.comments_seq',
  greatest(
    coalesce((select max(seq) from taskflow.comments), 0) + 1,
    (select case when is_called then last_value + 1 else last_value end from taskflow.comments_seq)
  ),
  false
);

-- The unique index enforces seq uniqueness; the composite index serves the
-- per-task unread lookup (task_id, seq).
create unique index if not exists comments_seq_key
  on taskflow.comments (seq);
create index if not exists comments_task_seq_idx
  on taskflow.comments (task_id, seq);

-- ---------------------------------------------------------------------------
-- Reader cursor
-- ---------------------------------------------------------------------------

alter table taskflow.comment_reads
  add column if not exists last_read_seq bigint not null default 0;

-- Existing timestamp reads only knew which comments existed at last_read_at.
update taskflow.comment_reads cr
set last_read_seq = coalesce((
  select max(c.seq)
  from taskflow.comments c
  where c.task_id = cr.task_id
    and c.created_at <= cr.last_read_at
), 0)
where cr.last_read_seq = 0;

-- ---------------------------------------------------------------------------
-- New board members start read up to the current global comment sequence so
-- comments written before they joined do not surface as unread. Existing read
-- state is preserved by the conflict clause.
-- ---------------------------------------------------------------------------

create or replace function taskflow.seed_board_member_comment_reads()
returns trigger
language plpgsql
security definer
set search_path = taskflow, public
as $$
declare
  latest_seq bigint;
begin
  select coalesce(max(seq), 0) into latest_seq from taskflow.comments;

  insert into taskflow.comment_reads (user_id, task_id, last_read_at, last_read_seq)
  select new.user_id, t.id, now(), latest_seq
  from taskflow.tasks t
  where t.board_id = new.board_id
    and t.deleted_at is null
  on conflict (user_id, task_id) do nothing;

  return new;
end;
$$;

drop trigger if exists taskflow_on_board_member_created on taskflow.board_members;
create trigger taskflow_on_board_member_created
  after insert on taskflow.board_members
  for each row execute function taskflow.seed_board_member_comment_reads();
