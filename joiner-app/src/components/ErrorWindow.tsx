"use client";

import { motion } from "framer-motion";

export interface ErrorWindowData {
  id: string;
  message: string;
  x: number;
  y: number;
  zIndex: number;
}

interface Props {
  data: ErrorWindowData;
  onClose: (id: string) => void;
  onFocus: (id: string) => void;
}

const WIN_BORDER =
  "border-t-2 border-l-2 border-r-2 border-b-2 border-t-white border-l-white border-r-[#808080] border-b-[#808080]";

export default function ErrorWindow({ data, onClose, onFocus }: Props) {
  return (
    <motion.div
      drag
      dragMomentum={false}
      onPointerDown={() => onFocus(data.id)}
      className="fixed select-none"
      style={{
        left: data.x,
        top: data.y,
        zIndex: data.zIndex,
        fontFamily: "'MS Sans Serif', Tahoma, sans-serif",
        cursor: "default",
        filter: "drop-shadow(2px 2px 0 #000)",
      }}
      initial={{ scale: 0, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0.8, opacity: 0 }}
      transition={{ type: "spring", stiffness: 500, damping: 25 }}
    >
      <div
        className={`bg-[#c0c0c0] ${WIN_BORDER}`}
        style={{ minWidth: 260, maxWidth: 320 }}
      >
        {/* Title bar */}
        <div className="bg-[#000080] flex justify-between items-center px-1 py-[2px] cursor-move">
          <div className="flex items-center gap-1 text-white font-bold text-xs">
            <span className="text-[10px]">⚠</span>
            System Error
          </div>
          <button
            onClick={() => onClose(data.id)}
            onPointerDown={(e) => e.stopPropagation()}
            className="w-4 h-4 bg-[#c0c0c0] font-bold text-[10px] flex items-center justify-center text-black hover:bg-neutral-300"
            style={{
              boxShadow: "inset -1px -1px #808080, inset 1px 1px #dfdfdf",
              border: "1px solid",
              borderColor: "white #000 #000 white",
            }}
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="p-3 flex gap-3 items-start">
          <div className="text-3xl shrink-0">⚠️</div>
          <p className="text-black text-[11px] leading-relaxed mt-1">{data.message}</p>
        </div>

        {/* Buttons */}
        <div className="flex justify-center gap-2 pb-3 px-4">
          {(["OK", "Cancel", "Ignore"] as const).map((label) => (
            <button
              key={label}
              onClick={() => label === "OK" && onClose(data.id)}
              onPointerDown={(e) => e.stopPropagation()}
              className="bg-[#c0c0c0] text-black text-xs px-4 py-[3px] min-w-[58px] hover:bg-neutral-200"
              style={{
                border: "1px solid",
                borderColor: "white #808080 #808080 white",
                boxShadow: "inset -1px -1px #000, inset 1px 1px #dfdfdf",
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </motion.div>
  );
}
