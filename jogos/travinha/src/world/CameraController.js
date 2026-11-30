// Câmera isométrica: arrastar move, roda/pinça dá zoom, Q/E ou botão direito giram
import * as THREE from 'three';
import { clamp, angleLerp } from '../utils.js';
import { WORLD } from './WorldManager.js';

export class CameraController {
  constructor(game, dom) {
    this.game = game;
    this.dom = dom;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 600);
    this.target = new THREE.Vector3(0, 0, -12);
    this.goal = this.target.clone();
    this.yaw = Math.PI / 4; this.yawGoal = this.yaw;
    this.pitch = 0.6;
    this.view = 36; this.viewGoal = 36;
    this.dist = 160;
    this.keys = new Set();
    this.pointers = new Map();
    this.drag = null;
    this.w = 1; this.h = 1;
    this.bind();
  }
  bind() {
    const d = this.dom;
    d.addEventListener('contextmenu', (e) => e.preventDefault());
    d.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.viewGoal = clamp(this.viewGoal * Math.exp(e.deltaY * 0.0012), 9, 95);
    }, { passive: false });
    d.addEventListener('pointerdown', (e) => {
      d.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, button: e.button, moved: false, rotate: e.button === 2 || e.button === 1 || e.ctrlKey };
      } else if (this.pointers.size === 2) {
        this.drag = { multi: true, moved: true };
        this.pinch = this.pinchInfo();
      }
    });
    d.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) { this.game.onHover(e); return; }
      p.x = e.clientX; p.y = e.clientY;
      if (this.pointers.size >= 2 && this.pinch) {
        const n = this.pinchInfo();
        this.viewGoal = clamp(this.viewGoal * (this.pinch.dist / n.dist), 9, 95);
        this.yawGoal += n.ang - this.pinch.ang;
        this.panPixels(n.mx - this.pinch.mx, n.my - this.pinch.my);
        this.pinch = n;
        return;
      }
      const dr = this.drag;
      if (!dr || dr.multi) return;
      const dx = e.clientX - dr.x, dy = e.clientY - dr.y;
      if (!dr.moved && Math.hypot(e.clientX - dr.sx, e.clientY - dr.sy) > (e.pointerType === 'touch' ? 12 : 6)) dr.moved = true;
      if (dr.moved) {
        if (dr.rotate) this.yawGoal -= dx * 0.008;
        else this.panPixels(dx, dy);
      }
      dr.x = e.clientX; dr.y = e.clientY;
      this.game.onHover(e);
    });
    const up = (e) => {
      const dr = this.drag;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (this.pointers.size === 0) {
        if (dr && !dr.moved && !dr.multi) {
          if (dr.button === 2) this.game.onRightClick(e); else this.game.onClick(e);
        }
        this.drag = null;
      }
    };
    d.addEventListener('pointerup', up);
    d.addEventListener('pointercancel', (e) => { this.pointers.delete(e.pointerId); this.drag = null; this.pinch = null; });
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      if (k === 'q') this.rotateStep(-1);
      else if (k === 'e') this.rotateStep(1);
      else this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }
  pinchInfo() {
    const [a, b] = [...this.pointers.values()];
    return { dist: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), ang: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }
  rotateStep(dir) { this.yawGoal = Math.round((this.yawGoal + dir * Math.PI / 2 - Math.PI / 4) / (Math.PI / 2)) * (Math.PI / 2) + Math.PI / 4; }
  zoom(f) { this.viewGoal = clamp(this.viewGoal * f, 9, 95); }
  panPixels(dx, dy) {
    const upp = this.effView() / this.h;
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const k = 1 / Math.sin(this.pitch);
    this.goal.x += (-rx * dx + fx * dy * k) * upp;
    this.goal.z += (-rz * dx + fz * dy * k) * upp;
    this.clampGoal();
  }
  clampGoal() {
    this.goal.x = clamp(this.goal.x, WORLD.x0 + 5, WORLD.x1 - 5);
    this.goal.z = clamp(this.goal.z, WORLD.z0 + 5, WORLD.z1 - 3);
  }
  focus(x, z, view) {
    this.goal.set(x, 0, z); this.clampGoal();
    if (view) this.viewGoal = view;
  }
  resize(w, h) { this.w = w; this.h = h; }
  // em tela em pé (celular), mostra mais altura para caber a largura do campo
  effView() { const a = this.w / this.h; return a < 1 ? this.view * Math.max(1, 0.85 / a) : this.view; }
  update(dt) {
    const kspd = this.view * 0.9 * dt;
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw), fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const K = this.keys;
    let mx = 0, my = 0;
    if (K.has('w') || K.has('arrowup')) my += 1;
    if (K.has('s') || K.has('arrowdown')) my -= 1;
    if (K.has('d') || K.has('arrowright')) mx += 1;
    if (K.has('a') || K.has('arrowleft')) mx -= 1;
    if (mx || my) { this.goal.x += (rx * mx + fx * my) * kspd; this.goal.z += (rz * mx + fz * my) * kspd; this.clampGoal(); }

    const k = 1 - Math.exp(-dt * 9);
    this.target.lerp(this.goal, k);
    this.yaw = angleLerp(this.yaw, this.yawGoal, k);
    this.view += (this.viewGoal - this.view) * k;
    const cp = Math.cos(this.pitch);
    this.cam.position.set(
      this.target.x + Math.sin(this.yaw) * cp * this.dist,
      this.target.y + Math.sin(this.pitch) * this.dist,
      this.target.z + Math.cos(this.yaw) * cp * this.dist);
    this.cam.lookAt(this.target);
    const aspect = this.w / this.h;
    const hh = this.effView() / 2;
    this.cam.left = -hh * aspect; this.cam.right = hh * aspect; this.cam.top = hh; this.cam.bottom = -hh;
    this.cam.updateProjectionMatrix();
  }
}
