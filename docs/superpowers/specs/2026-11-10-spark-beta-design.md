# Spark Beta (PWA) — Design Spec

Date: 2026-11-10
Author: Saurav Chaudhary (with Claude)
Status: Approved design, awaiting spec review

## 1. Goal

A Progressive Web App where people in Bengaluru **create Sparks** (small, scheduled, location-anchored meetups of 30–90 minutes) and **browse and join Sparks near them**.

Source documents: SparkOS Business Plan, Spark Use Cases, SPARK App Concept. This spec covers the *live micro-intents* product (SparkOS / Use Cases), not the micro-action social feed.

### Non-goals for v1

Badges and streaks, reactions, Spark Duos, video Sparks, the real-time global Spark Map, LooptAI, embeddings and intent matching, payments and Spark Pro, verified-host badges, rentals as a dedicated category, multi-city support, native iOS or Android apps.

## 2. Decisions

| Area | Decision |
|---|---|
| Platform | PWA, installable on Android and iPhone |
| Launch city | Bengaluru only |
| Sign-in | Phone number + 6-digit SMS OTP |
| Timing | Hosts set a start time and duration (scheduled Sparks) |
| Duration | 30–90 minutes |
| Capacity | Host-set, 2–20, default 6 |
| Joining | Host chooses per Spark: `instant` or `approval` |
| Location privacy | Fuzzed area on map; exact venue shown only to host and joined members |
| Browsing | Map plus list |
| Categories | Fixed list: Study, Fitness, Co-work, Hobby, Gaming, Volunteer |
| Notifications | Web push plus always-written in-app inbox |
| Edits | Host may edit anytime; joined members are notified |
| Cancellation | Host may cancel; all joined and requested members are notified |
| Safety | Report, block, manual admin review |

### Assumptions (can be overridden at plan time)

- SMS provider: **MSG91** (supports India DLT-registered sender IDs). Twilio is the fallback.
- Hosting: one container service plus one managed Postgres instance in an Indian region.
- Map: Leaflet with OpenStreetMap tiles.

## 3. Architecture

- **Frontend:** React + Vite PWA. Service worker handles push and an offline app shell.
- **Backend:** one Node.js (TypeScript) REST API.
- **Database:** PostgreSQL with PostGIS.
- **Redis:** OTP and request rate limiting only.
- **External services:** SMS provider (OTP), Web Push (VAPID keys).

Deviation from the business plan: Postgres/PostGIS replaces Cassandra TTL, Redis Geo, and Kafka. Expiry is a query filter (`ends_at > now()`), not a storage-level TTL. The beta targets up to 10K users; migration to the plan's stack is out of scope.

## 4. Data model

```
users(id, phone UNIQUE, display_name, created_at)

sparks(id, host_id, title, description, category,
       exact_point geography, fuzzed_point geography, area_label, venue_text,
       starts_at, duration_min, ends_at,
       capacity, join_mode, status, created_at, updated_at)
  category  in (study, fitness, cowork, hobby, gaming, volunteer)
  join_mode in (instant, approval)
  status    in (active, cancelled)

joins(spark_id, user_id, status, created_at, updated_at)   -- PK (spark_id, user_id)
  status in (requested, joined, declined, removed, left)

notifications(id, user_id, type, spark_id, read_at, created_at)
push_subscriptions(id, user_id, endpoint, keys, created_at)
reports(id, reporter_id, target_type, target_id, reason, status, created_at)
blocks(blocker_id, blocked_id, created_at)
```

`ends_at = starts_at + duration_min`. A spatial index covers `fuzzed_point` for nearby queries.

## 5. Rules

### Create and edit a Spark

- `starts_at` must be in the future and within 7 days.
- `duration_min` is 30–90. `capacity` is 2–20.
- A user may host at most 5 active, not-yet-ended Sparks at once.
- The host is auto-joined (`joined`), counts toward capacity, and cannot leave; they may cancel.
- `fuzzed_point` is `exact_point` shifted by a random offset of up to 500 m, generated once at creation and regenerated only if the location is edited. The offset is stored, so repeated queries cannot average it out.
- Editing capacity below the current joined count is rejected.
- Any edit to time, place, or capacity sends a notification to joined members.

### Visibility

- A Spark is listed while `status = active` and `now() < ends_at`.
- Users never see Sparks hosted by someone they blocked, or whose host blocked them.
- `exact_point` and `venue_text` are returned only to the host and users with `joins.status = joined`. All other responses omit these fields entirely (not merely hidden in the UI).

### Joining

- Joining is open until `starts_at + 15 minutes`.
- `instant`: the join succeeds if joined count < capacity, otherwise it returns 409 (full).
- `approval`: creates `requested` and notifies the host. The host accepts (becomes `joined` if capacity remains) or declines.
- Capacity is enforced inside a transaction holding a row lock on the `sparks` row, so concurrent joins cannot exceed capacity.
- A joined user may leave. The host may remove a member (`removed`); a removed user cannot rejoin that Spark. A user whose request the host declined (`declined`) cannot re-request that Spark.
- Spark coordinates must lie inside the Bengaluru bounding box (lat 12.70–13.25, lng 77.35–77.85).
- All API routes are served under the `/api` prefix.

### Cancellation

- Sets `status = cancelled` and notifies every `joined` and `requested` user.

### Notifications

- Every event writes a `notifications` row. If the user has a push subscription, a push is also sent. A push failure never blocks the inbox row or the triggering action.
- Events: join request received, request accepted or declined, member joined, Spark edited, Spark cancelled, removed from Spark.

### Sign-in

- OTP is 6 digits, valid 5 minutes, with 3 attempts. Requests are rate-limited per phone number and per IP.
- A successful OTP creates a session cookie (HttpOnly, Secure, SameSite=Lax). New users are asked for a display name.

### Safety

- Users can report a Spark or a user with a reason, and can block a user.
- Reports go to an admin queue reviewed by hand. There is no auto-hide.
- Admins are a hard-coded set of phone numbers for the beta.

### Data retention

- A nightly job deletes `exact_point` and `venue_text` for Sparks that ended more than 30 days ago.

## 6. Error handling

| Case | Behavior |
|---|---|
| Join a full Spark | 409, "Spark is full" |
| Join a cancelled, ended, or closed Spark | 410, clear message, no state change |
| Edit capacity below joined count | 422 with explanation |
| SMS provider failure | Retry button with cooldown, no account created |
| Push delivery failure | Inbox row still written; subscription removed on 410 from the push service |
| Location permission denied | User picks a Bengaluru neighborhood from a list |

## 7. Testing

- **Unit:** join state machine, capacity checks, fuzzing offset bounds, visibility rules.
- **Integration (real Postgres + PostGIS):** concurrent joins never exceed capacity; nearby queries return the correct radius and order; exact location is never present in responses for non-members.
- **End to end:** create → browse → join at a phone-width viewport, including the approval flow.
- **OTP:** sandbox test numbers in non-production environments.

## 8. Delivery notes

- India SMS delivery requires DLT registration of the sender ID and templates before launch. Start this early; it can take days.
- iPhone web push works only after the user installs the app to the home screen and grants permission. The in-app inbox covers the gap.
