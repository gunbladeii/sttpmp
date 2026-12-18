-- =====================================================================
-- ADD jnn_zone COLUMN TO jpn TABLE
-- =====================================================================
-- This migration adds a jnn_zone column to group JPNs under the same
-- JNN (Jabatan Nazir Negeri) supervision zone.
--
-- JNN Zone Assignments:
--   JNN Sabah           → JPN Sabah  +  JPN W.P Labuan
--   JNN W.P Kuala Lumpur → JPN W.P Kuala Lumpur  +  JPN W.P Putrajaya
--
-- RUN THIS IN SUPABASE SQL EDITOR
-- =====================================================================

-- Step 1: Add jnn_zone column
ALTER TABLE jpn ADD COLUMN IF NOT EXISTS jnn_zone TEXT;

-- Step 2: Assign jnn_zone values for Sabah zone
UPDATE jpn
SET jnn_zone = 'JNN Sabah'
WHERE name IN ('JPN Sabah', 'JPN W.P Labuan');

-- Step 3: Assign jnn_zone values for WP Kuala Lumpur zone
UPDATE jpn
SET jnn_zone = 'JNN W.P Kuala Lumpur'
WHERE name IN ('JPN W.P Kuala Lumpur', 'JPN W.P Putrajaya');

-- Step 4: Add index for performance
CREATE INDEX IF NOT EXISTS idx_jpn_jnn_zone ON jpn(jnn_zone);

-- Step 5: Verify — should return 4 rows with jnn_zone set
SELECT id, name, state, jnn_zone
FROM jpn
WHERE jnn_zone IS NOT NULL
ORDER BY jnn_zone, name;

-- Step 6: Show full jpn table for reference
SELECT id, name, state, jnn_zone
FROM jpn
ORDER BY name;
