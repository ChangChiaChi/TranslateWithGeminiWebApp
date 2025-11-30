const lengthSlider = document.getElementById('lengthSlider');
  const minLengthInput = document.getElementById('minLength');
  const maxLengthInput = document.getElementById('maxLength');
  const currentLengthDisplay = document.getElementById('currentLengthDisplay');
  
  const customMenusList = document.getElementById('customMenusList');
  const addMenuBtn = document.getElementById('addMenuBtn');

  // IO Elements
  const exportBtn = document.getElementById('exportBtn');
  const importBtn = document.getElementById('importBtn');
  const importInput = document.getElementById('importInput');

  // Data state
  let customMenus = [];

  // Default settings for summary
  const defaults = {
    sliderValue: 50,
    minLength: 200,
    maxLength: 600
  };

  // Load settings
  chrome.storage.local.get(['summarySettings', 'customMenus'], (result) => {
    // 1. Load Summary Settings
    const settings = { ...defaults, ...result.summarySettings };
    lengthSlider.value = settings.sliderValue;
    minLengthInput.value = settings.minLength;
    maxLengthInput.value = settings.maxLength;
    
    updateDisplay();

    // 2. Load Custom Menus
    if (result.customMenus) {
        // Force collapse all menus on load
        customMenus = result.customMenus.map(menu => ({ ...menu, expanded: false }));
    } else {
        // Migration check: if old single custom settings exist, convert to first menu item
        if (settings.customPrefix || settings.customSuffix) {
            customMenus.push({
                id: Date.now().toString(),
                title: "My Custom Prompt",
                prefix: settings.customPrefix || "",
                suffix: settings.customSuffix || "",
                expanded: false // Default to collapsed
            });
            saveMenus(false); // Save migrated data
        }
    }
    renderMenus();
  });

  // --- Summary Settings Logic ---

  function updateDisplay() {
    const min = parseInt(minLengthInput.value, 10);
    const max = parseInt(maxLengthInput.value, 10);
    const percentage = parseInt(lengthSlider.value, 10);
    const targetLength = Math.round(min + (max - min) * (percentage / 100));
    
    currentLengthDisplay.textContent = targetLength;
    currentLengthDisplay.classList.remove('pulse');
    void currentLengthDisplay.offsetWidth; 
    currentLengthDisplay.classList.add('pulse');
  }

  function saveSummarySettings() {
    const settings = {
      sliderValue: parseInt(lengthSlider.value, 10),
      minLength: parseInt(minLengthInput.value, 10),
      maxLength: parseInt(maxLengthInput.value, 10)
    };
    chrome.storage.local.set({ summarySettings: settings }, () => {
      console.log('Summary settings saved');
    });
  }

  lengthSlider.addEventListener('input', () => { updateDisplay(); saveSummarySettings(); });
  minLengthInput.addEventListener('change', () => { updateDisplay(); saveSummarySettings(); });
  maxLengthInput.addEventListener('change', () => { updateDisplay(); saveSummarySettings(); });

  // Spinner Logic
  document.querySelectorAll('.spin-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const targetId = btn.getAttribute('data-target');
      const input = document.getElementById(targetId);
      const isUp = btn.classList.contains('up');
      let val = parseInt(input.value, 10) || 0;
      val += isUp ? 1 : -1;
      const min = parseInt(input.getAttribute('min'), 10);
      const max = parseInt(input.getAttribute('max'), 10);
      if (!isNaN(min) && val < min) val = min;
      if (!isNaN(max) && val > max) val = max;
      input.value = val;
      input.dispatchEvent(new Event('change'));
    });
  });


  // --- Custom Menus Logic ---

  function renderMenus() {
      customMenusList.innerHTML = '';
      
      customMenus.forEach((menu, index) => {
          const card = document.createElement('div');
          card.className = `menu-card card ${menu.expanded ? 'expanded' : 'collapsed'}`;
          
          // Arrow icon direction based on state
          const arrowIcon = menu.expanded ? '▼' : '▶';
          
          card.innerHTML = `
            <div class="menu-header">
                <button class="icon-btn toggle-btn" data-index="${index}">${arrowIcon}</button>
                <input type="text" class="menu-title-input" value="${escapeHtml(menu.title)}" placeholder="Menu Name" data-id="${menu.id}">
                <div class="menu-actions">
                    <button class="icon-btn move-up" data-index="${index}" ${index === 0 ? 'disabled' : ''}>▲</button>
                    <button class="icon-btn move-down" data-index="${index}" ${index === customMenus.length - 1 ? 'disabled' : ''}>▼</button>
                    <button class="icon-btn delete-btn" data-index="${index}">×</button>
                </div>
            </div>
            <div class="menu-body" style="${menu.expanded ? 'display: block;' : 'display: none;'}">
                <textarea class="menu-prefix" rows="2" placeholder="Prefix (e.g., Analyze this...)" data-id="${menu.id}">${escapeHtml(menu.prefix)}</textarea>
                <textarea class="menu-suffix" rows="2" placeholder="Suffix (e.g., ...in detail)" data-id="${menu.id}">${escapeHtml(menu.suffix)}</textarea>
            </div>
          `;
          customMenusList.appendChild(card);
      });

      // Bind events
      
      // Toggle Expand/Collapse
      document.querySelectorAll('.toggle-btn').forEach(btn => {
          btn.addEventListener('click', (e) => toggleMenu(parseInt(e.target.dataset.index)));
      });

      // Input changes
      document.querySelectorAll('.menu-title-input').forEach(input => {
          input.addEventListener('change', (e) => updateMenu(e.target.dataset.id, 'title', e.target.value));
          // Prevent clicking input from toggling if we attached click listener to header
          input.addEventListener('click', (e) => e.stopPropagation());
      });
      document.querySelectorAll('.menu-prefix').forEach(input => {
          input.addEventListener('change', (e) => updateMenu(e.target.dataset.id, 'prefix', e.target.value));
      });
      document.querySelectorAll('.menu-suffix').forEach(input => {
          input.addEventListener('change', (e) => updateMenu(e.target.dataset.id, 'suffix', e.target.value));
      });

      // Action buttons
      document.querySelectorAll('.move-up').forEach(btn => {
          btn.addEventListener('click', (e) => { e.stopPropagation(); moveMenu(parseInt(e.target.dataset.index), -1); });
      });
      document.querySelectorAll('.move-down').forEach(btn => {
          btn.addEventListener('click', (e) => { e.stopPropagation(); moveMenu(parseInt(e.target.dataset.index), 1); });
      });
      document.querySelectorAll('.delete-btn').forEach(btn => {
          btn.addEventListener('click', (e) => { e.stopPropagation(); deleteMenu(parseInt(e.target.dataset.index)); });
      });
  }

  function addMenu() {
      const newId = Date.now().toString();
      customMenus.push({
          id: newId,
          title: "New Menu Item",
          prefix: "",
          suffix: "",
          expanded: true // Open new items by default
      });
      saveMenus();
      renderMenus();
  }

  function toggleMenu(index) {
      customMenus[index].expanded = !customMenus[index].expanded;
      // We don't necessarily need to save 'expanded' state to storage if we don't want it to persist across sessions,
      // but saving it makes for a nice UX where it remembers what you were working on.
      saveMenus(); 
      renderMenus();
  }

  function deleteMenu(index) {
      customMenus.splice(index, 1);
      saveMenus();
      renderMenus();
  }

  function moveMenu(index, direction) {
      const newIndex = index + direction;
      if (newIndex < 0 || newIndex >= customMenus.length) return;
      
      // Swap
      [customMenus[index], customMenus[newIndex]] = [customMenus[newIndex], customMenus[index]];
      saveMenus();
      renderMenus();
  }

  function updateMenu(id, field, value) {
      const menu = customMenus.find(m => m.id === id);
      if (menu) {
          menu[field] = value;
          saveMenus();
      }
  }

  function saveMenus(shouldRender = false) {
      chrome.storage.local.set({ customMenus: customMenus }, () => {
          console.log('Custom menus saved');
          chrome.runtime.sendMessage({ action: "refreshContextMenu" });
          if (shouldRender) renderMenus();
      });
  }

  // --- Import / Export Logic ---

  function exportSettings() {
      const data = JSON.stringify(customMenus, null, 2);
      const blob = new Blob([data], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      
      const a = document.createElement('a');
      a.href = url;
      const date = new Date().toISOString().split('T')[0];
      a.download = `gemini-translator-menus-${date}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
  }

  function importSettings(event) {
      const file = event.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (e) => {
          try {
              const json = JSON.parse(e.target.result);
              if (Array.isArray(json)) {
                  // Basic validation: check if items have title/prefix/suffix
                  // We can be lenient and just accept what looks like an array of objects
                  if (confirm(`確認匯入 ${json.length} 個選單設定？這將覆蓋目前的設定。`)) {
                      // Reset expanded state on import for cleanliness
                      customMenus = json.map(m => ({ ...m, expanded: false }));
                      saveMenus(true);
                      alert('匯入成功！');
                  }
              } else {
                  alert('匯入失敗：檔案格式不正確 (應為 JSON 陣列)');
              }
          } catch (err) {
              console.error(err);
              alert('匯入失敗：JSON 解析錯誤');
          }
          // Clear input so same file can be selected again
          importInput.value = ''; 
      };
      reader.readAsText(file);
  }

  if (exportBtn) exportBtn.addEventListener('click', exportSettings);
  if (importBtn) importBtn.addEventListener('click', () => importInput.click());
  if (importInput) importInput.addEventListener('change', importSettings);


  function escapeHtml(text) {
      if (text === null || text === undefined) return "";
      return String(text)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#039;");
  }

  addMenuBtn.addEventListener('click', addMenu);