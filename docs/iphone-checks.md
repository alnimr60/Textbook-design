# Real iPhone checks (step 6 of the phone plan)

These checks need a real iPhone with real iOS Safari. The WebKit browser
tests and Lighthouse use a simulated iPhone, so they cannot prove how iOS
Safari behaves.

Fill in the result table at the end and keep a note of every failure.

## Prepare

1. On the computer, build the app and start the production server:

   ```bash
   npm run build
   NODE_ENV=production PORT=3000 npm start
   ```

   The server listens on all network addresses (port 3000 by default).

2. Open the app on the iPhone.
   - **Plain checks** (start, zoom, touch, keyboard, drawer, export): open
     `http://<computer-ip>:3000` in Safari. The iPhone and the computer must
     be on the same Wi-Fi.
   - **Offline and update checks need HTTPS.** iOS Safari registers the
     service worker only on a secure address. A plain `http://` network
     address is not secure. Use a tunnel to the local server, for example
     Cloudflare Tunnel or ngrok, or a local HTTPS certificate that the iPhone
     trusts. Use the `https://` link in Safari.

   The browser data (book, design, images) belongs to the address you use.
   A book saved on the `http://` address does not show on the `https://`
   address. Do the offline checks from the same `https://` address.

3. For export tests, use a large chapter. Import
   `test-docs/autism-adhd-lesson.txt` twice (about 7,300 words, 52 pages), or
   use your own long chapter.

4. Optional: add the app to the Home Screen (Share > Add to Home Screen) to
   test it like an installed app. Do the cold-start check once from the Home
   Screen icon.

## Checks

### 1. Cold start

- Clear the site data first: Settings > Apps > Safari > Advanced > Website
  Data > remove the app site. Or use a site you never opened.
- Open the app on Wi-Fi.
- **Pass:** the page shows with the top bar and Design button. You can type
  or paste text. Record the time from tap to a usable page.
- **Fail note:** blank screen, stuck spinner, console or alert error.

### 2. Repeat start

- Close the Safari tab, then open the app again. Repeat from the Home Screen
  icon if you added it.
- **Pass:** your saved chapter and design return. No error.
- **Fail note:** text or design is lost, or the app starts empty.

### 3. Zoom

- Pinch out and in on the page. Zoom in on a paragraph.
- Tap a number field (for example in the Design panel).
- **Pass:** pinch zoom works and text is readable. The page does not jump
  wider when a field gets focus. Closing the keyboard or reloading returns
  to a usable view.
- **Fail note:** page stays zoomed and you cannot zoom out, or the layout
  breaks when zoomed.

### 4. Touch

- Tap a paragraph text to edit it. Type a few words. Tap outside the text to
  save.
- Tap the block type tag and change the type.
- Open Design. Change the theme. Scroll inside the sheet. Close the sheet.
- Use Undo and Redo.
- **Pass:** every action responds on the first tap. Buttons are easy to hit.
  There is no long dark flash on buttons. The page is still visible above
  the design sheet.
- **Fail note:** a control is hidden behind the home bar, too small, or
  needs a second tap.

### 5. Keyboard

- Tap a text block. Type two or three lines. Use Return.
- Close the keyboard (Done, or tap outside). Tap Undo.
- **Pass:** the keyboard opens and the page scrolls so you can see the text
  you type. The page does not zoom in by itself when the editor opens. The
  text is saved when you close the editor.
- **Fail note:** the keyboard covers the cursor, or typed words are lost.

### 6. Drawer scroll and bounce

- Tap **Outline and document menu** in the bottom bar.
- Scroll the menu to the bottom with your finger. Keep swiping up at the
  bottom edge.
- Scroll back to the top. Keep swiping down at the top edge.
- Close the menu.
- **Pass:** only the menu scrolls. The page behind it does not move at the
  top or bottom edge. After closing, the page is at the same scroll spot.
- **Fail note:** the page behind moves, or the menu jumps back.
- **Known open item:** the CSS edge fix is not proven on older iOS Safari
  (for example iPhone 8 or SE). Test on an older iPhone if you have one and
  write the result below.

### 7. Large export

- Open the large chapter (about 52 pages).
- Tap **PDF**, keep the default vector settings, tap **Export**.
- Keep the app in front and the screen on.
- Wait for **PDF Ready!**.
- Tap **Save to Files / Share PDF**. Save to Files. Open the file.
- **Pass:** the progress text changes while the PDF builds. The file opens
  with the same page count as the page counter. Text is selectable and
  headings look the same as the screen. Record the time.
- **Fail note:** the screen freezes with no progress, the app reloads or
  closes, the file is missing pages, or text is missing.
- **Tip:** a large export can take a long time on a phone. There is no
  cancel button today. Do not lock the screen or switch apps during export.

### 8. Offline start

- Use the `https://` address. Load the app online and wait for the page.
- Reload once online (this lets the service worker take control and fill
  its cache).
- Turn on Airplane Mode. Open the app again from Safari or the Home Screen
  icon.
- **Pass:** the app opens and shows your saved chapter. The page counter
  and design panel work.
- **Fail note:** Safari error page, blank page, or a missing-file error.
- If it fails only on `http://<computer-ip>:3000`, that is expected (not a
  secure address). Test again on the `https://` address.

### 9. Update recovery

- Deploy or serve a new build (a new `npm run build` on the computer starts
  a new cache version in the service worker).
- While online, open the app and reload two times (or close and reopen it).
- **Pass:** the app opens with no missing-file error. The new version loads.
- **Fail note:** blank page, error about a missing script or file, or the
  app stays on the old version after two reloads.
- If the app is broken after an update, clear the site data as a recovery
  step and write down what you saw before clearing.

### 10. Extra checks

- Look at the notch and home bar areas (top bar, bottom bar, design sheet,
  outline menu): no button or text is cut off.
- Rotate to landscape: the page still fits and controls are reachable.
- Settings > Accessibility > Display & Text Size > Larger Text: set a larger
  size and open the app. Note any broken layout.
- Add an image and export: the image is in the PDF and the alt text is set.

## Result table

| Date | iPhone model | iOS version | Address | Check | Result (pass/fail) | Notes |
| ---- | ------------ | ----------- | ------- | ----- | ------------------ | ----- |
|      |              |             |         | 1 Cold start |     |       |
|      |              |             |         | 2 Repeat start |   |       |
|      |              |             |         | 3 Zoom |           |       |
|      |              |             |         | 4 Touch |          |       |
|      |              |             |         | 5 Keyboard |       |       |
|      |              |             |         | 6 Drawer scroll and bounce | | |
|      |              |             |         | 7 Large export |   |       |
|      |              |             |         | 8 Offline start |  |       |
|      |              |             |         | 9 Update recovery | |      |
|      |              |             |         | 10 Extra checks |  |       |

## What is already checked on Windows

- `npm run test:phone`: WebKit (iPhone 13 profile, 390 x 844) against the
  production build. Covers layout fit, drawer, design sheet, export options,
  service worker registration and offline start.
- `npm run lighthouse:mobile`: mobile Lighthouse on the production build.
- `npm run profile:phone`: load, preview scroll and large PDF export timings
  with a phone view and 4x slower CPU.

These do not replace the real iPhone checks above.
