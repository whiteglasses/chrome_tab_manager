document.addEventListener("DOMContentLoaded", () => {
  const container = document.getElementById("groups-container");

  // Fetch all tabs and render them grouped by domain
  chrome.tabs.query({}, (tabs) => {
    if (chrome.runtime.lastError) {
      container.innerHTML = `<div class="empty-state">Error: ${chrome.runtime.lastError.message}</div>`;
      return;
    }

    const groups = groupByDomain(tabs);
    renderGroups(groups);
  });

  /**
   * Groups an array of Tab objects by their hostname.
   * Tabs with invalid URLs or internal pages go into "Other".
   *
   * @param {chrome.tabs.Tab[]} tabs
   * @returns {Map<string, chrome.tabs.Tab[]>}
   */
  function groupByDomain(tabs) {
    const map = new Map();

    for (const tab of tabs) {
      let hostname = "Other";

      if (tab.url) {
        try {
          const url = new URL(tab.url);
          if (url.protocol === "http:" || url.protocol === "https:") {
            hostname = url.hostname;
          }
        } catch {
          // Invalid URL, fall through to "Other"
        }
      }

      if (!map.has(hostname)) {
        map.set(hostname, []);
      }
      map.get(hostname).push(tab);
    }

    return map;
  }

  /**
   * Renders all domain groups into the container.
   *
   * @param {Map<string, chrome.tabs.Tab[]>} groups
   */
  function renderGroups(groups) {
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
   * Creates a <details> element for a domain group.
   *
   * @param {string} domain
   * @param {chrome.tabs.Tab[]} tabs
   * @returns {HTMLDetailsElement}
   */
  function createGroupElement(domain, tabs) {
    const details = document.createElement("details");
    details.open = true;

    // --- Summary (header) ---
    const summary = document.createElement("summary");

    const titleSpan = document.createElement("span");
    titleSpan.className = "group-title";
    titleSpan.textContent = `${domain} (${tabs.length})`;
    summary.appendChild(titleSpan);

    const closeGroupBtn = document.createElement("button");
    closeGroupBtn.className = "close-group-btn";
    closeGroupBtn.textContent = "✕";
    closeGroupBtn.title = "Close all tabs in this group";
    closeGroupBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      closeGroup(details, tabs);
    });
    summary.appendChild(closeGroupBtn);

    details.appendChild(summary);

    // --- Tab list ---
    const ul = document.createElement("ul");

    for (const tab of tabs) {
      const li = createTabItem(tab, details, ul, titleSpan);
      ul.appendChild(li);
    }

    details.appendChild(ul);
    return details;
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
});
