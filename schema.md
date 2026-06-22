# Samadhan AI — Database Schema

Applied to: Neon PostgreSQL (pooled connection)  
Migration: `npm run migrate`

## Tables

### `workspaces`
One row per customer org (municipality / community).

| Column | Type | Notes |
|---|---|---|
| id | SERIAL PK | |
| name | TEXT | |
| created_at | TIMESTAMPTZ | |

### `api_keys`
Each workspace can have multiple keys; individual keys can be revoked.

| Column | Type | Notes |
|---|---|---|
| id | SERIAL PK | |
| workspace_id | INTEGER FK | → workspaces.id |
| key | TEXT UNIQUE | |
| created_at | TIMESTAMPTZ | |
| revoked_at | TIMESTAMPTZ | NULL = active |

### `complaints`
Core entity. One row per registered complaint.

| Column | Type | Notes |
|---|---|---|
| id | SERIAL PK | |
| reference_id | TEXT UNIQUE | e.g. `SA-1024` |
| workspace_id | INTEGER FK | → workspaces.id |
| phone | TEXT | citizen's WhatsApp number |
| category | TEXT | e.g. `road`, `water`, `electricity` |
| location | TEXT | |
| description | TEXT | |
| duration | TEXT | how long the problem has existed |
| priority | TEXT | `low / medium / high` |
| status | complaint_status | see enum below |
| created_at | TIMESTAMPTZ | |
| updated_at | TIMESTAMPTZ | |

### `messages`
Every inbound and outbound WhatsApp message. Doubles as conversation memory for the AI.

| Column | Type | Notes |
|---|---|---|
| id | SERIAL PK | |
| workspace_id | INTEGER FK | → workspaces.id |
| phone | TEXT | |
| complaint_id | INTEGER FK | → complaints.id, nullable |
| direction | TEXT | `in` or `out` |
| body | TEXT | |
| created_at | TIMESTAMPTZ | |

### `complaint_events`
Status-change audit trail.

| Column | Type | Notes |
|---|---|---|
| id | SERIAL PK | |
| complaint_id | INTEGER FK | → complaints.id |
| type | TEXT | e.g. `status_change`, `note` |
| from_status | complaint_status | nullable |
| to_status | complaint_status | nullable |
| note | TEXT | nullable |
| created_at | TIMESTAMPTZ | |

## Enum: `complaint_status`

```
open → assigned → in_progress → pending_info → resolved → closed
                                                         ↘ rejected
```

## Indexes

| Index | Table | Columns |
|---|---|---|
| idx_api_keys_key | api_keys | key |
| idx_complaints_workspace_status | complaints | workspace_id, status |
| idx_messages_phone_created | messages | phone, created_at |
