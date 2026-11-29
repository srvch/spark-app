# Spark mobile: functional design (for the agent)

Scope: chat, inbox, Create Spark, Spark detail, Browse usability.
Out of scope for this round: sign-in and onboarding, deployment and store setup.
Visual rule: keep the current design. Use the palette, card and pill shapes, and type from `docs/mobile-go-live-brief.md`. Nothing new visually except where this document says so.

---

## 1. Chat (WhatsApp-style group chat)

### 1.1 Chat header
- Title: the Spark name (e.g. "E2E study jam"), one line, ellipsis if long.
- Subtitle: "N members · Today 4:00 PM". When the chat is closed: "Chat closed".
- Left: back. Right: avatars of the first 3 members, then an info button.
- Tapping the title or the info button opens **Chat info** (1.4).

### 1.2 Messages
- Own messages on the right (green bubble). Others on the left (white bubble) with the sender's name above the first bubble of a group, in the sender's colour.
- Grouping: consecutive messages from the same person within 5 minutes share one name and one time.
- Day separators: "Today", "Yesterday", then the date.
- Times: `5:43 PM`. Own messages show a read tick when others have seen them (see 1.6).
- Hidden messages (removed by an admin) show as "Message removed" in grey italic.
- Tap and hold a message: **Copy**, **Report**, and for admins **Remove**.
- Failed sends show "Not sent · Retry" under the bubble. Keep the text in the box.
- Scrolling: opens at the newest message. A "New messages" pill appears when new messages arrive while the user is reading older ones.

### 1.3 Composer
- Rounded field with "Message", grows to 4 lines, then scrolls.
- Send button is disabled while the field is empty.
- Max 500 characters, with a counter after 400.
- Closed chat: the composer is replaced by "Chat closed" and no input.

### 1.4 Chat info (new page)
Opened from the header. A full page, not a sheet.
- **Top:** Spark name, date and time, place (area), and a **Venue** row ("Shown to members"), plus **Note** (the host's note, see 3.3).
- **Members** list, sorted: Host first, then Admins, then others alphabetically. Each row shows:
  - avatar with initial, display name ("You" for yourself)
  - a **Host** badge (green) or **Admin** badge (dark) where applicable
  - a **Verified** tick if the person has a verified phone
  - "Checked in" if they checked in
- Tapping a member opens their profile preview: name, verified status, Sparks hosted and attended, and the actions below.
- **Member actions** (in the preview):
  - Block / Unblock (everyone, see 1.5)
  - Make admin / Remove admin (host only)
  - Remove from Spark (host and admins; not the host)
  - Report (everyone)
- **Leave Spark** at the bottom (red). The host sees "Cancel Spark" instead, with a confirmation.

### 1.5 Blocking
- Blocking hides that person's messages from the blocker, and the blocker's messages from them. Both sides keep the chat.
- Blocked members still appear in the members list, marked "Blocked" in grey, with an Unblock action.
- The blocker can unblock at any time. The unblock action is confirmed with one tap.
- A host or admin cannot be blocked by a member.
- Confirmation before blocking: "Block [name]? You won't see their messages. You can unblock later."

### 1.6 Admins and the host
- The host is the Spark owner. Only the host can make a member an admin or remove an admin. Admins cannot change admin status.
- Admins can: remove a member from the Spark, remove a message, and mute no one. They cannot change the Spark's time or venue, and cannot cancel it.
- Only the host can cancel the Spark or change its time.
- Admin changes show as system lines in the chat: "Asha made Ravi an admin."
- Read receipts: a tick under the last message shows "Seen by N". Keep it simple: count, no per-person list.

### 1.7 Notifications from chat
- A new message creates an Inbox item (see 2) and a push, at most one per Spark every 10 minutes per person (existing server rule).
- Muted Sparks are a later feature. Not in this round.

### 1.8 States
- Loading: skeleton bubbles.
- Empty: "No messages yet. Say hello and agree on a meeting point."
- Error: a red line above the composer with Retry.
- Offline: "Waiting for network" line.

---

## 2. Inbox (all notifications)

### 2.1 Layout
- Page title "Inbox". Right: "Mark all read" (text button, only when there are unread items).
- Sections by day: **Today**, **Yesterday**, **Earlier**.
- Each row: an icon in a tinted square by type, a title, a one-line body, the time, and an unread dot on the right.

### 2.2 Notification types and what they say
| Type | Icon | Title | Body | Tap opens |
|---|---|---|---|---|
| Spark reminder | clock | "Starts in 1 hour" | Spark name and venue | Spark detail |
| New chat message | chat | "New messages in <Spark>" | "Ravi: Table by the window?" | Chat |
| Join request | person-add | "Asha wants to join" | Spark name | Spark detail (host panel) |
| Request accepted | check | "You're in" | Spark name | Chat |
| Waitlist promoted | check | "You're in" | Spark name | Chat |
| Removed | info | "Removed from <Spark>" | Spark name | Inbox (no link) |
| Spark cancelled | alert | "<Spark> was cancelled" | Date and time | Inbox |
| Follow | person | "<Name> follows you" | — | Profile of that person |

### 2.3 Behaviour
- Unread state: bold title, green dot. Read: normal weight, no dot.
- Swipe left on a row: **Mark read** / **Delete** (delete hides it from this list only).
- Pull to refresh.
- Badge on the Inbox tab shows the unread count (capped at "9+").
- Empty: an icon, "You're all caught up", and a line below.
- Notifications keep the push-permission hint at the top when push is not on: "Turn on reminders so you don't miss a Spark."

---

## 3. Create Spark

Keep the current single-page form. Add the fields below. Order from top:

### 3.1 Basics
1. **Spark name** (required, 3–80 characters). Counter shown after 60.
2. **Category** (required). Chips with the illustrations.
3. **Note** (optional, up to 500 characters). One field for everything the host wants people to know: the plan, what to bring, rules. Multi-line box titled "Note for people joining", placeholder "What to bring, what the plan is, anything people should know." Replaces the old separate description field. Shown on the Spark detail and in Chat info.

### 3.2 Where
4. **Area** (required). Shown as the Spark's neighbourhood, e.g. "Ashokanagar". Filled automatically from the phone's location, editable by tapping. Search of places is the existing place search.
5. **Exact venue** (required, 2–200 characters). Placeholder "Table by the window, Blue Tokai". Shown to members only. Helper text: "Only people who join see this."
6. **Address** (optional). Free text, shown to members with the venue.

### 3.3 When and how many
7. **Start time** (required, next 24 hours only). Opens the Start time page (quick chips, wheels, Today/Tomorrow), as built.
8. **Duration** (30, 60, 90 minutes). Also an option "Custom" that opens a steppers row in 15-minute steps, max 4 hours.
9. **Max people, including you** (2–20). Stepper.
10. **Joining:** "Anyone joins" or "I approve" (switch). Helper text per choice.
11. **Who can join:** "Anyone" or "Verified members only". Helper text.

### 3.4 Validation and feedback
- Errors show under the field, in red, after the field loses focus or on submit.
- Form summary above the button: "2 things to fix" with a tap to jump to the first.
- Create button is disabled until the required fields are valid.
- Submitting shows "Creating…" and disables the form.
- On success: go to the new Spark detail, with a short confirmation banner "Your Spark is live. Share it." and a Share action.
- On failure: keep all values, show the server message.

---

## 4. Spark detail

The page should show everything about the Spark. Layout top to bottom:

1. **Hero:** category illustration on a tinted panel. Back and share buttons float over it. A status pill: "Starts in 1 h", "Today", "Full", or "Cancelled".
2. **Title and category:** Spark name, category chip.
3. **Key facts** strip: Starts (time and day), Length, Spots (left of total).
4. **Progress:** "3 of 6 going", with the bar.
5. **When and where:**
   - Date and time, full: "Sunday, 30 November, 4:00 PM to 5:00 PM".
   - Area, with a distance from the user.
   - Venue: locked text "Shown to members after you join" when not a member; full text otherwise, with a copy button.
   - Address (if set).
6. **Host:** avatar, name, "Verified" tick if verified, Sparks hosted, and a **View profile** link. For the host, "You're hosting this".
7. **Note** (if set): a card with the host's note. This is the only description; there is no separate About text.
8. **People:**
   - Members (joined): avatars with names, first 6, then "+N more", which opens Chat info.
   - Waitlist count, and whether the user is on it.
9. **Rules:** joining mode, who can join, and "Cancel by the host only".
10. **Safety:** Report Spark, Block host (link at the bottom).
11. **Bottom action bar** (fixed): one primary action depending on the user's state:
    - Not joined: "Join" / "Request" / "Join waitlist".
    - Joined: "Open chat" (primary) and "Leave" (secondary).
    - Host: "Open chat" and "Manage" (edit note, venue, cancel).
    - Requested / waitlisted: a disabled pill with the status.
    - Cancelled or ended: a disabled pill "Ended" or "Cancelled".

### 4.1 Rules for showing details
- Venue and address are shown only to the host and joined members.
- Exact coordinates are never shown.
- The Members list is visible to joined members (needs a server change, see 6).

---

## 5. Browse usability

### 5.1 Header and search
- Location pill: tap to change area (existing place picker).
- Search field: placeholder "Search Sparks, places, people". Searches by Spark name, area, host name. Results update as the user types (after 300 ms).
- Recent searches under the field when empty (up to 5, can be cleared).

### 5.2 Filters
- A **Filter** sheet, opened from the filter button. It contains:
  - Category (multi-select chips)
  - When: "Now", "Today", "This weekend", "Any time"
  - Distance: 1 km, 3 km, 5 km, 10 km
  - Only verified hosts (switch)
  - Spots available (switch)
- An active-filter bar under the chips: "3 filters · Clear".
- Filters persist across app restarts.

### 5.3 List
- Sort: "Soonest" (default), "Nearest", "Most spots".
- Each Spark row shows: category, name, time, area and distance, spots left, and a "Full" or "Almost full" tag. "Almost full" means 1 spot left.
- Pull to refresh, and infinite scroll when there are more than 20.
- A **Your Sparks** section at the top (Sparks the user has joined or hosts, next 7 days), before the nearby list.

### 5.4 Empty and error states
- No results: "No Sparks match. Try a wider distance or a different day." with a button "Clear filters".
- No location: a card "Turn on location to see Sparks near you", with "Use default area" and "Turn on".
- Network error: a retry button and the last loaded list stays on screen.

---

## 6. Server changes needed

These are the gaps between this design and the current server. The agent should add them, with tests.

1. **Members for everyone joined.** `GET /sparks/:id/chat/members` exists. Use it on the Spark detail and in Chat info. Include `checkedIn`, `isAdmin`, `verified`, `isHost`. Hide blocked people per viewer, as now.
2. **Admins.** A new `admin` role on joins (or a table `spark_admins`). Endpoints: `POST /sparks/:id/admins/:userId` to add and `DELETE /sparks/:id/admins/:userId` to remove. Host only, for both add and remove. Admins cannot remove other admins.
3. **Remove member and remove message as admin.** Extend the existing member removal and message hide rules to admins.
4. **Spark note (merged with description).** Use one `note` field (max 500) on create, update and the detail response. Store it in the existing `description` column so old Sparks keep their text. Remove the separate About text from the app.
5. **Address.** An optional `address` field (max 200), shown to members with the venue.
6. **Search.** `GET /sparks?q=` matches Spark name, area, and host name. Add pagination (`limit`, `cursor`).
7. **Filters.** Add `when` (now, today, weekend), `verifiedOnly`, `hasSpots`, and `sort`.
8. **Inbox.** `GET /notifications` exists. Add `unread` count in the response, and `DELETE /notifications/:id` (hide for the user). Mark read: `POST /notifications/read` exists.
9. **Chat info data.** A single endpoint or the detail response includes: Spark name, date, place, venue (members only), note, member list, and the user's role.
10. **Block list.** `GET /blocks` (list of blocked people) so the app can show "Blocked" states.

---

## 7. Acceptance checks (for testing in the simulator)

- Chat: messages send, appear in order, and the name above the first bubble shows. A blocked member's messages disappear for the blocker, and come back after unblock.
- Chat info: the host sees Make admin and Remove admin. An admin sees Remove member and Remove message, but not Make admin.
- Inbox: a reminder, a chat message and a join request all appear, grouped by day. Tapping each opens the right screen.
- Create: an empty name blocks Create with a message. A start time outside 24 hours cannot be picked. The note shows on the detail page.
- Detail: a non-member sees no venue. A member sees venue, address and note.
- Browse: search finds a Spark by name and by area. Filters change the list and survive an app restart.
