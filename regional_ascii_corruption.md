# Feature Expansion: Regional ASCII Corruption
## Concept: Translating pixel luminance into typographic density based on user-defined boundary selections.

---

## Phase 6: Regional ASCII Masking

**Goal:** Allow users to drag a selection box over the image and convert only that specific region into raw ASCII text, mimicking early terminal displays or corrupted memory dumps.

### Step 1: The Selection Tool (UI)
* **Interaction:** Implement a standard click-and-drag bounding box over the WebGL canvas.
* **State:** Store the selection coordinates as `{ x, y, width, height }` relative to the base image dimensions.
* **Visual:** The selection box should have a dashed, marching-ants border to fit the OS aesthetic.

### Step 2: Pixel-to-Text Processing (The Math)
* **Data Extraction:** Extract the pixel buffer *only* for the selected region coordinates.
* **Luminance Mapping:**
    * Iterate through the region in grid blocks (e.g., $8 \times 8$ pixels per block).
    * Calculate the average perceived luminance for the block using the standard formula: 
        $$Y = (0.299 \cdot R) + (0.587 \cdot G) + (0.114 \cdot B)$$
    * Map the resulting $Y$ value (0-255) to a density array of ASCII characters.
        * Example Array (Dark to Light): `['@', '%', '#', '*', '+', '=', '-', ':', '.', ' ']`

### Step 3: The Overlay Render
* **Implementation:** Do not try to draw text directly into the WebGL texture—it's computationally heavy and often blurry.
* **React DOM Overlay:** Instead, map a React `<div>` with `position: absolute` perfectly over the selected coordinates.
* **Styling:** Fill the div with a black background (`#000`) and the generated ASCII string. Use a strict monospace font (like Courier New or a custom pixel font) with `white-space: pre` and precise `line-height` so the aspect ratio of the text matches the original image chunk.
