document.addEventListener("DOMContentLoaded", () => {
  const container = document.getElementById("groups-container");
  const groupingSelect = document.getElementById("grouping-select");

  let currentTabs = [];
  let currentGroupMode = "domain";

  // Persistent store for openerTabId (cleared after tab creation,
  // so we capture it early and keep it for "by parent" grouping)
  const tabParents = new Map();

  // Fetch tabs from the current browser window (sidebar lives inside it)
  chrome.tabs.query({ currentWindow: true }, (tabs) => {
    if (chrome.runtime.lastError) {
      container.innerHTML = `<div class="empty-state">Error: ${chrome.runtime.lastError.message}</div>`;
      return;
    }

    // Capture openerTabId from existing tabs before it gets cleared
    for (const tab of tabs) {
      if (tab.openerTabId) {
        tabParents.set(tab.id, tab.openerTabId);
      }
    }

    currentTabs = tabs;
    renderByMode(currentGroupMode);
    setupFilter();
  });

  // Re-render when grouping mode changes
  groupingSelect.addEventListener("change", (e) => {
    currentGroupMode = e.target.value;
    renderByMode(currentGroupMode);
  });

  function renderByMode(mode) {
    let groups;
    switch (mode) {
      case "creation":
        groups = groupByCreationTime(currentTabs);
        break;
      case "parent":
        groups = groupByParent(currentTabs);
        break;
      default:
        groups = groupByDomain(currentTabs);
    }
    renderGroups(groups);

    // Re-apply the filter after re-rendering
    const filterInput = document.getElementById("filter-input");
    if (filterInput && filterInput.value) {
      filterInput.dispatchEvent(new Event("input"));
    }
  }

  // --- Auto-refresh on tab changes ---
  let refreshTimer = null;

  function refreshTabs() {
    chrome.tabs.query({ currentWindow: true }, (tabs) => {
      if (chrome.runtime.lastError) return;
      currentTabs = tabs;
      renderByMode(currentGroupMode);
    });
  }

  function debouncedRefresh() {
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refreshTabs, 300);
  }

  // Capture openerTabId at creation time, clean up on removal
  chrome.tabs.onCreated.addListener((tab) => {
    if (tab.openerTabId) {
      tabParents.set(tab.id, tab.openerTabId);
    }
    debouncedRefresh();
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    tabParents.delete(tabId);
    debouncedRefresh();
  });

  chrome.tabs.onUpdated.addListener(debouncedRefresh);
  chrome.tabs.onMoved.addListener(debouncedRefresh);
  chrome.tabs.onActivated.addListener(debouncedRefresh);

  /**
   * Extracts the main domain from a hostname by stripping subdomains.
   * e.g., mail.google.com → google.com, sub.example.co.uk → example.co.uk
   *
   * @param {string} hostname
   * @returns {string}
   */
  function getMainDomain(hostname) {
    const parts = hostname.split(".");

    // For short hostnames (e.g., localhost, example.com), return as-is
    if (parts.length <= 2) return hostname;

    const tld = parts[parts.length - 1];
    const sld = parts[parts.length - 2];

    // If TLD is a 2-letter country code and the SLD is a common category
    // domain, treat it as a two-part TLD — main domain is the last 3 parts.
    // e.g., .co.uk, .com.au, .co.jp, .org.uk, .net.au, .gov.uk, .ac.uk
    if (
      tld.length === 2 &&
      /^(co|com|org|net|gov|edu|ac|ne|or|go|mil|gv)$/i.test(sld)
    ) {
      return parts.slice(-3).join(".");
    }

    // Default: main domain is the last 2 parts
    return parts.slice(-2).join(".");
  }

  function groupByDomain(tabs) {
    const map = new Map();

    for (const tab of tabs) {
      let domain = "Other";

      if (tab.url) {
        try {
          const url = new URL(tab.url);
          if (url.protocol === "http:" || url.protocol === "https:") {
            domain = getMainDomain(url.hostname);
          }
        } catch {
          // Invalid URL, fall through to "Other"
        }
      }

      if (!map.has(domain)) {
        map.set(domain, []);
      }
      map.get(domain).push(tab);
    }

    return map;
  }

  /**
   * Returns tabs sorted by creation time (tab index, newest first)
   * as a single flat group.
   *
   * @param {chrome.tabs.Tab[]} tabs
   * @returns {Map<string, chrome.tabs.Tab[]>}
   */
  function groupByCreationTime(tabs) {
    const sorted = [...tabs].sort((a, b) => b.index - a.index);
    const map = new Map();
    map.set("Tabs", sorted);
    return map;
  }

  /**
   * Groups tabs by their parent tab (the tab that opened them).
   * Each parent tab with children becomes a group header. Tabs
   * without a parent go into "Other".
   *
   * @param {chrome.tabs.Tab[]} tabs
   * @returns {Map<string, chrome.tabs.Tab[]>}
   */
  function groupByParent(tabs) {
    // Build a lookup of tab.id -> tab, and parentOf: childId -> parent tab
    const tabMap = new Map();
    const parentOf = new Map();

    for (const tab of tabs) {
      tabMap.set(tab.id, tab);
    }

    for (const tab of tabs) {
      // Prefer live openerTabId, fall back to stored value
      const parentId = tab.openerTabId || tabParents.get(tab.id);
      if (parentId && tabMap.has(parentId)) {
        parentOf.set(tab.id, tabMap.get(parentId));
      }
    }

    // Walk up the parent chain to find the root ancestor
    function findRoot(tab, visited = new Set()) {
      if (!parentOf.has(tab.id)) return tab;
      if (visited.has(tab.id)) return tab; // cycle safety
      visited.add(tab.id);
      return findRoot(parentOf.get(tab.id), visited);
    }

    // Group all tabs under their root ancestor
    const rootGroups = new Map();

    for (const tab of tabs) {
      const root = findRoot(tab);
      if (!rootGroups.has(root.id)) {
        rootGroups.set(root.id, { root, members: [] });
      }
      rootGroups.get(root.id).members.push(tab);
    }

    // Convert to group name → tabs, sorted by size (largest first)
    const result = new Map();
    const sorted = [...rootGroups.values()].sort(
      (a, b) => b.members.length - a.members.length,
    );

    for (const { root, members } of sorted) {
      result.set(root.title || root.url || "Untitled", members);
    }

    return result;
  }

  /**
   * Renders all domain groups into the container.
   *
   * @param {Map<string, chrome.tabs.Tab[]>} groups
   */
  function renderGroups(groups) {
    container.innerHTML = "";

    // Sort groups: "Other" last, rest alphabetically
    const sortedEntries = [...groups.entries()].sort(([a], [b]) => {
      if (a === "Other") return 1;
      if (b === "Other") return -1;
      return a.localeCompare(b);
    });

    if (sortedEntries.length === 0) {
      container.innerHTML = '<div class="empty-state">No open tabs</div>';
      return;
    }

    for (const [domain, tabs] of sortedEntries) {
      const details = createGroupElement(domain, tabs);
      container.appendChild(details);
    }
  }

  /**
   * Creates a collapsible group div for a domain.
   *
   * @param {string} domain
   * @param {chrome.tabs.Tab[]} tabs
   * @returns {HTMLDivElement}
   */
  function createGroupElement(domain, tabs) {
    const group = document.createElement("div");
    group.className = "group open";

    // --- Header ---
    const header = document.createElement("div");
    header.className = "group-header";

    const titleSpan = document.createElement("span");
    titleSpan.className = "group-title";
    titleSpan.textContent = `${domain} (${tabs.length})`;
    header.appendChild(titleSpan);

    const closeGroupBtn = document.createElement("button");
    closeGroupBtn.className = "close-group-btn";
    closeGroupBtn.textContent = "✕";
    closeGroupBtn.title = "Close all tabs in this group";
    closeGroupBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      closeGroup(group, tabs);
    });
    header.appendChild(closeGroupBtn);

    // Click header to toggle collapse
    header.addEventListener("click", (event) => {
      if (event.target.closest(".close-group-btn")) return;
      group.classList.toggle("open");
    });

    group.appendChild(header);

    // --- Tab list ---
    const ul = document.createElement("ul");

    for (const tab of tabs) {
      const li = createTabItem(tab, group, ul, titleSpan);
      ul.appendChild(li);
    }

    group.appendChild(ul);
    return group;
  }

  /**
   * Creates an <li> element for a single tab.
   *
   * @param {chrome.tabs.Tab} tab
   * @param {HTMLDetailsElement} detailsEl
   * @param {HTMLUListElement} ulEl
   * @param {HTMLSpanElement} titleSpan
   * @returns {HTMLLIElement}
   */
  function createTabItem(tab, detailsEl, ulEl, titleSpan) {
    const li = document.createElement("li");
    if (tab.active) li.classList.add("active-tab");

    // Store tab data for filtering
    li.dataset.title = (tab.title || "").toLowerCase();
    li.dataset.url = (tab.url || "").toLowerCase();

    const titleSpanEl = document.createElement("span");
    titleSpanEl.className = "tab-title";
    titleSpanEl.textContent = tab.title || tab.url || "Untitled";
    titleSpanEl.title = tab.url || "";
    li.appendChild(titleSpanEl);

    li.addEventListener("click", (event) => {
      // Don't activate if the close button was clicked
      if (event.target.closest(".close-tab-btn")) return;
      activateTab(tab);
    });

    const closeBtn = document.createElement("button");
    closeBtn.className = "close-tab-btn";
    closeBtn.textContent = "×";
    closeBtn.title = "Close this tab";
    closeBtn.addEventListener("click", () => {
      closeTab(tab.id, li, detailsEl, ulEl, titleSpan);
    });
    li.appendChild(closeBtn);

    return li;
  }

  /**
   * Closes a single tab, removes its element, and updates the group count.
   *
   * @param {number} tabId
   * @param {HTMLLIElement} liEl
   * @param {HTMLDetailsElement} detailsEl
   * @param {HTMLUListElement} ulEl
   * @param {HTMLSpanElement} titleSpan
   */
  function closeTab(tabId, liEl, detailsEl, ulEl, titleSpan) {
    chrome.tabs.remove(tabId, () => {
      if (chrome.runtime.lastError) {
        console.error("Failed to close tab:", chrome.runtime.lastError.message);
        return;
      }

      // Remove the list item from the DOM
      liEl.remove();

      // Update the group count
      const remaining = ulEl.querySelectorAll("li");
      if (remaining.length === 0) {
        detailsEl.remove();
      } else {
        updateGroupTitle(titleSpan, remaining.length);
      }
    });
  }

  /**
   * Closes all tabs in a group and removes the group element.
   *
   * @param {HTMLDetailsElement} detailsEl
   * @param {chrome.tabs.Tab[]} tabs
   */
  function closeGroup(detailsEl, tabs) {
    const tabIds = tabs.map((t) => t.id).filter((id) => id !== undefined);

    if (tabIds.length === 0) return;

    chrome.tabs.remove(tabIds, () => {
      if (chrome.runtime.lastError) {
        console.error(
          "Failed to close group:",
          chrome.runtime.lastError.message,
        );
        return;
      }

      detailsEl.remove();
    });
  }

  /**
   * Activates a tab without focusing its window,
   * so the popup stays on top and visible.
   *
   * @param {chrome.tabs.Tab} tab
   */
  function activateTab(tab) {
    chrome.tabs.update(tab.id, { active: true }, () => {
      if (chrome.runtime.lastError) {
        console.error(
          "Failed to activate tab:",
          chrome.runtime.lastError.message,
        );
      }
    });
  }

  /**
   * Updates the group title span with a new tab count.
   *
   * @param {HTMLSpanElement} titleSpan
   * @param {number} count
   */
  function updateGroupTitle(titleSpan, count) {
    const currentText = titleSpan.textContent;
    const domain = currentText.replace(/\s*\(\d+\)\s*$/, "");
    titleSpan.textContent = `${domain} (${count})`;
  }

  /**
   * Sets up the filter input to show/hide tabs as the user types.
   * Matches against tab titles and URLs (case-insensitive).
   */
  function setupFilter() {
    const filterInput = document.getElementById("filter-input");
    const clearBtn = document.getElementById("filter-clear-btn");

    function applyFilter() {
      const query = filterInput.value.trim().toLowerCase();

      // Toggle clear button visibility
      clearBtn.style.display = query ? "block" : "none";

      const allGroups = container.querySelectorAll(".group");

      for (const group of allGroups) {
        const items = group.querySelectorAll("li");
        let visibleCount = 0;

        for (const item of items) {
          const title = item.dataset.title || "";
          const url = item.dataset.url || "";

          if (!query || title.includes(query) || url.includes(query)) {
            item.style.display = "";
            visibleCount++;
          } else {
            item.style.display = "none";
          }
        }

        // Show group only if it has visible items
        group.style.display = visibleCount === 0 ? "none" : "";
      }

      // Check if any group has visible items
      const anyVisible = [...container.querySelectorAll(".group")].some(
        (g) => g.style.display !== "none",
      );

      let emptyState = container.querySelector(".empty-state");
      if (!anyVisible && query) {
        if (!emptyState) {
          emptyState = document.createElement("div");
          emptyState.className = "empty-state";
          emptyState.textContent = "No matching tabs";
          container.appendChild(emptyState);
        }
      } else if (emptyState) {
        emptyState.remove();
      }
    }

    filterInput.addEventListener("input", applyFilter);

    clearBtn.addEventListener("click", () => {
      filterInput.value = "";
      filterInput.focus();
      applyFilter();
    });
  }
});
