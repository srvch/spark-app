# Spark: engagement features design

Four features that make a first rollout work: **group chat**, **reminders**, **share links**, **first-run onboarding**.
They keep the existing look (see "Theme" below). No new colours, fonts or component styles are invented.

- Date: 2026-11-12
- Scope: web app (PWA) and API in this repo
- Status: implemented (see "As built" at the end for the few places the build differs from this design)

---

## 0. Theme (unchanged)

Everything below is built from what already exists.

| Piece | Used for |
|---|---|
| Mint accent (`--primary`, `--accent-text`), warm paper / near-black surfaces, 1px hairline borders | all surfaces |
| Space Grotesk headings with the short mint bar (`.sp-title`), JetBrains Mono eyebrows (`.sp-eyebrow`) | every screen header |
| Card surface: solid, mint-lit corner, mint-tinted hairline (`.sp-dialog`, `.sp-drawer`, `.sp-signin__card`) | dialogs, public page, onboarding |
| Pills: outlined by default, one solid mint primary (`Button`, `Segmented`, `Chip`) | all actions |
| `Field`, `Segmented`, `PillSelect`, `Modal`, `Badge`, `CapacityBar` | reused as is |
| Hover spotlight and edge glow (mouse only), reduced-motion respected | reused as is |

New small pieces (all in the same style): `Toggle` (switch), a `send` icon, a `share` icon, a `calendar` icon, a `message` icon.

Rules that apply to every screen:
- Phone first. The Spark panel on phones is the bottom sheet; its last element is the action (Join bar, chat composer). It rests at the bottom edge above the tab bar.
- Inputs are 16px on phones (no iOS zoom). Touch targets are at least 40px.
- Nothing in the page animates when the user prefers reduced motion.

---

## 1. Group chat per Spark

**Why:** after joining there is no way to coordinate ("running late", "at the gate"), so people swap phone numbers. Chat keeps that inside Spark.

### Who can chat
Only the host and people with status `joined`. People who are only `requested`, declined, removed or who left cannot read or write. Chat opens when the Spark is created and closes **12 hours after it ends** (read-only after that, deleted 30 days after the end). Cancelled Sparks are read-only.

### Where it lives
The Spark detail panel gets two tabs for members: **Details** and **Chat**. Non-members see no tabs (the page is unchanged).

```
Phone (bottom sheet, snap = full)            Desktop (side panel)
┌──────────────────────────────┐            ┌──────────────────────────┐
│ ‹ Back                       │            │ ‹ Back          [Share]  │
│ GAMING                 in 2 h │            │ GAMING             in 2 h│
│ Board games and snacks       │            │ Board games and snacks   │
│ ▬▬▬                          │            │ ▬▬▬                      │
│ ( Details ) [ Chat  3 ]      │            │ ( Details ) [ Chat  3 ]  │
│                              │            │                          │
│  Only people in this Spark   │            │  Only people in this     │
│  can see this chat. Please   │            │  Spark can see this chat.│
│  don't share phone numbers.  │            │                          │
│                              │            │  AARAV · 6:42 PM         │
│  AARAV · 6:42 PM             │            │  ┌──────────────────┐    │
│  ┌──────────────────┐        │            │  │ I'll bring cards │    │
│  │ I'll bring cards │        │            │  └──────────────────┘    │
│  └──────────────────┘        │            │            ┌───────────┐ │
│           ┌────────────────┐ │            │            │ On my way │ │
│           │ On my way      │ │            │            └───────────┘ │
│           └────────────────┘ │            │                          │
│ ┌──────────────────────┐ (➤) │            │ ┌────────────────────┐(➤)│
│ │ Message…             │     │            │ │ Message…           │   │
│ └──────────────────────┘     │            │ └────────────────────┘   │
└──────────────────────────────┘            └──────────────────────────┘
```

- **Tabs:** the existing `Segmented` control. The Chat tab shows an unread count badge (mint, mono) while you are on Details. The selected tab is in the URL (`?tab=chat`) so notifications and links can open it.
- **Messages:** mine are right-aligned with a mint-tinted fill and mint hairline; others are left-aligned on the surface colour with a hairline. The first message of a run shows `NAME · TIME` in mono above it. A date divider ("Today", "Yesterday", "Mon 10 Nov") appears between days. Long words wrap.
- **Composer:** one pill with a growing text box (1 to 4 lines, 500 characters) and a round mint **send** button. It replaces the Join bar as the last element and rests above the tab bar. `Enter` sends, `Shift+Enter` adds a new line. Sending is blocked while empty.
- **Empty:** "No messages yet. Say hello and agree on a meeting point."
- **Sending:** the message appears at once (slightly dimmed). On failure it turns red with "Not sent · Retry" and the text is kept.
- **Closed chat:** the composer is replaced by "Chat has closed" (after the Spark ends plus 12 hours) or "This Spark was cancelled".
- **Scrolling:** the view stays at the newest message unless you scrolled up, in which case a small "New messages" pill appears.

### Delivery
No websockets in v1. The Chat tab polls for new messages every 4 seconds while it is open and the page is visible; the Details tab polls every 20 seconds only to update the unread badge. Polling uses an `after` cursor (a per-message sequence number, so a message is never returned twice) so a poll with nothing new is tiny.

### Safety
- Messages from someone you blocked (or who blocked you) are hidden from you.
- Rate limit: 15 messages per minute per user.
- Bodies are trimmed, 1 to 500 characters, rendered as plain text (never HTML).
- The chat note reminds people not to share phone numbers.

### Notifications
A new message sends a push to the other members, **at most one per Spark per person every 10 minutes**, and only if they have chat notifications on. The push opens the Spark's Chat tab. Inbox entry: "New messages in Board games and snacks".

---

## 2. Reminders

**Why:** reminders are what turns a "yes" into someone who shows up.

### What people get
| When | Push + Inbox text | Opens |
|---|---|---|
| 60 minutes before | "Starts in 1 hour: Board games and snacks" | Spark |
| 15 minutes before | "Starts in 15 minutes: Board games and snacks" | Spark |

Sent to the host and everyone with status `joined`. Each reminder is sent once per person (a `reminders_sent` record prevents repeats, including after a server restart). If the server was down, a late "1 hour" reminder is skipped once the Spark is under 30 minutes away. Cancelled Sparks send nothing.

### Settings (My Profile)
A new **Notifications** card with two switches (on by default):

```
┌ NOTIFICATIONS ─────────────────────────┐
│ Reminders before Sparks start     (●━) │
│ Messages in Spark chats           (●━) │
│                                        │
│ Push isn't on for this device          │
│ [ Turn on notifications ]              │
└────────────────────────────────────────┘
```

The last line only shows when push is supported but not enabled; on iPhone outside the home-screen app it explains how to install.

### Add to calendar (works without push)
Members of a Spark see an **Add to calendar** button (calendar icon) next to the venue card. It downloads a `.ics` file that opens in Apple, Google or Outlook Calendar, with the exact venue, and two alarms (1 hour and 15 minutes before). This is the dependable fallback on iPhone, where web push is unreliable.

SMS or WhatsApp reminders are **not** in v1: in India they need pre-approved message templates from the SMS provider. The settings model leaves room for them.

---

## 3. Share links

**Why:** WhatsApp is the growth channel. A Spark must be shareable, show a good preview, and be viewable before signing in.

### The link
`https://<host>/s/<sparkId>` is the link people share.
- For chat apps and crawlers (no JavaScript), the server returns a tiny page with Open Graph tags: title ("Board games and snacks · Spark"), description ("Gaming · Dholi Pyau · 1 of 8 joined. Tap to see when and join."), and an image.
- For people, it redirects at once to the app's public page `/join/<sparkId>`.
- The preview shows no time, no street and no exact place, only the approximate area.

### Share button (Spark detail, everyone)
```
┌ Share this Spark ───────────────── ✕ ┐
│ SHARE                                │
│ Share "Board games and snacks"       │
│ ▬▬▬                                  │
│ ┌──────────────────────────────────┐ │
│ │ https://spark.app/s/14bec6d5…    │ │
│ └──────────────────────────────────┘ │
│ [ Copy link ]   [ WhatsApp ]         │
│ [ More… ]  (native share sheet)      │
└──────────────────────────────────────┘
```
- "Copy link" turns into "Copied" for two seconds.
- "WhatsApp" opens `wa.me` with a ready message and the link.
- "More…" appears only where the browser has a native share sheet.
- After a host creates a Spark, they land on its page with this dialog already open and the heading "Your Spark is live".

### Public page `/join/<sparkId>` (no sign-in needed)
```
┌──────────────────────────────┐
│ ⚡ Spark                      │
│                              │
│ GAMING            in 2 h     │
│ Board games and snacks       │
│ ▬▬▬                          │
│ ┌──────────────────────────┐ │
│ │ ◷ Tomorrow 11:47 PM      │ │
│ │ ⌖ Dholi Pyau             │ │
│ │ ◉ hosted by Aarav        │ │
│ └──────────────────────────┘ │
│ Carrom, ludo and card games. │
│ ▬▬▬▬▬▬▬▬ 1 of 8 joined       │
│ ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐  │
│  The exact venue is shared   │
│  once you join.              │
│ └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘  │
│                              │
│ [        Join Spark        ] │
└──────────────────────────────┘
```
- **Signed in:** "Join Spark" opens the normal Spark page.
- **Signed out:** it goes to sign-in and returns to the Spark afterwards; "Continue as guest" is right there.
- **Gone:** cancelled or unknown Sparks show "This Spark isn't available", with a link to explore nearby. Ended Sparks show "This Spark has ended".
- **Privacy:** the public data never includes the exact venue, exact coordinates, members, or other people's names except the host's display name.

Light and dark follow the device, same as the rest of the app.

---

## 4. First-run onboarding

**Why:** the first minute decides whether someone grants location and returns. A short, skippable intro plus well-timed permission asks.

Shown once after someone's first sign-in (including guests), as a themed dialog. It can be replayed from **My Profile → How Spark works**. Completion is saved on the account, not just the device.

```
 ● ○ ○                                  Skip          ○ ● ○                                  Skip          ○ ○ ●                                  Skip
┌────────────────────────────┐        ┌────────────────────────────┐        ┌────────────────────────────┐
│ WELCOME                    │        │ HOW IT WORKS               │        │ BEFORE YOU START           │
│ Small meetups,             │        │ Join, then see the         │        │ Stay in the loop           │
│ close to you               │        │ exact place                │        │ ▬▬▬                        │
│ ▬▬▬                        │        │ ▬▬▬                        │        │ ┌────────────────────────┐ │
│      ◎  (pulsing pin       │        │ ① Browse the map           │        │ │ ⌖ Use my location      │ │
│      ╱ ╲  on a map)        │        │ ② Join, or ask the host    │        │ │ Find Sparks around you │ │
│ Find a study jam, a game   │        │ ③ The exact venue is       │        │ └────────────────────────┘ │
│ or a walk happening        │        │   shared only with people  │        │ ┌────────────────────────┐ │
│ nearby, or start your own. │        │   who join.                │        │ │ 🔔 Turn on reminders    │ │
│                            │        │                            │        │ │ Get a nudge before     │ │
│                            │        │                            │        │ └────────────────────────┘ │
│ [         Next         ]   │        │ [         Next         ]   │        │ Add Spark to your Home     │
│                            │        │ Back                       │        │ Screen (iPhone tip)        │
│                            │        │                            │        │ [      Get started     ]   │
└────────────────────────────┘        └────────────────────────────┘        └────────────────────────────┘
```

- **Step 3 buttons** run the real permission prompts only when tapped. Each shows its result inline ("Location on", "Notifications on", or "Blocked in your browser settings. You can change this later" for a denial). "Maybe later" is always possible; nothing blocks "Get started".
- **Install tip:** on iPhone Safari (not yet installed) it says "Tap Share, then Add to Home Screen, to get reminders." On Android Chrome it shows an **Install app** button when the browser offers it. Hidden when already installed.
- **Empty map:** the "No Sparks nearby" state gets a stronger call: "Be the first. Start a Spark here and share the link."
- Skip and Get started both mark onboarding done.

---

## 5. Data model

Migration `003_engagement.sql`:

| Change | Purpose |
|---|---|
| `messages (id, seq identity, spark_id → sparks ON DELETE CASCADE, user_id → users, body text 1..500, created_at)` + index `(spark_id, seq)` | chat |
| `reminders_sent (spark_id, user_id, kind, sent_at)`, primary key on the first three | send each reminder once |
| `users.notify_reminders boolean default true`, `users.notify_chat boolean default true` | settings |
| `users.onboarded_at timestamptz null` | onboarding done |

`notifications.type` gains `reminder_60`, `reminder_15`, `chat_message` (a plain text column, so no schema change). Inbox titles for these include the Spark title.

## 6. API

All under `/api` and signed-in unless noted.

| Method and path | Notes |
|---|---|
| `GET /sparks/:id/messages?after=<seq>&limit=` | members only; oldest first; hides blocked users |
| `POST /sparks/:id/messages` `{ body }` | members only; open window only; 15 per minute |
| `GET /sparks/:id/calendar.ics` | members only; includes venue and two alarms |
| `GET /public/sparks/:id` | **no sign-in**; safe fields only; 60 per minute per IP; 404 for cancelled |
| `GET /s/:id` (outside `/api`) | **no sign-in**; Open Graph page that redirects to `/join/:id` |
| `GET /me` | now also returns `notifyReminders`, `notifyChat`, `onboarded` |
| `PATCH /me` | now also accepts `notifyReminders`, `notifyChat`, `onboarded` |

Background job: `reminders` runs every minute next to the existing retention job (which also deletes chat messages 30 days after a Spark ends).

## 7. Web routes and screens

| Route | Screen |
|---|---|
| `/sparks/:id` | Details and Chat tabs, Share, Add to calendar |
| `/join/:id` | public Spark page (no sign-in) |
| `/profile` | notification switches, "How Spark works" |
| any signed-in route | onboarding dialog until completed |

## 8. Out of scope for this change
Alerts for new Sparks near me, ratings, waitlist and recurring Sparks, SMS/WhatsApp reminders, photos and push for chat when the app is closed on iPhone without installing, websockets, message reactions or attachments, translating the app.

## 9. How we will know it works
- Server: tests for membership rules, blocking, rate limits, windows, retention, reminder timing and de-duplication, calendar output, public data never containing the venue, and the share page's tags.
- Web: tests for each screen's states (empty, sending, failed, closed, signed out) and keyboard behaviour.
- Live: checked on a phone-sized and a desktop-sized browser, light and dark.

---

## 10. As built: differences from the design above

- **Chat cursor** is a per-message sequence number (`seq`), not a timestamp, so a message is never returned twice.
- **Chat polling** always does the first load even when the page starts hidden (for example opened in a background tab), then skips ticks while hidden, and catches up the moment the page is visible again.
- **Scrolling in chat** stops above the composer (and the tab bar on phones) so the newest message is never hidden under them.
- **Notification titles** for chat and reminders name the Spark; the Inbox builds the same text from the Spark's current title. Pushes carry a `url` (only paths inside the app are honoured) so a chat push opens the Chat tab.
- **Share links** need two settings when hosted: route `/s/*` to the API, and set `PUBLIC_ORIGIN` (for example `https://spark.example`) so previews use the real address. In development, Vite proxies `/s/<id>` to the API. The preview image is `web/public/og-spark.png`.
- **Public Spark page** reuses the sign-in card layout; a signed-out visitor who taps Join goes to sign-in (guest is offered) and returns to the Spark.
- **Profile**: the inbox link is labelled "Inbox" so it does not repeat the new Notifications card; "How Spark works" replays the tour without changing the account.
- **Onboarding** treats only an explicit `onboarded: false` as "not seen" (older accounts count as done). Skipping, finishing and closing the dialog all save it, and a failed save never keeps the dialog open.
- **Calendar file** works for the host and joined members, includes the exact venue, and marks cancelled Sparks `STATUS:CANCELLED`.
- **Data retention**: chat messages are deleted 30 days after a Spark ends, by the same daily job as the exact-location purge.
