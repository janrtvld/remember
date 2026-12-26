# Remember interaction review

The highest priority was making the app honor the user's last action. A denied copy showed success, an adjacent date could steal a click, and pressing Escape during a drag could save a new order. The next priority was keeping frequently used controls stable and fast.

This review covers the 22 specialist skills listed by `ask-emil`. The router is separate. The checks used synthetic data in the local renderer, the interactive website preview, and an isolated Swift CLI fixture.

## Input and recovery

| Skill | Finding and decision |
| --- | --- |
| `break-ui` | Clicking two pixels inside the right edge of December 25 selected December 26. Limited the extra target area in both [calendars](../apps/web/components/DayCalendarPicker.tsx) to half the gap. Repeating the click selected December 25 in both. Also tried a long Space name with emoji and CJK characters. |
| `apple-design` | [Search](../apps/web/components/RememberSearchDialog.tsx) preserves a collapsed sidebar and returns focus to the Agent draft on Escape. Arrow navigation keeps the selected item visible. Wrapping to the last result and pressing Enter opened the matching timeline item. |
| `interrupt-ui` | Reopening search after 25 ms restored the old query. Removed the delayed reset. Each opening now starts empty. Quick switch reversals, menu dismissal, and a double press on Transcript also settled in the requested state. |
| `gestures` | A 21 px move now moves the [Space](../apps/web/components/Sidebar.tsx) 21 px. Escape restores the original order. Dropping updates the order without opening a page. Option + Arrow still reorders by keyboard. |
| `ask-sonner` | A rejected copy now shows one error at the top center of the content pane. A successful retry clears it. An injected Agent reply failure appeared once and stayed gone after navigating away and back. |
| `learn-taste` | Keep one continuous Agent conversation. A failed reply leaves room for the next message. Keep the agreed Last conversation entry and omit a redo control. Reserve a retry action for a recoverable loading failure. |
| `write-swift` | Removed forced JSON writes, casts and error unwraps in the [CLI](../apps/desktop/native/remember-cli.swift). Status and usage output matched the original byte for byte. A missing database produced a readable error. |

## Movement and layout

| Skill | Finding and decision |
| --- | --- |
| `review-animations` | Only the switch background was transitioning. The thumb used CSS translate while the transition targeted transform. The [switch](../apps/web/ui/Switch.tsx) now transitions both properties in sync for pointer input. |
| `animation-vocabulary` | Distinguished the individual CSS properties scale and translate from transform. Applied the correct property names to press feedback, panels, and disclosure transitions. |
| `remove-animations` | Dropped the entrance effect on shortcut search, scaling on long navigation rows, and transitions between frequently used Day and Conversation tabs. Selection is immediate. |
| `find-animation-opportunities` | Copy confirmation benefits from a brief change at the point of interaction. Search result highlighting and project bars should remain immediate so users can scan them while navigating. |
| `animate` | [CopyIcon](../apps/web/ui/CopyIcon.tsx) crossfades the checkmark in place over 100 ms after the clipboard accepts the text. Repeated copies restart the reset timer. Reduced motion skips the transition. |
| `improve-animations` | Gave shared menus a 150 ms ease-out from their anchored edge. Checked that reduced motion disables the menu and switch transitions and that keyboard toggles still work. |
| `animation-performance` | Space dragging measures row spacing once at pickup. Pointer moves translate the captured row directly. Siblings update when the destination changes. This removes per-move layout reads and React list sorting. No frame-rate claim was measured. |
| `fix-layout-shift` | Both restart controls grew by 16 px. [PendingLabel](../apps/web/ui/Spinner.tsx) keeps the label in the layout and overlays the spinner. Measured width change is now 0 px in both controls. |
| `choreograph` | Preserved the [landing sequence](../apps/site/components/landing/design-decisions.md). The copy enters in stages, the preview follows, and reduced motion and return visits skip the introduction. |

## Product and platform fit

| Skill | Finding and decision |
| --- | --- |
| `ui-research` | Compared the [interactive preview](../apps/site/components/LocalAppPreview.tsx) with [My Day](../apps/web/components/DayView.tsx). Replaced Attention with Project time in English and Dutch. Show tracked time and project estimates separately. |
| `emil-design-eng` | A 4% minimum exaggerated small shares. Two six-minute projects in a four-hour estimate now each occupy 2.5%. The four measured preview bars total 100%. |
| `mobile-native` | Expanded the GitHub link's hit width from 34 to 44 px without moving Download. Checked both edges and page width in English and Dutch at 320, 390, 540, 768 and 1120 px. Limited hover styling to devices with a fine pointer and hover support. |
| `pick-ui-library` | Kept Headless UI for focus and keyboard control, Sonner for notices, and CSS for small state changes. The fixes did not require a new dependency. |
| `prototype` | Used the existing interactive preview to exercise calendar selection, Timeline and Agent. The production renderer already defines the desired behavior, so there is no design choice requiring a separate variant picker. |
| `animate-expo` | Remember uses an Electron renderer and Swift helpers. There is no Expo target here. Apply the interruption and reduced-motion checks to the browser controls and leave native animation packages out. |

## Verification limits

The renderer checks ran in Chromium. Touch checks used emulated viewports. The restart check held the sample update request open. These checks do not exercise a signed installer, a physical phone, live capture, an AI provider, or a packaged Electron session. The standalone Swift checks covered database reads and JSON output, leaving live processing integration untested.
