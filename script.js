// Deezer API
const ARTISTS = [
    { key: "jadal", name: "Jadal", limit: 50 },
    { key: "mashrouLeila", name: "Mashrou' Leila", limit: 50 },
    { key: "cairokee", name: "Cairokee", limit: 15 },
    { key: "queen", name: "Queen", limit: 15 },
    { key: "nirvana", name: "Nirvana", limit: 15 }
];

function jsonp(url) {
    return new Promise((resolve, reject) => {
        const cb = "dz_cb_" + Math.random().toString(36).slice(2);
        const s = document.createElement("script");
        const timeout = setTimeout(() => {
            cleanup();
            reject(new Error("JSONP timeout"));
        }, 12000);

        function cleanup() {
            clearTimeout(timeout);
            delete window[cb];
            s.remove();
        }

        window[cb] = (data) => {
            cleanup();
            resolve(data);
        };

        const sep = url.includes("?") ? "&" : "?";
        s.src = url + sep + "output=jsonp&callback=" + encodeURIComponent(cb);
        s.onerror = () => {
            cleanup();
            reject(new Error("JSONP network error"));
        };
        document.head.appendChild(s);
    });
}

async function deezerGet(endpointUrl) {
    return jsonp(endpointUrl);
}

function normalizeTracks(raw) {
    return (raw?.data || [])
        .filter(t => !!t.preview)
        .map(t => ({
            id: t.id,
            title: t.title,
            artist: t.artist?.name,
            preview: t.preview,
            cover: t.album?.cover_medium || t.album?.cover_big || t.album?.cover || null,
            album: t.album?.title,
            duration: t.duration,
            link: t.link,
        }));
}

async function getArtistIdByName(name) {
    const url = new URL("https://api.deezer.com/search/artist");
    url.searchParams.set("q", name);
    const data = await deezerGet(url.toString());
    const candidates = data?.data || [];
    if (!candidates.length) return null;
    const lower = name.toLowerCase();
    const exact = candidates.find(a => a.name?.toLowerCase() === lower);
    return (exact || candidates[0]).id || null;
}

async function getTopTracksByArtistId(artistId, limit = 25) {
    const url = new URL(`https://api.deezer.com/artist/${artistId}/top`);
    url.searchParams.set("limit", String(limit));
    const data = await deezerGet(url.toString());
    return normalizeTracks(data);
}

async function searchTracksByArtistName(name, limit = 25) {
    const precise = new URL("https://api.deezer.com/search");
    precise.searchParams.set("q", `artist:"${name}"`);
    precise.searchParams.set("limit", String(limit));
    const preciseData = await deezerGet(precise.toString());
    let tracks = normalizeTracks(preciseData);
    
    if (tracks.length < Math.min(10, limit)) {
        const broad = new URL("https://api.deezer.com/search");
        broad.searchParams.set("q", name);
        broad.searchParams.set("limit", String(limit));
        const broadData = await deezerGet(broad.toString());
        const extra = normalizeTracks(broadData);
        const seen = new Set(tracks.map(t => t.id));
        for (const t of extra) {
            if (!seen.has(t.id)) {
                tracks.push(t);
                seen.add(t.id);
                if (tracks.length >= limit) break;
            }
        }
    }
    return tracks.slice(0, limit);
}

async function fetchArtistTracksByName(name, limit = 25) {
    try {
        const id = await getArtistIdByName(name);
        if (id) {
            const tracks = await getTopTracksByArtistId(id, limit);
            if (tracks.length) return tracks;
        }
    } catch (e) {}
    return searchTracksByArtistName(name, limit);
}

async function fetchCuratedArtistSongs() {
    const results = {};
    for (const a of ARTISTS) {
        results[a.key] = await fetchArtistTracksByName(a.name, a.limit);
    }
    
    const seen = new Set();
    const all = [];
    for (const a of ARTISTS) {
        for (const t of results[a.key]) {
            if (!seen.has(t.id)) {
                seen.add(t.id);
                all.push(t);
            }
        }
    }
    
    return { byArtist: results, all };
}

// Music Player
let allTracks = []; // Master list of all tracks, never modified after fetch
let filteredTracks = []; // Currently displayed list in the main grid
let favorites = [];
let recentlyPlayed = [];
let currentArtistFilter = 'all';

const playerState = {
    isPlaying: false,
    currentTrackIndex: -1, // Index within the filteredTracks array
    audio: new Audio(),
    isShuffled: false,
    isRepeating: false,
    originalTrackOrder: [] // Used to restore order after unshuffling
};

// DOM Elements
const playPauseButton = document.getElementById('play-pause-button');
const playIcon = document.getElementById('play-icon');
const pauseIcon = document.getElementById('pause-icon');
const nextButton = document.getElementById('next-button');
const prevButton = document.getElementById('prev-button');
const shuffleButton = document.getElementById('shuffle-button');
const repeatButton = document.getElementById('repeat-button');
const progressBar = document.getElementById('progress-bar');
const currentTimeDisplay = document.getElementById('current-time');
const totalTimeDisplay = document.getElementById('total-time');
const songTitle = document.getElementById('song-title');
const artistName = document.getElementById('artist-name');
const currentSongCover = document.getElementById('current-song-cover');
const searchBar = document.getElementById('search-bar');
const topTracksContainer = document.getElementById('top-tracks-container');
const volumeBar = document.getElementById('volume-bar');
const artistFilterButtons = document.querySelectorAll('.artist-filter-btn');
const statusEl = document.getElementById('status');
const saveSessionBtn = document.getElementById('save-session-btn');
const clearSessionBtn = document.getElementById('clear-session-btn');
const favoriteCurrentBtn = document.getElementById('favorite-current-btn');
const favoritesSection = document.getElementById('favorites-section');
const favoritesContainer = document.getElementById('favorites-container');
const recentlyPlayedSection = document.getElementById('recently-played-section');
const recentlyPlayedContainer = document.getElementById('recently-played-container');

// Initialize
async function init() {
    setupEventListeners();
    loadFavorites();
    loadRecentlyPlayed();
    const sessionLoaded = await loadSession();
    if (!sessionLoaded) {
        await fetchTracks();
    }
}

function setupEventListeners() {
    playPauseButton.addEventListener('click', togglePlayPause);
    nextButton.addEventListener('click', playNextTrack);
    prevButton.addEventListener('click', playPrevTrack);
    shuffleButton.addEventListener('click', toggleShuffle);
    repeatButton.addEventListener('click', toggleRepeat);
    progressBar.addEventListener('input', seekAudio);
    searchBar.addEventListener('input', handleSearch);
    volumeBar.addEventListener('input', updateVolume);
    saveSessionBtn.addEventListener('click', saveSession);
    clearSessionBtn.addEventListener('click', clearSession);
    favoriteCurrentBtn.addEventListener('click', toggleCurrentFavorite);
    
    artistFilterButtons.forEach(button => button.addEventListener('click', handleArtistFilter));
    
    playerState.audio.addEventListener('loadedmetadata', updateTotalTime);
    playerState.audio.addEventListener('timeupdate', updateProgress);
    playerState.audio.addEventListener('ended', handleTrackEnd);
    
    document.addEventListener('keydown', handleKeyboardShortcuts);

    // Event delegation for all track grids
    topTracksContainer.addEventListener('click', handleTrackGridClick);
    favoritesContainer.addEventListener('click', handleTrackGridClick);
    recentlyPlayedContainer.addEventListener('click', handleTrackGridClick);
}

// Favorites
function loadFavorites() {
    try {
        const stored = localStorage.getItem('vibetunes_favorites');
        if (stored) {
            favorites = JSON.parse(stored);
            renderFavorites();
        }
    } catch (e) {
        console.error('Error loading favorites:', e);
    }
}

function saveFavorites() {
    try {
        localStorage.setItem('vibetunes_favorites', JSON.stringify(favorites));
        renderFavorites();
        renderAllGrids(); // Re-render to update heart icons everywhere
    } catch (e) {
        console.error('Error saving favorites:', e);
    }
}

function toggleFavorite(trackId) {
    const track = allTracks.find(t => t.id === trackId);
    if (!track) return;

    const index = favorites.findIndex(f => f.id === trackId);
    if (index !== -1) {
        favorites.splice(index, 1);
    } else {
        favorites.push(track);
    }
    saveFavorites();
    updateCurrentFavoriteButton();
}

function isFavorite(trackId) {
    return favorites.some(f => f.id === trackId);
}

function toggleCurrentFavorite() {
    const currentTrack = getCurrentTrack();
    if (currentTrack) {
        toggleFavorite(currentTrack.id);
    }
}

function updateCurrentFavoriteButton() {
    const currentTrack = getCurrentTrack();
    if (currentTrack) {
        favoriteCurrentBtn.style.display = 'block';
        favoriteCurrentBtn.classList.toggle('active', isFavorite(currentTrack.id));
    } else {
        favoriteCurrentBtn.style.display = 'none';
    }
}

function renderFavorites() {
    if (favorites.length === 0) {
        favoritesSection.style.display = 'none';
        return;
    }
    favoritesSection.style.display = 'block';
    favoritesContainer.innerHTML = favorites.map(track => createTrackHTML(track)).join('');
}

// Recently Played
function loadRecentlyPlayed() {
    try {
        const stored = localStorage.getItem('vibetunes_recently_played');
        if (stored) {
            recentlyPlayed = JSON.parse(stored);
            renderRecentlyPlayed();
        }
    } catch (e) {
        console.error('Error loading recently played:', e);
    }
}

function addToRecentlyPlayed(track) {
    try {
        recentlyPlayed = recentlyPlayed.filter(t => t.id !== track.id);
        recentlyPlayed.unshift(track);
        recentlyPlayed = recentlyPlayed.slice(0, 20);
        localStorage.setItem('vibetunes_recently_played', JSON.stringify(recentlyPlayed));
        renderRecentlyPlayed();
    } catch (e) {
        console.error('Error adding to recently played:', e);
    }
}

function renderRecentlyPlayed() {
    if (recentlyPlayed.length === 0) {
        recentlyPlayedSection.style.display = 'none';
        return;
    }
    recentlyPlayedSection.style.display = 'block';
    recentlyPlayedContainer.innerHTML = recentlyPlayed.map(track => createTrackHTML(track)).join('');
}

function createTrackHTML(track) {
    const currentTrack = getCurrentTrack();
    const isCurrentTrack = currentTrack && currentTrack.id === track.id;
    const isLiked = isFavorite(track.id);
    
    return `
        <div class="track-item ${isCurrentTrack ? 'active' : ''}" data-track-id="${track.id}">
            <img src="${track.cover || 'https://e-cdns-images.dzcdn.net/images/cover/500x500-000000-80-0-0.jpg'}" alt="${track.title}" class="track-play-trigger" />
            <button class="track-heart ${isLiked ? 'active' : ''}">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="${isLiked ? '#ff4d9a' : 'none'}" stroke="currentColor" stroke-width="2">
                    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
                </svg>
            </button>
            <div class="track-overlay track-play-trigger">
                <p style="font-weight: 600; font-size: 0.9rem;">${track.title}</p>
                <p style="font-size: 0.8rem; color: #ddd;">${track.artist}</p>
            </div>
        </div>
    `;
}

function handleTrackGridClick(e) {
    const trackItem = e.target.closest('.track-item');
    if (!trackItem) return;

    const trackId = parseInt(trackItem.dataset.trackId);
    if (!trackId) return;

    if (e.target.closest('.track-heart')) {
        toggleFavorite(trackId);
    } else if (e.target.closest('.track-play-trigger')) {
        const trackIndex = filteredTracks.findIndex(t => t.id === trackId);
        
        if (trackIndex !== -1) {
            // If track is in the current filtered list, just play it
            loadTrack(trackIndex);
        } else {
            // If not, find it in the master list, reset filters, and play it
            const masterIndex = allTracks.findIndex(t => t.id === trackId);
            if (masterIndex !== -1) {
                resetFiltersAndPlay(trackId);
            }
        }
        if (!playerState.isPlaying) togglePlayPause();
    }
}

function resetFiltersAndPlay(trackId) {
    // Reset search and artist filter UI
    searchBar.value = '';
    artistFilterButtons.forEach(btn => btn.classList.toggle('active', btn.dataset.artist === 'all'));
    currentArtistFilter = 'all';

    // Rebuild filteredTracks from the master list
    filteredTracks = [...allTracks];
    playerState.originalTrackOrder = [...allTracks];
    
    // Find the new index and load the track
    const newIndex = filteredTracks.findIndex(t => t.id === trackId);
    if (newIndex !== -1) {
        loadTrack(newIndex);
    }
    
    // Re-render the main grid
    renderTrackItems();
}

async function fetchTracks() {
    topTracksContainer.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 2rem; color: #aaa;">Loading fresh tracks from Deezer...</div>';
    try {
        const data = await fetchCuratedArtistSongs();
        allTracks = data.all;
        if (allTracks.length === 0) throw new Error('No tracks with previews found');
        
        filteredTracks = [...allTracks];
        playerState.originalTrackOrder = [...filteredTracks];
        
        renderTrackItems();
        loadTrack(0); // Load the first track but don't play
        setStatus(`Loaded ${allTracks.length} new tracks from ${ARTISTS.length} artists`);
    } catch (error) {
        console.error('Error fetching tracks:', error);
        topTracksContainer.innerHTML = `
            <div style="grid-column: 1/-1; text-align: center; padding: 2rem; color: #ff4d9a;">
                <h4>Unable to load tracks from Deezer</h4>
                <p>Error: ${error.message}</p>
                <button id="retry-fetch-btn" style="margin-top: 1rem; padding: 0.5rem 1rem; background: #ff4d9a; border: none; border-radius: 5px; color: white; cursor: pointer;">Retry</button>
            </div>`;
        document.getElementById('retry-fetch-btn')?.addEventListener('click', fetchTracks);
    }
}

function setStatus(message, duration = 3000) {
    statusEl.textContent = message;
    if (duration > 0) {
        setTimeout(() => {
            if (statusEl.textContent === message) {
                const currentStatus = playerState.isPlaying ? "Playing" : (getCurrentTrack() ? "Paused" : "Ready to play music");
                statusEl.textContent = currentStatus;
            }
        }, duration);
    }
}

function getCurrentTrack() {
    if (playerState.currentTrackIndex === -1 || filteredTracks.length === 0) return null;
    return filteredTracks[playerState.currentTrackIndex];
}

function loadTrack(trackIndex, seekTime = 0) {
    if (trackIndex < 0 || trackIndex >= filteredTracks.length) return;
    
    const track = filteredTracks[trackIndex];
    if (!track) return;

    // Avoid reloading the same track if it's already loaded
    const currentTrack = getCurrentTrack();
    if (currentTrack && currentTrack.id === track.id && !seekTime) {
        if (playerState.isPlaying) playerState.audio.play().catch(e => setStatus("Error: Could not play audio."));
        return;
    }

    playerState.currentTrackIndex = trackIndex;
    addToRecentlyPlayed(track);
    
    songTitle.textContent = track.title;
    artistName.textContent = track.artist;
    currentSongCover.src = track.cover || 'https://e-cdns-images.dzcdn.net/images/cover/500x500-000000-80-0-0.jpg';
    playerState.audio.src = track.preview;

    playerState.audio.load();
    if (seekTime > 0) {
        playerState.audio.addEventListener('loadedmetadata', () => {
            playerState.audio.currentTime = seekTime;
        }, { once: true });
    }

    progressBar.value = 0;
    currentTimeDisplay.textContent = formatTime(seekTime);
    
    if (playerState.isPlaying) {
        playerState.audio.play().catch(e => setStatus("Error: Could not play audio."));
    }
    
    renderAllGrids();
    updateCurrentFavoriteButton();
}

function renderAllGrids() {
    renderTrackItems();
    renderFavorites();
    renderRecentlyPlayed();
}

function togglePlayPause() {
    const currentTrack = getCurrentTrack();
    if (!currentTrack) {
        if(filteredTracks.length > 0) loadTrack(0);
        else return;
    };

    if (playerState.isPlaying) {
        playerState.audio.pause();
        playIcon.style.display = 'block';
        pauseIcon.style.display = 'none';
        setStatus("Paused", 0);
    } else {
        playerState.audio.play().catch(e => setStatus("Error: Could not play audio."));
        playIcon.style.display = 'none';
        pauseIcon.style.display = 'block';
        setStatus("Playing", 0);
    }
    playerState.isPlaying = !playerState.isPlaying;
}

function playNextTrack() {
    if (filteredTracks.length === 0) return;
    const newIndex = (playerState.currentTrackIndex + 1) % filteredTracks.length;
    loadTrack(newIndex);
}

function playPrevTrack() {
    if (filteredTracks.length === 0) return;
    const newIndex = (playerState.currentTrackIndex - 1 + filteredTracks.length) % filteredTracks.length;
    loadTrack(newIndex);
}

function handleTrackEnd() {
    if (playerState.isRepeating) {
        playerState.audio.currentTime = 0;
        playerState.audio.play().catch(e => console.log("Audio play failed:", e));
    } else {
        playNextTrack();
    }
}

function toggleShuffle() {
    playerState.isShuffled = !playerState.isShuffled;
    shuffleButton.classList.toggle('active', playerState.isShuffled);
    
    const currentTrack = getCurrentTrack();

    if (playerState.isShuffled) {
        playerState.originalTrackOrder = [...filteredTracks];
        shuffleArray(filteredTracks);
        setStatus("Shuffle enabled");
    } else {
        filteredTracks = [...playerState.originalTrackOrder];
        setStatus("Shuffle disabled");
    }

    if (currentTrack) {
        playerState.currentTrackIndex = filteredTracks.findIndex(t => t.id === currentTrack.id);
    } else {
        playerState.currentTrackIndex = -1;
    }
    
    renderTrackItems();
}

function shuffleArray(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
}

function toggleRepeat() {
    playerState.isRepeating = !playerState.isRepeating;
    repeatButton.classList.toggle('active', playerState.isRepeating);
    setStatus(playerState.isRepeating ? "Repeat enabled" : "Repeat disabled");
}

function updateProgress() {
    if (playerState.audio.duration) {
        progressBar.value = (playerState.audio.currentTime / playerState.audio.duration) * 100;
        currentTimeDisplay.textContent = formatTime(playerState.audio.currentTime);
    }
}

function seekAudio() {
    if (playerState.audio.duration) {
        playerState.audio.currentTime = (progressBar.value / 100) * playerState.audio.duration;
    }
}

function updateTotalTime() {
    totalTimeDisplay.textContent = formatTime(playerState.audio.duration);
}

function updateVolume() {
    playerState.audio.volume = volumeBar.value / 100;
}

function formatTime(seconds) {
    if (isNaN(seconds)) return "0:00";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function renderTrackItems() {
    if (filteredTracks.length === 0) {
        topTracksContainer.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 2rem; color: #aaa;">No tracks found for this filter.</div>';
        return;
    }
    topTracksContainer.innerHTML = filteredTracks.map(track => createTrackHTML(track)).join('');
}

function handleSearch() {
    applyFilters(searchBar.value.toLowerCase(), currentArtistFilter);
}

function handleArtistFilter(e) {
    const artist = e.target.dataset.artist;
    artistFilterButtons.forEach(btn => btn.classList.remove('active'));
    e.target.classList.add('active');
    currentArtistFilter = artist;
    applyFilters(searchBar.value.toLowerCase(), artist);
}

function applyFilters(searchTerm, artistFilter) {
    const currentTrack = getCurrentTrack();
    
    filteredTracks = allTracks.filter(track => {
        const matchesSearch = searchTerm === '' || 
            track.title.toLowerCase().includes(searchTerm) || 
            track.artist.toLowerCase().includes(searchTerm);
        
        let matchesArtist = true;
        if (artistFilter !== 'all') {
            const artistMap = Object.fromEntries(ARTISTS.map(a => [a.key, a.name]));
            matchesArtist = track.artist === artistMap[artistFilter];
        }
        return matchesSearch && matchesArtist;
    });
    
    playerState.originalTrackOrder = [...filteredTracks];
    if (playerState.isShuffled) {
        shuffleArray(filteredTracks);
    }

    if (currentTrack) {
        playerState.currentTrackIndex = filteredTracks.findIndex(t => t.id === currentTrack.id);
    } else {
        playerState.currentTrackIndex = filteredTracks.length > 0 ? 0 : -1;
    }
    
    renderTrackItems();
    setStatus(`Showing ${filteredTracks.length} tracks`, 2000);
}

function saveSession() {
    try {
        const currentTrack = getCurrentTrack();
        const sessionData = {
            allTracks,
            currentTrackId: currentTrack ? currentTrack.id : null,
            currentTime: playerState.audio.currentTime,
            volume: volumeBar.value,
            isShuffling: playerState.isShuffled,
            isRepeating: playerState.isRepeating,
            currentArtistFilter,
            searchTerm: searchBar.value,
            timestamp: new Date().toISOString()
        };
        localStorage.setItem('vibetunes_session', JSON.stringify(sessionData));
        setStatus('Session saved successfully!');
    } catch (error) {
        console.error('Error saving session:', error);
        setStatus('Error saving session');
    }
}

async function loadSession() {
    try {
        const savedSession = localStorage.getItem('vibetunes_session');
        if (!savedSession) return false;

        const sessionData = JSON.parse(savedSession);
        
        allTracks = sessionData.allTracks;
        currentArtistFilter = sessionData.currentArtistFilter;
        searchBar.value = sessionData.searchTerm;
        
        applyFilters(sessionData.searchTerm, sessionData.currentArtistFilter);

        playerState.isShuffled = sessionData.isShuffling;
        playerState.isRepeating = sessionData.isRepeating;
        
        volumeBar.value = sessionData.volume;
        updateVolume();
        shuffleButton.classList.toggle('active', sessionData.isShuffling);
        repeatButton.classList.toggle('active', sessionData.isRepeating);
        artistFilterButtons.forEach(btn => {
            btn.classList.toggle('active', btn.dataset.artist === sessionData.currentArtistFilter);
        });

        if (sessionData.currentTrackId) {
            const trackIndex = filteredTracks.findIndex(t => t.id === sessionData.currentTrackId);
            if (trackIndex !== -1) {
                loadTrack(trackIndex, sessionData.currentTime);
            }
        }
        
        setStatus('Saved session loaded successfully!');
        return true;
    } catch (error) {
        console.error('Error loading saved session:', error);
        localStorage.removeItem('vibetunes_session');
        return false;
    }
}

function clearSession() {
    if (confirm('Are you sure you want to clear the current session and fetch new songs?')) {
        localStorage.removeItem('vibetunes_session');
        setStatus('Session cleared. Reloading with new music...');
        setTimeout(() => window.location.reload(), 1000);
    }
}

function handleKeyboardShortcuts(e) {
    if (e.target.tagName === 'INPUT') return;
    
    if (e.code === 'Space') { e.preventDefault(); togglePlayPause(); }
    if (e.code === 'ArrowRight') { e.preventDefault(); playNextTrack(); }
    if (e.code === 'ArrowLeft') { e.preventDefault(); playPrevTrack(); }
    if (e.code === 'ArrowUp') {
        e.preventDefault();
        volumeBar.value = Math.min(100, parseInt(volumeBar.value) + 5);
        updateVolume();
    }
    if (e.code === 'ArrowDown') {
        e.preventDefault();
        volumeBar.value = Math.max(0, parseInt(volumeBar.value) - 5);
        updateVolume();
    }
}

// Initialize on load
init();