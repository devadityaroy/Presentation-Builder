import React, { useRef, useEffect } from "react";
import { sculpture } from "./metal";
export const Sculpture = React.memo(function Sculpture() {
  const ref = useRef(null);
  useEffect(() => {
    try {
      const dispose = sculpture(ref.current);
      if (dispose) return dispose;
    } catch (error) {
      console.warn("Using static artwork", error);
    }
    ref.current.hidden = true;
  }, []);
  return (
    <div className="metal" aria-hidden="true">
      <canvas ref={ref} />
    </div>
  );
});
