# Spark UI Redesign — Design Spec

Date: 2026-11-10
Author: Saurav Chaudhary (with Claude)
Status: Design approved section by section in chat; awaiting spec review
Scope: `web/` only. No server or API changes.

## 1. Goal

Replace the current plain UI with a premium, modern, **map-first** interface that works equally well on **desktop and mobile**, with **expressive but purposeful motion**, in a warm **Ink & Ember** identity that follows the device's light/dark setting.

Non-goals: new product features (no profile, chat, "my Sparks" tab), server changes, a manual theme toggle, map clustering, translations, offline maps.

## 2. Decisions (all confirmed with the owner)

| Area | Decision |
|---|---|
| Layout direction | **Map-first**: the map is the home screen; list/detail/forms sit on top of it |
| Platforms | Desktop, tablet and phone are all first-class |
| Theme | Light + **automatic dark** (`prefers-color-scheme`); no manual toggle |
| Identity | **Ink & Ember**: warm paper / charcoal neutrals, ember-orange accent |
| Motion | **Expressive but purposeful**; every animation explains a state change; honours reduced motion |
| Motion engine | `motion` (Framer Motion) for gestures/springs/layout/exit; plain CSS for pulses, shimmer, pin drop |
| Styling | Design tokens (CSS variables) + hand-written CSS; small in-house component set |
| Modals | `@radix-ui/react-dialog` for Dialog/Drawer only (focus trap, Escape, ARIA) |
| Icons | Custom inline SVG icon set (no emoji in the UI) |
| Font | Inter Variable, self-hosted via `@fontsource-variable/inter` (Latin subset, `font-display: swap`) |
| Map tiles | CARTO Positron (light) / Dark Matter (dark), configured by env; OSM standard tiles only as a development fallback |

## 3. Responsive layout model

Breakpoints: **phone** < 720 px, **tablet** 720–1099 px, **desktop** ≥ 1100 px.

- The map is always mounted and fills the viewport. Routes render overlays on top of it (see section 8).
- **Desktop / tablet:** a floating glass **side panel** on the left (400 px desktop, 340 px tablet) holds search, category chips and the Spark list. A Spark's detail replaces the panel content (← back). Top-right floating cluster: notifications bell (with unread badge), user menu, "Create Spark" button. Create opens as a centred dialog (≈ 480 px) over a dimmed, blurred map. Inbox opens as a right-side drawer.
- **Phone:** floating search pill + chips at the top; a draggable **bottom sheet** with three snap points (**peek 112 px, half 52 % of viewport height, full 92 %**) holds the list; a Spark's detail grows the sheet to full height. A floating pill **tab bar** (Explore, Create, Inbox). Create and Inbox are full-screen pages.
- Layout is done in CSS. One `useBreakpoint()` hook (matchMedia) only selects *behaviour* (side panel vs sheet).
- Use `dvh` units and `env(safe-area-inset-*)` so iOS Safari toolbars and notches never overlap controls.

## 4. Design tokens

### 4.1 Colour — light

| Token | Value | Use |
|---|---|---|
| `--bg` | `#F6F2EC` | page / map surround |
| `--surface` | `#FFFDFA` | cards, panels |
| `--surface-2` | `#EEE8DF` | inputs, chips, tracks |
| `--border` | `#E3DACD` | hairlines |
| `--text` | `#1A1715` | primary text |
| `--muted` | `#6F675E` | secondary text |
| `--primary` | `#C8431B` | ember accent, links, focus ring |
| `--primary-fill` | `linear-gradient(135deg,#CF4620,#B8380F)` | primary buttons (white text ≥ 4.5:1 on both stops) |
| `--on-primary` | `#FFFFFF` | text on primary |
| `--accent-text` | `#B4380F` | countdown/urgency text |
| `--accent-soft` | `#FBE6DC` | countdown chip fill, selected row |
| `--ok` | `#3F8060` | joined / live |
| `--danger` | `#B4332A` | destructive |

### 4.2 Colour — dark (automatic)

`--bg #0F0D0C`, `--surface #181513`, `--surface-2 #221E1B`, `--border #2D2824`, `--text #F4EEE6`, `--muted #A39A90`, `--primary #F26A3D`, `--primary-fill linear-gradient(135deg,#FF8A5B,#F2542D)`, `--on-primary #1A0B05`, `--accent-text #FF9A70`, `--accent-soft #3A1B10`, `--ok #66C08E`, `--danger #F08A82`.

### 4.3 Category colours (muted, sophisticated)

| Category | Light | Dark |
|---|---|---|
| Fitness | `#D9772B` | `#F09A4F` |
| Study | `#4F6FA8` | `#7B97CE` |
| Co-work | `#3E8E8A` | `#6CC0BB` |
| Hobby | `#B5567E` | `#E08AAE` |
| Gaming | `#7C68B8` | `#A895DC` |
| Volunteer | `#5E9370` | `#86C79A` |

Category tints are produced with `color-mix(in srgb, var(--cat) 16%, var(--surface))`. Status is never colour-only (icon + label).

### 4.4 Type, shape, spacing, elevation

- **Type:** Inter Variable; scale 12 / 14 / 16 / 18 / 22 / 28 / 36 px; weights 400 / 600 / 700 / 800; headings `letter-spacing: -0.01em` to `-0.02em`; tabular numbers for counts and times.
- **Radii:** 8 (inputs) · 12 (buttons, cards) · 20 (sheets, dialogs) · 999 (pills).
- **Spacing:** 4 px grid (4 · 8 · 12 · 16 · 24 · 32 · 48). Touch targets ≥ 44 × 44 px.
- **Elevation:** three shadow levels (rest / floating / overlay), heavier in dark. Floating UI over the map uses a glass surface (`backdrop-filter: blur(14px)` on a translucent `--surface`); where `backdrop-filter` is unsupported or `prefers-reduced-transparency` is set, use the opaque `--surface`.
- **Focus:** 2 px `--primary` ring with 2 px offset on every interactive element.

## 5. Motion

- **Easing:** `--ease-out: cubic-bezier(.2,.8,.2,1)`. **Durations:** 120 ms (hover/press), 200 ms (state change), 320 ms (sheet/panel/dialog/drawer).
- **Springs (motion):** sheet `{ stiffness: 380, damping: 36, mass: 1 }`; panel/dialog/drawer `{ stiffness: 420, damping: 38 }`. Presets live in `lib/motion.ts`.
- **Choreography**

| Moment | Effect | Engine |
|---|---|---|
| List loads / filter changes | Pins drop onto the map; rows stagger up (45 ms apart, cap 8 rows) | CSS keyframes |
| Phone sheet | Drag between snap points with velocity-aware snapping; releases with a spring; only the handle/header starts a drag so the map and the list still scroll | motion `drag="y"` |
| Open a Spark | Map `flyTo`s the (fuzzed) pin; the list row morphs into the detail header (shared element); a 500 m translucent circle shows the approximate area | motion `layoutId` + Leaflet |
| Join | Button press; capacity segment fills one step; short ember burst; the locked venue card unlocks and flips to the venue text | motion + CSS |
| Countdown / live | "in 42 min" chip glows softly; live dot pings; the user's location dot pulses | CSS |
| Dialogs / drawers | Scale-in with dimmed, blurred map; drawer slides with a spring; exit animations on close | motion `AnimatePresence` |

- **Reduced motion:** `MotionConfig reducedMotion="user"` plus `@media (prefers-reduced-motion: reduce)`: movement becomes ≤ 120 ms opacity fades; pulses, shimmers and the pin drop stop; `flyTo` becomes an instant `setView`.
- **Performance rules:** animate only `transform` and `opacity`; no layout-thrashing properties.

## 6. Screens

All screens keep their URLs. Behaviour that already exists and was reviewed is **preserved** (section 10).

- **Browse `/`** — list + map as in section 3; category chips (All + 6 categories); location handling unchanged (geolocation, area picker when denied or outside Bengaluru).
- **Spark detail `/sparks/:id`** — header (category chip, countdown chip, title, when/where/host), capacity segments ("3 of 6 joined"), description, **venue card** (locked card "The exact venue is shared once you join" → venue text after joining; **no map link** — the exact point is a neighbourhood centroid today), sticky **JoinBar** (Join / Request to join / Leave / Withdraw / state messages), overflow menu (Report, Block host), **host panel** (edit venue, accept/decline requests, remove members, cancel Spark).
- **Create `/create`** — dialog (desktop/tablet) or full-screen (phone): title, category chips, area, exact venue, start time, duration, capacity stepper, join-mode segmented control, description; sticky primary button.
- **Sign-in `/login`** — centred glass card over a blurred map: phone (+91 prefix) → 6-digit code boxes → display name for new users. After sign-in the user returns to the page they came from.
- **Inbox `/inbox`** — drawer (desktop/tablet) or page (phone): notifications with Spark links, read/unread distinction, push opt-in states (enable, denied, unavailable, install hint).
- **Admin `/admin`** — report queue in the same design language (page).

## 7. Map

- Leaflet inside `MapCanvas`, mounted once by `AppShell`.
- **Pins:** `divIcon` markup — white disc, category-coloured ring, category SVG glyph; selected pin is larger with a pulsing ring. Positions are the server's fuzzed coordinates only.
- **Tiles:** `lib/mapStyle.ts` reads `VITE_MAP_TILES_LIGHT`, `VITE_MAP_TILES_DARK` and `VITE_MAP_ATTRIBUTION`; it switches tile layer when the colour scheme changes. When the variables are unset and `import.meta.env.DEV` is true it falls back to OpenStreetMap standard tiles (development only); in a production build without them the map renders without tiles and logs one clear console error. The exact CARTO URL format (including the free API key) must be taken from CARTO's current documentation at implementation time, and CARTO's commercial terms must be confirmed before launch (documented in the README launch checklist).
- Attribution always visible (© OpenStreetMap contributors © CARTO).

## 8. Architecture (`web/src`)

```
styles/     tokens.css · base.css · motion.css
design/     Button · Chip · Badge · CapacityBar · Avatar · Segmented · Field · Sheet · Dialog · Drawer · Toast · Skeleton · Icon
            (each: Component.tsx + Component.css + Component.test.tsx)
features/
  shell/    AppShell · SidePanel · TabBar · TopActions
  map/      MapCanvas · SparkPin · UserDot · mapStyle
  sparks/   SparkList · SparkRow · SparkDetail · JoinBar · VenueCard · HostPanel · CreateSparkForm · hooks (useNearbySparks, useSpark)
  auth/     SignInCard · RequireAuth
  inbox/    InboxPanel · push helpers (existing push.ts / pushPayload.ts move here unchanged)
  admin/    AdminReports
lib/        api.ts · format.ts · geo.ts · useBreakpoint · useColorScheme · motion.ts
```

- **Persistent map:** `AppShell` is a layout route that renders `MapCanvas` and an `<Outlet/>`; child routes render into the side panel, sheet, dialog or drawer, so the map keeps its state and can animate between selections.
- **Data layer unchanged:** `api.ts`, auth context, push modules and server contracts are reused. Fetching logic currently inside `Browse` and `SparkDetail` (stale-response guards, busy guard, join-window helpers, outside-Bengaluru handling) moves into hooks with their tests ported.
- **Icons:** about 25 hand-authored 24 px stroke icons (`currentColor`): search, plus, bell, user, close, chevron-left, chevron-down, map-pin, lock, clock, users, check, more, bolt (logo), alert, info, compass, plus six category glyphs (book-open, dumbbell, laptop, guitar, gamepad, hand-heart). Emoji are not used in the UI.
- **Bundle:** `motion` loaded through `LazyMotion` (`domMax` for drag); `AdminReports` and the Create form are route-level lazy chunks. Phase 1 records a baseline bundle size; the target is initial JS ≤ 250 KB gzip (excluding map tiles).

## 9. Accessibility

- WCAG AA contrast in both themes (primary-fill stops verified ≥ 4.5:1 with white; dark `--on-primary` on `#F26A3D`/`#FF8A5B` ≥ 4.5:1 — verified in the tokens test).
- Dialog/Drawer via Radix (focus trap, Escape, `aria-modal`); the phone sheet is a non-modal `region` with a handle button that toggles snap points (keyboard accessible); route changes move focus to the panel heading.
- Status is never colour-only; live-region announcements for join/leave results and errors (`role="status"` / `role="alert"`).
- Every pin has a list counterpart, so the map is never the only way to reach a Spark.
- Reduced motion and reduced transparency respected (sections 4.4 and 5).

## 10. Behaviour that must not regress

Privacy: the exact venue is shown only to the host and joined members; no exact coordinates in the UI. Join window helpers (`isJoinOpen`: start + 15 min; `isHostPanelOpen`: until end) and the server's 410 messages surfaced. Stale-response guards on list and detail; busy guard on every action; failed-save keeps the editor open; block flow with confirmation and `Host blocked.` status. Outside-Bengaluru and denied-location handling with the area picker. Push UX: install hint when unsupported, VAPID-key prefetch before the permission prompt, denied/unavailable/failure messages, stale-subscription replacement. OTP flow: `name_required` keeps the code valid; session-start failure message. Network failures surface as `ApiError(0, 'network_error')` messages.

## 11. Testing and quality gates

- Component tests for every primitive (Testing Library); ported behaviour tests for Browse, SparkDetail, Create, Inbox, push and auth; the existing 82 web tests' intent must be preserved.
- Playwright at **phone (390 × 844), tablet (820 × 1180), desktop (1440 × 900)**, light and dark: the happy path (create → browse → join → venue visible → host inbox) at all three sizes, plus screenshots of the key screens (tiles stubbed with a flat image so screenshots are stable).
- `@axe-core/playwright` on Browse, detail, create, sign-in and inbox in both themes: zero serious or critical violations.
- A reduced-motion test (`reducedMotion: 'reduce'`): no transform animations running; `flyTo` instant.
- A token test asserting the contrast ratios in 4.1–4.2.
- Build prints a bundle-size report; the plan's final task compares it with the baseline and the 250 KB target.

## 12. Delivery plan

Branch `ui-redesign` cut from `build/spark-beta` after the unfinished server fixes are resolved. Phases (the app works after each):

1. Tokens, fonts, icon set, primitives (Button, Chip, Badge, CapacityBar, Avatar, Segmented, Field, Skeleton, Toast), motion presets; bundle baseline.
2. AppShell, MapCanvas (themed tiles, pins), SidePanel, phone Sheet, Browse list and filters.
3. Spark detail: header, VenueCard, JoinBar, HostPanel, shared-element transition, report/block menu.
4. Create dialog/page, sign-in card, inbox drawer/page, admin page; remove the old components and `styles.css`.
5. Polish: motion tuning, accessibility and performance pass, three-viewport e2e, screenshots.

## 13. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Sheet drag fights map pan / list scroll | Drag only from handle and header; list scrolls only at the full snap point; covered by a gesture test |
| `backdrop-filter` cost on low-end Android | Opaque fallback via `@supports` and `prefers-reduced-transparency`; tested on a throttled profile |
| iOS Safari viewport units and toolbars | `dvh` + safe-area insets; checked in a WebKit Playwright project |
| CARTO terms / key | Provider is env-configured; terms confirmation is a launch-checklist item; OSM fallback only in dev |
| Visual regressions while replacing screens | Behaviour tests ported first; screenshots reviewed per phase |
| Bundle growth (Leaflet + motion + Radix + fonts) | Lazy chunks, `LazyMotion`, Latin-only font subset, baseline and target tracked |

## 14. Related work not included here

The server hardening from the final branch review (production-config guard, push-endpoint allow-list, parallel push fan-out) is separate; the redesign's removal of the "Open on map" link and the 500 m approximate-area circle already cover the web-side items from that review.
