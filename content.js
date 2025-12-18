// Content script for SplitTab extension
// This script runs on all web pages to provide integration features

class SplitTabContent {
  constructor() {
    this.isGridView = window.location.href.includes('grid-view.html');
    this.init();
  }

  init() {
    if (this.isGridView) {
      // Don't run content script features on the grid view page
      return;
    }

    this.setupMessageListener();
    this.setupKeyboardShortcuts();
    this.setupTabIndicators();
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
        case 'getPageInfo':
          const pageInfo = this.getPageInfo();
          sendResponse({ success: true, data: pageInfo });
          break;

        case 'highlightTab':
          this.highlightTab(message.highlight);
          sendResponse({ success: true });
          break;

        case 'capturePreview':
          const preview = await this.capturePreview();
          sendResponse({ success: true, preview });
          break;

        case 'injectGridIndicator':
          this.injectGridIndicator(message.gridInfo);
          sendResponse({ success: true });
          break;

        default:
          sendResponse({ error: 'Unknown action' });
      }
    } catch (error) {
      console.error('Content script error:', error);
      sendResponse({ error: error.message });
    }
  }

  setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      // Only handle shortcuts if not in an input field
      if (this.isInputFocused()) return;

      if (e.ctrlKey && e.shiftKey) {
        switch (e.key) {
          case 'G':
          case 'g':
            e.preventDefault();
            this.openGridView();
            break;
          case 'S':
          case 's':
            e.preventDefault();
            this.saveCurrentSession();
            break;
        }
      }
    });
  }

  setupTabIndicators() {
    // Add visual indicators when this tab is part of a grid
    this.checkGridStatus();
    
    // Listen for grid status changes
    chrome.storage.onChanged.addListener((changes, namespace) => {
      if (namespace === 'local' && (changes.currentGrid || changes.focusMode)) {
        this.checkGridStatus();
      }
    });
  }

  async checkGridStatus() {
    try {
      const result = await chrome.storage.local.get(['currentGrid', 'focusMode']);
      const currentGrid = result.currentGrid || 1;
      const focusMode = result.focusMode || false;

      if (currentGrid > 1) {
        this.showGridIndicator(currentGrid, focusMode);
      } else {
        this.hideGridIndicator();
      }
    } catch (error) {
      console.error('Error checking grid status:', error);
    }
  }

  showGridIndicator(gridSize, focusMode) {
    // Remove existing indicator
    this.hideGridIndicator();

    const indicator = document.createElement('div');
    indicator.id = 'splittab-indicator';
    indicator.innerHTML = `
      <div class="splittab-indicator-content">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
          <rect x="2" y="2" width="9" height="9" rx="2" stroke="currentColor" stroke-width="2"/>
          <rect x="13" y="2" width="9" height="9" rx="2" stroke="currentColor" stroke-width="2"/>
          <rect x="2" y="13" width="9" height="9" rx="2" stroke="currentColor" stroke-width="2"/>
          <rect x="13" y="13" width="9" height="9" rx="2" stroke="currentColor" stroke-width="2"/>
        </svg>
        <span class="splittab-grid-size">${this.getGridLabel(gridSize)}</span>
        ${focusMode ? '<span class="splittab-focus-badge">FOCUS</span>' : ''}
      </div>
    `;

    // Add styles
    const styles = `
      #splittab-indicator {
        position: fixed;
        top: 20px;
        right: 20px;
        background: rgba(59, 130, 246, 0.9);
        color: white;
        padding: 8px 12px;
        border-radius: 8px;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        font-size: 12px;
        font-weight: 500;
        z-index: 10000;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
        backdrop-filter: blur(8px);
        transition: all 0.3s ease;
        cursor: pointer;
        user-select: none;
      }
      
      #splittab-indicator:hover {
        background: rgba(59, 130, 246, 1);
        transform: translateY(-1px);
      }
      
      .splittab-indicator-content {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      
      .splittab-grid-size {
        font-weight: 600;
      }
      
      .splittab-focus-badge {
        background: rgba(255, 255, 255, 0.2);
        padding: 2px 6px;
        border-radius: 4px;
        font-size: 10px;
        margin-left: 4px;
      }
      
      @keyframes splittab-slide-in {
        from {
          opacity: 0;
          transform: translateX(100%);
        }
        to {
          opacity: 1;
          transform: translateX(0);
        }
      }
      
      #splittab-indicator {
        animation: splittab-slide-in 0.3s ease-out;
      }
    `;

    // Inject styles if not already present
    if (!document.getElementById('splittab-indicator-styles')) {
      const styleSheet = document.createElement('style');
      styleSheet.id = 'splittab-indicator-styles';
      styleSheet.textContent = styles;
      document.head.appendChild(styleSheet);
    }

    // Add click handler to open grid view
    indicator.addEventListener('click', () => {
      this.openGridView();
    });

    document.body.appendChild(indicator);

    // Auto-hide after 5 seconds unless hovered
    let hideTimeout = setTimeout(() => {
      if (indicator && !indicator.matches(':hover')) {
        this.hideGridIndicator();
      }
    }, 5000);

    indicator.addEventListener('mouseenter', () => {
      clearTimeout(hideTimeout);
    });

    indicator.addEventListener('mouseleave', () => {
      hideTimeout = setTimeout(() => {
        this.hideGridIndicator();
      }, 2000);
    });
  }

  hideGridIndicator() {
    const indicator = document.getElementById('splittab-indicator');
    if (indicator) {
      indicator.style.animation = 'splittab-slide-in 0.3s ease-out reverse';
      setTimeout(() => {
        if (indicator.parentNode) {
          indicator.parentNode.removeChild(indicator);
        }
      }, 300);
    }
  }

  getGridLabel(gridSize) {
    const labels = {
      1: '1×1',
      2: '1×2',
      4: '2×2',
      6: '2×3',
      8: '2×4'
    };
    return labels[gridSize] || '2×2';
  }

  async openGridView() {
    try {
      await chrome.runtime.sendMessage({
        action: 'createGridWindow'
      });
    } catch (error) {
      console.error('Error opening grid view:', error);
    }
  }

  async saveCurrentSession() {
    try {
      // Get current tabs
      const tabs = await chrome.tabs.query({ currentWindow: true });
      const sessionName = `Quick Save - ${document.title}`;
      
      const session = {
        id: Date.now().toString(),
        name: sessionName,
        gridSize: 4, // Default grid size
        tabs: tabs.map(tab => ({
          url: tab.url,
          title: tab.title,
          favIconUrl: tab.favIconUrl
        })),
        created: new Date().toISOString()
      };

      // Save to storage
      const { sessions = [] } = await chrome.storage.local.get(['sessions']);
      sessions.unshift(session);

      // Keep only last 10 sessions
      if (sessions.length > 10) {
        sessions.splice(10);
      }

      await chrome.storage.local.set({ sessions });
      
      // Show notification
      this.showNotification('Session saved successfully!');
      
    } catch (error) {
      console.error('Error saving session:', error);
      this.showNotification('Error saving session', 'error');
    }
  }

  showNotification(message, type = 'success') {
    // Remove existing notification
    const existing = document.getElementById('splittab-notification');
    if (existing) {
      existing.remove();
    }

    const notification = document.createElement('div');
    notification.id = 'splittab-notification';
    notification.className = `splittab-notification ${type}`;
    notification.textContent = message;

    // Add styles
    const styles = `
      .splittab-notification {
        position: fixed;
        top: 80px;
        right: 20px;
        background: ${type === 'error' ? '#ef4444' : '#10b981'};
        color: white;
        padding: 12px 16px;
        border-radius: 8px;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        font-size: 14px;
        font-weight: 500;
        z-index: 10001;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
        animation: splittab-notification-in 0.3s ease-out;
        max-width: 300px;
      }
      
      @keyframes splittab-notification-in {
        from {
          opacity: 0;
          transform: translateX(100%);
        }
        to {
          opacity: 1;
          transform: translateX(0);
        }
      }
      
      @keyframes splittab-notification-out {
        from {
          opacity: 1;
          transform: translateX(0);
        }
        to {
          opacity: 0;
          transform: translateX(100%);
        }
      }
    `;

    // Inject styles if not already present
    if (!document.getElementById('splittab-notification-styles')) {
      const styleSheet = document.createElement('style');
      styleSheet.id = 'splittab-notification-styles';
      styleSheet.textContent = styles;
      document.head.appendChild(styleSheet);
    }

    document.body.appendChild(notification);

    // Auto-remove after 3 seconds
    setTimeout(() => {
      if (notification.parentNode) {
        notification.style.animation = 'splittab-notification-out 0.3s ease-out';
        setTimeout(() => {
          if (notification.parentNode) {
            notification.parentNode.removeChild(notification);
          }
        }, 300);
      }
    }, 3000);
  }

  getPageInfo() {
    return {
      title: document.title,
      url: window.location.href,
      favicon: this.getFavicon(),
      description: this.getDescription(),
      keywords: this.getKeywords(),
      screenshot: null // Could be implemented with canvas API
    };
  }

  getFavicon() {
    const links = document.querySelectorAll('link[rel*="icon"]');
    if (links.length > 0) {
      return links[links.length - 1].href;
    }
    return `${window.location.origin}/favicon.ico`;
  }

  getDescription() {
    const metaDesc = document.querySelector('meta[name="description"]');
    return metaDesc ? metaDesc.content : '';
  }

  getKeywords() {
    const metaKeywords = document.querySelector('meta[name="keywords"]');
    return metaKeywords ? metaKeywords.content : '';
  }

  highlightTab(highlight) {
    if (highlight) {
      document.body.style.outline = '3px solid #3b82f6';
      document.body.style.outlineOffset = '-3px';
    } else {
      document.body.style.outline = '';
      document.body.style.outlineOffset = '';
    }
  }

  async capturePreview() {
    try {
      // This would require additional permissions for screen capture
      // For now, return page info instead
      return this.getPageInfo();
    } catch (error) {
      console.error('Error capturing preview:', error);
      return null;
    }
  }

  injectGridIndicator(gridInfo) {
    if (gridInfo && gridInfo.gridSize > 1) {
      this.showGridIndicator(gridInfo.gridSize, gridInfo.focusMode);
    } else {
      this.hideGridIndicator();
    }
  }

  isInputFocused() {
    const activeElement = document.activeElement;
    if (!activeElement) return false;

    const inputTypes = ['input', 'textarea', 'select'];
    const isInput = inputTypes.includes(activeElement.tagName.toLowerCase());
    const isContentEditable = activeElement.isContentEditable;
    
    return isInput || isContentEditable;
  }
}

// Initialize content script
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    new SplitTabContent();
  });
} else {
  new SplitTabContent();
}