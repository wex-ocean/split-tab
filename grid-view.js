class SplitTabGridView {
  constructor() {
    this.currentGrid = 4;
    this.tabs = [];
    this.focusMode = false;
    this.draggedTab = null;
    this.theme = 'light';
    this.isDragging = false;
    this.init();
  }

  async init() {
    await this.loadSettings();
    this.setupEventListeners();
    this.setupMessageListener();
    this.setupDragAndDrop();
    await this.loadTabs();
    this.updateUI();
    this.hideLoading();
  }

  async loadSettings() {
    try {
      const result = await chrome.storage.local.get(['currentGrid', 'theme', 'focusMode']);
      this.currentGrid = result.currentGrid || 4;
      this.theme = result.theme || 'light';
      this.focusMode = result.focusMode || false;
      
      if (this.theme === 'dark') {
        document.documentElement.setAttribute('data-theme', 'dark');
      }
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  }

  setupEventListeners() {
    // Grid selector buttons
    document.querySelectorAll('.grid-option').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const gridSize = parseInt(e.currentTarget.dataset.grid);
        this.changeGrid(gridSize);
      });
    });

    // Header buttons
    document.getElementById('focusMode').addEventListener('click', () => {
      this.toggleFocusMode();
    });

    document.getElementById('refreshGrid').addEventListener('click', () => {
      this.refreshGrid();
    });

    document.getElementById('themeToggle').addEventListener('click', () => {
      this.toggleTheme();
    });

    document.getElementById('openNewTab').addEventListener('click', () => {
      this.openNewTab();
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      this.handleKeyboard(e);
    });

    // Window resize
    window.addEventListener('resize', () => {
      this.handleResize();
    });
  }

  setupMessageListener() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      this.handleMessage(message, sender, sendResponse);
      return true;
    });
  }

  async handleMessage(message, sender, sendResponse) {
    try {
      switch (message.action) {
        case 'initGrid':
          this.currentGrid = message.gridSize || 4;
          await this.loadTabs();
          this.updateUI();
          sendResponse({ success: true });
          break;

        case 'updateGrid':
          this.currentGrid = message.gridSize;
          this.updateGridLayout();
          sendResponse({ success: true });
          break;

        case 'gridChanged':
          this.currentGrid = message.gridSize;
          this.updateGridLayout();
          sendResponse({ success: true });
          break;

        case 'focusModeChanged':
          this.focusMode = message.focusMode;
          this.updateFocusMode();
          sendResponse({ success: true });
          break;

        case 'tabsChanged':
          await this.loadTabs();
          this.updateUI();
          sendResponse({ success: true });
          break;

        default:
          sendResponse({ error: 'Unknown action' });
      }
    } catch (error) {
      console.error('Error handling message:', error);
      sendResponse({ error: error.message });
    }
  }

  async loadTabs() {
    try {
      const response = await chrome.runtime.sendMessage({
        action: 'getTabs'
      });
      
      if (response && response.tabs) {
        this.tabs = response.tabs;
      } else {
        // Fallback: get tabs directly
        const tabs = await chrome.tabs.query({ currentWindow: true });
        this.tabs = tabs.filter(tab => !tab.url.includes('grid-view.html')).map(tab => ({
          id: tab.id,
          title: tab.title,
          url: tab.url,
          favIconUrl: tab.favIconUrl,
          active: tab.active,
          index: tab.index
        }));
      }
    } catch (error) {
      console.error('Error loading tabs:', error);
      this.tabs = [];
    }
  }

  async changeGrid(gridSize) {
    this.currentGrid = gridSize;
    
    // Update active button
    document.querySelectorAll('.grid-option').forEach(btn => {
      btn.classList.remove('active');
    });
    document.querySelector(`[data-grid="${gridSize}"]`).classList.add('active');

    // Save to storage and notify background
    try {
      await chrome.storage.local.set({ currentGrid: gridSize });
      await chrome.runtime.sendMessage({
        action: 'updateGrid',
        gridSize: gridSize
      });
    } catch (error) {
      console.error('Error updating grid:', error);
    }

    this.updateGridLayout();
  }

  updateGridLayout() {
    const gridLayout = document.getElementById('gridLayout');
    const gridClasses = ['grid-1', 'grid-2', 'grid-4', 'grid-6', 'grid-8'];
    
    // Remove all grid classes
    gridClasses.forEach(cls => gridLayout.classList.remove(cls));
    
    // Add current grid class
    const gridClass = `grid-${this.currentGrid}`;
    gridLayout.classList.add(gridClass);

    this.renderGridItems();
    this.updateInfo();
  }

  renderGridItems() {
    const gridLayout = document.getElementById('gridLayout');
    const emptyState = document.getElementById('emptyState');
    
    if (this.tabs.length === 0) {
      gridLayout.innerHTML = '';
      gridLayout.classList.remove('visible');
      emptyState.classList.add('visible');
      return;
    }

    emptyState.classList.remove('visible');
    
    // Calculate grid dimensions
    const gridDimensions = this.getGridDimensions(this.currentGrid);
    const totalSlots = gridDimensions.rows * gridDimensions.cols;
    
    const items = [];
    
    // Create grid items for tabs
    for (let i = 0; i < totalSlots; i++) {
      const tab = this.tabs[i];
      
      if (tab) {
        items.push(this.createTabGridItem(tab, i));
      } else {
        items.push(this.createEmptyGridItem(i));
      }
    }
    
    gridLayout.innerHTML = items.join('');
    
    // Add event listeners
    this.attachGridItemListeners();
    
    // Show grid with animation
    setTimeout(() => {
      gridLayout.classList.add('visible');
    }, 50);
  }

  createTabGridItem(tab, index) {
    const favicon = tab.favIconUrl || 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="%23666" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>';
    
    return `
      <div class="grid-item ${tab.active ? 'active' : ''}" 
           data-tab-id="${tab.id}" 
           data-index="${index}"
           draggable="true"
           tabindex="0">
        <div class="tab-header">
          <img class="tab-favicon" src="${favicon}" alt="" onerror="this.src='data:image/svg+xml,<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 24 24\\"><path fill=\\"%23666\\" d=\\"M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z\\"/></svg>'">
          <div class="tab-title" title="${tab.title}">${tab.title}</div>
          <div class="tab-actions">
            <button class="tab-action" data-action="focus" title="Focus tab">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="2"/>
                <path d="M12 1v6m0 6v6m11-7h-6m-6 0H1" stroke="currentColor" stroke-width="2"/>
              </svg>
            </button>
            <button class="tab-action" data-action="close" title="Close tab">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                <path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2"/>
              </svg>
            </button>
          </div>
        </div>
        <div class="tab-preview loading">
          <div class="tab-loading">
            <div class="spinner"></div>
            <span>Loading preview...</span>
          </div>
        </div>
      </div>
    `;
  }

  createEmptyGridItem(index) {
    return `
      <div class="grid-item empty" 
           data-index="${index}"
           data-empty="true">
        <span>Drop a tab here</span>
      </div>
    `;
  }

  attachGridItemListeners() {
    // Click handlers for grid items
    document.querySelectorAll('.grid-item:not(.empty)').forEach(item => {
      item.addEventListener('click', (e) => {
        if (!e.target.closest('.tab-actions')) {
          this.focusTab(parseInt(item.dataset.tabId));
        }
      });

      // Double-click to maximize
      item.addEventListener('dblclick', () => {
        this.maximizeTab(parseInt(item.dataset.tabId));
      });
    });

    // Tab action buttons
    document.querySelectorAll('.tab-action').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const action = btn.dataset.action;
        const tabId = parseInt(btn.closest('.grid-item').dataset.tabId);
        
        if (action === 'focus') {
          this.focusTab(tabId);
        } else if (action === 'close') {
          this.closeTab(tabId);
        }
      });
    });
  }

  setupDragAndDrop() {
    let dragPreview = document.getElementById('dragPreview');

    document.addEventListener('dragstart', (e) => {
      if (e.target.classList.contains('grid-item') && !e.target.classList.contains('empty')) {
        this.isDragging = true;
        this.draggedTab = {
          id: parseInt(e.target.dataset.tabId),
          index: parseInt(e.target.dataset.index)
        };
        
        e.target.classList.add('dragging');
        
        // Setup drag preview
        const title = e.target.querySelector('.tab-title').textContent;
        const favicon = e.target.querySelector('.tab-favicon').src;
        
        dragPreview.querySelector('.preview-title').textContent = title;
        dragPreview.querySelector('.preview-favicon').src = favicon;
        
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', '');
      }
    });

    document.addEventListener('dragover', (e) => {
      if (this.isDragging) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        
        // Update drag preview position
        dragPreview.style.left = (e.clientX + 10) + 'px';
        dragPreview.style.top = (e.clientY + 10) + 'px';
        dragPreview.classList.add('visible');
        
        // Highlight drop target
        const dropTarget = e.target.closest('.grid-item');
        if (dropTarget && dropTarget !== document.querySelector('.grid-item.dragging')) {
          document.querySelectorAll('.grid-item').forEach(item => {
            item.classList.remove('drag-over');
          });
          dropTarget.classList.add('drag-over');
        }
      }
    });

    document.addEventListener('drop', (e) => {
      if (this.isDragging) {
        e.preventDefault();
        
        const dropTarget = e.target.closest('.grid-item');
        if (dropTarget && this.draggedTab) {
          const targetIndex = parseInt(dropTarget.dataset.index);
          this.moveTab(this.draggedTab.index, targetIndex);
        }
      }
    });

    document.addEventListener('dragend', (e) => {
      if (this.isDragging) {
        this.isDragging = false;
        this.draggedTab = null;
        
        // Clean up drag styles
        document.querySelectorAll('.grid-item').forEach(item => {
          item.classList.remove('dragging', 'drag-over');
        });
        
        dragPreview.classList.remove('visible');
      }
    });
  }

  async moveTab(fromIndex, toIndex) {
    if (fromIndex === toIndex) return;
    
    try {
      // Rearrange tabs array
      const tab = this.tabs[fromIndex];
      if (!tab) return;
      
      // Remove from old position
      this.tabs.splice(fromIndex, 1);
      
      // Insert at new position
      this.tabs.splice(toIndex, 0, tab);
      
      // Update tab order in Chrome
      const tabOrder = this.tabs.map(t => t.id);
      await chrome.runtime.sendMessage({
        action: 'rearrangeTabs',
        tabOrder: tabOrder
      });
      
      // Re-render grid
      this.renderGridItems();
      
    } catch (error) {
      console.error('Error moving tab:', error);
    }
  }

  async focusTab(tabId) {
    try {
      await chrome.tabs.update(tabId, { active: true });
      
      // Update active state in UI
      document.querySelectorAll('.grid-item').forEach(item => {
        item.classList.remove('active');
      });
      
      const activeItem = document.querySelector(`[data-tab-id="${tabId}"]`);
      if (activeItem) {
        activeItem.classList.add('active');
      }
    } catch (error) {
      console.error('Error focusing tab:', error);
    }
  }

  async maximizeTab(tabId) {
    try {
      await chrome.tabs.update(tabId, { active: true });
      await chrome.windows.update(chrome.windows.WINDOW_ID_CURRENT, {
        state: 'maximized'
      });
    } catch (error) {
      console.error('Error maximizing tab:', error);
    }
  }

  async closeTab(tabId) {
    try {
      await chrome.tabs.remove(tabId);
      
      // Remove from local tabs array
      this.tabs = this.tabs.filter(tab => tab.id !== tabId);
      
      // Re-render grid
      this.renderGridItems();
      this.updateInfo();
      
    } catch (error) {
      console.error('Error closing tab:', error);
    }
  }

  async toggleFocusMode() {
    this.focusMode = !this.focusMode;
    
    try {
      await chrome.storage.local.set({ focusMode: this.focusMode });
      await chrome.runtime.sendMessage({
        action: 'toggleFocusMode'
      });
    } catch (error) {
      console.error('Error toggling focus mode:', error);
    }
    
    this.updateFocusMode();
  }

  updateFocusMode() {
    const container = document.querySelector('.grid-container');
    const focusBtn = document.getElementById('focusMode');
    
    if (this.focusMode) {
      container.classList.add('focus-mode');
      focusBtn.classList.add('active');
    } else {
      container.classList.remove('focus-mode');
      focusBtn.classList.remove('active');
    }
  }

  async toggleTheme() {
    this.theme = this.theme === 'light' ? 'dark' : 'light';
    
    if (this.theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }

    await chrome.storage.local.set({ theme: this.theme });
  }

  async refreshGrid() {
    this.showLoading();
    await this.loadTabs();
    this.updateUI();
    this.hideLoading();
  }

  async openNewTab() {
    try {
      await chrome.tabs.create({ active: false });
    } catch (error) {
      console.error('Error opening new tab:', error);
    }
  }

  handleKeyboard(e) {
    // Grid switching shortcuts
    if (e.ctrlKey && e.shiftKey) {
      switch (e.key) {
        case '1':
          e.preventDefault();
          this.changeGrid(1);
          break;
        case '2':
          e.preventDefault();
          this.changeGrid(2);
          break;
        case '3':
          e.preventDefault();
          this.changeGrid(6);
          break;
        case '4':
          e.preventDefault();
          this.changeGrid(4);
          break;
        case '8':
          e.preventDefault();
          this.changeGrid(8);
          break;
        case 'F':
        case 'f':
          e.preventDefault();
          this.toggleFocusMode();
          break;
        case 'R':
        case 'r':
          e.preventDefault();
          this.refreshGrid();
          break;
      }
    }
    
    // Tab navigation with arrow keys
    if (e.key.startsWith('Arrow')) {
      const activeItem = document.querySelector('.grid-item.active');
      if (activeItem) {
        e.preventDefault();
        this.navigateGrid(e.key, activeItem);
      }
    }
  }

  navigateGrid(direction, currentItem) {
    const allItems = Array.from(document.querySelectorAll('.grid-item:not(.empty)'));
    const currentIndex = allItems.indexOf(currentItem);
    const gridDimensions = this.getGridDimensions(this.currentGrid);
    
    let targetIndex = currentIndex;
    
    switch (direction) {
      case 'ArrowUp':
        targetIndex = Math.max(0, currentIndex - gridDimensions.cols);
        break;
      case 'ArrowDown':
        targetIndex = Math.min(allItems.length - 1, currentIndex + gridDimensions.cols);
        break;
      case 'ArrowLeft':
        if (currentIndex % gridDimensions.cols > 0) {
          targetIndex = currentIndex - 1;
        }
        break;
      case 'ArrowRight':
        if ((currentIndex + 1) % gridDimensions.cols !== 0 && currentIndex < allItems.length - 1) {
          targetIndex = currentIndex + 1;
        }
        break;
    }
    
    if (targetIndex !== currentIndex && allItems[targetIndex]) {
      const tabId = parseInt(allItems[targetIndex].dataset.tabId);
      this.focusTab(tabId);
    }
  }

  handleResize() {
    // Debounce resize handling
    clearTimeout(this.resizeTimeout);
    this.resizeTimeout = setTimeout(() => {
      this.updateGridLayout();
    }, 250);
  }

  updateUI() {
    this.updateGridLayout();
    this.updateInfo();
    this.updateActiveGridButton();
  }

  updateInfo() {
    const gridLabels = {
      1: '1×1',
      2: '1×2',
      4: '2×2',
      6: '2×3',
      8: '2×4'
    };
    
    document.getElementById('gridSize').textContent = gridLabels[this.currentGrid] || '2×2';
    document.getElementById('tabCount').textContent = `${this.tabs.length} tab${this.tabs.length !== 1 ? 's' : ''}`;
  }

  updateActiveGridButton() {
    document.querySelectorAll('.grid-option').forEach(btn => {
      btn.classList.remove('active');
    });
    
    const activeBtn = document.querySelector(`[data-grid="${this.currentGrid}"]`);
    if (activeBtn) {
      activeBtn.classList.add('active');
    }
  }

  getGridDimensions(gridSize) {
    const dimensions = {
      1: { rows: 1, cols: 1 },
      2: { rows: 1, cols: 2 },
      4: { rows: 2, cols: 2 },
      6: { rows: 2, cols: 3 },
      8: { rows: 2, cols: 4 }
    };
    return dimensions[gridSize] || dimensions[4];
  }

  showLoading() {
    document.getElementById('loadingOverlay').classList.add('visible');
  }

  hideLoading() {
    document.getElementById('loadingOverlay').classList.remove('visible');
  }
}

// Initialize grid view when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
  new SplitTabGridView();
});