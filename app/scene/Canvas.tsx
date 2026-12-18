import { Canvas as ThreeCanvas } from "@react-three/fiber";
import { Grid } from "@react-three/drei";

function Ground() {
  const gridConfig = {
    cellSize: 1,
    cellThickness: 1,
    cellColor: "#6f6f6f",
    sectionSize: 10,
    sectionThickness: 1,
    sectionColor: "#9d4b4b",
    fadeDistance: 50,
    fadeStrength: 1,
    followCamera: false,
    infiniteGrid: true,
  };
  return <Grid position={[0, -0.01, 0]} args={[10, 10]} {...gridConfig} />;
}

export default function Canvas({ children }: { children: React.ReactNode }) {
  return (
    <div id="canvas-container" className="h-screen w-screen">
      <ThreeCanvas
        frameloop="demand"
        dpr={[1, 1.5]}
        gl={{ sortObjects: false, antialias: true }}
      >
        <Ground />
        {children}
      </ThreeCanvas>
    </div>
  );
}
