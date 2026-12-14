"use client";

import { useEffect, useMemo, useRef } from "react";
import { Center } from "@react-three/drei";
import { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import {
  buildShortsGeometry,
  getSdfHumanGeometry,
  REGION_ID_TO_SUBDIVISION,
  SUBDIVISION_TO_REGION_ID,
} from "@/lib/sdfHumanBody";

interface SdfHumanBodyProps {
  selectedSubdivisionId: string | null;
  onSelectSubdivision: (subdivisionId: string | null) => void;
  onHoverSubdivision: (subdivisionId: string | null) => void;
}

export function SdfHumanBody({
  selectedSubdivisionId,
  onSelectSubdivision,
  onHoverSubdivision,
}: SdfHumanBodyProps) {
  const uniformRef = useRef<{ value: number }>({ value: 0 });

  const bodyGeometry = useMemo(() => getSdfHumanGeometry(), []);
  const shortsGeometry = useMemo(() => buildShortsGeometry(), []);

  const anatomyMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#989da6"),
      roughness: 0.68,
      metalness: 0.06,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSelectedRegion = uniformRef.current;

      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
attribute float aRegionId;
varying float vRegionId;
varying vec3 vLocalPos;`
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
vRegionId = aRegionId;
vLocalPos = position;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform float uSelectedRegion;
varying float vRegionId;
varying vec3 vLocalPos;`
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
if (uSelectedRegion > 0.5 && abs(vRegionId - uSelectedRegion) < 0.45) {
  float striation = 0.5 + 0.35 * sin(vLocalPos.y * 190.0 + vLocalPos.x * 45.0) + 0.15 * sin(vLocalPos.z * 260.0);
  vec3 deepMuscle = vec3(0.72, 0.21, 0.11);
  vec3 brightFiber = vec3(0.92, 0.39, 0.20);
  diffuseColor.rgb = mix(deepMuscle, brightFiber, striation);
}`
        );
    };

    mat.customProgramCacheKey = () => "sdf-human-muscle-reveal-v1";
    return mat;
  }, []);

  const shortsMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#1f2228"),
        roughness: 0.86,
        metalness: 0.04,
      }),
    []
  );

  useEffect(() => {
    const regId = selectedSubdivisionId
      ? SUBDIVISION_TO_REGION_ID[selectedSubdivisionId] ?? 0
      : 0;
    uniformRef.current.value = regId;
  }, [selectedSubdivisionId]);

  useEffect(() => {
    return () => {
      shortsGeometry.dispose();
      anatomyMaterial.dispose();
      shortsMaterial.dispose();
    };
  }, [shortsGeometry, anatomyMaterial, shortsMaterial]);

  const getSubdivisionFromEvent = (
    event: ThreeEvent<MouseEvent | PointerEvent>
  ): string | null => {
    const mesh = event.object as THREE.Mesh;
    const attr = mesh.geometry?.getAttribute("aRegionId");
    if (!attr || !event.face) return null;

    const regId = Math.round(attr.getX(event.face.a));
    return REGION_ID_TO_SUBDIVISION[regId] ?? null;
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 5) return;
    event.stopPropagation();
    const subId = getSubdivisionFromEvent(event);
    if (subId) {
      onSelectSubdivision(subId === selectedSubdivisionId ? null : subId);
    }
  };

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    const subId = getSubdivisionFromEvent(event);
    document.body.style.cursor = subId ? "pointer" : "auto";
    onHoverSubdivision(subId);
  };

  const handlePointerOut = () => {
    document.body.style.cursor = "auto";
    onHoverSubdivision(null);
  };

  return (
    <Center>
      <group scale={1.18}>
        <mesh
          geometry={bodyGeometry}
          material={anatomyMaterial}
          onClick={handleClick}
          onPointerMove={handlePointerMove}
          onPointerOut={handlePointerOut}
        />
        <mesh geometry={shortsGeometry} material={shortsMaterial} />
      </group>
    </Center>
  );
}
