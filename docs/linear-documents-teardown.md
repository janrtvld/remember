# Linear Documents teardown vs Remember Spaces

Observed 2026-12-04, the day after Linear shipped **Linear Documents** (changelog 2026-12-03, launch post linear.app/now/documents). Sources: hands-on use of Linear web with a synthetic sandbox project, Linear's help docs and changelog, and Remember's code plus the browser renderer at `localhost:3000`. Anything marked "unconfirmed" was not observed directly.

## 1. What Linear actually shipped

Linear did not turn Projects into a wiki. Documents became a first-class object that can live in one of six places, and the product gives each place one obvious "home":

| Home | Where it shows | Purpose |
| --- | --- | --- |
| Private (My documents) | Sidebar → Documents → My documents | Drafts, private by default |
| Project / initiative | Project Overview → Resources | Specs, decisions, research |
| Team | Team home → Overview (pinned, resources sections) and Documents tab | Team processes and reference |
| Workspace | Workspace Home → Overview and Documents tab | Handbook, policies, onboarding |
| Issue / cycle | Issue menu → Create document | Supporting work |
| Parent document | "Pages" section on the parent | Nested research, up to 5 levels |

Intended lifecycle (launch post): start a private draft → move it into a project as a spec → team processes go to the team home → company policy goes to Workspace Home. One **Move to** picker handles every transition.

## 2. Linear UX, observed

**Navigation and IA**
- The sidebar stays flat: Inbox, My issues, **Documents**, Agent / Workspace: Home, Projects, Views, Automations. Documents is a top-level personal entry, with Recent / My documents / Shared with me tabs, a pinned-documents strip, and a table (Name, Visibility, Last activity) grouped by month.
- Workspace Home and Team home share one template: icon, title, "Add a description…", Overview / Documents tabs (team also has Automations), **Pinned documents** shown as cards, **Resources** with user-defined sections ("Add section"), and **Recently updated** as a table (Name, Created, Last edited, Owner). The empty state uses illustrated doc cards ("Security policy", "Company handbook", "Mission and values") and a single "Create document" button.
- The project overview puts docs under **Resources**, between the header and the project update. Only top-level docs are listed; children collapse behind a count (`Spec 1 ▸`) and expand into an indented tree.

**Creating documents**
- "+ → Add document or link → Document" opens a new doc immediately: no dialog, no template picker in an empty workspace. The title is placeholder text; the URL starts as `untitled-<id>` and becomes `<title-slug>-<id>` once you type a title. The id is stable and the slug cosmetic.
- Shortcut `N then D` creates a document; `N then P` creates a project.

**Editor**
- A prose-first Markdown editor. Markdown shortcuts work (`## `, `- `).
- The slash menu lists headings 1–3, bulleted/numbered list, checklist, insert media, attach files, blockquote, callout, collapsible section, code block, table, divider, date, diagram, LaTeX math. "Page" is searchable (`/page`) but not listed. Every item shows its keyboard shortcut.
- The selection toolbar holds text style, B/I/S/U, link, quote, collapsible, code, list, then three actions: **Create issue from selection** (⌘⇧O), **Add to chat** (⌘J, which sends the selection to Linear Agent), and **Comment**.
- A table-of-contents rail sits in the left gutter; its dashes mirror the headings.
- The metadata line under the title reads avatar + "Updated just now" (or "Created just now"). On a child page it adds "In <parent>". `Escape` from a child page returns to the parent.

**Nested pages**
- Create via "Add page" (appears beside the title on hover), `/page`, or the menu item "Add document page". The new child appears in two places: a **Pages** section above the parent's body (collapsible), and an inline page chip where the cursor was. Both update live when the child is renamed.
- In the breadcrumb, the current doc gets a chevron that opens the page tree. On a child page the breadcrumb shows project › child, skipping the parent; the parent is shown in the metadata line instead.
- New children inherit the parent's owner and sharing.

**Document menu (…)**
Move to (⇧P) · Remove from parent document · Add document page · Rename (⇧R) · Duplicate · Share · Owner · Copy (URL, title, title as link, **content as Markdown**) · Add to · Favorite · Remind me · Show document history · Show author names (⇧A) · Save as template · Download (Markdown, PDF) · Delete.

The **Move to** picker offers a filter field, Suggested (recent docs and teams), Private ("Only visible to you"), Workspace, then drill-ins for Parent document, Team, Project, Initiative and Issue.

**Sharing**
A popover, not a dialog: Add people… / People with access (Owner) / General access ("Teams in <project>", with **Edit / Comment / View**) / a location switcher / Copy link. Access follows the container by default.

**Comments**
Select text → Comment. The draft box opens under the selection and the text turns yellow. Once posted, the thread moves into the right margin, lined up with the text, with Resolve ✓, Add reaction and a … menu. Return inserts a newline; posting needs the send button.

**Linear Agent inside a document**
- The Agent button in the bottom-right opens a floating chat with the **current doc pre-attached as context**. ⌘J or "Add to chat" does the same from a selection.
- The agent narrates its work: "I'll read the spec first…", "Looked at document", "Adding decisions…". It then writes directly into the live doc; there is no proposal step.
- The result card shows "Worked for 12 seconds", "Edited document" with chips for the doc and project, an **Undo** button and a **Highlight changes** toggle. In my test, Undo and Highlight disappeared from the card once I made my own activity in the doc. I could not see the highlight in the editor itself (unconfirmed); it was clearly visible in history.
- The agent's edit matched the doc's tone and reused its terms ("revision check").

**Version history**
- A modal with a version preview on the left; changed blocks are shaded blue. Below the preview: **Highlight changes** toggle, a change navigator ("1 of 2" ↑↓), and **Restore version**.
- The timeline on the right is grouped by day. Agent versions read **"<person> via Linear"** with a double avatar. Human edits are coalesced into time-stamped checkpoints.

## 3. Linear agent surface (MCP), verified hands-on

Endpoints: `https://mcp.linear.app/mcp` (read-write) and `/mcp/readonly`. Auth is OAuth 2.1 with dynamic client registration, or a Bearer API key / app actor. New on Dec 3: the connection can be **restricted to selected teams**. The server ships usage instructions with the tools: human-readable references instead of ids, "save_* creates or updates", "use patch for part of a long document", silent vs notifying mentions, and "put agent detail in a collapsible Agent notes section".

**Document tools (from the live server)**
- `get_document(id | slug)` returns the Markdown `content` plus metadata: `parentDocument`, `subDocuments`, project/team/issue/initiative, `private`, `workspace`, `sharedWith`, `creator`, `updatedBy`, `slugId`. There is **no revision or version field**.
- `list_documents(query, projectId, teamId, initiativeId, parentDocument, private, workspace, creatorId, createdAt, updatedAt (ISO or duration such as -P1D), orderBy, fields[], limit≤250, cursor, includeArchived)`. `query` searches titles **and content**, accepts natural language and ranks by relevance. "What happens when the connection drops while editing" found the spec. `fields[]` lets an agent request only the fields it needs.
- `save_document(id?, title, content | patch, project|issue|initiative|cycle|team, parentDocument, position{first|last|before|after page}, workspace, private, icon, color, createdAt/updatedAt for imports)`.
  - The same call creates, edits, re-parents, reorders pages, and moves a doc to a project, team, workspace or private.
  - `patch` holds up to 50 ops, applied in order and atomically: `replace` (optional `replace_all`), `insert_before`, `insert_after`, `prepend`, `append`, `replace_range(from, to)`.
- Related: `share_document` / `unshare_document` (edit/comment/view, general and workspace access, optionally cascading to pages); `list_home_resources`, `save_home_pin` (pinned/"key" documents), `save_home_section`, `delete_home_resource` for team and workspace homes; `list_comments` / `save_comment` on documents (inline comments return `quotedText`, agent comments `onBehalfOf`); `list_templates` / `get_template`.

**Markdown round-trip**
Linear's extensions survive the round trip as tags:
- Inline comment anchors: `<linear-comment id resolved>…</linear-comment>`.
- Subpage chips: `<document id label href />`.
- Mentions: `<user id />`.
- Dates: `<linear-date>`.
- Highlights: `<linear-highlight color>`.
- Callouts: GitHub alerts (`> [!NOTE]`).
- Collapsible sections: `>>> Title … >>>`.
- Math: `math` fences.

An agent can read a doc and write it back without losing structure. Editing the text inside a commented passage kept the comment anchored.

**Write behaviour observed**
- **Create a child:** `parentDocument` + `position: first` placed the page first in the parent's Pages list, with its icon. It did *not* add an inline chip to the parent's body, unlike `/page` in the editor.
- **Multi-op patch:** a replace inside the commented sentence, an `insert_after` and an `append` all applied in one save.
- **Failed patch:** a non-unique anchor aborted the whole save: "Patch failed, nothing was saved. Operation 2 (replace): `old_string` matches 4 locations", followed by each match with surrounding context and a suggested fix. This is a very good agent error.
- **Concurrency:** there is **none**. A full-`content` save from a stale copy silently dropped a newer edit, with no warning, and there is no expected-revision parameter. Patches are safer only because their anchors must still exist.
- **Attribution:** MCP edits appear in history and in `updatedBy` as plain **"<person>"**, with no "via Claude". The in-app agent's version read "<person> via Linear" at first, but showed only "<person>" after I commented a minute later. Checkpoints appear to merge nearby edits (inferred).
- **History diff** works at **word level** (a single inserted word is highlighted), with added blocks shaded.
- **Large responses:** write responses truncate long `content` ("…truncated, use get_document").

Automations (formerly Loops) can run when **a document's content changes**. Dry runs preview what an automation would change before it changes anything; run history keeps per-run summaries.

## 4. Side by side

| Area | Linear Documents | Remember Spaces today | Verdict |
| --- | --- | --- | --- |
| Containers | Private / project / team / workspace / issue; one home each | Personal (default) + local Spaces; category folders inside (projects, decisions, research, people, processes, concepts) | Different model, and ours fits a single person. Keep it. |
| Space home | Icon, title, description; pinned cards; Resources sections; Recently updated table | Icon, title; category cards **with counts**; Recent list; Suggestions link | Add pinning. Linear shows no counts; consider dropping ours. |
| Hierarchy | Arbitrary parent doc, 5 levels; "Pages" section + inline chip; tree in breadcrumb chevron | Slug-path hierarchy; parent must be in the same category; subpages listed above the body | Close. We lack the inline chip, the breadcrumb tree and re-parenting. |
| Moving | One **Move to** picker for every destination | Only whole project trees between Spaces; no move within a Space; slug never changes | **Gap.** We need re-parent and move for single pages. |
| Identity / URL | Stable id + cosmetic title slug | `(spaceId, slug)`; the slug is the identity and comes from the first title | **Gap** for rename and move. Retitling leaves a stale slug and moving changes identity. |
| Editor blocks | Slash menu, ~18 blocks, callout, collapsible, date, diagram, math, files | TipTap StarterKit + tables; no slash menu | Gap. Add a slash menu, callout and collapsible first. |
| Selection actions | Create issue · Add to chat · Comment | None | Add **"Ask agent about selection"**: the highest-value item for us. |
| Metadata line | "Updated 3m ago" + author avatar, "In <parent>" | None on the page | Add: cheap, and builds trust. |
| TOC | Left gutter rail | None | Nice to have. |
| Comments | Inline, threaded, resolve, reactions | None | Lower priority for a single-user product; could double as notes to agents. |
| Sharing | Edit / Comment / View popover | None (by design: local, no accounts) | Not applicable. |
| Agent edit in app | Floating chat, doc pre-attached; writes live; Undo + Highlight on the result card | Resident agent can create/save/propose; Agent page is separate | Gap in the UX loop: context attach, live result card, undo. |
| Background AI writes | Automations, opt-in per automation, with dry run | Day review, agent learning and onboarding import write continuously; Auto vs Suggest per Space | **We're ahead.** Suggest-mode proposals are Linear's dry run applied to every write. |
| Protecting human edits | Last write wins (real-time CRDT); history to revert | Managed regions, diff3 merge, strict revision checks, durable evidence rejections | **We're ahead.** Make it visible in the UI. |
| Provenance | "<person> via Linear" | `actor` user/remember/external/system, `client:<name>`, per-revision **evidence with quotes** ("Why Remember learned this") | **We're ahead.** Linear can't say *why* a line exists. |
| History UI | Blue-shaded changed blocks, change navigator, Restore | "Contributions" list, preview, "Why Remember learned this", Undo; no diff highlighting | Take their diff shading and change navigator; keep our evidence. |
| MCP read | `get_document`; `list_documents` with relevance-ranked natural-language search over content, `parentDocument`, `updatedAt: -P1D`, `fields[]`, cursor up to 250 | `remember_wiki_spaces/list/read/search`; substring match; limit ≤50; Personal handled by grepping disk in Swift | Gap: ranked search, filters (updated since, parent, category), field selection, pagination, one code path. |
| MCP write | One `save_document`: create, edit, re-parent, reorder, move; `content` **or** up to 50 atomic patch ops (replace, insert_before/after, prepend, append, replace_range) | `remember_space_work`: `ensure` (source-keyed pages only) + single `before/after` patch with `expectedRevision`; full writes only via CLI | **Main agent gap.** No MCP tool to create an ordinary page, write the full body, make multi-edit patches, set a parent or move a page. |
| Agent errors | Failed patch: "nothing was saved", every match listed with context, suggested fix | `patch-target-not-unique` / `wiki-page-conflict` codes | Match their error text: list the matches and say what to do. |
| Markdown round-trip | Comments, page chips, mentions, dates, callouts, collapsibles as tags; read → write back is lossless | Managed-region and source markers in HTML comments; editor drops comments and we re-insert them | Level. Document our markers for agents the way their tool description does. |
| Concurrency for agents | **None.** A stale full write silently overwrote a newer edit | `expectedRevision` required, strict | **We're ahead.** Keep it and return the new revision on every write. |
| Agent attribution | MCP edits show as the user ("<person>"); "via Linear" only for their own agent, and it got merged away | `actor: external`, `client:<name>` per revision | **We're ahead.** Show it in the UI as "Claude via MCP". |
| Change feed | Automations on document change | `changes` cursor (state diff) | We're roughly level, and ours suits pull-based agents. |
| Scope limits | Team-scoped MCP auth | All Spaces visible to any local agent | Consider per-Space agent access later. |
| Export | Copy as Markdown, download MD/PDF | The files are Markdown on disk | Fine. A "Copy as Markdown" menu item is cheap. |

## 5. Recommendations, in order

1. **Agent write parity (MCP).** Add one save verb (`remember_wiki_save`, or a `save` action on `remember_space_work`). It creates, updates, re-parents or moves any page with `title`, `parent`, `space`, and `content` **or** an atomic `patch` list using Linear's op names (replace, insert_before/after, prepend, append, replace_range). `expectedRevision` is required for updates, and every write returns the new revision. Suggest-mode Spaces turn it into a proposal, as today. Copy Linear's failure messages: "nothing was saved", the matches with context, and the fix. Ship server instructions with the tools, as Linear does. This gives us their ergonomics plus the concurrency safety they lack.
2. **Stable page ids, decoupled from slug.** Needed for rename, move and re-parent without breaking links, revisions or agent references. Biggest architectural item; plan it before adding Move.
3. **Move / re-parent picker** for single pages, within and across Spaces, using the same picker pattern as Linear's Move to.
4. **Agent loop in the page.** An "Ask agent" control with the page (and selection) pre-attached. The agent writes and the page shows a result card with Undo and Highlight changes. This maps onto the resident agent and the existing undo.
5. **History polish.** Shade changed blocks, add a change navigator and Restore. Keep "Why Remember learned this". Label actors the Linear way: "Claude via MCP", "Remember".
6. **Editor basics.** Slash menu with shortcuts, callout, collapsible section, inline subpage chip, TOC rail, and an "Updated · by" metadata line.
7. **Space home.** Add pinned pages, and reconsider category counts.
8. **MCP read filters.** `updatedSince`, `parent`, `category`, cursor pagination; route Personal through the app the same way as other Spaces.

Where we should stay different: no sharing or permissions UI, no real-time multiplayer, and keep Auto/Suggest as the per-Space control instead of per-automation opt-in. Our provenance and human-edit protection are the parts that make us better than Linear; surface them.

## 6. Built: `remember_wiki_save` (2026-12-04)

The same operations were run against Linear's `save_document` and the new Remember tool.

| Behaviour | Linear `save_document` | Remember `remember_wiki_save` |
| --- | --- | --- |
| One verb to create or update | Yes | Yes (omit `slug` to create) |
| Full content or partial edits | `content` or `patch` | `content` or `patch` |
| Patch operations | replace (+`replace_all`), insert_before/after, prepend, append, replace_range; ≤50; atomic | The same six, same names, ≤50, atomic |
| Ambiguous anchor | "Patch failed, nothing was saved. Operation 2 (replace): `old_string` matches 4 locations: …«match»… Add surrounding text…" | "patch-target-not-unique: Nothing was saved. Edit 2 (replace): `old_string` matches 3 places: …«match»… Add surrounding text to make it unique, or set replace_all." A stable code plus the same guidance |
| Missing anchor | Fails | `patch-target-not-found`: "reread and copy the exact text" |
| Stale full rewrite | **Silently overwrote a newer edit** | `wiki-page-conflict: Nothing was saved … it is now at <rev>`; the human edit survives. Verified on real data with a note typed in the native editor |
| Create under a parent | `parentDocument` | `parent` (category comes from the parent) |
| Re-parent, reorder, move | Yes (`parentDocument`, `position`, `workspace`, `private`) | Not yet: needs stable page ids (recommendation 2) |
| Icon / color per page | Yes | No page icons in Remember |
| Attribution in history | MCP edits shown as the user | "Claude created" / "Claude edited" plus the agent's one-line summary |
| Review before writing | None (automations have dry runs) | Suggest-mode Spaces return `status: proposed` |
| Server instructions | Yes | Yes: read, then save with revision; prefer patch; never retry a stale payload |
| Live update in the open page | Yes (real-time) | Yes: the open page refreshes when an agent saves |

Verified in three places:
- **Unit and integration tests** against the real store (`wikiSave.test.ts`, updated living-spaces and protocol tests).
- **Browser renderer:** live refresh and history labels.
- **Native Electron:** the isolated `pnpm qa:electron smoke --living-spaces`, now including a compiled stdio MCP save, a stale edit and an ambiguous edit. Also the dev app on the production profile, where the test pages were deleted afterwards.

Found and fixed along the way: deleting a page outside `projects/` left its subpages behind as orphans, even though the dialog said both would be deleted.

Remaining gaps against Linear, in order:
1. Stable page ids, so save can re-parent, reorder and move.
2. Ranked search and list filters (`updatedSince`, `parent`).
3. The in-app "Ask agent" loop with Undo and Highlight changes.
4. Editor support for callouts and collapsible sections, so agent Markdown renders as intended.
5. The delete dialog says "Delete project" for any page that has subpages.

## 7. Built: Space home and page layout like Linear (2026-12-04)

These were compared with the Linear screens observed above, at 1280×800, with the same kind of content.

| Linear | Remember now | Status |
| --- | --- | --- |
| Team/workspace home: icon, title, inline "Add a description…" | Badge, name, and a description edited inline on the home (Enter saves, Escape reverts) | Matched |
| Pinned documents as cards | Pinned pages as cards (title, excerpt, relative time). Pin or unpin from the page menu. Pins are stored per Space, up to 12, and removed when the page is deleted | Matched. Linear's dashed empty state is left out: the section stays hidden until something is pinned |
| Resources: flat rows in two columns | Categories as flat rows in two columns, with icon and muted count | Matched in layout. Categories stay fixed (no user-defined sections) |
| Recently updated table (Name, Created, Last edited, Owner) | Rows with title, category label and relative time. The link's accessible name is the title; category and time are its description | Simplified: no Owner (single user) and no Created |
| Doc metadata "Updated 3m ago" with avatar | "Claude edited 5 minutes ago" / "You edited just now"; click opens history | Matched, and it names the agent |
| Breadcrumb chevron with the page tree | Same: menu with indented descendants, current page checked | Matched |
| Table-of-contents rail in the gutter | Dashes per heading, current one darker; hover or focus opens heading links; hidden below `lg` and on short pages | Matched |
| "Add page" beside the title on hover | Same (always visible on touch) | Matched |
| Slash menu with shortcuts | Headings 1–3, lists, checklist, quote, code block, table, divider, page, with filtering and keyboard navigation | Matched for the common blocks. No callout, collapsible, date, diagram, math or media yet |
| Selection toolbar | Bold, italic, strike, code, heading, list, checklist, quote | Matched without link editing, "create issue" or "add to chat" (agents are deferred) |
| Checklists | GFM `- [ ]` in Markdown, shown the same in the editor and read-only views | Matched |
| Copy as Markdown, Download as Markdown | Same, in the page menu | Matched. No PDF |
| Delete wording | "This page and N subpages…"; "Delete project" only for project roots | Fixed |

Added afterwards:
- **Move to…**: a filter, then a parent page or category in this or another Space. Subpages, history, pending proposals, pins and project assignments follow the page, and links to it are rewritten. Agents move a page with `remember_wiki_save` (`slug` + `parent` or `category`), as with Linear's `save_document`.
- **Blocks**: callouts as GitHub alerts (`> [!NOTE]`, TIP, IMPORTANT, WARNING, CAUTION) and collapsible sections (`+++ Title` … `+++`, Linear's syntax). They are in the slash menu, render the same in read-only views, and round-trip through Markdown unchanged.

Not done, on purpose:
- Agents inside documents (planned later).
- Comments and sharing (skipped for now).
- Icons for individual pages (Space icons are enough).

## 8. Still to verify

- Linear's in-editor change highlight after an agent edit (seen in history, not in the editor).
- Whether Linear's history merges an agent version into a later human checkpoint and so loses the "via" label (seen once).
- Templates, Workspace Home pinned cards with real content, and whether Linear search covers document bodies.
