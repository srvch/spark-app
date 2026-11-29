# Spark mobile: go-live brief (draft)

Status: draft for discussion. Edit the list and the decisions at the bottom, then hand this file to the agent.

## Top 10 for go-live

1. **Browse, final design.** Keep the current look: location pill, bell, "Find your next Spark" heading, search with filter, category chips with illustrations, "Starting soon" featured card, compact rows, floating dark tab bar.
2. **Browse filters, working.** Search, category chips and the time window (now, today, this weekend) filter the list. Filter state survives returning from a Spark. No map.
3. **Spark detail, complete.** Current layout (hero, facts, host, About / Members / Venue tabs, bottom action bar). Members tab shows names and status, which needs a server change so members can see the list. Join, leave, waitlist and request flows tested end to end.
4. **Create Spark, complete.** Current form, with the Start time page (next 24 hours only). Validation messages, error states, and success navigation to the new Spark.
5. **Chat, complete.** Current design, plus message report, unread count on the Chat button, and a clear closed state.
6. **Push notifications.** Register the Expo push token, send reminders before a Spark starts and chat alerts, and respect the user's notification settings. The server already supports web push; this adds the mobile path.
7. **Sign-in and onboarding.** Phone, code, name flow kept as it is, plus resend-code timer, clear error text, and a short 2-to-3 screen first-run intro.
8. **Profile and settings.** Notification toggles, Feedback (request a feature / report a bug), sign out, and delete account (required by both stores).
9. **Inbox.** Real notification list with unread state, replacing the placeholder. Tapping a notification opens the Spark or chat.
10. **Store readiness.** App icon and splash, permission text, privacy policy and terms links, production API URL, EAS builds for iOS and Android, and basic crash reporting.

## Design rules (keep the current design)

- Colours: primary green `#0E8C6A`, page background `#F4F6F3`, surface `#FFFFFF`, chip grey `#EEF3F0`, ink `#0E1714`, muted `#6B7A72`, accent orange `#E0643A` for "soon" and warnings, danger `#B3261E`.
- Shape: cards 22–28px radius, pills for chips, 56px primary buttons. Touch targets at least 44px.
- Type: system font, 30px bold for screen titles, 12px uppercase labels in green or grey.
- Motion: subtle press scale (0.98) and standard transitions. No new animation styles.
- Do not add new brand colours, illustrations, or emoji.

## Working rules for the agent

- Keep the existing React Navigation setup unless the decision below says otherwise.
- Every new screen gets loading, empty and error states.
- Use the existing `api` helper and session; do not add new auth flows.
- Run the type check and the existing tests after each part. Report what you verified and what you could not.
- Do not commit or push. Leave changes in the working tree.

## Decisions needed before the agent starts

1. **Navigation:** keep React Navigation (current code), or move to Expo Router as the project's AGENTS.md asks? Moving is a larger change.
2. **Members visibility:** should all joined members see each other's names, or only the host?
3. **Notifications:** which types ship at launch: Spark reminders, chat alerts, joins and requests?
4. **Android:** build both platforms for launch, or iOS first?
