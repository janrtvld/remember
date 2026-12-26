---
name: remember-ui-decisions
description: Design and check Remember screens, controls, navigation, and product previews.
---

# Remember UI

Look at the current interaction and the nearest shared component. For a precise request, change just that behavior. For an open-ended request, pick a short user journey and judge whether it gets easier. If the user supplies a reference, compare the relevant states where access allows. A screenshot establishes appearance only.

- Reuse the surrounding header, spacing, and compact controls. Default to the small button size, system font, slate neutrals, blue accents, and solid red for destructive primary actions.
- Keep one recording flow. Use ordinary chat messages when a reply is enough. Prefer flat layouts, brief copy in the current language, and accessible names for icon controls.
- Preserve alignment as data loads and actions appear. Make hover actions keyboard accessible. Keep essential consequences visible.
- Use real components and sample data in previews. Keep explorations separate from the accepted design.

In the browser, try the affected path before and after the change. Inspect the result, including transitions or narrow layouts that could break. For example, send a chat message, watch the reply arrive, and follow up. Use realistic sample data and distinguish fixture responses from live model quality. Use a focused native check only for behavior the browser cannot exercise.
