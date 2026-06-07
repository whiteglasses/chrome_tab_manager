# Tab Grouper

## Overview

Tab Grouper is a Chrome extension that displays all open tabs from the current browser window in a sidebar panel. Tabs can be grouped by domain, creation time, or parent-child relationships. Users can filter, activate, and close tabs directly from the sidebar.

Created with DeepSeek v4

## How to Test
1. Go to `chrome://extensions`
2. Enable **Developer mode** (toggle top-right)
3. Click **Load unpacked** and select the `chrome_tab_manager/` folder
4. Click the extension icon in the toolbar to see your tabs grouped by domain

## Initial request

> I want to create google chrome extension. It should add button to toolbar. This button should show list of opened tabs grouped by domain. Groups should be foldable. Each item and group should have close button. Write detailed plan to create such extension. Which language should i use? What directory sctructure should have my project? Do not write code, just plan in markdown format.

Result of this request stored in `plan.md` file


## Design Decisions

### Side Panel over Popup
The popup-based approach was abandoned because Chrome auto-closes popups when the active tab changes. A sidebar stays open indefinitely, allowing the user to manage tabs while navigating. This also enables auto-refresh via tab event listeners, keeping the list always in sync.

### UI
- Active tab highlighted in list with `#ffffcc` (pale yellow) background.
- Click on item list should activate tab from that item
- Whole list item should be clickable, not just text. Text should not look like hyperlink.


### Div-based Groups over `<details>`/`<summary>`
The native `<details>`/`<summary>` elements were initially used for collapsible groups, but Chrome emits accessibility warnings when interactive elements (close buttons) are placed inside `<summary>`. Replacing them with `<div>` elements controlled by a CSS class (`open`) avoids these warnings while maintaining the same visual behavior.

### Debounced Auto-Refresh
Tab events can fire rapidly (e.g., multiple tabs loading simultaneously). A 300ms debounce on the refresh function prevents redundant re-renders and keeps the UI responsive.

### In-Memory Parent Store
Chrome's `openerTabId` property is cleared shortly after tab creation. To support the "by parent" grouping mode reliably, the extension captures this value into an in-memory `Map` at creation time and uses it as a fallback when live `openerTabId` is no longer available. Stored `openerTabId` is cleaned on tab close to prevent memory leaks.

### Grouping Modes

#### By Domain (default)
Tabs are grouped under their main registered domain. Subdomains like `mail.google.com` and `docs.google.com` are both grouped under `google.com`. Two-part country TLDs (`.co.uk`, `.com.au`, etc.) are handled correctly. Internal pages and tabs with invalid URLs fall into an "Other" group. Groups are sorted alphabetically with "Other" last.

#### By Creation Time
Tabs are sorted by their position in the tab strip (rightmost = newest) and displayed in a single flat list. No grouping headers — the most recently created tab appears at the top.

#### By Parent
Tabs are grouped by their common ancestor using the opener chain. Group not just direct children, but all descendants should be grouped under the root ancestor. When a tab is created from another tab (e.g., via a link with `target="_blank"`), the opener relationship is captured immediately and stored in an in-memory map. This map persists the relationship even after Chrome clears the temporary `openerTabId` property. The chain is traced upward to find the root ancestor, and all descendant tabs appear in the same group. Groups are sorted by size (largest family first).

### Tab filtering
- Only tabs from current window.
- Text input to filter tabs by title and URL.
- Clear button inside the filter input.
