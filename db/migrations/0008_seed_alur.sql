-- 0008_seed_alur.sql — alur status bawaan Scrum & Kanban (FR-15), untuk MVP papan.
-- Data, bukan kode: Administrator dapat mengubah nama/urutan/WIP lewat aplikasi nanti.
-- MVP: transisi bebas antar status dalam metode yang sama (workflow_transitions belum diisi;
-- pembatasan transisi per peran FR-26 menyusul bersama T-019).
SET search_path = ds_monitoring, pg_catalog;

INSERT INTO workflow_statuses (method, code, name, category, sort, color_token) VALUES
  ('scrum',  'backlog', 'Backlog',    'todo',   1, 'slate'),
  ('scrum',  'todo',    'Akan dikerjakan', 'todo', 2, 'navy'),
  ('scrum',  'doing',   'Dikerjakan', 'doing',  3, 'cyan'),
  ('scrum',  'review',  'Review',     'review', 4, 'purple'),
  ('scrum',  'done',    'Selesai',    'done',   5, 'lime'),
  ('scrum',  'cancel',  'Batal',      'cancel', 6, 'maroon'),
  ('kanban', 'todo',    'Antrian',    'todo',   1, 'navy'),
  ('kanban', 'doing',   'Dikerjakan', 'doing',  2, 'cyan'),
  ('kanban', 'review',  'Review',     'review', 3, 'purple'),
  ('kanban', 'done',    'Selesai',    'done',   4, 'lime'),
  ('kanban', 'cancel',  'Batal',      'cancel', 5, 'maroon');
