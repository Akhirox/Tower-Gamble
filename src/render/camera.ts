import * as THREE from 'three';
import { CAMERA, JUICE } from '../data/render';

const DEG = Math.PI / 180;

/**
 * Isometric-style perspective camera with a fixed pitch.
 *
 * Controls use physical key codes, so they work on both QWERTY and AZERTY:
 * - pan: WASD (= ZQSD on AZERTY) or arrow keys, or drag with the left mouse button
 * - rotate freely: drag with the right mouse button; by 90 degrees: Q / E (= A / E on AZERTY)
 * - zoom: mouse wheel
 * - recenter on the castle: C
 */
export class IsoCameraController {
  /** Smoothed values actually used for the camera. */
  readonly target = new THREE.Vector3();
  /** Current shake strength (world units), fading over time. */
  private shakeAmount = 0;
  private shakeTime = 0;
  private readonly shakeOffset = new THREE.Vector3();
  private readonly lookPoint = new THREE.Vector3();
  private distance: number = CAMERA.initialDistance;
  private yaw: number = CAMERA.initialYawDeg * DEG;

  /** Goal values the smoothed ones move toward. */
  private readonly goalTarget = new THREE.Vector3();
  private goalDistance: number = CAMERA.initialDistance;
  private goalYaw: number = CAMERA.initialYawDeg * DEG;

  private pitch = CAMERA.pitchDeg * DEG;
  private goalPitch = CAMERA.pitchDeg * DEG;
  private topDown = false;
  private readonly keys = new Set<string>();
  private home = new THREE.Vector3();
  private homeDistance: number = CAMERA.initialDistance;
  private bounds = { minX: -Infinity, maxX: Infinity, minZ: -Infinity, maxZ: Infinity };

  private pointer: {
    id: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    dragging: boolean;
    /** Mouse button that started the drag (0 = left: pan, 2 = right: rotate). */
    button: number;
  } | null = null;
  private readonly cleanup: (() => void)[] = [];

  /** Called on a press/release that did not turn into a drag. */
  onClick: ((event: PointerEvent) => void) | null = null;
  /** Called on a right-button press/release that did not turn into a drag. */
  onRightClick: ((event: PointerEvent) => void) | null = null;

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private readonly dom: HTMLElement,
  ) {
    this.listen(window, 'keydown', (e) => this.onKeyDown(e as KeyboardEvent));
    this.listen(window, 'keyup', (e) => this.keys.delete((e as KeyboardEvent).code));
    this.listen(window, 'blur', () => this.keys.clear());
    this.listen(dom, 'wheel', (e) => this.onWheel(e as WheelEvent), { passive: false });
    this.listen(dom, 'pointerdown', (e) => this.onPointerDown(e as PointerEvent));
    this.listen(dom, 'pointermove', (e) => this.onPointerMove(e as PointerEvent));
    this.listen(dom, 'pointerup', (e) => this.onPointerUp(e as PointerEvent));
    this.listen(dom, 'pointercancel', () => (this.pointer = null));
    this.listen(dom, 'contextmenu', (e) => e.preventDefault());
    this.applyToCamera();
  }

  get isDragging(): boolean {
    return this.pointer?.dragging ?? false;
  }

  get currentDistance(): number {
    return this.distance;
  }

  /**
   * Sets the point used by recenter (C) and jumps there immediately.
   * `distance` (optional) also sets the zoom, clamped to the allowed range.
   */
  setHome(x: number, z: number, distance?: number): void {
    this.home = new THREE.Vector3(x, 0, z);
    this.goalTarget.copy(this.home);
    this.target.copy(this.home);
    if (distance !== undefined) {
      this.homeDistance = THREE.MathUtils.clamp(distance, CAMERA.minDistance, CAMERA.maxDistance);
      this.distance = this.goalDistance = this.homeDistance;
    }
    this.applyToCamera();
  }

  /** Limits the camera target to a world-space rectangle (plus a margin). */
  setBounds(minX: number, maxX: number, minZ: number, maxZ: number): void {
    const m = CAMERA.boundsMargin;
    this.bounds = { minX: minX - m, maxX: maxX + m, minZ: minZ - m, maxZ: maxZ + m };
  }

  /** Back to the home view: position and zoom. */
  recenter(): void {
    this.goalTarget.copy(this.home);
    this.goalDistance = this.homeDistance;
  }

  /** Shakes the view (cannonballs, bosses). Stronger shakes override weaker ones. */
  shake(amount: number): void {
    this.shakeAmount = Math.min(JUICE.shakeMax, Math.max(this.shakeAmount, amount));
  }

  /** True while the top-down view is on. */
  get isTopDown(): boolean {
    return this.topDown;
  }

  /** Switches between the usual 3/4 view and the top-down view (smooth transition). */
  toggleTopDown(): void {
    this.topDown = !this.topDown;
    this.goalPitch = (this.topDown ? CAMERA.topDownPitchDeg : CAMERA.pitchDeg) * DEG;
  }

  rotate(steps: number): void {
    this.goalYaw += steps * 90 * DEG;
  }

  update(dt: number): void {
    // Keyboard panning, relative to the current view direction.
    let fx = 0;
    let rx = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fx += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) rx += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) rx -= 1;
    if (fx !== 0 || rx !== 0) {
      const len = Math.hypot(fx, rx);
      const speed = CAMERA.panSpeedPerDistance * this.goalDistance * dt;
      this.panGoal((rx / len) * speed, (fx / len) * speed);
    }

    const k = 1 - Math.exp(-CAMERA.smoothing * dt);
    this.target.lerp(this.goalTarget, k);
    this.distance += (this.goalDistance - this.distance) * k;
    this.yaw += (this.goalYaw - this.yaw) * k;
    this.pitch += (this.goalPitch - this.pitch) * k;
    this.shakeTime += dt;
    this.shakeAmount = Math.max(
      0,
      this.shakeAmount - JUICE.shakeDecay * this.shakeAmount * dt - 0.02 * dt,
    );
    const s = this.shakeAmount;
    const t = this.shakeTime * 40;
    this.shakeOffset.set(
      Math.sin(t * 1.1) * s,
      Math.sin(t * 1.7 + 1) * s * 0.6,
      Math.sin(t * 1.3 + 2) * s,
    );
    this.applyToCamera();
  }

  dispose(): void {
    for (const off of this.cleanup) off();
    this.cleanup.length = 0;
  }

  // --- internals -------------------------------------------------------------

  private listen(
    target: EventTarget,
    type: string,
    handler: (e: Event) => void,
    options?: AddEventListenerOptions,
  ): void {
    target.addEventListener(type, handler, options);
    this.cleanup.push(() => target.removeEventListener(type, handler, options));
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    this.keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'KeyQ') this.rotate(-1);
    else if (e.code === 'KeyE') this.rotate(1);
    else if (e.code === 'KeyC') this.recenter();
    else if (e.code === 'KeyX') this.toggleTopDown();
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    const dir = Math.sign(e.deltaY);
    if (dir === 0) return;
    this.goalDistance = THREE.MathUtils.clamp(
      this.goalDistance * Math.pow(CAMERA.zoomStep, dir),
      CAMERA.minDistance,
      CAMERA.maxDistance,
    );
  }

  private onPointerDown(e: PointerEvent): void {
    if (this.pointer) return;
    this.pointer = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      dragging: false,
      button: e.button,
    };
    this.dom.setPointerCapture(e.pointerId);
  }

  private onPointerMove(e: PointerEvent): void {
    const p = this.pointer;
    if (!p || p.id !== e.pointerId) return;
    if (!p.dragging) {
      if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < CAMERA.dragThresholdPx) return;
      p.dragging = true;
      this.dom.style.cursor = p.button === 2 ? 'ew-resize' : 'grabbing';
    }
    const dx = e.clientX - p.lastX;
    const dy = e.clientY - p.lastY;
    p.lastX = e.clientX;
    p.lastY = e.clientY;

    if (p.button === 2) {
      // Right-button drag: turn around the target, any angle, 1:1 with the mouse.
      this.goalYaw -= dx * CAMERA.rotateDegPerPixel * DEG;
      this.yaw = this.goalYaw;
      return;
    }
    // World units per pixel at the target distance; vertical motion is foreshortened by the pitch.
    const height = Math.max(this.dom.clientHeight, 1);
    const perPixel = (2 * this.distance * Math.tan((this.camera.fov * DEG) / 2)) / height;
    const right = -dx * perPixel;
    const forward = (dy * perPixel) / Math.sin(this.pitch);
    this.panGoal(right, forward);
    this.target.copy(this.goalTarget); // drag is 1:1, no smoothing lag
  }

  private onPointerUp(e: PointerEvent): void {
    const p = this.pointer;
    if (!p || p.id !== e.pointerId) return;
    this.pointer = null;
    this.dom.style.cursor = '';
    if (this.dom.hasPointerCapture(e.pointerId)) this.dom.releasePointerCapture(e.pointerId);
    if (p.dragging) return;
    if (e.button === 0) this.onClick?.(e);
    else if (e.button === 2) this.onRightClick?.(e);
  }

  /** Moves the goal target along the ground, relative to the goal yaw. */
  private panGoal(right: number, forward: number): void {
    const s = Math.sin(this.goalYaw);
    const c = Math.cos(this.goalYaw);
    // forward on the ground = (-sin, 0, -cos); right = (cos, 0, -sin)
    this.goalTarget.x += c * right - s * forward;
    this.goalTarget.z += -s * right - c * forward;
    this.goalTarget.x = THREE.MathUtils.clamp(
      this.goalTarget.x,
      this.bounds.minX,
      this.bounds.maxX,
    );
    this.goalTarget.z = THREE.MathUtils.clamp(
      this.goalTarget.z,
      this.bounds.minZ,
      this.bounds.maxZ,
    );
  }

  private applyToCamera(): void {
    const cp = Math.cos(this.pitch);
    this.camera.position.set(
      this.target.x + this.distance * cp * Math.sin(this.yaw),
      this.target.y + this.distance * Math.sin(this.pitch),
      this.target.z + this.distance * cp * Math.cos(this.yaw),
    );
    this.camera.position.add(this.shakeOffset);
    this.camera.lookAt(this.lookPoint.copy(this.target).add(this.shakeOffset));
  }
}
