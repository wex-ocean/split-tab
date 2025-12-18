class SplitTabBackground {
  constructor() {
    this.currentGrid = 1;
    this.focusMode = false;
    this.gridWindows = new Map();
    this.init();
  }

  init() {
    this.setupMessageListeners();
    this.setupCommandListeners();
    this.setupWindowListeners();
    this.loadSettings();
  }

  async loadSettings() {
    const result = await chrome.storage.local.get(['currentGrid', 'focusMode']);
    this.currentGrid = result.currentGrid || 1;
    this.focusMode = result.focusMode || false;
  }

  setupMessageListeners() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      this.handleMessage(message, sender, sendResponse);
      return true; // Keep message channel open for async response
    });
  }

  setupCommandListeners() {
    chrome.commands.onCommand.addListener((command) => {
      this.handleCommand(command);
    });
  }

  setupWindowListeners() {
    // Clean up grid windows when they're closed
    chrome.windows.onRemoved.addListener((windowId) => {
      this.gridWindows.delete(windowId);
    });

    // Handle tab updates for grid windows
    chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      if (changeInfo.status === 'complete' && this.isGridWindow(tab.windowId)) {
        this.updateGridWindow(tab.windowId);
      }
    });

    // Handle tab creation/removal
    chrome.tabs.onCreated.addListener((tab) => {
      if (this.isGridWindow(tab.windowId)) {
        this.updateGridWindow(tab.windowId);
      }
    });

    chrome.tabs.onRemoved.addListener((tabId, removeInfo) => {
      if (this.isGridWindow(removeInfo.windowId)) {
        this.updateGridWindow(removeInfo.windowId);
      }
    });
  }

  async handleMessage(message, sender, sendResponse) {
    try {
      switch (message.action) {
        case 'setGrid':
          await this.setGrid(message.gridSize);
          sendResponse({ success: true });
          break;

        case 'toggleFocusMode':
          await this.toggleFocusMode();
          sendResponse({ success: true });
          break;

        case 'createGridWindow':
          const windowId = await this.createGridWindow(message.tabs, message.gridSize);
          sendResponse({ success: true, windowId });
          break;

        case 'updateGrid':
          await this.updateGridLayout(sender.tab.windowId, message.gridSize);
          sendResponse({ success: true });
          break;

        case 'getTabs':
          const tabs = await this.getTabsForGrid(sender.tab.windowId);
          sendResponse({ tabs });
          break;

        case 'rearrangeTabs':
          await this.rearrangeTabs(sender.tab.windowId, message.tabOrder);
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

  async handleCommand(command) {
    try {
      switch (command) {
        case 'toggle-grid-2':
          await this.setGrid(2);
          break;
        case 'toggle-grid-3':
          await this.setGrid(6); // 2x3 grid
          break;
        case 'toggle-grid-4':
          await this.setGrid(4);
          break;
        case 'focus-mode':
          await this.toggleFocusMode();
          break;
      }
    } catch (error) {
      console.error('Error handling command:', error);
    }
  }

  async setGrid(gridSize) {
    this.currentGrid = gridSize;
    await chrome.storage.local.set({ currentGrid: gridSize });

    // Update all open grid windows
    for (const windowId of this.gridWindows.keys()) {
      await this.updateGridLayout(windowId, gridSize);
    }

    // Notify all grid view tabs
    await this.notifyGridWindows('gridChanged', { gridSize });
  }

  async toggleFocusMode() {
    this.focusMode = !this.focusMode;
    await chrome.storage.local.set({ focusMode: this.focusMode });

    // Apply focus mode to current window
    const currentWindow = await chrome.windows.getCurrent();
    if (this.focusMode) {
      await chrome.windows.update(currentWindow.id, {
        state: 'maximized'
      });
    } else {
      await chrome.windows.update(currentWindow.id, {
        state: 'normal'
      });
    }

    // Notify grid windows
    await this.notifyGridWindows('focusModeChanged', { focusMode: this.focusMode });
  }

  async createGridWindow(tabs, gridSize) {
    try {
      // Get current window dimensions
      const currentWindow = await chrome.windows.getCurrent();
      
      // Calculate optimal window size based on grid
      const gridDimensions = this.getGridDimensions(gridSize);
      const windowWidth = Math.min(1400, Math.floor(currentWindow.width * 0.9));
      const windowHeight = Math.min(900, Math.floor(currentWindow.height * 0.9));

      // Create new window
      const newWindow = await chrome.windows.create({
        url: chrome.runtime.getURL('grid-view.html'),
        type: 'normal',
        width: windowWidth,
        height: windowHeight,
        left: Math.floor((currentWindow.width - windowWidth) / 2),
        top: Math.floor((currentWindow.height - windowHeight) / 2)
      });

      // Register as grid window
      this.gridWindows.set(newWindow.id, {
        gridSize: gridSize || this.currentGrid,
        tabs: tabs || []
      });

      return newWindow.id;
    } catch (error) {
      console.error('Error creating grid window:', error);
      throw error;
    }
  }

  async updateGridLayout(windowId, gridSize) {
    if (!this.isGridWindow(windowId)) return;

    const gridInfo = this.gridWindows.get(windowId);
    if (gridInfo) {
      gridInfo.gridSize = gridSize;
      this.gridWindows.set(windowId, gridInfo);
    }

    // Send update to the grid view
    const tabs = await chrome.tabs.query({ windowId });
    const gridTab = tabs.find(tab => tab.url.includes('grid-view.html'));
    
    if (gridTab) {
      try {
        await chrome.tabs.sendMessage(gridTab.id, {
          action: 'updateGrid',
          gridSize
        });
      } catch (error) {
        // Tab might not be ready yet
        console.warn('Could not send message to grid tab:', error);
      }
    }
  }

  async getTabsForGrid(windowId) {
    try {
      const tabs = await chrome.tabs.query({ windowId });
      return tabs.filter(tab => !tab.url.includes('grid-view.html')).map(tab => ({
        id: tab.id,
        title: tab.title,
        url: tab.url,
        favIconUrl: tab.favIconUrl,
        active: tab.active,
        index: tab.index
      }));
    } catch (error) {
      console.error('Error getting tabs for grid:', error);
      return [];
    }
  }

  async rearrangeTabs(windowId, tabOrder) {
    try {
      // Move tabs according to the new order
      for (let i = 0; i < tabOrder.length; i++) {
        const tabId = tabOrder[i];
        await chrome.tabs.move(tabId, { index: i });
      }
    } catch (error) {
      console.error('Error rearranging tabs:', error);
      throw error;
    }
  }

  async notifyGridWindows(action, data) {
    for (const windowId of this.gridWindows.keys()) {
      try {
        const tabs = await chrome.tabs.query({ windowId });
        const gridTab = tabs.find(tab => tab.url.includes('grid-view.html'));
        
        if (gridTab) {
          await chrome.tabs.sendMessage(gridTab.id, {
            action,
            ...data
          });
        }
      } catch (error) {
        // Tab might be closed or not ready
        console.warn('Could not notify grid window:', error);
      }
    }
  }

  isGridWindow(windowId) {
    return this.gridWindows.has(windowId);
  }

  getGridDimensions(gridSize) {
    const dimensions = {
      1: { rows: 1, cols: 1 },
      2: { rows: 1, cols: 2 },
      4: { rows: 2, cols: 2 },
      6: { rows: 2, cols: 3 },
      8: { rows: 2, cols: 4 }
    };
    return dimensions[gridSize] || dimensions[1];
  }

  async updateGridWindow(windowId) {
    // Debounce rapid updates
    clearTimeout(this.updateTimeout);
    this.updateTimeout = setTimeout(async () => {
      const tabs = await this.getTabsForGrid(windowId);
      const gridInfo = this.gridWindows.get(windowId);
      
      if (gridInfo) {
        gridInfo.tabs = tabs;
        this.gridWindows.set(windowId, gridInfo);
      }

      // Notify the grid view of tab changes
      await this.notifyGridWindows('tabsChanged', { tabs, windowId });
    }, 100);
  }
}

// Initialize background service
new SplitTabBackground();