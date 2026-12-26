import { Suspense } from "react";

import LoadingProgress from "@/scene/common/loaders/LoadingProgress";
import TableCamera from "@/scene/common/cameras/TableCamera";
import TableLighting from "@/scene/common/lighting/TableLighting";
import Floor from "@/scene/common/meshes/Floor";
import AssetErrorBoundary from "@/scene/common/scenes/AssetErrorBoundary";

export default function TableScene({
  controls,
  children,
}: {
  readonly controls: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <TableCamera />
      {controls}
      <TableLighting />
      <Floor />

      <AssetErrorBoundary>
        <Suspense fallback={<LoadingProgress />}>{children}</Suspense>
      </AssetErrorBoundary>
    </>
  );
}
