# Project: 2014 "Joiner" Photo Filter App
## Tech Stack: Next.js (App Router), Tailwind CSS, Framer Motion, Lucide React

### Context for AI
This project is a standalone web-based photo editing tool. The goal is to recreate a 2014-era "digital cubism" / "Joiner" aesthetic. It should allow users to upload an image and programmatically "shatter" it into a mosaic of overlapping, slightly rotated tiles with vintage color grading.

---

## Step 1: Project Initialization & UI Layout
**Goal:** Set up a clean, "dark-mode" editor interface using Tailwind.

1.  **Initialize:** Create a Next.js app with Tailwind and Lucide icons.
2.  **UI Components:**
    -   A central `Canvas` area for the photo.
    -   A side panel or bottom dock for "Filter Presets" (Mosaic, Double Exposure, HUD).
    -   An `Upload` button that handles local file selection.
3.  **State Management:** Use `useState` to store the uploaded `imageSource`.

## Step 2: The "Joiner" / Mosaic Engine
**Goal:** Implement the logic to break a single image into multiple `<div>` tiles.

1.  **The Math:**
    -   Divide the image into a grid (e.g., 4x4 or 5x5).
    -   For each grid cell, create a `div` with `background-image` set to the uploaded file.
    -   Use `background-position` to show only that specific segment of the image.
2.  **The Aesthetic (Randomization):**
    -   Apply a random `rotate` (between -3deg and 3deg) to each tile.
    -   Add a slight random `offset` (top/left) so the lines don't perfectly align.
    -   Add a subtle `box-shadow` and `border: 1px solid rgba(255,255,255,0.1)` to simulate stacked physical photos.

## Step 3: 2014 Color Grading (CSS Filters)
**Goal:** Apply the "Vintage" look globally or per-tile.

1.  **CSS Filter Stack:**
    -   `contrast(1.1) brightness(0.9) saturate(1.2) sepia(0.2) hue-rotate(-5deg)`.
    -   Add a "Grain" overlay using a repeating SVG noise texture with `mix-blend-mode: overlay`.
2.  **Chromatic Aberration:**
    -   Apply a slight `text-shadow` or `drop-shadow` in red/blue to the tiles to simulate lens fringing.

## Step 4: The "HUD / System" Overlay (Optional Feature)
**Goal:** Add the "CCTV / Face Detection" look from the reference images.

1.  **SVG Layer:** Create an absolute-positioned SVG overlay.
2.  **Dynamic Elements:**
    -   Generate random "bounding boxes" and "scanning lines" over the image.
    -   Use a monospaced font (JetBrains Mono or Courier) for "System Data" text in the corners.

## Step 5: Export Functionality
**Goal:** Allow the user to save their creation.

1.  **Library:** Use `html-to-image` or `dom-to-image-more`.
2.  **Action:** Capture the main canvas `div` (with all its offsets and rotations) and trigger a `.jpg` download.

---

## Instructions for AI (System Prompt)
"When generating code, prioritize clean Tailwind classes and Framer Motion for smooth entrance animations of the tiles. Ensure the 'Joiner' logic uses a single image source to minimize memory usage. Focus on the 'shattered' layout first before adding color filters."
