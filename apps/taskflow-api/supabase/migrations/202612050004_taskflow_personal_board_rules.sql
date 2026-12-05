-- Personal board rules: a personal board is private to its creator and has
-- exactly one member. Backfill the creator membership, then convert any
-- personal board that still has another member into a team board.
-- Idempotent: safe to run more than once. Data changes are intentional and are
-- not reverted by the down migration; see the rollback file.

-- 1. Backfill the creator as a member of every personal board. This runs first
-- so a personal board whose only member was not the creator is caught by the
-- conversion below instead of being left with two members.
insert into taskflow.board_members (board_id, user_id, added_by, added_at)
select b.id, b.created_by, b.created_by, now()
from taskflow.boards b
where b.kind = 'personal'
  and not exists (
    select 1
    from taskflow.board_members bm
    where bm.board_id = b.id and bm.user_id = b.created_by
  )
on conflict (board_id, user_id) do nothing;

-- 2. A personal board with more than one member is treated as a collaborative
-- board. Raise a notice per board so the conversion can be audited from the
-- migration output.
do $$
declare
  personal_board record;
begin
  for personal_board in
    select b.id, b.name, count(bm.user_id)::int as member_count
    from taskflow.boards b
    join taskflow.board_members bm on bm.board_id = b.id
    where b.kind = 'personal'
    group by b.id, b.name
    having count(bm.user_id) > 1
    order by min(b.created_at)
  loop
    update taskflow.boards
    set kind = 'team', updated_at = now()
    where id = personal_board.id and kind = 'personal';

    raise notice 'taskflow: personal board % (%) converted to team, % members',
      personal_board.name, personal_board.id, personal_board.member_count;
  end loop;
end $$;

-- 3. Personal boards are listed and authorized by creator. This partial index
-- keeps the personal-board listing query cheap without affecting collaborative
-- board queries.
create index if not exists boards_personal_owner_idx
  on taskflow.boards (created_by, updated_at desc)
  where kind = 'personal';
