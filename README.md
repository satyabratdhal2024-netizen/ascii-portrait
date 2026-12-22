# ASCII Portrait

Convert a local photo into a colour ASCII portrait or make a high-contrast image of a diagram. Open `index.html` in a modern browser. No installation, build step, server or third-party library is required.

[Open ASCII Portrait](https://ascii-portrait-dhal.inquisitivesmile4.chatgpt.site)

## Share one image

1. Choose or paste a photo, then click **Share**.
2. Check the preview. **Original photo** is selected first, even when the editor shows ASCII. Choose **ASCII image** or **Diagram image** instead to share the converted result as a still.
3. Choose **Create link** and then **Copy link**. Send the entire link, including everything after the `#`.

Anyone with the complete link can open and save that image in a modern browser with JavaScript enabled. The viewer opens directly without sign-in, the editor or a gallery. Each link expires after 30 days. Choose **My links** on the start screen or inside **Share** to find and revoke links created in this browser. Revocation prevents new views. It cannot erase saved copies.

**Privacy.** Only create links for images you have permission to share. The selected image is re-encoded in the browser from the working canvas, without the original filename or camera metadata. The browser encrypts it with AES-GCM before sending it to the hosted service. The decryption key travels in the URL fragment. Anyone who receives or forwards the full URL has access. Link history, including the key and a separate revocation token, is kept in this browser’s local storage when available. Clearing it removes local access to those controls.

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
- The app uses temporary object URLs, releases resized bitmaps and only queues the newest pending file. Conversion works locally. Creating or managing a link needs the internet. The browser stores the theme and local link records.
- The ASCII renderer samples a bounded grid and draws from cached character masks. The still image does no continuous rendering. Animation reuses a cached picture, runs at most 20 times per second and stops in hidden tabs.
- Existing local presets can be enabled by adding `<script src="my-portrait.js"></script>` after `portrait.js` in your private copy of `index.html`. Set `window.PORTRAIT_SRC` to a local image data URL and use the settings in `portrait.js` as a template. Keep private photos and presets out of public repositories.

## Hosting

The hosted app runs on ChatGPT Sites. GitHub contains the source code. Local or GitHub Pages copies use the same hosted sharing service configured in `share.js`. Choosing an image alone does not upload anything.

The link service uses a Worker with an R2 binding named `BUCKET`. Run `node server/build.mjs` to assemble the Worker at `worker/index.js`. For a separate deployment, change the host in `share.js` and review the editor origins in `server/api.mjs`. By default the service limits encrypted uploads to about 3 MB each and checks a shared daily capacity of 100 reservations. It denies access to expired images immediately and cleans up expired objects on subsequent activity.

## Credits

Based on Animated ASCII Portrait by the original contributors. [@aiwithaarzoo](https://www.instagram.com/aiwithaarzoo/) · [MIT license](LICENSE)
