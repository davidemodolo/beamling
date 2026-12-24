# Data model

Tables, columns and indexes are in the [reference](../reference/conversations.md#tables); the schema itself is `packages/web/lib/server/schema.ts` with the migrations in `packages/web/drizzle`.

## Principles

- **Identity:** the Google subject, verified email, name and avatar URL. No passwords, guests or other identity providers.
- **Content is ciphertext.** Titles, messages, reasoning, search traces, attachment names, sources and personal instructions are stored as `enc:v1:` envelopes ([Workspace data encryption](keys.md#workspace-data-encryption)). The other columns are minimal operational metadata.
- **Attachments are never stored**, only their ids, types and file names.
- **Every row has an owner.** Row-level security filters account tables by user, and deleting the user cascades to all of them.
- **Migrations only go forward.** An applied file is never edited.
- **Teams stay possible.** Nothing in the model prevents shared workspaces later.

## Retention

| Data | Kept | On account deletion |
|---|---|---|
| Account | Until deleted; 24 months without sign-in, or 7 days without accepting the terms | Hard delete, including the workspace key |
| Sessions | 30 days idle, 90 days at most | Hard delete |
| Rate-limit counters | Until their window expires | Hashed identifiers, cleaned on expiry |
| Keys and declared limits | Until deleted or replaced | Hard delete |
| Conversations, messages, sources | 60 days after the last question, pinned or not; at most 100 per account | Hard delete |
| Application logs | `LEGAL_LOG_RETENTION_DAYS` | Expire within the window |
| Backups | `LEGAL_BACKUP_RETENTION_DAYS` | Expire within the window |

The privacy notice states the log and backup windows. Deleting an account destroys its wrapped data key, so content left in backups cannot be decrypted through the app. When the service closes, destroying the KMS key makes every backup unreadable (FR-75).
