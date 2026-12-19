import { Suspense } from "react";

import LoadingProgress from "@/scene/common/loaders/LoadingProgress";
import TableCamera from "@/scene/common/cameras/TableCamera";
import TableControls from "@/scene/common/controls/TableControls";
import TableLighting from "@/scene/common/lighting/TableLighting";
import Floor from "@/scene/common/meshes/Floor";
import AssetErrorBoundary from "@/scene/common/scenes/AssetErrorBoundary";

export default function TableScene({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <TableCamera />
      <TableControls />
      <TableLighting />
      <Floor />

      <AssetErrorBoundary>
        <Suspense fallback={<LoadingProgress />}>{children}</Suspense>
      </AssetErrorBoundary>
    </>
  );
}
