// Application State
let appState = {
    notes: [],
    filteredNotes: [],
    selectedUpdate: null,
    searchQuery: '',
    selectedType: 'all',
    lastFetched: null
};

// DOM Elements
const refreshBtn = document.getElementById('refresh-btn');
const refreshIcon = refreshBtn.querySelector('.icon-spin-target');
const syncStatusText = document.querySelector('#sync-status .status-text');
const syncStatusDot = document.querySelector('#sync-status .status-dot');
const searchInput = document.getElementById('search-input');
const searchClearBtn = document.getElementById('search-clear-btn');
const typeTags = document.getElementById('type-tags');
const notesContainer = document.getElementById('notes-container');
const errorContainer = document.getElementById('error-container');
const errorMessage = document.getElementById('error-message');
const retryBtn = document.getElementById('retry-btn');

// Modal Elements
const tweetModal = document.getElementById('tweet-modal');
const closeModalBtn = document.getElementById('close-modal-btn');
const modalUpdateDate = document.getElementById('modal-update-date');
const modalUpdateType = document.getElementById('modal-update-type');
const modalUpdateSnippet = document.getElementById('modal-update-snippet');
const presetButtons = document.querySelectorAll('.btn-preset');
const tweetTextarea = document.getElementById('tweet-textarea');
const charCounter = document.getElementById('char-counter');
const progressCircle = document.getElementById('progress-circle');
const copyTweetBtn = document.getElementById('copy-tweet-btn');
const sendTweetBtn = document.getElementById('send-tweet-btn');

// Toast Elements
const toast = document.getElementById('toast');
const toastMessage = document.getElementById('toast-message');

// Initialize Progress Ring
const progressRadius = progressCircle.r.baseVal.value;
const progressCircumference = progressRadius * 2 * Math.PI;
progressCircle.style.strokeDasharray = `${progressCircumference} ${progressCircumference}`;
progressCircle.style.strokeDashoffset = progressCircumference;

// Event Listeners
document.addEventListener('DOMContentLoaded', () => {
    fetchReleaseNotes();
    
    refreshBtn.addEventListener('click', () => fetchReleaseNotes(true));
    retryBtn.addEventListener('click', () => fetchReleaseNotes(true));
    
    // Search
    searchInput.addEventListener('input', handleSearch);
    searchClearBtn.addEventListener('click', clearSearch);
    
    // Filters
    typeTags.addEventListener('click', handleFilterClick);
    
    // Modal
    closeModalBtn.addEventListener('click', closeComposer);
    tweetTextarea.addEventListener('input', updateCharCount);
    
    // Modal Preset Buttons
    presetButtons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            presetButtons.forEach(b => b.classList.remove('active'));
            const clickedBtn = e.currentTarget;
            clickedBtn.classList.add('active');
            
            const style = clickedBtn.dataset.style;
            applyTweetPreset(style);
        });
    });
    
    // Modal Actions
    copyTweetBtn.addEventListener('click', copyTweetToClipboard);
    sendTweetBtn.addEventListener('click', launchTweetIntent);
    
    // Close modal on click outside container
    tweetModal.addEventListener('click', (e) => {
        if (e.target === tweetModal) {
            closeComposer();
        }
    });
    
    // Close modal on Escape key
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && tweetModal.classList.contains('active')) {
            closeComposer();
        }
    });
});

// Fetch Release Notes from Flask API
async function fetchReleaseNotes(forceRefresh = false) {
    setLoadingState(true);
    
    const url = `/api/release-notes${forceRefresh ? '?refresh=true' : ''}`;
    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP error! Status: ${response.status}`);
        }
        
        const result = await response.json();
        
        if (result.status === 'error') {
            throw new Error(result.message);
        }
        
        // Update state
        appState.notes = result.data.notes;
        appState.lastFetched = result.data.fetched_at;
        
        // Update sync status indicator
        updateSyncStatus(result.source, result.data.fetched_at, result.status === 'warning');
        
        // Render
        applyFiltersAndRender();
        
        if (forceRefresh && result.status !== 'warning') {
            showToast('Successfully refreshed latest release notes!');
        } else if (forceRefresh && result.status === 'warning') {
            showToast('Offline: Loaded from local cache.', 'warning');
        }
        
        errorContainer.style.display = 'none';
        notesContainer.style.display = 'grid';
        
    } catch (error) {
        console.error('Error fetching release notes:', error);
        errorMessage.textContent = `Error details: ${error.message}. Please check that the Flask server is running and connected.`;
        errorContainer.style.display = 'flex';
        notesContainer.style.display = 'none';
        
        syncStatusDot.className = 'status-dot error';
        syncStatusText.textContent = 'Sync failed';
    } finally {
        setLoadingState(false);
    }
}

// Set Loading UI State
function setLoadingState(isLoading) {
    if (isLoading) {
        refreshBtn.disabled = true;
        refreshIcon.classList.add('icon-spin');
        syncStatusDot.className = 'status-dot loading';
        syncStatusText.textContent = 'Updating...';
        
        // Show skeletons (if cards don't exist yet)
        if (appState.notes.length === 0) {
            notesContainer.innerHTML = `
                <div class="skeleton-card">
                    <div class="skeleton skeleton-meta"></div>
                    <div class="skeleton skeleton-title"></div>
                    <div class="skeleton skeleton-text"></div>
                    <div class="skeleton skeleton-text"></div>
                    <div class="skeleton skeleton-footer"></div>
                </div>
                <div class="skeleton-card">
                    <div class="skeleton skeleton-meta"></div>
                    <div class="skeleton skeleton-title"></div>
                    <div class="skeleton skeleton-text"></div>
                    <div class="skeleton skeleton-footer"></div>
                </div>
                <div class="skeleton-card">
                    <div class="skeleton skeleton-meta"></div>
                    <div class="skeleton skeleton-title"></div>
                    <div class="skeleton skeleton-text"></div>
                    <div class="skeleton skeleton-text"></div>
                    <div class="skeleton skeleton-footer"></div>
                </div>
            `;
        }
    } else {
        refreshBtn.disabled = false;
        refreshIcon.classList.remove('icon-spin');
    }
}

// Update Sync Status Bar
function updateSyncStatus(source, fetchedAtStr, isWarning) {
    syncStatusDot.className = 'status-dot';
    
    if (isWarning) {
        syncStatusDot.classList.add('error');
        syncStatusText.textContent = 'Offline Cache';
        return;
    }
    
    syncStatusDot.className = 'status-dot';
    
    // Parse time
    const fetchedAt = new Date(fetchedAtStr);
    const timeStr = fetchedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    
    if (source === 'cache') {
        syncStatusText.textContent = `Cached (Synced at ${timeStr})`;
    } else {
        syncStatusText.textContent = `Synced at ${timeStr}`;
    }
}

// Search Handler
function handleSearch(e) {
    appState.searchQuery = e.target.value.toLowerCase();
    
    if (appState.searchQuery) {
        searchClearBtn.style.display = 'block';
    } else {
        searchClearBtn.style.display = 'none';
    }
    
    applyFiltersAndRender();
}

function clearSearch() {
    searchInput.value = '';
    searchClearBtn.style.display = 'none';
    appState.searchQuery = '';
    applyFiltersAndRender();
}

// Filter Clicks
function handleFilterClick(e) {
    const filterBtn = e.target.closest('.tag-filter');
    if (!filterBtn) return;
    
    // Update active class
    const buttons = typeTags.querySelectorAll('.tag-filter');
    buttons.forEach(btn => btn.classList.remove('active'));
    filterBtn.classList.add('active');
    
    appState.selectedType = filterBtn.dataset.type;
    applyFiltersAndRender();
}

// Apply Search + Filter and Render Notes
function applyFiltersAndRender() {
    appState.filteredNotes = appState.notes.filter(note => {
        // Type filter
        const typeMatch = appState.selectedType === 'all' || 
            note.type.toLowerCase() === appState.selectedType.toLowerCase() ||
            (appState.selectedType === 'Issue' && note.type.toLowerCase() === 'known issue');
            
        // Keyword filter
        const keywordMatch = note.text.toLowerCase().includes(appState.searchQuery) ||
            note.date.toLowerCase().includes(appState.searchQuery) ||
            note.type.toLowerCase().includes(appState.searchQuery);
            
        return typeMatch && keywordMatch;
    });
    
    renderNotesGrid();
}

// Render the notes grid html
function renderNotesGrid() {
    if (appState.filteredNotes.length === 0) {
        notesContainer.innerHTML = `
            <div class="empty-state">
                <i class="fa-solid fa-folder-open"></i>
                <h3>No release notes found</h3>
                <p>We couldn't find any updates matching "${appState.searchQuery}" in category "${appState.selectedType}".</p>
                <button class="btn btn-secondary" onclick="clearFilters()">Reset Filters</button>
            </div>
        `;
        return;
    }
    
    notesContainer.innerHTML = '';
    
    appState.filteredNotes.forEach(note => {
        const card = document.createElement('div');
        card.className = 'note-card';
        
        // Define color styles based on type
        let typeColor = 'var(--type-general)';
        const cleanType = note.type.toLowerCase();
        
        if (cleanType.includes('feature')) typeColor = 'var(--type-feature)';
        else if (cleanType.includes('change')) typeColor = 'var(--type-changed)';
        else if (cleanType.includes('deprecat')) typeColor = 'var(--type-deprecated)';
        else if (cleanType.includes('issue') || cleanType.includes('bug')) typeColor = 'var(--type-issue)';
        else if (cleanType.includes('beta')) typeColor = 'var(--type-beta)';
        
        card.style.setProperty('--card-border-color', typeColor);
        card.style.setProperty('--type-pill-bg', typeColor);
        
        card.innerHTML = `
            <div class="note-card-meta">
                <span class="note-date">
                    <i class="fa-regular fa-calendar"></i>
                    ${note.date}
                </span>
                <span class="type-pill">${note.type}</span>
            </div>
            
            <div class="note-card-content">
                ${note.html}
            </div>
            
            <div class="note-card-footer">
                <a href="${note.link}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">
                    <i class="fa-solid fa-arrow-up-right-from-square"></i> Source
                </a>
                <button class="btn btn-tweet btn-sm tweet-trigger-btn" data-id="${note.id}">
                    <i class="fa-brands fa-x-twitter"></i> Tweet
                </button>
            </div>
        `;
        
        // Set up tweet button handler
        card.querySelector('.tweet-trigger-btn').addEventListener('click', () => {
            openComposer(note);
        });
        
        notesContainer.appendChild(card);
    });
}

// Helper to clear filters
window.clearFilters = function() {
    clearSearch();
    appState.selectedType = 'all';
    
    const buttons = typeTags.querySelectorAll('.tag-filter');
    buttons.forEach(btn => {
        if (btn.dataset.type === 'all') btn.classList.add('active');
        else btn.classList.remove('active');
    });
    
    applyFiltersAndRender();
};

// ================= TWEET COMPOSER MODAL LOGIC =================

// Open Tweet Modal
function openComposer(note) {
    appState.selectedUpdate = note;
    
    // Fill Context Preview
    modalUpdateDate.textContent = note.date;
    modalUpdateType.textContent = note.type;
    
    // Set Badge color for type in modal
    let typeColor = 'var(--type-general)';
    const cleanType = note.type.toLowerCase();
    if (cleanType.includes('feature')) typeColor = 'var(--type-feature)';
    else if (cleanType.includes('change')) typeColor = 'var(--type-changed)';
    else if (cleanType.includes('deprecat')) typeColor = 'var(--type-deprecated)';
    else if (cleanType.includes('issue')) typeColor = 'var(--type-issue)';
    else if (cleanType.includes('beta')) typeColor = 'var(--type-beta)';
    
    modalUpdateType.style.backgroundColor = typeColor;
    modalUpdateType.style.color = '#ffffff';
    modalUpdateSnippet.textContent = note.text;
    
    // Select default preset button "Short & Sweet"
    presetButtons.forEach(b => {
        if (b.dataset.style === 'short') b.classList.add('active');
        else b.classList.remove('active');
    });
    
    // Apply Preset Text
    applyTweetPreset('short');
    
    // Show Modal
    tweetModal.classList.add('active');
    tweetModal.style.display = 'flex';
    
    // Autofocus Textarea
    setTimeout(() => {
        tweetTextarea.focus();
        // Set cursor to end
        tweetTextarea.setSelectionRange(tweetTextarea.value.length, tweetTextarea.value.length);
    }, 100);
}

// Close Tweet Modal
function closeComposer() {
    tweetModal.classList.remove('active');
    setTimeout(() => {
        tweetModal.style.display = 'none';
    }, 200);
}

// Apply Preset Style to Textarea
function applyTweetPreset(style) {
    if (!appState.selectedUpdate) return;
    
    const note = appState.selectedUpdate;
    const tweetText = generateTweetText(style, note.date, note.type, note.text, note.link);
    tweetTextarea.value = tweetText;
    
    updateCharCount();
}

// Core formatting logic for Tweets matching 280-char limits
function generateTweetText(style, date, type, rawText, link) {
    const hashtags = style === 'technical' ? '#BigQuery #DevOps' : '#GoogleCloud #BigQuery';
    let text = rawText.trim();
    
    if (style === 'short') {
        // Template: "BigQuery [{date}] - {type}: {text} {link} {hashtags}"
        const metaTemplate = `BigQuery [${date}] - ${type}:  ${link} ${hashtags}`;
        const maxTextLen = 280 - metaTemplate.length;
        
        if (text.length > maxTextLen) {
            text = text.slice(0, maxTextLen - 3) + "...";
        }
        return `BigQuery [${date}] - ${type}: ${text} ${link} ${hashtags}`;
        
    } else if (style === 'announcement') {
        // Template: "🚀 New BigQuery Release! [{date}]\n\n{type}: {text}\n\nRead more: {link} {hashtags}"
        const metaTemplate = `🚀 New BigQuery Release! [${date}]\n\n${type}: \n\nRead more: ${link} ${hashtags}`;
        const maxTextLen = 280 - metaTemplate.length;
        
        if (text.length > maxTextLen) {
            text = text.slice(0, maxTextLen - 3) + "...";
        }
        return `🚀 New BigQuery Release! [${date}]\n\n${type}: ${text}\n\nRead more: ${link} ${hashtags}`;
        
    } else { // technical
        // Template: "🛠️ BigQuery Dev Update ({date})\n\n[{type}]\n{text}\n\nDoc: {link} {hashtags}"
        const metaTemplate = `🛠️ BigQuery Dev Update (${date})\n\n[${type}]\n\nDoc: ${link} ${hashtags}`;
        const maxTextLen = 280 - metaTemplate.length;
        
        if (text.length > maxTextLen) {
            text = text.slice(0, maxTextLen - 3) + "...";
        }
        return `🛠️ BigQuery Dev Update (${date})\n\n[${type}]\n${text}\n\nDoc: ${link} ${hashtags}`;
    }
}

// Update Character Count Indicator (Progress Circle & Text)
function updateCharCount() {
    const text = tweetTextarea.value;
    const len = text.length;
    const remaining = 280 - len;
    
    charCounter.textContent = remaining;
    
    // UI Progress Circle Updates
    let percent = Math.min((len / 280) * 100, 100);
    const offset = progressCircumference - (percent / 100 * progressCircumference);
    progressCircle.style.strokeDashoffset = offset;
    
    // Colors & Classes based on length
    if (remaining < 0) {
        // Exceeded limits
        charCounter.className = 'char-counter error';
        progressCircle.style.stroke = '#f4212e'; // Red
        sendTweetBtn.disabled = true;
        sendTweetBtn.style.opacity = '0.5';
    } else if (remaining <= 40) {
        // Nearing limits
        charCounter.className = 'char-counter warning';
        progressCircle.style.stroke = '#ffd400'; // Orange
        sendTweetBtn.disabled = false;
        sendTweetBtn.style.opacity = '1';
    } else {
        // Safe range
        charCounter.className = 'char-counter';
        progressCircle.style.stroke = '#1d9bf0'; // Blue
        sendTweetBtn.disabled = false;
        sendTweetBtn.style.opacity = '1';
    }
    
    // Empty state tweet check
    if (len === 0) {
        sendTweetBtn.disabled = true;
        sendTweetBtn.style.opacity = '0.5';
    }
}

// Copy Tweet Text to Clipboard
async function copyTweetToClipboard() {
    const text = tweetTextarea.value;
    if (!text) return;
    
    try {
        await navigator.clipboard.writeText(text);
        showToast('Tweet copied to clipboard!');
        
        // Temporarily change copy button UI
        const originalContent = copyTweetBtn.innerHTML;
        copyTweetBtn.innerHTML = `<i class="fa-solid fa-circle-check" style="color: var(--type-beta)"></i> <span>Copied!</span>`;
        copyTweetBtn.disabled = true;
        
        setTimeout(() => {
            copyTweetBtn.innerHTML = originalContent;
            copyTweetBtn.disabled = false;
        }, 2000);
    } catch (err) {
        console.error('Failed to copy text: ', err);
        showToast('Failed to copy to clipboard', 'error');
    }
}

// Launch Twitter / X Web Intent
function launchTweetIntent() {
    const text = tweetTextarea.value;
    if (!text || text.length > 280) return;
    
    const encodedText = encodeURIComponent(text);
    const twitterUrl = `https://twitter.com/intent/tweet?text=${encodedText}`;
    
    window.open(twitterUrl, '_blank', 'noopener,noreferrer');
    closeComposer();
}

// ================= NOTIFICATION TOAST LOGIC =================

function showToast(message, type = 'success') {
    toastMessage.textContent = message;
    
    const icon = toast.querySelector('.toast-icon');
    if (type === 'success') {
        icon.className = 'fa-solid fa-circle-check toast-icon';
        icon.style.color = 'var(--type-beta)';
        toast.style.borderColor = 'var(--type-beta)';
    } else if (type === 'warning') {
        icon.className = 'fa-solid fa-triangle-exclamation toast-icon';
        icon.style.color = 'var(--type-issue)';
        toast.style.borderColor = 'var(--type-issue)';
    } else {
        icon.className = 'fa-solid fa-circle-xmark toast-icon';
        icon.style.color = 'var(--type-deprecated)';
        toast.style.borderColor = 'var(--type-deprecated)';
    }
    
    toast.style.display = 'flex';
    
    // Clear previous timeouts if toast is clicked or times out
    if (toast.dataset.timeoutId) {
        clearTimeout(parseInt(toast.dataset.timeoutId));
    }
    
    const timeoutId = setTimeout(() => {
        toast.style.display = 'none';
        toast.dataset.timeoutId = '';
    }, 4000);
    
    toast.dataset.timeoutId = timeoutId;
}
