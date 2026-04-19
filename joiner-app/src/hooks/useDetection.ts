"use client";

import { useState, useEffect, useCallback } from "react";
import * as ort from "onnxruntime-web";
import { preprocessYOLO, postprocessYOLO, DetectedBox } from "@/lib/yolo";

export type DetectionResult = DetectedBox;

export function useDetection() {
  const [session, setSession] = useState<ort.InferenceSession | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    // Tell ORT to fetch webassembly binaries from jsdelivr to avoid local static path issues in Next.js
    ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web/dist/";

    let isCancelled = false;
    const loadModel = async () => {
      try {
        const loadedSession = await ort.InferenceSession.create("/yolov8n.onnx", {
           executionProviders: ["wasm"],
        });
        if (!isCancelled) {
          setSession(loadedSession);
          setIsLoaded(true);
        }
      } catch (err) {
        console.error("Failed to load YOLOv8 ONNX model", err);
      }
    };
    loadModel();

    return () => {
      isCancelled = true;
    };
  }, []);

  const detect = useCallback(
    async (imageElement: HTMLImageElement) => {
      if (!session) return [];
      try {
        const tensorData = preprocessYOLO(imageElement, 640);
        const tensor = new ort.Tensor("float32", tensorData, [1, 3, 640, 640]);

        const feeds: Record<string, ort.Tensor> = {};
        feeds[session.inputNames[0]] = tensor;

        const results = await session.run(feeds);
        const outputTensor = results[session.outputNames[0]];

        // postprocess decodes, thresholds, and applies NMS
        const boxes = postprocessYOLO(
            outputTensor.data as Float32Array, 
            0.25, 
            0.45, 
            imageElement.naturalWidth, 
            imageElement.naturalHeight, 
            640
        );

        return boxes;
      } catch (err) {
        console.error("Detection error:", err);
        return [];
      }
    },
    [session]
  );

  return { isLoaded, detect };
}
