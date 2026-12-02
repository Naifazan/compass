import { relations } from 'drizzle-orm';
import { boolean, integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  role: text('role').notNull().default('Grant Manager'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orgProfiles = pgTable('org_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  organizationName: text('organization_name').notNull(),
  profileJson: text('profile_json').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const grantCatalog = pgTable('grant_catalog', {
  id: text('id').primaryKey(),
  kind: text('kind').notNull(), // 'funder' | 'opportunity'
  ein: text('ein').notNull(),
  name: text('name').notNull(),
  funderName: text('funder_name').notNull(),
  funderType: text('funder_type').notNull(),
  location: text('location').notNull(),
  regionsJson: text('regions_json').notNull(),
  focusAreasJson: text('focus_areas_json').notNull(),
  fundingTypesJson: text('funding_types_json').notNull(),
  minGrant: integer('min_grant').notNull(),
  maxGrant: integer('max_grant').notNull(),
  avgGrant: integer('avg_grant').notNull(),
  deadline: text('deadline'),
  deadlineLabel: text('deadline_label').notNull(),
  summary: text('summary').notNull(),
  websiteUrl: text('website_url').notNull(),
  einVerified: boolean('ein_verified').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pipelineEntries = pgTable('pipeline_entries', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  itemId: text('item_id').notNull(),
  kind: text('kind').notNull(),
  title: text('title').notNull(),
  funderName: text('funder_name').notNull(),
  funderType: text('funder_type').notNull(),
  minGrant: integer('min_grant').notNull(),
  maxGrant: integer('max_grant').notNull(),
  deadlineLabel: text('deadline_label').notNull(),
  websiteUrl: text('website_url').notNull(),
  focusAreasJson: text('focus_areas_json').notNull(),
  fitScore: integer('fit_score').notNull(),
  stage: text('stage').notNull(),
  assignedTo: text('assigned_to').notNull(),
  addedAt: text('added_at').notNull(),
  applicationId: text('application_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const applications = pgTable('applications', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  grantId: text('grant_id').notNull(),
  grantTitle: text('grant_title').notNull(),
  donorName: text('donor_name').notNull(),
  lastEdited: text('last_edited').notNull(),
  status: text('status').notNull(),
  workspaceJson: text('workspace_json').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const searchAnalytics = pgTable('search_analytics', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  query: text('query').notNull(),
  termLength: integer('term_length').notNull(),
  filtersJson: text('filters_json').notNull(),
  resultCount: integer('result_count').notNull(),
  firstResultOpened: boolean('first_result_opened').notNull().default(false),
  tab: text('tab').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const teamMembers = pgTable('team_members', {
  id: text('id').primaryKey(),
  ownerUserId: integer('owner_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  role: text('role').notNull(),
  assignedApps: integer('assigned_apps').notNull().default(0),
  status: text('status').notNull().default('Active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const chatMessages = pgTable('chat_messages', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  sessionId: text('session_id').notNull(),
  role: text('role').notNull(), // 'user' | 'assistant'
  assistantPersona: text('assistant_persona').notNull(),
  modelUsed: text('model_used').notNull(),
  content: text('content').notNull(),
  sourcesJson: text('sources_json'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const contentLibraryBlocks = pgTable('content_library_blocks', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  sectorTagsJson: text('sector_tags_json').notNull(),
  content: text('content').notNull(),
  sourceCitation: text('source_citation').notNull().default(''),
  verified: boolean('verified').notNull().default(false),
  updatedAt: text('updated_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ one, many }) => ({
  orgProfile: one(orgProfiles, {
    fields: [users.id],
    references: [orgProfiles.userId],
  }),
  pipelineEntries: many(pipelineEntries),
  applications: many(applications),
  teamMembers: many(teamMembers),
  chatMessages: many(chatMessages),
  contentLibraryBlocks: many(contentLibraryBlocks),
}));

export const orgProfilesRelations = relations(orgProfiles, ({ one }) => ({
  user: one(users, {
    fields: [orgProfiles.userId],
    references: [users.id],
  }),
}));

export const pipelineEntriesRelations = relations(pipelineEntries, ({ one }) => ({
  user: one(users, {
    fields: [pipelineEntries.userId],
    references: [users.id],
  }),
}));

export const applicationsRelations = relations(applications, ({ one }) => ({
  user: one(users, {
    fields: [applications.userId],
    references: [users.id],
  }),
}));

export const teamMembersRelations = relations(teamMembers, ({ one }) => ({
  owner: one(users, {
    fields: [teamMembers.ownerUserId],
    references: [users.id],
  }),
}));

export const chatMessagesRelations = relations(chatMessages, ({ one }) => ({
  user: one(users, {
    fields: [chatMessages.userId],
    references: [users.id],
  }),
}));

export const contentLibraryBlocksRelations = relations(contentLibraryBlocks, ({ one }) => ({
  user: one(users, {
    fields: [contentLibraryBlocks.userId],
    references: [users.id],
  }),
}));
