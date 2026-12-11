import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildOperatorModel, buildWeaponModel } from '../game/models';
import { OperatorProfile, WeaponLoadout } from '../game/types';

interface MenuShowcase3DProps {
  mode: 'operator' | 'weapon';
  loadout: WeaponLoadout;
  profile: OperatorProfile;
}

export const MenuShowcase3D: React.FC<MenuShowcase3DProps> = ({ mode, loadout, profile }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef({ mode, loadout, profile });
  propsRef.current = { mode, loadout, profile };

  const rebuildSubjectRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const w = container.clientWidth || 800;
    const h = container.clientHeight || 600;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(w, h);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 40);
    camera.position.set(0, 1.1, 3.3);

    const hemi = new THREE.HemisphereLight(0xcbe4ff, 0x1e242b, 0.75);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff0d4, 2.2);
    key.position.set(3, 5, 4);
    key.castShadow = !isSoftwareGl;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x38bdf8, 1.1);
    rim.position.set(-3, 3, -3);
    scene.add(rim);

    // Pedestal disc
    const discGeo = new THREE.CylinderGeometry(1.1, 1.18, 0.08, 36);
    const discMat = new THREE.MeshStandardMaterial({ color: 0x141920, roughness: 0.45, metalness: 0.6 });
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.position.y = -0.04;
    disc.receiveShadow = true;
    scene.add(disc);

    let subjectGroup = new THREE.Group();
    let disposeSubject = () => {};
    scene.add(subjectGroup);

    const buildSubject = () => {
      scene.remove(subjectGroup);
      disposeSubject();

      const { mode: curMode, loadout: curLoadout, profile: curProfile } = propsRef.current;
      subjectGroup = new THREE.Group();

      if (curMode === 'weapon') {
        disc.visible = false;
        const wHandle = buildWeaponModel(
          curLoadout.primaryId,
          curLoadout.skinId,
          curLoadout.opticId,
          curLoadout.barrelId,
          curLoadout.magId,
          false,
        );
        wHandle.group.scale.setScalar(2.4);
        wHandle.group.rotation.y = Math.PI / 2;
        wHandle.group.position.set(0, 0.95, 0);
        subjectGroup.add(wHandle.group);
        camera.position.set(0, 1.0, 2.25);
        camera.lookAt(0, 0.95, 0);
        disposeSubject = () => wHandle.dispose();
      } else {
        disc.visible = true;
        const rig = buildOperatorModel(
          'showcase',
          'alpha',
          curProfile.camoId,
          curProfile.helmet,
          curLoadout.primaryId,
          undefined,
          false,
        );
        rig.setWeapon(
          curLoadout.primaryId,
          curLoadout.skinId,
          curLoadout.opticId,
          curLoadout.barrelId,
          curLoadout.magId,
        );
        subjectGroup.add(rig.root);
        camera.position.set(0.25, 1.15, 3.05);
        camera.lookAt(0, 0.96, 0);
        disposeSubject = () => rig.dispose();
      }
      scene.add(subjectGroup);
    };

    rebuildSubjectRef.current = buildSubject;
    buildSubject();

    let frameId = 0;
    let disposed = false;
    let last = performance.now();
    let angle = 0.28;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      angle += dt * (propsRef.current.mode === 'weapon' ? 0.45 : 0.25);
      subjectGroup.rotation.y = angle;
      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };
    tick();

    const onResize = () => {
      if (!container || disposed) return;
      const nw = container.clientWidth || 800;
      const nh = container.clientHeight || 600;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      disposeSubject();
      discGeo.dispose();
      discMat.dispose();
      if (scene.environment) scene.environment.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    rebuildSubjectRef.current?.();
  }, [mode, loadout, profile.camoId, profile.helmet]);

  return <div ref={containerRef} className="w-full h-full" />;
};
