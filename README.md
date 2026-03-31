# The Caspian Times

**The Caspian Times** is a minimalist, high-contrast news digest application specifically designed for **E-ink devices** (like Boox, Remarkable, or Android-based e-readers). It fetches the latest news from major Russian and international sources, scrapes full article texts, and packages them into a daily "morning" or "evening" digest that can be read entirely **offline**.

## Key Features

- **E-ink Optimized UI**: High-contrast, black-and-white interface with no animations and large typography for maximum readability on electronic paper displays.
- **Full Offline Support**: Downloads articles and converts images to Base64 strings, storing everything in the device's local storage (IndexedDB). No internet connection is required once the digest is prepared.
- **Russian News Focus**: Ideal for residents of the Russian Federation or anyone who wants to stay up-to-date with Russian current events. Sources include Kommersant, Interfax, Lenta.ru, Forbes Russia, and more.
- **Entertainment Section**: Includes daily comics (xkcd, SMBC), quotes, and fun facts from international RSS feeds.
- **Native Android Support**: Built with Capacitor to run as a standalone native application on Android devices.

## How It Works

1. **Fetch**: The app connects to various RSS feeds.
2. **Scrape**: It bypasses standard RSS snippets by fetching the full article HTML and extracting the main content and images.
3. **Store**: Everything is saved locally.
4. **Read**: You can turn off Wi-Fi and read your digest anywhere.

## Getting Started

### Prerequisites

- Node.js (v18+)
- Android Studio (for native Android build)

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/yourusername/caspian-times.git
   cd caspian-times
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

### Development

Run the web version in development mode:
```bash
npm run dev
```

### Building for Android

1. Build the web project:
   ```bash
   npm run build
   ```

2. Sync with Capacitor:
   ```bash
   npx cap sync
   ```

3. Open in Android Studio:
   ```bash
   npx cap open android
   ```

4. In Android Studio, select your device/emulator and click **Run**.

## License

This project is licensed under the **MIT License**. See the [LICENSE.md](LICENSE.md) file for details.

---
*Disclaimer: This application is a news aggregator. Content belongs to the respective publishers.*
