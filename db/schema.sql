-- GrantCompass database schema (PostgreSQL).
-- Mirrors src/db/schema.ts. Safe to run repeatedly: every statement is idempotent.

CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY,
  uid text NOT NULL UNIQUE,
  email text NOT NULL,
  display_name text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'Grant Manager',
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS org_profiles (
  id serial PRIMARY KEY,
  user_id integer NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  organization_name text NOT NULL,
  profile_json text NOT NULL,
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS grant_catalog (
  id text PRIMARY KEY,
  kind text NOT NULL,
  ein text NOT NULL,
  name text NOT NULL,
  funder_name text NOT NULL,
  funder_type text NOT NULL,
  location text NOT NULL,
  regions_json text NOT NULL,
  focus_areas_json text NOT NULL,
  funding_types_json text NOT NULL,
  min_grant integer NOT NULL,
  max_grant integer NOT NULL,
  avg_grant integer NOT NULL,
  deadline text,
  deadline_label text NOT NULL,
  summary text NOT NULL,
  website_url text NOT NULL,
  ein_verified boolean NOT NULL DEFAULT true,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pipeline_entries (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id text NOT NULL,
  kind text NOT NULL,
  title text NOT NULL,
  funder_name text NOT NULL,
  funder_type text NOT NULL,
  min_grant integer NOT NULL,
  max_grant integer NOT NULL,
  deadline_label text NOT NULL,
  website_url text NOT NULL,
  focus_areas_json text NOT NULL,
  fit_score integer NOT NULL,
  stage text NOT NULL,
  assigned_to text NOT NULL,
  added_at text NOT NULL,
  application_id text,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS applications (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  grant_id text NOT NULL,
  grant_title text NOT NULL,
  donor_name text NOT NULL,
  last_edited text NOT NULL,
  status text NOT NULL,
  workspace_json text NOT NULL,
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS search_analytics (
  id text PRIMARY KEY,
  user_id integer REFERENCES users(id) ON DELETE SET NULL,
  query text NOT NULL,
  term_length integer NOT NULL,
  filters_json text NOT NULL,
  result_count integer NOT NULL,
  first_result_opened boolean NOT NULL DEFAULT false,
  tab text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS team_members (
  id text PRIMARY KEY,
  owner_user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text NOT NULL,
  role text NOT NULL,
  assigned_apps integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'Active',
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id text NOT NULL,
  role text NOT NULL,
  assistant_persona text NOT NULL,
  model_used text NOT NULL,
  content text NOT NULL,
  sources_json text,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS content_library_blocks (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL,
  category text NOT NULL,
  sector_tags_json text NOT NULL,
  content text NOT NULL,
  source_citation text NOT NULL DEFAULT '',
  verified boolean NOT NULL DEFAULT false,
  updated_at text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
