# QuickShot

QuickShot is a Chrome extension for fast screenshots of posts, profiles, or video frames. It auto-saves to organized folders by platform and title/author with date-based names.

## Features
- Element selection overlay: click any element to capture just that area
- Viewport capture
- Video frame capture: targets the largest playing video on the page
- Auto-organized downloads: `Downloads/QuickShot/<Platform>/<Title or Author - Heading>/<YYYY-MM-DD_HH-mm-ss>_<mode>.png`
- Works on YouTube and LinkedIn; falls back to generic metadata on other sites

## Install (Developer mode)
1. Go to `chrome://extensions`
2. Toggle on Developer mode (top right)
3. Click "Load unpacked"
4. Select this folder (`quickshot`)

## Usage
- Click the QuickShot icon, then choose:
  - Select element and capture
  - Capture viewport
  - Capture video frame
- Or use keyboard shortcuts:
  - macOS: `Command+Shift+S` (select), `Command+Shift+V` (viewport), `Command+Shift+F` (video)
  - Windows/Linux: `Ctrl+Shift+S`, `Ctrl+Shift+V`, `Ctrl+Shift+F`

Images are saved under `Downloads/QuickShot/...` without prompts. Change Chrome's default download location in settings if desired.

## Notes
- Cropping is based on the visible tab image and device pixel ratio for accuracy.
- On pages with multiple videos, the largest visible or currently playing one is used.
- Folder/file names are sanitized to avoid invalid characters and kept concise.

## Privacy
QuickShot runs locally, captures only what you choose, and stores images to your Downloads folder. No network calls are made beyond Chrome's internal APIs.
