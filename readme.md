# VibeTunes - Neon Music Player

![VibeTunes Screenshot](https://user-images.githubusercontent.com/87059439/279899139-38b0068a-7848-433b-8526-25f053e18a80.png)

A stylish, single-page music streaming application with a vibrant neon aesthetic. VibeTunes is built with vanilla HTML, CSS, and JavaScript, and it uses the Deezer API to fetch and play curated track previews. It's designed to be a modern, responsive, and lightweight music discovery experience.

---

## Project Specification

### 1. Overview
VibeTunes is a browser-based music player that allows users to listen to featured tracks from a curated list of artists. The interface is designed with a dark, neon-glow theme to create an immersive and visually appealing experience. The application is self-contained, running entirely on the client-side, and uses `localStorage` to persist user sessions and preferences.

### 2. Key Features
- **Dynamic Music Loading:** Fetches track data (including 30-second previews) from the Deezer API.
- **Full Playback Control:** Standard controls including Play/Pause, Next/Previous, Shuffle, and Repeat.
- **Interactive Interface:** Includes a draggable progress bar, volume control, and animated UI elements.
- **Content Filtering:** Users can filter the tracklist by artist or search for specific songs/artists.
- **Session Persistence:** Saves the current queue, playing track, volume, and filter settings to `localStorage`, allowing users to resume their session later.
- **Personalization:** A "Favorites" system and a "Recently Played" list are available, also saved to `localStorage`.
- **Responsive Design:** The layout adapts smoothly to different screen sizes, from desktop to mobile.
- **Keyboard Shortcuts:** Control playback using keyboard keys (`Space` for play/pause, arrow keys for navigation and volume).

### 3. Technology Stack
- **Frontend:** HTML5, CSS3, Vanilla JavaScript (ESM)
- **API:** [Deezer API](https://developers.deezer.com/api) (for track data and previews)
- **Data Fetching:** Utilizes a custom JSONP helper to bypass CORS limitations when interacting with the Deezer API from the client-side.

---

## How to Run

This project is fully client-side and requires no special build steps.

1.  **Clone the repository or download the files** into a single folder.
    ```sh
    git clone https://github.com/OussamaBrinsi/VibeTunes-Neon-Music-Player.git
    ```
2.  **Navigate to the project directory.**
    ```sh
    cd VibeTunes-Neon-Music-Player
    ```
3.  **Run with a local server.**
    The easiest way is to use a VS Code extension like **Live Server**. Right-click the `index.html` file and select "Open with Live Server".

    > **Note:** Running via a local server is recommended to ensure all browser features (like modules and local storage) work as expected.

---

## File Structure

The project is organized into three main files for simplicity:

```
/
├── index.html      # The main HTML structure of the application.
├── style.css       # All styling, animations, and responsive design.
└── script.js       # All application logic, including API calls and player functionality.
```

---

## License

This project is licensed under the MIT License. See the `LICENSE` file for details.