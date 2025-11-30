// content_context.js
// 負責捕捉點擊位置並智慧提取主要內容區塊

let lastClickedElement = null;

// 監聽右鍵點擊事件，記錄點擊的元素
document.addEventListener("contextmenu", (event) => {
    lastClickedElement = event.target;
}, true);

// 監聽來自 Background 的訊息
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "getSmartBlock") {
        const text = identifyAndExtractBlock();
        sendResponse({ text: text });
    }
    return true; // 保持通道開啟以進行非同步回應
});

/**
 * 核心函式：識別並提取最佳區塊
 */
function identifyAndExtractBlock() {
    if (!lastClickedElement) {
        return document.body.innerText;
    }

    let current = lastClickedElement;
    let bestElement = document.body; // 預設為 body
    let maxScore = -1;
    
    // 向上遍歷最多 3 層 (Depth 0, 1, 2) - 嚴格限制範圍
    let depth = 0;
    const MAX_DEPTH = 3;

    while (current && current !== document.documentElement && depth < MAX_DEPTH) {
        // 跳過顯然不合適的節點 (如純文字節點或很小的 inline 元素，除非它是起點)
        if (current.nodeType === 1) { // 確保是 Element
            let score = scoreElement(current);
            
            // 因為範圍已經很小，越上層通常包含越完整的段落，所以我們可以反過來
            // 給 Depth 1 和 2 一點結構分數，讓它傾向於抓取容器而非單純的文字 span
            if (depth > 0) {
                score += 10; 
            }
            
            // Update winner if score is strictly higher
            if (score > maxScore) {
                maxScore = score;
                bestElement = current;
            }
        }
        current = current.parentElement;
        depth++;
    }
    
    // 對最佳元素進行清理並提取文字
    return extractCleanText(bestElement);
}

/**
 * 評分系統：判斷元素是否為主要內容容器
 */
function scoreElement(element) {
    let score = 0;
    const tagName = element.tagName.toUpperCase();
    const className = (element.className || "").toLowerCase();
    const id = (element.id || "").toLowerCase();
    const innerText = element.innerText || "";
    const textLen = innerText.length;

    // 1. 基礎過濾：字數太少通常不是文章主體
    if (textLen < 50) return -50;

    // 2. 標籤權重 (Semantic Tags)
    if (tagName === 'ARTICLE') score += 25;
    else if (tagName === 'MAIN') score += 20;
    else if (tagName === 'SECTION') score += 15;
    else if (tagName === 'DIV') score += 5;
    else if (['NAV', 'HEADER', 'FOOTER', 'ASIDE'].includes(tagName)) score -= 25;

    // 3. Class / ID 關鍵字匹配
    // 加分關鍵字
    const positiveRegex = /(article|content|post|entry|main|body|page-content)/i;
    if (positiveRegex.test(className) || positiveRegex.test(id)) score += 15;

    // 扣分關鍵字
    const negativeRegex = /(nav|sidebar|menu|footer|header|comment|ad-|banner|copyright)/i;
    if (negativeRegex.test(className) || negativeRegex.test(id)) score -= 20;

    // 4. 內容結構分析
    // 計算段落數量 <p>
    const pCount = element.querySelectorAll('p').length;
    if (pCount > 2) score += Math.min(pCount * 2, 20); // 最多加 20 分

    // 計算標題數量 <h1>-<h6>
    const hCount = element.querySelectorAll('h1, h2, h3, h4, h5, h6').length;
    if (hCount > 0) score += 5;

    // 5. 連結密度 (Link Density)
    // 導航列通常連結文字佔比很高，文章則很低
    const links = element.querySelectorAll('a');
    let linkTextLength = 0;
    links.forEach(a => linkTextLength += a.innerText.length);
    
    const linkDensity = textLen > 0 ? linkTextLength / textLen : 0;
    
    if (linkDensity > 0.4) score -= 30; // 超過 40% 是連結，極可能是導航或列表
    else if (linkDensity < 0.1) score += 10; // 連結很少，可能是純文章

    // 6. 字數權重 (適中長度最佳)
    // 我們偏好 500 - 5000 字的區塊
    if (textLen > 300 && textLen < 8000) score += 10;

    return score;
}

/**
 * 內容清理：移除干擾元素後提取文字
 */
function extractCleanText(element) {
    // 複製節點以避免破壞原始頁面
    const clone = element.cloneNode(true);

    // 定義要移除的垃圾選擇器
    const trashSelectors = [
        'script', 'style', 'noscript', 'iframe', 'svg',
        'nav', 'footer', 'header', 'aside',
        // More specific ad selectors to avoid false positives (e.g. "head", "thread", "read")
        '.ad-container', '.advertisement', '.ad-slot', '[id^="google_ads"]',
        '.sidebar', '#sidebar',
        '.comments', '#comments',
        '.menu', '.navigation',
        'button'
    ];

    // 移除垃圾
    trashSelectors.forEach(selector => {
        const junk = clone.querySelectorAll(selector);
        junk.forEach(el => el.remove());
    });

    // 處理換行與空白
    // 使用 innerText 會保留較好的可讀性格式，但我們再做一點修飾
    let text = clone.innerText;
    
    // 移除連續過多的換行
    text = text.replace(/\n{3,}/g, "\n\n");
    
    const finalText = text.trim();
    
    return finalText;
}
