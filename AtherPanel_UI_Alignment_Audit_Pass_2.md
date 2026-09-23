# AtherPanel UI Alignment Audit — Pass 2

**Date:** 2026-09-20  
**Live panel:** https://panel.athergrid.dev/  
**Scope:** Desktop and mobile layout, alignment, spacing, search controls, wrapping, overflow, action placement, and available screen space.  
**Desktop viewport:** 1256 × 912  
**Mobile viewport:** 390 × 844 using browser device emulation  
**Result:** Audit only. No application files were changed during this pass.

## Executive summary

The main workspace shell is aligned well:

- Desktop sidebar: 232px wide.
- Desktop top bar: 68px high.
- Desktop page content starts at x=282px.
- Mobile content uses a consistent 16px outer margin.
- Mobile navigation correctly uses the sidebar drawer and has no bottom navigation bar.
- The browser reported no visible console errors during this pass.

The remaining problems are mostly local alignment and density issues. Page headers use different wrapping rules, large controls are pushed into separate rows on mobile, and several cards use more vertical padding than the content needs. The largest improvements will come from compacting mobile toolbars and converting repeated desktop rows into denser grids.

## Priority summary

| Priority | Area | Evidence | Recommended direction |
|---|---|---|---|
| P1 | Network & Ports mobile header | Header height: 193px | Put host, refresh, domain, and allocation actions into a two-row action bar with one overflow menu. |
| P1 | Plugin Settings file browser | Internal catalog width: 388px inside a 314px mobile viewport; long paths visibly collide or require horizontal scrolling | Show primary config files first; hide locale, userdata, translations, and cache files under Advanced. Wrap or truncate long names safely. |
| P1 | Server Properties mobile density | Page height: 2,946px; boolean rows about 85px | Use compact one-line label/switch rows and reduce row padding. |
| P1 | Console mobile toolbar | Console top controls consume 145px before the log stream | Keep search, level filters, and Auto-scroll in one compact control row. |
| P2 | Hardware density | Desktop card: 760 × 559px; mobile card: 358 × 680px for three fields | Group CPU and RAM controls, use inline helper text, and reduce card padding. |
| P2 | Files mobile toolbar | Header: 110px; breadcrumb: 65.5px; search/sort area: 96px | Merge breadcrumb, search, sort, and actions into a compact toolbar. |
| P2 | Players empty state | Desktop empty-player card: 918 × 324px | Reduce the empty state and keep Copy address as a small secondary action. |
| P2 | Dashboard card grid | Three metric cards on row one and only two cards on row two | Use one consistent grid or make World Footprint a compact secondary row. |
| P2 | Backups table alignment | Archive size and timestamp wrap into narrow multi-line cells | Give the archive name more width and keep size/time on one line where possible. |
| P3 | Worlds width usage | Desktop world content occupies only about half of the available 924px content area | Use a wider card or a two-column dimension layout. |
| P3 | Search naming | ASCII `...` and Unicode `…` are mixed across fields | Standardize placeholder wording and punctuation. |

## Global shell alignment

### Desktop

The global shell is consistent and should be preserved:

- Sidebar width is 232px.
- Top bar begins at x=232px and is 68px high.
- Main content begins at x=282px, giving the workspace 50px of internal left spacing.
- Most page headers and full-width cards align to x=282px.
- Inner card content generally starts at x=307px, giving a 24–25px card inset.

The main alignment problem is therefore not the shell. It is the independent spacing rules inside each page.

### Mobile

- Content begins at x=16px and is generally 352–358px wide.
- The sidebar correctly moves off-canvas and opens as a drawer.
- The header remains compact and the bottom navigation bar is absent.
- Page headers use inconsistent heights because each tab wraps its actions differently.

Mobile page header heights observed:

| Page | Header height |
|---|---:|
| Console | 52px |
| Logs | 44px |
| Files | 110px |
| Players | 133px |
| Plugins | 89px |
| Plugin Settings | 89px |
| Worlds | 89px |
| Backups | 89px |
| Server Software | 89px |
| Hardware | 29px |
| Network & Ports | 193px |
| Server Properties | 89px |

The 6.7× difference between Hardware and Network & Ports is caused by action wrapping rather than content needs. A shared mobile page-header component would remove this inconsistency.

## Page-by-page findings

## 1. Server selection

### Alignment findings

- The desktop content frame is centered correctly at 1100px wide.
- The server card is 478px wide and starts at x=141px.
- The New server button aligns with the right edge of the content frame.
- The card's Open server button is correctly aligned to the card width.
- The single-server view leaves a very large unused area to the right of the card. This is acceptable for multiple servers, but the one-server state could use a wider card or a centered single-card treatment.
- The status badge is aligned on the same row as the server name, but the card still gives Online more visual weight than the host address.

### Recommendations

- Use a responsive server grid with a maximum card width of about 560px for one server.
- When there is only one server, center the card or use a wider two-column summary.
- Keep the server name and software on the left; move the status to a small secondary line rather than a high-contrast badge.

## 2. Dashboard

### Alignment findings

- The hero card spans the content width and aligns well with the metric cards.
- The metric grid has three cards on the first row and only two cards on the second row, leaving an empty third column. This creates an unfinished visual edge.
- The processor, memory, and TPS cards have equal widths, but the second-row Players and World Footprint cards are narrower than the full grid row.
- The dashboard uses five large metric cards before the shortcut panel. Most values are single numbers and do not need this much card height.
- The Shortcuts card is 924 × 152px, while each shortcut item is 211 × 66px. The shortcut row consumes more space than the actions justify.
- The hero has status, software version, address, restart, and stop controls together. The information hierarchy is dense even though the card has ample empty space.

### Recommendations

- Use a four-column compact metrics row, or use two equal-width rows with no empty third column.
- Move World Footprint into a compact inline summary or the Worlds tab.
- Reduce metric card padding and value line height.
- Reduce the shortcut card to a simple four-action row with 12–14px item padding.
- Keep restart/stop controls aligned to the hero's top-right edge and make the address a single secondary line.

## 3. Console

### Alignment findings

- Desktop console wrapper is 924px wide and 696px high.
- Desktop log feed uses 579px of the wrapper height; the input row uses 65px.
- The desktop page header has a 16px gap between title/status and the Export/Clear action group.
- On mobile, the console wrapper is 356px wide and 678px high.
- The mobile console input row is correctly aligned: picker 38px, input 218px, Send 64px.
- The mobile console top control area is 356 × 145px. This is too tall relative to the actual filter controls.
- The log lines wrap at the viewport edge, which is correct for phone readability, but long plugin messages create visually uneven line blocks.
- Filter buttons and Auto-scroll sit in separate lines on mobile, increasing the pre-console overhead.

### Recommendations

- Reduce the mobile console top area to 90–105px.
- Put the log search field on the first row and All/Info/Warn/Error plus Auto-scroll on the second row.
- Use a compact 32px filter-button height.
- Keep the command row fixed at the bottom of the console wrapper.
- Consider a “wrap lines” toggle for desktop users who want one log event per line.

## 4. Logs

### Alignment findings

- The page header is compact on desktop at 38px high and mobile at 44px.
- The desktop log selector, Download action, and Find-in-log field align well in one row.
- The log selector takes most of the toolbar width while Download and search occupy smaller widths.
- The large log viewport is appropriate, but the toolbar uses inconsistent wording: `Find in log` on the live control versus other pages using `Search` or `Filter`.
- The raw log content is readable, but long lines wrap and can visually resemble multiple log events.

### Recommendations

- Standardize the search placeholder to `Find in log…`.
- Keep the selector flexible, but reserve a stable width for Download and search.
- Add a compact line-wrap toggle if log inspection is a frequent task.

## 5. Files

### Alignment findings

- Desktop Files header is 60px high.
- Desktop rows are approximately 65px high, even though each row contains only a name, metadata line, checkbox, and action menu.
- The file list has a large empty action column on desktop because the three-dot action menu is pushed to the far right.
- The breadcrumb begins at x=16 on mobile, while the search/sort block begins at x=128. This creates a split toolbar with uneven visual weight.
- Mobile header height is 110px because Upload, Folder, and File actions wrap.
- Mobile breadcrumb is 65.5px high and the search/sort block is 96px high before the first file row.
- Mobile file rows are about 65px high. This is acceptable for touch targets but can be reduced slightly for folders.
- The action menu is only represented by `•••`; its discoverability is weak for a file manager.
- The root directory exposes many backup and generated files beside user-facing server files, increasing scanning time.

### Recommendations

- Use one compact toolbar with breadcrumb, search, sort, and a single Add button.
- Put Upload, New folder, and New file under the Add menu on mobile.
- Reduce ordinary file rows to 56–60px and keep folders slightly taller only when needed.
- Add visible row labels or an accessible “Actions” tooltip to the three-dot menu.
- Group or visually separate generated files, backups, and primary server files.
- Keep the selected-file action bar sticky without changing the table width.

## 6. Players & Whitelist

### Alignment findings

- Desktop page header controls align correctly on one row.
- The online-player empty card is 918 × 324px and contains a large empty area for a zero-player state.
- Desktop operator, whitelist, and banned-player cards align in equal 293px columns.
- The three cards have long independent lists, so their bottoms do not visually align once scrolling begins.
- Search fields and add/grant/ban buttons are aligned, but each panel repeats the same input/action/search pattern.
- Mobile page header height grows to 133px because Whitelist, Reload, and Refresh controls wrap around the heading.
- Mobile card heights vary sharply: approximately 383px, 303px, 620px, and 548px.

### Recommendations

- Reduce the empty online-player card to a compact 160–200px empty state.
- Use a reusable player-list row component so action buttons share the same width and baseline.
- On mobile, put Whitelist status in the heading and move Reload/Refresh into an overflow menu.
- Keep the three list sections visually consistent while allowing independent scroll areas.

## 7. Plugins and marketplace

### Alignment findings

- Desktop Plugin Manager header is compact and aligned.
- The Installed Plugins and Marketplace tabs are visually unequal: Installed Plugins is a large filled tab while Marketplace is a lighter, more link-like tab.
- Installed plugin table rows have generous vertical spacing and a large blank Status column.
- The plugin table action buttons are aligned to the far right but create a long gap between plugin identity and actions.
- `CoreProtect` correctly shows `Needs attention`, which is useful and visually distinct.
- Marketplace cards are two columns on desktop and visually balanced, but each card uses about 18.75px padding and retains empty space below short descriptions.
- The marketplace search and Current Version Only controls share a row on desktop but stack on mobile.
- Mobile Plugin Manager header is 89px and the sub-navigation is 95px. This is a large amount of overhead before the first marketplace card.
- Mobile plugin cards are about 256px high and the full marketplace view is several thousand pixels long.
- Installed status is presented both as a green chip and as separate status text. This repeats the same information.

### Recommendations

- Make Installed and Marketplace equal-width segmented tabs with the same height and active treatment.
- Reduce installed-plugin row height and give actions a fixed compact column.
- Remove duplicate Installed labels when the version chip already communicates the state.
- Clamp marketplace descriptions to two lines.
- Reduce card padding to 12–14px.
- On mobile, keep categories horizontally scrollable instead of creating extra vertical rows.
- Keep Choose version as the single primary action and show compatibility beside it.

## 8. Plugin Settings

### Alignment findings

- Desktop module and configuration cards both align to x=282px and use 24px padding.
- The configuration catalog is visually overloaded by hundreds of file buttons.
- Long paths visibly collide or become difficult to scan in the three-column catalog.
- Mobile catalog width is 388px inside a 314px content area, producing internal horizontal scrolling.
- Mobile Plugin Settings page height is about 1,464px before deeper configuration content.
- Module chips wrap into multiple rows; the chip widths are inconsistent because names have different lengths.
- Search input alignment is good, but the search field is separated from the actual list by a large chip section.
- The Simple Voice Chat configuration editor is placed far below the catalog, requiring a long scroll even when a module is already selected.

### Recommendations

- Show configured plugin modules first and place the universal file browser behind a secondary action.
- Only show likely primary files by default: `config.yml`, `config.json`, `messages.yml`, and equivalent files.
- Hide locale, translation, userdata, cache, and generated data files under Advanced files.
- Use one column on mobile and two columns on desktop with safe truncation and a full-name tooltip.
- Make the selected module editor sticky or move it above the universal catalog.
- Give module chips a fixed height and consistent horizontal padding.

## 9. Worlds

### Alignment findings

- Desktop page header controls align correctly.
- The world content occupies only about half of the 924px content width.
- The active-world badge aligns well with the world name.
- Dimension rows are consistent and readable.
- The Overworld row uses a Locked Core badge while Nether and End use reset actions. This is understandable but visually uneven because the action area has different widths.
- Mobile header height is 89px even though the page only has Create World Folder and Refresh.

### Recommendations

- Use a wider world card or a two-column dimension grid on desktop.
- Standardize the right-side dimension action width so Locked Core and Reset controls share the same alignment.
- Keep the mobile header to one title row plus a compact action row.

## 10. Backups

### Alignment findings

- Desktop backup card is 924 × 247px with 24px padding.
- The archive name, size, timestamp, and actions all share one row, but the size and timestamp columns are too narrow.
- The backup size wraps as `374.21` and `MB` on separate lines.
- The timestamp wraps into two lines, making the row look vertically misaligned.
- The Search archive name field is compact but uses different punctuation from other search fields.
- Mobile header height is 89px and the backup card is 358 × 311px.

### Recommendations

- Give the archive name a flexible column and set `white-space: nowrap` for size and date.
- Use a compact metadata line under the name on mobile.
- Place destructive Delete behind the row action menu or keep it visually separated from Restore.
- Standardize the search placeholder to `Search archives…`.

## 11. Server Software

### Alignment findings

- Desktop Active Server Core and Java Runtime cards are equal width at 454px and align cleanly.
- The Version Manager card spans the full 924px width and aligns with both cards above it.
- The Version Manager select and Switch Version button align on one desktop row.
- The software page contains large empty space below the final card because the page has only three compact sections.
- Mobile header height is 89px because Check Updates wraps below the title.
- The mobile cards stack correctly but become 250px, 280px, and 251px high for relatively short content.
- The disabled Latest Build Installed button looks like an action even though it cannot be used.

### Recommendations

- Replace the disabled button with a small status line or passive badge.
- Reduce card padding and row spacing.
- Combine Java Runtime details into a compact metadata block.
- Keep Check Updates in the page action menu on mobile.

## 12. Hardware

### Alignment findings

- Desktop page header is compact and well aligned.
- The hardware card is 760 × 559px and is left aligned while the page content is 924px wide, leaving unused space on the right.
- The card uses 28px padding and 14px grid gaps.
- Three fields are separated by full-width inputs and long helper paragraphs, resulting in a tall form.
- Mobile card is 358 × 680px.
- The information line at the top is useful but should not compete with the form controls.

### Recommendations

- Use a full-width card with a two-column desktop layout: CPU on the left, RAM controls on the right.
- Use compact helper text directly below each field.
- Reduce card padding to 18–20px desktop and 14–16px mobile.
- Put the low-starting-RAM shortcut beside Starting RAM, not below the entire form.
- Keep Save for next start as the single primary action.

## 13. Network & Ports

### Alignment findings

- Desktop table columns are readable, but the Service/Name column wraps into multiple lines while Port and Protocol occupy small fixed areas.
- Core Locked wraps into two lines in the Action column.
- The endpoint copy cells consume more width than the actual endpoint text needs.
- The header includes Host, Allocate Extra Port, Refresh, and Connect domain, creating a wide action row.
- Mobile header height is 193px, the largest observed header.
- The mobile table becomes a tall stacked card at 980px, which is workable but expensive for only three ports.
- The reserved port is correctly marked `Not listening`, but the display name `Bedrock Test` can still imply an active Bedrock feature.

### Recommendations

- Move Host and Connect domain into a compact connection details block.
- Put Refresh and Allocate Extra Port in the page action menu.
- Use fixed widths for status and actions so badges do not wrap.
- Change the reserved row name to `Reserved UDP port` unless Geyser/Floodgate is installed.
- On mobile, show each port as a compact two-column definition list instead of a tall stacked table.

## 14. Server Properties

### Alignment findings

- Desktop filter card is 918 × 139px with 24px padding.
- Desktop property cards align correctly to x=282px.
- Inner property rows start at x=307px, matching the card inset.
- Desktop rows are about 66px high and contain large unused horizontal space beside labels and controls.
- Mobile page height is about 2,946px.
- Mobile property cards use 18px padding, while individual rows use about 12.75px vertical padding and 12px gaps.
- Boolean rows are about 85px high even though the control only needs one line.
- Select rows reach roughly 101px because the control stacks below the label.
- The filter card is 244px high on mobile, which is large for one search field and five category buttons.

### Recommendations

- Desktop: use a two-column property grid for independent settings.
- Mobile: keep labels and switches on one line.
- Mobile: place the value and slider on the same row where the label is short.
- Reduce category buttons to a horizontally scrollable single row or a compact dropdown.
- Reduce filter card padding and remove repeated section spacing.

## Search and input consistency audit

### Current live wording

| Location | Current wording | Issue |
|---|---|---|
| Console | `Filter logs…` | Uses Filter while Logs uses Find. |
| Logs | `Find in this log` | No ellipsis and longer wording. |
| Files | `Search in this directory...` | ASCII three dots and overly long. |
| Plugins installed | `Find installed plugins…` | Fine, but different verb. |
| Plugin marketplace | `Search plugins…` | Good short pattern. |
| Plugin Settings | `Search plugins and settings…` | Long but useful. |
| Backups | `Search archive name...` | ASCII three dots and noun mismatch. |
| Network & Ports | `Search ports or services...` | ASCII three dots. |
| Server Properties | `Find a setting…` | Good short pattern. |

### Recommended standard

- Search lists: `Search…`
- Search a specific content area: `Find in log…`, `Find in files…`
- Search installed items: `Search installed plugins…`
- Use the Unicode ellipsis consistently.
- Keep search height at 40–44px on desktop and 40px on mobile.
- Keep the search field aligned to the right of section headings on desktop and directly below the heading on mobile.
- Avoid placing a search input in a separate tall card when it can share the section toolbar.

## Alignment rules to standardize

1. All desktop page headers should use the same 38–44px baseline and a 16px title/action gap.
2. All mobile page headers should target 64–78px, with a maximum of two action rows.
3. All cards should use one spacing scale: 12px compact, 16px standard, 24px spacious.
4. Content cards should align to the same x coordinate within a tab.
5. Inner card content should use a consistent 20–24px inset on desktop and 14–18px on mobile.
6. Table action columns should have fixed widths so destructive and primary actions do not move between rows.
7. Badges should never wrap. Use a smaller font or a fixed minimum width instead.
8. Search fields should share the same height, border radius, icon position, and ellipsis style.
9. Long filenames and paths should truncate with an accessible full-name tooltip instead of forcing horizontal scroll.
10. Empty states should be proportional to their content. Zero players should not create a 324px desktop card.

## Suggested implementation order

1. Fix the mobile page-header component, prioritizing Network & Ports, Players, Files, Plugins, and Server Properties.
2. Compact the Console top controls and keep the input row fixed.
3. Fix Plugin Settings file catalog overflow and filtering.
4. Compact Server Properties rows and category filters.
5. Rebuild the Files toolbar and reduce row height.
6. Compact Hardware into grouped CPU/RAM controls.
7. Normalize search placeholders and control heights.
8. Correct table column widths and badge wrapping in Backups and Network & Ports.
9. Normalize dashboard grid alignment and reduce decorative shortcuts.

