class SplitTabPopup {
  constructor() {
    this.currentGrid = 1;
    this.theme = 'light';
    this.init();
  }

  async init() {
    await this.loadSettings();
    this.setupEventListeners();
    this.updateUI();
    this.loadSessions();
    this.updateTabCount();
  }

  async loadSettings() {
    const result = await chrome.storage.local.get(['currentGrid', 'theme']);
    this.currentGrid = result.currentGrid || 1;
    this.theme = result.theme || 'light';
    
    if (this.theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  }

  setupEventListeners() {
    // Theme toggle
    document.getElementById('themeToggle').addEventListener('click', () => {
      this.toggleTheme();
    });

    // Grid selection
    document.querySelectorAll('.grid-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const gridSize = parseInt(e.currentTarget.dataset.grid);
        this.selectGrid(gridSize);
      });
    });

    // Quick actions
    document.getElementById('openGridView').addEventListener('click', () => {
      this.openGridView();
    });

    document.getElementById('focusMode').addEventListener('click', () => {
      this.toggleFocusMode();
    });

    // Session management
    document.getElementById('saveSession').addEventListener('click', () => {
      this.saveSession();
    });

    document.getElementById('manageSessions').addEventListener('click', () => {
      this.manageSessions();
    });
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

  async selectGrid(gridSize) {
    this.currentGrid = gridSize;
    
    // Update active state
    document.querySelectorAll('.grid-btn').forEach(btn => {
      btn.classList.remove('active');
    });
    document.querySelector(`[data-grid="${gridSize}"]`).classList.add('active');

    // Save to storage
    await chrome.storage.local.set({ currentGrid: gridSize });

    // Send message to background script
    try {
      await chrome.runtime.sendMessage({
        action: 'setGrid',
        gridSize: gridSize
      });
    } catch (error) {
      console.error('Error setting grid:', error);
    }

    this.updateUI();
  }

  async openGridView() {
    try {
      // Get current window
      const currentWindow = await chrome.windows.getCurrent();
      
      // Create new window for grid view
      const gridWindow = await chrome.windows.create({
        url: chrome.runtime.getURL('grid-view.html'),
        type: 'popup',
        width: Math.min(1200, Math.floor(currentWindow.width * 0.8)),
        height: Math.min(800, Math.floor(currentWindow.height * 0.8)),
        left: Math.floor((currentWindow.width - 1200) / 2),
        top: Math.floor((currentWindow.height - 800) / 2)
      });

      // Send grid size to the new window
      setTimeout(async () => {
        const tabs = await chrome.tabs.query({ windowId: gridWindow.id });
        if (tabs.length > 0) {
          await chrome.tabs.sendMessage(tabs[0].id, {
            action: 'initGrid',
            gridSize: this.currentGrid
          });
        }
      }, 1000);

      window.close();
    } catch (error) {
      console.error('Error opening grid view:', error);
    }
  }

  async toggleFocusMode() {
    try {
      await chrome.runtime.sendMessage({
        action: 'toggleFocusMode'
      });
      window.close();
    } catch (error) {
      console.error('Error toggling focus mode:', error);
    }
  }

  async saveSession() {
    try {
      const tabs = await chrome.tabs.query({ currentWindow: true });
      const sessionName = `Session ${new Date().toLocaleString()}`;
      
      const session = {
        id: Date.now().toString(),
        name: sessionName,
        gridSize: this.currentGrid,
        tabs: tabs.map(tab => ({
          url: tab.url,
          title: tab.title,
          favIconUrl: tab.favIconUrl
        })),
        created: new Date().toISOString()
      };

      const { sessions = [] } = await chrome.storage.local.get(['sessions']);
      sessions.unshift(session);

      // Keep only last 10 sessions
      if (sessions.length > 10) {
        sessions.splice(10);
      }

      await chrome.storage.local.set({ sessions });
      this.loadSessions();

      // Show feedback
      this.showNotification('Session saved successfully!');
    } catch (error) {
      console.error('Error saving session:', error);
      this.showNotification('Error saving session', 'error');
    }
  }

  async loadSessions() {
    try {
      const { sessions = [] } = await chrome.storage.local.get(['sessions']);
      const sessionList = document.getElementById('sessionList');

      if (sessions.length === 0) {
        sessionList.innerHTML = '<div class="no-sessions">No saved sessions</div>';
        return;
      }

      sessionList.innerHTML = sessions.map(session => `
        <div class="session-item" data-session-id="${session.id}">
          <div class="session-info">
            <div class="session-name">${session.name}</div>
            <div class="session-meta">${session.tabs.length} tabs • ${session.gridSize} grid • ${new Date(session.created).toLocaleDateString()}</div>
          </div>
          <div class="session-actions">
            <button class="session-action" data-action="restore" title="Restore session">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                <path d="M3 3v18h18" stroke="currentColor" stroke-width="2"/>
                <path d="M8 12l4 4 4-4" stroke="currentColor" stroke-width="2"/>
              </svg>
            </button>
            <button class="session-action" data-action="delete" title="Delete session">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                <path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2"/>
              </svg>
            </button>
          </div>
        </div>
      `).join('');

      // Add event listeners for session actions
      sessionList.querySelectorAll('.session-item').forEach(item => {
        item.addEventListener('click', (e) => {
          if (!e.target.closest('.session-actions')) {
            this.restoreSession(item.dataset.sessionId);
          }
        });
      });

      sessionList.querySelectorAll('[data-action="restore"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.restoreSession(btn.closest('.session-item').dataset.sessionId);
        });
      });

      sessionList.querySelectorAll('[data-action="delete"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.deleteSession(btn.closest('.session-item').dataset.sessionId);
        });
      });
    } catch (error) {
      console.error('Error loading sessions:', error);
    }
  }

  async restoreSession(sessionId) {
    try {
      const { sessions = [] } = await chrome.storage.local.get(['sessions']);
      const session = sessions.find(s => s.id === sessionId);
      
      if (!session) return;

      // Set grid size
      await this.selectGrid(session.gridSize);

      // Create new window with session tabs
      const urls = session.tabs.map(tab => tab.url).filter(url => url && !url.startsWith('chrome://'));
      
      if (urls.length > 0) {
        await chrome.windows.create({
          url: urls,
          type: 'normal'
        });
      }

      window.close();
    } catch (error) {
      console.error('Error restoring session:', error);
      this.showNotification('Error restoring session', 'error');
    }
  }

  async deleteSession(sessionId) {
    try {
      const { sessions = [] } = await chrome.storage.local.get(['sessions']);
      const updatedSessions = sessions.filter(s => s.id !== sessionId);
      
      await chrome.storage.local.set({ sessions: updatedSessions });
      this.loadSessions();
      
      this.showNotification('Session deleted');
    } catch (error) {
      console.error('Error deleting session:', error);
    }
  }

  manageSessions() {
    // For now, just reload sessions - could expand to a dedicated management view
    this.loadSessions();
  }

  async updateTabCount() {
    try {
      const tabs = await chrome.tabs.query({ currentWindow: true });
      document.getElementById('tabCount').textContent = tabs.length;
    } catch (error) {
      console.error('Error updating tab count:', error);
    }
  }

  updateUI() {
    // Update current grid display
    const gridLabels = {
      1: '1x1',
      2: '1x2', 
      4: '2x2',
      6: '2x3',
      8: '2x4'
    };
    
    document.getElementById('currentGrid').textContent = gridLabels[this.currentGrid] || '1x1';

    // Update active grid button
    document.querySelectorAll('.grid-btn').forEach(btn => {
      btn.classList.remove('active');
    });
    
    const activeBtn = document.querySelector(`[data-grid="${this.currentGrid}"]`);
    if (activeBtn) {
      activeBtn.classList.add('active');
    }
  }

  showNotification(message, type = 'success') {
    // Create notification element
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.textContent = message;
    notification.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      background: ${type === 'error' ? 'var(--error)' : 'var(--success)'};
      color: white;
      padding: 12px 16px;
      border-radius: var(--radius);
      font-size: 14px;
      z-index: 1000;
      animation: slideIn 0.3s ease-out;
    `;

    document.body.appendChild(notification);

    // Remove after 3 seconds
    setTimeout(() => {
      notification.style.animation = 'slideOut 0.3s ease-out';
      setTimeout(() => notification.remove(), 300);
    }, 3000);
  }
}

// Initialize popup when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
  new SplitTabPopup();
});