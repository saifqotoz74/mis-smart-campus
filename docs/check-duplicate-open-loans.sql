-- Run on a copy of the production database BEFORE deploying. The unique index loan_one_open_per_copy
-- (already in the base schema) refuses to build when any copy has two open loans, and the server then
-- fails every request until the data is fixed.
-- Expect no rows. Each row returned is a copy with more than one loan not yet returned.
SELECT copy_id, COUNT(*) AS open_loans, GROUP_CONCAT(id) AS loan_ids, GROUP_CONCAT(student_id) AS student_ids
FROM loans WHERE returned_on IS NULL GROUP BY copy_id HAVING COUNT(*) > 1;
-- If rows come back: for each copy decide which loan is real (ask the librarian who holds the book), then
-- close the others by hand: UPDATE loans SET returned_on = <date> WHERE id = <the wrong loan id>.
-- Do not delete loans, and do not let a script pick one.
