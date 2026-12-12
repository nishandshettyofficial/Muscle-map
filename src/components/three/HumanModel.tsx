"use client";

import { useEffect, useMemo } from "react";
import { Center, useGLTF } from "@react-three/drei";
import * as THREE from "three";

const MODEL_PATH = "/models/human-body.glb";

export function HumanModel() {
  const { scene } = useGLTF(MODEL_PATH);

  const matteMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#8e949e"),
        roughness: 0.84,
        metalness: 0.08,
      }),
    []
  );

  const normalizedScale = useMemo(() => {
    const box = new THREE.Box3().setFromObject(scene);
    const size = new THREE.Vector3();
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z);
    return maxDim > 0 ? 2.1 / maxDim : 1;
  }, [scene]);

  useEffect(() => {
    scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.material = matteMaterial;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
      }
    });
  }, [scene, matteMaterial]);

  useEffect(() => {
    return () => {
      matteMaterial.dispose();
    };
  }, [matteMaterial]);

  return (
    <Center>
      <primitive object={scene} scale={normalizedScale} />
    </Center>
  );
}

useGLTF.preload(MODEL_PATH);
