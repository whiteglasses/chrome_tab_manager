// Track the open popup window so we don't create duplicates
let popupWindowId = null;

chrome.action.onClicked.addListener(() => {
  // If a popup is already open, focus it instead of creating a new one
  if (popupWindowId !== null) {
    chrome.windows.update(popupWindowId, { focused: true }, (window) => {
      if (chrome.runtime.lastError) {
        // Window was closed, clear the reference and create a new one
        popupWindowId = null;
        createPopup();
      }
    });
    return;
  }

  createPopup();
});

function createPopup() {
  chrome.windows.create(
    {
      url: "popup.html",
      type: "popup",
      width: 340,
      height: 520,
      focused: true,
    },
    (window) => {
      if (chrome.runtime.lastError) {
        console.error("Failed to create popup:", chrome.runtime.lastError.message);
        return;
      }
      popupWindowId = window.id;
    }
  );
}

// Clear the reference when the popup window is closed
chrome.windows.onRemoved.addListener((windowId) => {
  if (windowId === popupWindowId) {
    popupWindowId = null;
  }
});
