Chrome Extension: Tab Grouper – Implementation Plan
1. Technology & Language
Languages: HTML, CSS, JavaScript.

Extension Manifest Version: Manifest V3 (the current Chrome standard).

Architecture: Popup-only (no background service worker or content scripts needed). All logic runs when the popup is opened.

Key API: chrome.tabs – to read and close tabs; requires the "tabs" permission.

2. Directory Structure
text
tab-grouper/
├── manifest.json      # Extension metadata, permissions, action button
├── popup.html         # Popup page structure
├── popup.css          # Styling for the popup, collapsible groups, close buttons
├── popup.js           # Logic: fetch tabs, group, render, handle close actions
└── icons/
    ├── icon16.png     # 16x16 toolbar icon
    ├── icon48.png     # 48x48 icon (extensions page)
    └── icon128.png    # 128x128 icon (Chrome Web Store)
3. Manifest Configuration
Permissions: "tabs" – enough to query all open tabs and remove them.

Action: Defines the toolbar button.

default_popup: "popup.html" – clicking the button opens the popup.

default_title: e.g., "Tab Grouper".

default_icon: References the three icon sizes.

Icons: Same icon sizes for the extension’s identity outside the toolbar.

4. Popup UI Design
4.1. Overall Layout
A scrollable container (div#groups-container) that fills the popup window.

The popup width is fixed at ~320px, height adjusts to content (up to ~500px, then scroll).

Each domain group is rendered as a collapsible <details> / <summary> element – pure HTML, no JavaScript required for folding.

4.2. Group Element
Header (summary):

Displays domain name + open tab count in parentheses, e.g. google.com (5).

Includes a close‑group button (× or ✕) at the right end.

Clicking the summary toggles group collapse/expand.

Body (inside <details>):

An unordered list (<ul>) of tabs belonging to that domain.

Each list item shows:

Tab title (truncated with ellipsis if too long; full URL shown as tooltip).

Close‑tab button (×) on the right.

4.3. Styling (CSS)
Modern, clean look with subtle borders and hover effects.

Close‑group button: red colored, slightly larger than close‑tab button.

Close‑tab button: grey, turns red on hover.

Use flexbox to align title and buttons neatly.

5. Popup Logic (JavaScript)
All logic runs after the popup’s DOM is fully loaded (DOMContentLoaded).

5.1. Fetching Tabs
Call chrome.tabs.query({}) – the empty query returns all tabs across all windows.

This returns an array of Tab objects, each containing id, url, title, favIconUrl, etc.

5.2. Grouping by Domain
Extract the hostname from each tab’s URL using the browser’s URL constructor.

For edge cases (e.g., chrome://, about:blank, invalid URLs), place them in a generic group named “Other”.

Build a Map where each key is a hostname and the value is an array of tabs for that domain.

5.3. Rendering the DOM
For each domain group:

Create a <details> element (open by default).

Create a <summary> containing:

A <span> with the group title (domain + count).

A <button> to close the entire group; attach a click handler that:

Prevents the default <details> toggle (preventDefault() and stopPropagation()).

Collects all tab IDs in that group.

Calls chrome.tabs.remove([...tabIds]).

Removes the <details> element from the DOM upon success.

Create a <ul> list.

For each tab:

Build a <li> with the tab title and a close button.

Attach a click handler to the close button:

Call chrome.tabs.remove(tabId).

On success, remove the <li> element from the DOM.

Update the group’s tab count displayed in the summary.

If the group becomes empty, remove the entire <details> element.

5.4. Updating the Group Count
After removing a single tab, find the remaining <li> elements in the group’s <ul>.

Update the summary’s title span text to reflect the new count.

If no tabs remain, remove the whole group element.

5.5. Error Handling
Check chrome.runtime.lastError after calling chrome.tabs.remove to handle cases where a tab cannot be closed (e.g., special internal pages may refuse closure, though most can be closed).

6. User Interactions Summary
Action	Trigger	Effect
Open popup	Click toolbar button	Popup appears, lists tabs grouped by domain
Collapse/expand group	Click domain summary	Group’s tab list hides/shows
Close a single tab	Click × on a tab row	That tab is closed, row disappears, count updates
Close whole group	Click ✕ on group header	All tabs from that domain closed, group disappears
Scroll	If list exceeds popup height	Vertical scrollbar appears
7. Testing the Extension
Go to chrome://extensions.

Enable Developer mode.

Click Load unpacked and select the project folder (tab-grouper/).

The extension icon appears in the toolbar.

Click the icon to verify:

All open tabs are listed correctly.

Domains are grouped and collapsible.

Close single tab removes it from the list and closes the actual Chrome tab.

Close group removes all tabs from that domain.

Empty groups disappear automatically.

8. Possible Enhancements (Not Required for V1)
Persist collapse state – store which groups are folded in chrome.storage.local and restore on next popup open.

Search/filter – a text input to filter tabs or groups.

Global actions – buttons like “Close all tabs”, “Close other domains”.

Live updates – listen to tabs.onRemoved/tabs.onUpdated to keep the popup list in sync if a tab is closed outside the popup (requires moving some logic to a background script or using a timer, but can be done with tabs API in the popup itself if it remains open – popups normally close on blur, so not a priority).

Dark theme – support system color scheme or a toggle.

Sorting options – sort groups by name or number of tabs.

9. Design Rationale
Native <details> element for collapsibility: no custom JavaScript required, accessible by default, and easy to style.

Popup‑only architecture avoids a persistent background script; permissions are minimal.

Direct DOM manipulation after a tab is closed keeps the UI responsive without a full re‑render.

Hostname grouping is intuitive and lightweight – uses the built‑in URL parser, no external libraries.
