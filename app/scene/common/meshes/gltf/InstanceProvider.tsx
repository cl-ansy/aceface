import { useContext, useMemo, createContext } from "react";
import type { Mesh, Object3D } from "three";
import { useGLTF, Merged } from "@react-three/drei";
import { a } from "@react-spring/three";
import type { MeshProps } from "@react-three/fiber";

const MODEL_PATH = "/assets/models/Blackjack.glb";

function isMesh(node: Object3D | undefined): node is Mesh {
  return node !== undefined && "isMesh" in node && node.isMesh === true;
}

function meshNode(nodes: Record<string, Object3D>, name: string): Mesh {
  const node = nodes[name];
  if (!isMesh(node)) {
    throw new Error(`${MODEL_PATH} has no mesh named ${name}`);
  }
  return node;
}

type ContextType = Record<
  string,
  React.ForwardRefExoticComponent<JSX.IntrinsicElements["mesh"]>
>;

export const InstanceContext = createContext<ContextType>({});

export function InstanceProvider({
  children,
  ...props
}: {
  children: React.ReactNode;
}) {
  const { nodes } = useGLTF(MODEL_PATH);
  const instances = useMemo(
    () => ({
      BlackjackTable: meshNode(nodes, "BlackjackTable"),
      Joker: meshNode(nodes, "Joker"),
      HA: meshNode(nodes, "H1"),
      H2: meshNode(nodes, "H2"),
      H3: meshNode(nodes, "H3"),
      H4: meshNode(nodes, "H4"),
      H5: meshNode(nodes, "H5"),
      H6: meshNode(nodes, "H6"),
      H7: meshNode(nodes, "H7"),
      H8: meshNode(nodes, "H8"),
      H9: meshNode(nodes, "H9"),
      HT: meshNode(nodes, "H10"),
      HJ: meshNode(nodes, "H11"),
      HQ: meshNode(nodes, "H12"),
      HK: meshNode(nodes, "H13"),
      CA: meshNode(nodes, "C1"),
      C2: meshNode(nodes, "C2"),
      C3: meshNode(nodes, "C3"),
      C4: meshNode(nodes, "C4"),
      C5: meshNode(nodes, "C5"),
      C6: meshNode(nodes, "C6"),
      C7: meshNode(nodes, "C7"),
      C8: meshNode(nodes, "C8"),
      C9: meshNode(nodes, "C9"),
      CT: meshNode(nodes, "C10"),
      CJ: meshNode(nodes, "C11"),
      CQ: meshNode(nodes, "C12"),
      CK: meshNode(nodes, "C13"),
      SA: meshNode(nodes, "S1"),
      S2: meshNode(nodes, "S2"),
      S3: meshNode(nodes, "S3"),
      S4: meshNode(nodes, "S4"),
      S5: meshNode(nodes, "S5"),
      S6: meshNode(nodes, "S6"),
      S7: meshNode(nodes, "S7"),
      S8: meshNode(nodes, "S8"),
      S9: meshNode(nodes, "S9"),
      ST: meshNode(nodes, "S10"),
      SJ: meshNode(nodes, "S11"),
      SQ: meshNode(nodes, "S12"),
      SK: meshNode(nodes, "S13"),
      DA: meshNode(nodes, "D1"),
      D2: meshNode(nodes, "D2"),
      D3: meshNode(nodes, "D3"),
      D4: meshNode(nodes, "D4"),
      D5: meshNode(nodes, "D5"),
      D6: meshNode(nodes, "D6"),
      D7: meshNode(nodes, "D7"),
      D8: meshNode(nodes, "D8"),
      D9: meshNode(nodes, "D9"),
      DT: meshNode(nodes, "D10"),
      DJ: meshNode(nodes, "D11"),
      DQ: meshNode(nodes, "D12"),
      DK: meshNode(nodes, "D13"),
    }),
    [nodes],
  );

  return (
    <Merged meshes={instances} {...props}>
      {(instances: ContextType) => (
        <InstanceContext.Provider value={instances}>
          {children}
        </InstanceContext.Provider>
      )}
    </Merged>
  );
}

export function MeshInstance({
  name,
  meshProps,
  ...props
}: {
  name: string;
  meshProps?: MeshProps;
} & JSX.IntrinsicElements["group"]) {
  const instances = useContext(InstanceContext);

  const Instance = instances[name];
  if (!Instance) {
    return null;
  }

  return (
    <a.group {...props} dispose={null}>
      <Instance {...meshProps} />
    </a.group>
  );
}

useGLTF.preload(MODEL_PATH);
