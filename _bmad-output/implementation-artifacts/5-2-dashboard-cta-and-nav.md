---
baseline_commit: 33d529fc2d16bb3d2c8ea94e2a7b0ee600071b9c
---
# Story 5.2: Dashboard CTA + Latest Insights section + nav

Status: review

## Story
As a user, I want Discuss as the primary action and Insights visible, so the system steers me toward conversation-driven knowledge growth (FR-20/21/22).

## Acceptance Criteria
1. Discuss with Agent is the primary dashboard CTA; quick-actions follow FR-20 priority (Discuss, Decision Check, Record, Review, Journal, Skills).
2. A Latest Insights section renders d.latestInsights (title/status/source/confidence/related skills) with an empty state + New-insight link (FR-21).
3. Nav includes Discuss + Insights (FR-22). Existing cockpit sections unchanged.
4. tsc 0; full suite green; build clean.

## Tasks / Subtasks
- [x] Primary Discuss CTA + reordered Quick Actions in app/page.tsx.
- [x] Latest Insights section in app/page.tsx.
- [x] Nav: add Discuss + Insights links.
- [x] tests/ui/nav.test.tsx; verify + commit.

## Dev Agent Record
### Agent Model Used
claude-opus-4-8 (bmad-dev-story)
### Completion Notes List
- app/page.tsx: hero Discuss CTA, Quick Actions reordered (FR-20), Latest Insights section (FR-21).
- Nav.tsx: Discuss + Insights links (FR-22).
- Nav test asserts the two links. suite 236/236; build clean.
### File List
- M app/page.tsx
- M app/components/Nav.tsx
- A tests/ui/nav.test.tsx
