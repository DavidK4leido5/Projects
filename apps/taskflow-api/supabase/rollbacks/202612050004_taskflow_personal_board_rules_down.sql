-- Roll back the personal board rules migration.
--
-- Only the index is removed. The data normalization is intentionally kept:
-- turning a converted team board back into a personal board would recreate a
-- personal board with more than one member, which is exactly the state the
-- migration removes. Creator membership rows are also valid for personal and
-- collaborative boards, so removing them would lose data.

drop index if exists taskflow.boards_personal_owner_idx;
