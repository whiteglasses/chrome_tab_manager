// Track the open popup window so we don't create duplicates
let popupWindowId = null;

chrome.action.onClicked.addListener(() => {
  // If a popup is already open, bring it to the front
  if (popupWindowId !== null) {
    chrome.windows.update(popupWindowId, { focused: true }, (win) => {
      if (chrome.runtime.lastError) {
        // Window was closed externally, create a new one
        popupWindowId = null;
        createPopup();
      }
    });
    return;
  }

  createPopup();
});

const POPUP_WIDTH = 340;
const POPUP_HEIGHT = 520;
const MIN_POPUP_HEIGHT = 520;
const POPUP_TOP_OFFSET = 90;
const POPUP_BOTTOM_MARGIN = 8;

function createPopup() {
  // Get the current browser window to position the popup near the toolbar button
  chrome.windows.getLastFocused({}, (win) => {
    if (chrome.runtime.lastError || !win) {
      // Fallback: center of screen
      chrome.windows.create(
        {
          url: "popup.html",
          type: "popup",
          width: POPUP_WIDTH,
          height: POPUP_HEIGHT,
          focused: true,
        },
        (window) => {
          if (!chrome.runtime.lastError) popupWindowId = window.id;
        },
      );
      return;
    }

    // Position popup near the top-right of the browser window
    // where the extension toolbar button is located
    const left = Math.max(0, win.left + (win.width || 800) - POPUP_WIDTH - 30);
    const top = Math.max(0, (win.top || 0) + POPUP_TOP_OFFSET);

    // Calculate adaptive height: fill from popup top to window bottom,
    // but at least the minimum height
    const windowBottom = (win.top || 0) + (win.height || 800);
    const availableHeight = windowBottom - top - POPUP_BOTTOM_MARGIN;
    const height = Math.max(MIN_POPUP_HEIGHT, Math.round(availableHeight));

    // Pass the browser window ID so the popup can query tabs from the right window
    const popupUrl = `popup.html?windowId=${win.id}`;

    chrome.windows.create(
      {
        url: popupUrl,
        type: "popup",
        width: POPUP_WIDTH,
        height: height,
        left: Math.round(left),
        top: Math.round(top),
        focused: true,
      },
      (window) => {
        if (chrome.runtime.lastError) {
          console.error(
            "Failed to create popup:",
            chrome.runtime.lastError.message,
          );
          return;
        }
        popupWindowId = window.id;
      },
    );
  });
}

// Clear the reference when the popup window is closed
chrome.windows.onRemoved.addListener((windowId) => {
  if (windowId === popupWindowId) {
    popupWindowId = null;
  }
});
