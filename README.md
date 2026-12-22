# ASCII Portrait

Convert a local photo into a colour ASCII portrait or make a high-contrast image of a diagram. Open `index.html` in a modern browser. No installation, build step, server or third-party library is required.

## Use it

1. Choose an image, drop one on the page or paste one from the clipboard.
2. Pick a view. The app estimates a starting view from a small sample of the image. You can switch at any time.
3. Use **Save PNG** to download what you see, without the controls or surrounding margins.

| View | Best for | Adjustment |
| --- | --- | --- |
| ASCII | Photos and portraits | Move **Detail** right for smaller characters or left for faster rendering. |
| Diagram | Screenshots, drawings, small labels and thin lines | Adjust **Contrast** and switch between dark and paper backgrounds. |
| Original | Checking the source | Shows the working image, scaled down for large files. |

For a screenshot, start with the original file. A previous ASCII conversion has already discarded detail. Diagram mode enhances existing pixels and can also show contours on photos. It does not read text, redraw vectors or recover missing information.

## Motion and shortcuts

Images start still. Choose **Animate** in ASCII view for breathing and click ripples. Choose **Set eyes** and mark the eye on the left of the image, the eye on the right and the chin. This enables blinking, pointer tracking and a subtle breeze in dark strands outside the face oval. **Pause** returns to the still view.

| Key | Action |
| --- | --- |
| Space | Toggle animation when a control is not focused |
| C / Esc | Start or cancel eye setup |
| D | Show the source with position guides and calibration values, then return to ASCII |
| R | Start animation with a short reveal, skipped with reduced motion |
| T | Change the output background |
| S | Save the current view as a PNG |

## Memory and privacy

- The working image is limited to 2.1 million pixels and a longest side of 2,560 pixels. The browser may temporarily need additional memory to decode large images.
- The app uses temporary object URLs, releases resized bitmaps and only queues the newest pending file. It processes images locally. The only preference saved in browser storage is the background theme.
- The ASCII renderer samples a bounded grid and draws from cached character masks. The still image does no continuous rendering. Animation reuses a cached picture, runs at most 20 times per second and stops in hidden tabs.
- Existing local presets can be enabled by adding `<script src="my-portrait.js"></script>` after `portrait.js` in your private copy of `index.html`. Set `window.PORTRAIT_SRC` to a local image data URL and use the settings in `portrait.js` as a template. Keep private photos and presets out of public repositories.

## Credits

Based on Animated ASCII Portrait by the original contributors. [@aiwithaarzoo](https://www.instagram.com/aiwithaarzoo/) · [MIT license](LICENSE)
