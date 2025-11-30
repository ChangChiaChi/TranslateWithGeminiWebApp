chrome.runtime.onInstalled.addListener(() => {
  updateContextMenus();
});

chrome.runtime.onStartup.addListener(() => {
  updateContextMenus();
});

// Listen for messages from popup to refresh menus
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "refreshContextMenu") {
        updateContextMenus();
        sendResponse({status: "updated"});
    }
});

function updateContextMenus() {
  chrome.contextMenus.removeAll(() => {
    // 1. Standard Translate Menu
    chrome.contextMenus.create({
      id: "send-to-gemini",
      title: "Send to Gemini Translate...",
      contexts: ["selection", "page", "link", "image"]
    });

    // 2. Summarize Menu
    chrome.contextMenus.create({
      id: "summarize-with-gemini",
      title: "Summarize with Gemini...",
      contexts: ["selection", "page", "link", "image"]
    });
    
    // 3. Page Translate Menu (Full Page)
    chrome.contextMenus.create({
      id: "translate-page",
      title: "Translate Page...",
      contexts: ["page", "image"]
    });

    // 4. Load Custom Menus from Storage
    chrome.storage.local.get(['customMenus'], (result) => {
        const menus = result.customMenus || [];
        
        if (menus.length > 0) {
            // Add a separator if there are custom menus
            chrome.contextMenus.create({
                id: "sep-custom",
                type: "separator",
                contexts: ["selection", "page", "link", "image"]
            });

            // Create each custom menu item
            menus.forEach(menu => {
                chrome.contextMenus.create({
                    id: `custom_menu_${menu.id}`,
                    title: menu.title || "Custom Prompt",
                    contexts: ["selection", "page", "link", "image"]
                });
            });
        }
        console.log("Context menus updated. Custom menus count:", menus.length);
    });
  });
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  // 1. Determine Action Type & Settings
  let actionType = 'translate';
  let customData = null;

  if (info.menuItemId === "send-to-gemini") {
      actionType = 'translate';
      executeAction(info, tab, actionType, null);

  } else if (info.menuItemId === "summarize-with-gemini") {
      actionType = 'summarize';
      executeAction(info, tab, actionType, null);

  } else if (info.menuItemId === "translate-page") {
      handleTranslatePage(tab);

  } else if (info.menuItemId.startsWith("custom_menu_")) {
      actionType = 'custom';
      const menuId = info.menuItemId.replace("custom_menu_", "");
      
      chrome.storage.local.get(['customMenus'], (result) => {
          const menus = result.customMenus || [];
          const targetMenu = menus.find(m => m.id === menuId);
          if (targetMenu) {
              customData = { prefix: targetMenu.prefix, suffix: targetMenu.suffix };
              executeAction(info, tab, actionType, customData);
          } else {
             console.error("Custom menu not found");
          }
      });
  }
});

// 2. Unified Execution Flow
function executeAction(info, tab, actionType, customData) {
    getContentFromContext(info, tab)
        .then(contentData => {
            // contentData contains: { text: string, isLink: boolean }
            
            // Merge isLink into customData so content_gemini.js knows how to prompt
            const finalCustomData = customData ? { ...customData, isLink: contentData.isLink } : { isLink: contentData.isLink };
            
            openGeminiAndSend(contentData.text, actionType, finalCustomData);
        })
        .catch(err => {
            console.error("Failed to get content:", err);
            // Optional: Show a notification or alert to user
        });
}

// 3. Smart Content Extraction (The "Logic" Layer)
function getContentFromContext(info, tab) {
    return new Promise((resolve, reject) => {
        // Case A: Selected Text (Priority 1)
        if (info.selectionText) {
            resolve({ text: info.selectionText, isLink: false });
            return;
        }

        // Case B: Smart Block (Fallback)
        // Send message to content script to extract block
        chrome.tabs.sendMessage(tab.id, { action: "getSmartBlock" }, (response) => {
            if (chrome.runtime.lastError) {
                // Content script might not be injected in some system pages (e.g. chrome://)
                console.warn("Content script communication error:", chrome.runtime.lastError.message);
                reject(new Error("Content script unavailable"));
                return;
            }

            if (response && response.text) {
                resolve({ text: response.text, isLink: false });
            } else {
                // Extreme fallback: If block extraction fails completely, maybe just page title?
                // Or reject.
                reject(new Error("No text extracted from block"));
            }
        });
    });
}

function handleTranslatePage(tab) {
    chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => document.body.innerText
    }, (results) => {
      if (results && results[0] && results[0].result) {
        const pageText = results[0].result;
        openGeminiAndSend(pageText, 'translate');
      } else {
        console.error("Failed to retrieve page text.");
      }
    });
}

function openGeminiAndSend(text, actionType = 'translate', customData = null) {
    // Open Gemini in a new tab
    chrome.tabs.create({ url: "https://gemini.google.com/app" }, (newTab) => {
      // Wait for the tab to load
      chrome.tabs.onUpdated.addListener(function listener(tabId, changeInfo) {
        if (tabId === newTab.id && changeInfo.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(listener);
          
          // Fetch general settings
          chrome.storage.local.get(['summarySettings'], (result) => {
             const settings = result.summarySettings;
             
             // Send the message
             chrome.tabs.sendMessage(tabId, {
               action: "pasteAndSend",
               text: text,
               actionType: actionType,
               settings: settings,
               customData: customData 
             });
          });
        }
      });
    });
}