import { useEffect, useMemo } from "react";
import type { Material, Mesh, MeshBasicMaterial } from "three";
import {
  CustomBlending,
  DstColorFactor,
  InstancedMesh,
  Matrix4,
  SrcColorFactor,
} from "three";
import { useFrame } from "@react-three/fiber";

import type { LobbyLook } from "@/lib/lobby";
import { stoolPlacement, TABLE } from "@/lib/table";
import { STOOL_MESH } from "@/scene/common/meshes/gltf/tableModel";
import { meshNode } from "@/scene/common/meshes/gltf/useModelNodes";
import type { ModelNodes } from "@/scene/common/meshes/gltf/useModelNodes";
import {
  LOW_EDGE_MESHES,
  LOW_MODEL_PATHS,
  LOW_ROUND_MESHES,
  LOW_SHADOW_MESHES,
  LOW_TABLE_MESHES,
} from "@/scene/lobby/lobbyModels";
import { NodeMesh } from "@/scene/lobby/NodeMesh";
import { nearness, screenColor } from "@/scene/lobby/shading";

import type { GameName } from "../../../apiContract.ts";

function isBasicMaterial(material: Material): material is MeshBasicMaterial {
  return "isMeshBasicMaterial" in material;
}

/** A copy of a mesh's material that eases from this many times the game's own light in the lobby to that light at a seat. */
function useBrightened(mesh: Mesh, brightness: number): MeshBasicMaterial {
  const { material, color } = useMemo(() => {
    const baked = [mesh.material].flat().find(isBasicMaterial);
    if (baked === undefined) {
      throw new Error(`${mesh.name} has no unlit material`);
    }
    return { material: baked.clone(), color: baked.color };
  }, [mesh]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(() => {
    // By powers, so each step of the way looks as big as the last.
    material.color
      .copy(color)
      .multiplyScalar(brightness ** (1 - nearness.value));
  });
  return material;
}

function LowBody({
  mesh,
  brightness,
}: {
  readonly mesh: Mesh;
  readonly brightness: number;
}) {
  return <NodeMesh mesh={mesh} material={useBrightened(mesh, brightness)} />;
}

/** One draw for all seven, set once. drei's Instances writes every matrix again each frame. */
function LowStools({
  stool,
  brightness,
}: {
  readonly stool: Mesh;
  readonly brightness: number;
}) {
  const material = useBrightened(stool, brightness);
  const stools = useMemo(() => {
    const mesh = new InstancedMesh(
      stool.geometry,
      material,
      TABLE.cupHolders.length,
    );
    const nodeMatrix = new Matrix4().compose(
      stool.position,
      stool.quaternion,
      stool.scale,
    );
    for (const [index, cupHolder] of TABLE.cupHolders.entries()) {
      const { x, z, rotationY } = stoolPlacement(cupHolder);
      mesh.setMatrixAt(
        index,
        new Matrix4()
          .makeRotationY(rotationY)
          .setPosition(x, 0, z)
          .multiply(nodeMatrix),
      );
    }
    return mesh;
  }, [stool, material]);
  useEffect(() => () => void stools.dispose(), [stools]);

  return <primitive object={stools} dispose={null} />;
}

/** The node's disc has 24 sides, so what's drawn on it ends just inside them. */
const DISC_SHARE = 0.99;
/** Doubles the floor at 1 and leaves it at a half, so one draw both darkens the round and lights the floor past it. */
const ROUND_SHADER = {
  vertexShader: /* glsl */ `
    uniform float reach;
    varying vec2 vPlace;

    void main() {
      vPlace = position.xz * reach;
      gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform float radius;
    uniform float light;
    uniform float lightRadius;
    varying vec2 vPlace;

    #include <common>
    #include <dithering_pars_fragment>

    void main() {
      float fromMiddle = length( vPlace );
      float edge = fwidth( fromMiddle );
      float lit = mix( light, 1.0, smoothstep( radius * 0.5, lightRadius, fromMiddle ) );
      vec3 shade = mix( color, vec3( 1.0 ), smoothstep( radius - edge, radius, fromMiddle ) );
      gl_FragColor = vec4( 0.5 * lit * shade, 1.0 );
      #include <dithering_fragment>
    }
  `,
};

/** The round of darker floor a table stands on and the light on the floor about it. It multiplies what's drawn under it, so the floor's own colours carry across it. */
function Round({
  disc,
  round: { color, radius, light, lightRadius },
}: {
  readonly disc: Mesh;
  readonly round: LobbyLook["round"];
}) {
  const reach = lightRadius / DISC_SHARE;
  const shader = useMemo(
    () => ({
      ...ROUND_SHADER,
      uniforms: {
        color: { value: screenColor(color) },
        radius: { value: radius },
        light: { value: light },
        lightRadius: { value: lightRadius },
        reach: { value: reach },
      },
    }),
    [color, radius, light, lightRadius, reach],
  );
  return (
    <mesh
      geometry={disc.geometry}
      position={disc.position}
      quaternion={disc.quaternion}
      scale={reach}
    >
      <shaderMaterial
        args={[shader]}
        blending={CustomBlending}
        blendSrc={DstColorFactor}
        blendDst={SrcColorFactor}
        depthWrite={false}
        dithering
        transparent
      />
    </mesh>
  );
}

/** three looks no further into a group that answers false, so the pointer never finds what's in it. */
function hitsNothing(): boolean {
  return false;
}

/** A table as the lobby shows it. Its shadow and its round stay on the floor once the full table has taken its place. */
export function LowTable({
  game,
  nodes,
  look: { round, brightness },
  isEdgeLit = false,
  isReplaced = false,
}: {
  readonly game: GameName;
  /** The game's file, loaded once above every table that draws from it, since the first to unmount would free it for all. */
  readonly nodes: ModelNodes;
  readonly look: LobbyLook;
  /** Whether it's pointed at or picked. */
  readonly isEdgeLit?: boolean;
  /** Whether the full table is drawn in its place. */
  readonly isReplaced?: boolean;
}) {
  const mesh = (name: string) => meshNode(LOW_MODEL_PATHS[game], nodes, name);
  return (
    <>
      <group raycast={hitsNothing}>
        <Round disc={mesh(LOW_ROUND_MESHES[game])} round={round} />
        <NodeMesh mesh={mesh(LOW_SHADOW_MESHES[game])} />
        <group visible={isEdgeLit && !isReplaced}>
          <NodeMesh mesh={mesh(LOW_EDGE_MESHES[game])} />
        </group>
      </group>
      <group visible={!isReplaced}>
        <LowBody
          mesh={mesh(LOW_TABLE_MESHES[game])}
          brightness={brightness[game]}
        />
        {game === "blackjack" && (
          <LowStools stool={mesh(STOOL_MESH)} brightness={brightness.stools} />
        )}
      </group>
    </>
  );
}
