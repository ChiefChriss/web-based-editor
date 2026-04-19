# Implementation Guide: Maximalist Image Corruption Engine
## Target Aesthetic: 2014 Vintage / Analog Horror / Y2K Glitch
**Tech Stack:** Next.js (App Router), Tailwind CSS, Framer Motion, ONNX Runtime Web, HTML5 Canvas API.

---

## Phase 1: The Layer Management System
**Goal:** Transition from a flat image to a z-index stack to allow "Unlimited" collage depth.

1.  **State Architecture:** Define a `Layer` type.
    -   `layers: Array<{ id, type, content, position, rotation, zIndex, scale }>`
    -   Types: `'BASE_IMAGE'`, `'JOINER_GRID'`, `'YOLO_HUD'`, `'ERROR_WINDOW'`, `'TEXT_OVERLAY'`.
2.  **Interaction:** Use `framer-motion` for the `drag` property on all non-base layers.
3.  **UI:** Implement a "Bring to Front / Send to Back" right-click menu or sidebar control.

## Phase 2: High-Performance Object Detection (YOLO Custom)
**Goal:** Real AI-driven "Active Tracking" HUD.

1.  **Inference Engine:** Use `onnxruntime-web` to load a YOLOv8-tiny model.
2.  **Custom Decoding:** -   Implement the tensor-to-box decoding logic from scratch.
    -   Apply **Non-Maximum Suppression (NMS)** to eliminate redundant detections.
3.  **Visual HUD Component:**
    -   SVG overlay with dynamic `stroke` and `opacity`.
    -   Render "corner-only" bounding boxes, animated scanlines, and metadata labels (e.g., `CLASS: PERSON`, `CONF: 98%`).

## Phase 3: Digital Corruption (Pixel Sorting)
**Goal:** Add high-end algorithmic distortion seen in analog-horror references.

1.  **Canvas Processing:** Use `ctx.getImageData()` to access raw pixel buffers.
2.  **Sorting Algorithm:**
    -   Iterate through columns/rows.
    -   Sort pixel segments based on a **Luminance Threshold**.
    -   AI Prompt: "Write a JavaScript function that performs vertical pixel sorting on a Canvas based on a brightness threshold slider."
3.  **Feedback Loop:** Allow the user to "stack" sorting multiple times for extreme distortion.

## Phase 4: Meta-UI & OS Aesthetic
**Goal:** The "Desktop within a Desktop" look.

1.  **Retro Paint Container:** Wrap the main canvas in a beveled Win95/98 frame.
2.  **Error Injection:** -   Create a "System Failure" component.
    -   Implement a function to "Spawn Cascade" which generates 10-15 overlapping draggable error windows.
3.  **Icons:** Add pixelated desktop icons for "My Computer", "Recycle Bin", and "Model_Inference.exe".

## Phase 5: The "Crunch" (Post-Processing)
**Goal:** Final 2014 phone-camera quality.

1.  **CSS Filter Stack:** `contrast(1.4) brightness(0.9) saturate(1.8) sepia(0.2) blur(0.3px)`.
2.  **Chromatic Aberration:** Implement a 3-layer channel shift (Red offset +2px, Blue offset -2px).
3.  **Noise Overlay:** A high-frequency SVG noise filter set to `mix-blend-mode: overlay`.

---

## Instructions for AI Assistant (System Prompt)
"When building this, treat the application as a **stack of canvases and SVGs**. Prioritize **performance** by running the YOLO inference in a Web Worker and the Pixel Sorting logic in an optimized loop. The UI should strictly follow the **dark Windows 98 / Cyber-minimalist** aesthetic found in the provided references."
