import * as THREE from 'three';
import { LIGHTS } from '../data/render';

/**
 * Hemisphere ambience + a shadow-casting sun. The sun follows the camera target and its
 * shadow frustum is sized to the visible area, so shadows stay sharp at any zoom.
 */
export class SceneLights {
  readonly hemi: THREE.HemisphereLight;
  readonly sun: THREE.DirectionalLight;
  private lastExtent = -1;

  constructor(scene: THREE.Scene) {
    this.hemi = new THREE.HemisphereLight(LIGHTS.hemiSky, LIGHTS.hemiGround, LIGHTS.hemiIntensity);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(LIGHTS.sunColor, LIGHTS.sunIntensity);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(LIGHTS.shadowMapSize, LIGHTS.shadowMapSize);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 120;
    scene.add(this.sun, this.sun.target);
  }

  update(target: THREE.Vector3, cameraDistance: number): void {
    const [ox, oy, oz] = LIGHTS.sunOffset;
    this.sun.position.set(target.x + ox, target.y + oy, target.z + oz);
    this.sun.target.position.copy(target);

    const extent = Math.ceil(cameraDistance * LIGHTS.shadowExtentPerDistance);
    if (extent !== this.lastExtent) {
      const cam = this.sun.shadow.camera;
      cam.left = -extent;
      cam.right = extent;
      cam.top = extent;
      cam.bottom = -extent;
      cam.updateProjectionMatrix();
      this.lastExtent = extent;
    }
  }
}
