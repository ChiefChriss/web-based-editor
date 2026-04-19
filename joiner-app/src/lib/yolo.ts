export const yoloLabels = [
  "person", "bicycle", "car", "motorcycle", "airplane", "bus", "train", "truck", "boat",
  "traffic light", "fire hydrant", "stop sign", "parking meter", "bench", "bird", "cat",
  "dog", "horse", "sheep", "cow", "elephant", "bear", "zebra", "giraffe", "backpack",
  "umbrella", "handbag", "tie", "suitcase", "frisbee", "skis", "snowboard", "sports ball",
  "kite", "baseball bat", "baseball glove", "skateboard", "surfboard", "tennis racket",
  "bottle", "wine glass", "cup", "fork", "knife", "spoon", "bowl", "banana", "apple",
  "sandwich", "orange", "broccoli", "carrot", "hot dog", "pizza", "donut", "cake", "chair",
  "couch", "potted plant", "bed", "dining table", "toilet", "tv", "laptop", "mouse",
  "remote", "keyboard", "cell phone", "microwave", "oven", "toaster", "sink",
  "refrigerator", "book", "clock", "vase", "scissors", "teddy bear", "hair drier",
  "toothbrush"
];

export interface DetectedBox {
  bbox: [number, number, number, number]; // [x, y, width, height]
  class: string;
  score: number;
}

// Prepare image into CHW flat format normalized 0-1 for YOLOv8
export function preprocessYOLO(source: HTMLImageElement, modelDimension: number): Float32Array {
  const canvas = document.createElement("canvas");
  canvas.width = modelDimension;
  canvas.height = modelDimension;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  
  // Directly stretching the image to exactly model dimension
  ctx.drawImage(source, 0, 0, modelDimension, modelDimension);
  const imgData = ctx.getImageData(0, 0, modelDimension, modelDimension).data;
  const float32Data = new Float32Array(3 * modelDimension * modelDimension);

  for (let i = 0, c = 0; i < imgData.length; i += 4, c++) {
    float32Data[c] = imgData[i] / 255.0; // r
    float32Data[c + modelDimension * modelDimension] = imgData[i + 1] / 255.0; // g
    float32Data[c + 2 * modelDimension * modelDimension] = imgData[i + 2] / 255.0; // b
  }

  return float32Data;
}

// Compute Intersection over Union
function computeIOU(box1: [number, number, number, number], box2: [number, number, number, number]) {
  const [x1, y1, w1, h1] = box1;
  const [x2, y2, w2, h2] = box2;

  const left = Math.max(x1, x2);
  const right = Math.min(x1 + w1, x2 + w2);
  const top = Math.max(y1, y2);
  const bottom = Math.min(y1 + h1, y2 + h2);

  if (right < left || bottom < top) return 0;

  const intersection = (right - left) * (bottom - top);
  const union = (w1 * h1) + (w2 * h2) - intersection;
  return intersection / union;
}

// Post processing YOLOv8 output
export function postprocessYOLO(
  tensorData: Float32Array,
  confidenceThresh: number = 0.25,
  iouThresh: number = 0.45,
  naturalWidth: number,
  naturalHeight: number,
  modelScale: number = 640
): DetectedBox[] {
  
  const numElements = 8400; // 640x640 standard yolov8 output size
  const numClasses = 80;
  
  // YOLOv8 tensor is shaped [1, 84, 8400]. 84 rows = 4 box coordinates + 80 class probabilities
  let boxes: DetectedBox[] = [];

  for (let col = 0; col < numElements; col++) {
    let maxObjClass = -1;
    let maxScore = -1;

    // find highest confidence class
    for (let c = 0; c < numClasses; c++) {
      const score = tensorData[(c + 4) * numElements + col];
      if (score > maxScore) {
        maxScore = score;
        maxObjClass = c;
      }
    }

    if (maxScore > confidenceThresh) {
      const cx = tensorData[0 * numElements + col];
      const cy = tensorData[1 * numElements + col];
      const w = tensorData[2 * numElements + col];
      const h = tensorData[3 * numElements + col];

      // Convert from center representation to topleft, and scale back to original image size
      const scaleX = naturalWidth / modelScale;
      const scaleY = naturalHeight / modelScale;

      const x = (cx - w / 2) * scaleX;
      const y = (cy - h / 2) * scaleY;
      const finalW = w * scaleX;
      const finalH = h * scaleY;

      boxes.push({
        bbox: [x, y, finalW, finalH],
        class: yoloLabels[maxObjClass],
        score: maxScore,
      });
    }
  }

  // Soft/Standard NMS
  boxes = boxes.sort((a, b) => b.score - a.score);
  const finalBoxes: DetectedBox[] = [];

  while (boxes.length > 0) {
    const currentBox = boxes.shift()!;
    finalBoxes.push(currentBox);
    // remove boxes grouped below threshold IOU
    boxes = boxes.filter(box => computeIOU(currentBox.bbox, box.bbox) < iouThresh);
  }

  return finalBoxes;
}
